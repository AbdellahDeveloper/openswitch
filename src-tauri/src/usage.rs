//! One-shot, read-only app server calls. No transcript or account data on disk.
use crate::{
    recipe::Plan,
    runtime::Job,
    store::{approved, App, Profile},
    Result,
};
use serde::Serialize;
use serde_json::{json, Value};
use std::{
    io::{BufRead, BufReader, Read, Write},
    mem::size_of,
    os::windows::{
        io::{AsRawHandle, FromRawHandle, OwnedHandle},
        process::CommandExt,
    },
    path::PathBuf,
    process::{Command, Stdio},
    sync::mpsc,
    thread,
    time::{Duration, Instant},
};
use uuid::Uuid;
use windows_sys::Win32::{
    Foundation::*,
    System::{Diagnostics::ToolHelp::*, JobObjects::AssignProcessToJobObject, Threading::*},
};
const CAP: u64 = 1_048_576;
const INVALID: &str = "Unsupported usage response";
const UNAVAILABLE: &str = "Usage unavailable. Check sign-in and provider support.";
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Window {
    pub bucket: String,
    pub secondary: bool,
    pub used: u64,
    pub minutes: Option<u64>,
    pub resets_at: Option<u64>,
}
fn positive(v: &Value) -> Result<Option<u64>> {
    if v.is_null() {
        return Ok(None);
    }
    v.as_u64()
        .filter(|x| *x > 0)
        .map(Some)
        .ok_or_else(|| INVALID.into())
}
pub fn codex(data: &Value) -> Result<Vec<Window>> {
    let mut output = vec![];
    let mut add = |bucket: &str, b: &Value| -> Result<()> {
        if bucket.trim().is_empty() || bucket.len() > 128 || bucket.chars().any(char::is_control) {
            return Err(INVALID.into());
        }
        for field in ["primary", "secondary"] {
            let w = &b[field];
            if w.is_null() {
                continue;
            }
            output.push(Window {
                bucket: bucket.into(),
                secondary: field == "secondary",
                used: w["usedPercent"]
                    .as_u64()
                    .filter(|x| *x <= 100)
                    .ok_or(INVALID)?,
                minutes: positive(&w["windowDurationMins"])?,
                resets_at: positive(&w["resetsAt"])?,
            });
        }
        Ok(())
    };
    match data["rateLimitsByLimitId"]
        .as_object()
        .filter(|m| !m.is_empty())
    {
        Some(m) if m.len() <= 64 => {
            for (k, v) in m {
                add(k, v)?
            }
        }
        Some(_) => return Err(INVALID.into()),
        None => add("codex", &data["rateLimits"])?,
    }
    if output.is_empty() {
        Err(UNAVAILABLE.into())
    } else {
        Ok(output)
    }
}
pub fn claude(bytes: &[u8]) -> Result<Vec<Window>> {
    if bytes.len() as u64 > CAP {
        return Err(INVALID.into());
    }
    let data: Value = serde_json::from_slice(bytes).map_err(|_| INVALID)?;
    let mut output = vec![];
    for (name, bucket) in [
        ("five_hour", "claude"),
        ("seven_day", "claude"),
        ("seven_day_sonnet", "sonnet"),
        ("seven_day_opus", "opus"),
    ] {
        let w = &data[name];
        if w.is_null() && name != "five_hour" {
            continue;
        }
        let used = w["utilization"]
            .as_f64()
            .filter(|x| (0.0..=100.0).contains(x))
            .ok_or(INVALID)?
            .ceil() as u64;
        let resets_at = if let Some(raw) = w["resets_at"].as_str() {
            let t =
                time::OffsetDateTime::parse(raw, &time::format_description::well_known::Rfc3339)
                    .map_err(|_| INVALID)?
                    .unix_timestamp();
            if t <= 0 {
                return Err(INVALID.into());
            }
            Some(t as u64)
        } else {
            positive(&w["resets_at"])?
        };
        output.push(Window {
            bucket: bucket.into(),
            secondary: name != "five_hour",
            used,
            minutes: Some(if name == "five_hour" { 300 } else { 10080 }),
            resets_at,
        });
    }
    Ok(output)
}
pub fn helper(p: &Profile) -> Result<PathBuf> {
    if p.app != App::Codex {
        return Err("Usage provider unavailable".into());
    }
    let path = p
        .executable
        .parent()
        .ok_or(UNAVAILABLE)?
        .join(r"resources\codex.exe");
    if !path.is_file() {
        return Err("Codex helper not found".into());
    }
    Ok(path)
}
fn attach(job: &Job, child: &std::process::Child) -> Result<()> {
    // Assign the suspended helper to a kill-on-close job before any helper code runs.
    unsafe {
        if AssignProcessToJobObject(job.handle(), child.as_raw_handle()) == 0 {
            return Err(UNAVAILABLE.into());
        }
        let snap = CreateToolhelp32Snapshot(TH32CS_SNAPTHREAD, 0);
        if snap == INVALID_HANDLE_VALUE {
            return Err(UNAVAILABLE.into());
        }
        let _guard = OwnedHandle::from_raw_handle(snap);
        let mut t = THREADENTRY32 {
            dwSize: size_of::<THREADENTRY32>() as u32,
            ..Default::default()
        };
        let mut ok = Thread32First(snap, &mut t);
        while ok != 0 {
            if t.th32OwnerProcessID == child.id() {
                let h = OpenThread(THREAD_SUSPEND_RESUME, 0, t.th32ThreadID);
                if h.is_null() {
                    return Err(UNAVAILABLE.into());
                }
                let _thread = OwnedHandle::from_raw_handle(h);
                if ResumeThread(h) == 1 {
                    return Ok(());
                }
                break;
            }
            ok = Thread32Next(snap, &mut t);
        }
    }
    Err(UNAVAILABLE.into())
}
fn messages(stream: impl Read, sender: mpsc::SyncSender<Value>) {
    let mut input = BufReader::new(stream);
    for _ in 0..100 {
        let mut buf = vec![];
        if input
            .by_ref()
            .take(CAP + 1)
            .read_until(b'\n', &mut buf)
            .is_err()
            || buf.len() as u64 > CAP
            || buf.last() != Some(&b'\n')
        {
            break;
        }
        let Ok(value) = serde_json::from_slice(&buf) else {
            break;
        };
        if sender.send(value).is_err() {
            break;
        }
    }
}
fn rpc(
    mut output: impl Write,
    rx: mpsc::Receiver<Value>,
    mut valid: impl FnMut() -> bool,
) -> Result<Value> {
    let send = |out: &mut dyn Write, v: Value| {
        writeln!(out, "{v}")
            .and_then(|_| out.flush())
            .map_err(|_| UNAVAILABLE)
    };
    send(
        &mut output,
        json!({"method":"initialize","id":1,"params":{"clientInfo":{"name":"openswitch","title":"OpenSwitch","version":env!("CARGO_PKG_VERSION")}}}),
    )?;
    let mut ready = false;
    let mut windows = None;
    let mut context = Value::Null;
    let mut end = Instant::now() + Duration::from_secs(15);
    while Instant::now() < end {
        if !valid() {
            return Err("Profile stopped".into());
        }
        let v = match rx.recv_timeout(Duration::from_millis(100)) {
            Ok(v) => v,
            Err(mpsc::RecvTimeoutError::Timeout) => continue,
            Err(_) => break,
        };
        if v["method"] == "thread/tokenUsage/updated" {
            let u = &v["params"]["tokenUsage"];
            if let Some(tokens) = u["total"]["totalTokens"].as_u64() {
                context = json!({"tokens":tokens,"limit":u["modelContextWindow"].as_u64()})
            }
        } else if v["id"] == 1 && !ready {
            if !v["result"].is_object() || !v["error"].is_null() {
                return Err(INVALID.into());
            }
            send(&mut output, json!({"method":"initialized","params":{}}))?;
            send(
                &mut output,
                json!({"id":2,"method":"account/rateLimits/read","params":{}}),
            )?;
            ready = true;
        } else if v["id"] == 2 && ready && windows.is_none() {
            if !v["error"].is_null() {
                return Err("Codex returned no limits. Check sign-in and provider support.".into());
            }
            windows = Some(codex(&v["result"])?);
            end = end.min(Instant::now() + Duration::from_millis(500));
        }
    }
    Ok(json!({"windows":windows.ok_or(UNAVAILABLE)?,"context":context}))
}
pub fn query(
    p: &Profile,
    plan: Plan,
    hash: &str,
    mut valid: impl FnMut() -> bool,
) -> Result<Value> {
    let _approval = approved(&p.executable, &p.hash)?;
    let exe = helper(p)?;
    let _pin = approved(&exe, hash)?;
    if !valid() {
        return Err("Profile stopped".into());
    }
    let job = Job::create(Uuid::new_v4(), "usage")?;
    let mut child = Command::new(exe)
        .arg("app-server")
        .creation_flags(CREATE_SUSPENDED | CREATE_NO_WINDOW)
        .env_clear()
        .envs(plan.env)
        .current_dir(plan.cwd)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|_| UNAVAILABLE)?;
    let result = (|| {
        attach(&job, &child)?;
        let (tx, rx) = mpsc::sync_channel(2);
        let stdout = child.stdout.take().ok_or(UNAVAILABLE)?;
        thread::spawn(move || messages(stdout, tx));
        rpc(child.stdin.take().ok_or(UNAVAILABLE)?, rx, valid)
    })();
    let _ = child.kill();
    job.stop()?;
    let _ = child.wait();
    result
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn discard_oversized_and_partial_messages() {
        for input in [
            format!("{}{{}}\n", " ".repeat(CAP as usize)),
            "{}".into(),
            "invalid\n".into(),
        ] {
            let (tx, rx) = mpsc::sync_channel(2);
            messages(input.as_bytes(), tx);
            assert!(rx.recv().is_err());
        }
        let (tx, rx) = mpsc::sync_channel(100);
        messages("{}\n".repeat(101).as_bytes(), tx);
        assert_eq!(rx.iter().count(), 100);
    }
    #[test]
    fn periods() {
        let w=codex(&json!({"rateLimitsByLimitId":{"extra":{"primary":{"usedPercent":0,"windowDurationMins":300,"resetsAt":1}}},"rateLimits":{"primary":{"usedPercent":99}}})).unwrap();
        assert_eq!((w.len(), w[0].bucket.as_str(), w[0].used), (1, "extra", 0));
        for v in [json!(-1), json!(101), json!(3.2), json!("40")] {
            assert!(codex(&json!({"rateLimits":{"primary":{"usedPercent":v}}})).is_err())
        }
        assert!(codex(&json!({"rateLimits":{"primary":{"usedPercent":0,"resetsAt":0}}})).is_err())
    }
    #[test]
    fn claude_periods() {
        let out=claude(br#"{"five_hour":{"utilization":4.2,"resets_at":"2025-04-15T12:30:00+02:00"},"seven_day_opus":{"utilization":70}}"#).unwrap();
        assert_eq!(out[0].used, 5);
        assert_eq!(out[1].minutes, Some(10080));
        assert!(claude(b"{}").is_err());
        assert!(claude(br#"{"five_hour":{"utilization":103}}"#).is_err())
    }
    #[test]
    fn protocol() {
        let (tx, rx) = mpsc::channel();
        for v in [
            json!({"id":1,"result":{}}),
            json!({"method":"notice"}),
            json!({"id":2,"result":{"rateLimits":{"primary":{"usedPercent":3}}}}),
            json!({"method":"thread/tokenUsage/updated","params":{"tokenUsage":{"total":{"totalTokens":14},"modelContextWindow":50}}}),
        ] {
            tx.send(v).unwrap()
        }
        drop(tx);
        let mut log = vec![];
        let v = rpc(&mut log, rx, || true).unwrap();
        assert_eq!(v["context"]["tokens"], 14);
        assert_eq!(v["windows"][0]["used"], 3);
        let log = String::from_utf8(log).unwrap();
        assert_eq!(log.lines().count(), 3);
        assert!(!log.contains("turn/start"));
        let (tx, rx) = mpsc::sync_channel(2);
        messages([b'x'; 1024].as_slice(), tx);
        assert!(rpc(vec![], rx, || true).is_err())
    }
}
