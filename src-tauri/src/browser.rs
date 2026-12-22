//! Profile-scoped URL handoff. Never place link text in receipts or errors.
use crate::{
    recipe,
    runtime::{Job, Receipt, Runtime},
    store::*,
    Result,
};
use std::{
    fs::{File, OpenOptions},
    io::{Read, Write},
    os::windows::{
        fs::OpenOptionsExt,
        io::{AsRawHandle, FromRawHandle, OwnedHandle},
    },
    ptr::{null, null_mut},
    thread::sleep,
    time::{Duration, Instant},
};
use uuid::Uuid;
use windows_sys::Win32::{
    Foundation::*,
    Storage::FileSystem::*,
    System::{Pipes::*, Threading::*},
};

pub fn host(raw: &str) -> Result<String> {
    let bad = "Enter an HTTP or HTTPS address without credentials";
    if raw.len() > 8192
        || raw
            .chars()
            .any(|c| c.is_whitespace() || c.is_control() || matches!(c, '"' | '\\'))
    {
        return Err(bad.into());
    }
    let (scheme, rest) = raw.split_once("://").ok_or(bad)?;
    let authority = rest.split(['/', '?', '#']).next().unwrap_or("");
    if !matches!(scheme.to_ascii_lowercase().as_str(), "http" | "https")
        || authority.is_empty()
        || authority.contains('@')
    {
        return Err(bad.into());
    }
    let url = url::Url::parse(raw).map_err(|_| bad)?;
    url.host_str().map(str::to_owned).ok_or_else(|| bad.into())
}
pub fn pair(profiles: &[Profile], source: &Profile) -> Result<Uuid> {
    if source.app == App::Chrome {
        return Ok(source.id);
    }
    let name = source.name.to_lowercase();
    let mut matches = profiles.iter().filter(|x| {
        x.app == App::Chrome && x.name.to_lowercase() == name && x.route == source.route
    });
    let first = matches.next().ok_or("No matching Chrome profile")?;
    if matches.next().is_some() {
        return Err("Multiple matching Chrome profiles".into());
    }
    Ok(first.id)
}
fn live(rt: &mut Runtime, s: &Store, id: Uuid) -> Result<Receipt> {
    let r = rt.status(s, id)?.ok_or("Start both profiles first")?;
    if let Some((pid, port)) = r.sidecar {
        if !Job::open(r.run, "xray")?.is_some_and(|j| j.contains(pid))
            || !crate::network::owns(pid, port)?
        {
            return Err("Restart the managed route".into());
        }
    }
    Ok(r)
}
pub fn deliver(rt: &mut Runtime, s: &Store, id: Uuid, run: Uuid, raw: &str) -> Result<()> {
    host(raw)?;
    let source = s.catalog.profile(id)?;
    let target = s.catalog.profile(pair(&s.catalog.profiles, source)?)?;
    if target.arguments.iter().any(|a| {
        a.split('=')
            .next()
            .is_some_and(|s| s.eq_ignore_ascii_case("--headless"))
    }) {
        return Err(
            "Open links in a desktop Chrome profile. Headless tabs cannot be confirmed.".into(),
        );
    }
    let before = live(rt, s, target.id)?;
    if live(rt, s, id)?.run != run {
        return Err("Source changed".into());
    }
    let _source = approved(&source.executable, &source.hash)?;
    let _target = approved(&target.executable, &target.hash)?;
    let mut browser = target.clone();
    browser.arguments.clear();
    let mut plan = recipe::plan(
        &browser,
        s.path(target.id),
        before.sidecar.map(|(_, port)| port),
    )?;
    plan.args.extend(["--new-tab".into(), raw.into()]);
    if live(rt, s, id)?.run != run || live(rt, s, target.id)?.run != before.run {
        return Err("Profile restarted".into());
    }
    let helper = Job::create(Uuid::new_v4(), "tab")?;
    helper.run_chrome_helper(&plan)
}

fn pipe(run: Uuid) -> String {
    format!(r"\\.\pipe\OpenSwitch.links.{}", run.simple())
}
const LIMIT: usize = 16384;
fn wait_bytes(file: &File, n: usize, deadline: Instant) -> Result<()> {
    loop {
        let mut available = 0;
        if unsafe {
            PeekNamedPipe(
                file.as_raw_handle(),
                null_mut(),
                0,
                null_mut(),
                &mut available,
                null_mut(),
            )
        } == 0
        {
            return Err("Bridge closed".into());
        }
        if available as usize >= n {
            return Ok(());
        }
        if Instant::now() >= deadline {
            return Err("Bridge timed out".into());
        }
        sleep(Duration::from_millis(15));
    }
}
fn same_binary(pid: u32) -> Result<()> {
    let raw = unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid) };
    if raw.is_null() {
        return Err("Manager unavailable".into());
    }
    let h = unsafe { OwnedHandle::from_raw_handle(raw) };
    let mut buf = [0u16; 32768];
    let mut n = buf.len() as u32;
    if unsafe { QueryFullProcessImageNameW(h.as_raw_handle(), 0, buf.as_mut_ptr(), &mut n) } == 0
        || !std::env::current_exe()
            .map_err(err)?
            .to_string_lossy()
            .eq_ignore_ascii_case(&String::from_utf16_lossy(&buf[..n as usize]))
    {
        return Err("Unknown bridge".into());
    }
    Ok(())
}
pub fn send(run: Uuid, raw: &str) -> Result<()> {
    host(raw)?;
    let deadline = Instant::now() + Duration::from_secs(6);
    let mut file = loop {
        match OpenOptions::new()
            .read(true)
            .write(true)
            .custom_flags(SECURITY_SQOS_PRESENT | SECURITY_IDENTIFICATION)
            .open(pipe(run))
        {
            Ok(f) => break f,
            Err(_) if Instant::now() < deadline => sleep(Duration::from_millis(80)),
            _ => return Err("Manager unavailable".into()),
        }
    };
    let mut pid = 0;
    if unsafe { GetNamedPipeServerProcessId(file.as_raw_handle(), &mut pid) } == 0 {
        return Err("Unknown manager".into());
    }
    same_binary(pid)?;
    let mut frame = Vec::from((raw.len() as u32).to_le_bytes());
    frame.extend(raw.as_bytes());
    file.write_all(&frame).map_err(err)?;
    wait_bytes(&file, 1, Instant::now() + Duration::from_secs(30))?;
    let mut response = [0];
    file.read_exact(&mut response).map_err(err)?;
    file.write_all(&[0]).map_err(err)?;
    if response == [1] {
        Ok(())
    } else {
        Err("Handoff rejected".into())
    }
}
fn receive(file: &mut File, job: &Job) -> Result<String> {
    let mut pid = 0;
    if unsafe { GetNamedPipeClientProcessId(file.as_raw_handle(), &mut pid) } == 0
        || !job.contains(pid)
    {
        return Err("Unknown sender".into());
    }
    let deadline = Instant::now() + Duration::from_secs(2);
    wait_bytes(file, 4, deadline)?;
    let mut header = [0; 4];
    file.read_exact(&mut header).map_err(err)?;
    let len = u32::from_le_bytes(header) as usize;
    if len == 0 || len + 4 > LIMIT {
        return Err("Invalid frame".into());
    }
    wait_bytes(file, len, deadline)?;
    let mut data = vec![0; len];
    file.read_exact(&mut data).map_err(err)?;
    let text = String::from_utf8(data).map_err(|_| "Invalid address")?;
    host(&text)?;
    Ok(text)
}
pub fn serve(run: Uuid, handler: impl Fn(String) -> Result<()>) -> Result<()> {
    let name: Vec<_> = pipe(run).encode_utf16().chain([0]).collect();
    let raw = unsafe {
        CreateNamedPipeW(
            name.as_ptr(),
            PIPE_ACCESS_DUPLEX | FILE_FLAG_FIRST_PIPE_INSTANCE,
            PIPE_NOWAIT | PIPE_REJECT_REMOTE_CLIENTS,
            1,
            256,
            LIMIT as u32,
            0,
            null(),
        )
    };
    if raw == INVALID_HANDLE_VALUE {
        return Err("Link bridge unavailable".into());
    }
    let mut file = unsafe { File::from_raw_handle(raw) };
    let job = Job::open(run, "app")?.ok_or("Source stopped")?;
    while job.active()? > 0 {
        let connected = unsafe {
            if ConnectNamedPipe(raw, null_mut()) != 0 {
                true
            } else {
                match GetLastError() {
                    ERROR_PIPE_CONNECTED => true,
                    ERROR_NO_DATA => {
                        DisconnectNamedPipe(raw);
                        false
                    }
                    ERROR_PIPE_LISTENING => false,
                    _ => return Err("Link bridge stopped".into()),
                }
            }
        };
        if connected {
            let result = receive(&mut file, &job).and_then(&handler);
            if file.write_all(&[u8::from(result.is_ok())]).is_ok() {
                let _ = wait_bytes(&file, 1, Instant::now() + Duration::from_secs(1));
            }
            unsafe {
                DisconnectNamedPipe(raw);
            }
        } else {
            sleep(Duration::from_millis(120));
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn address_contract() {
        for raw in [
            "file:///x",
            "http:///x",
            "https://foo@host/",
            "http://@a",
            "https://example.com/ok\n",
            "https://a/\"",
            "http://a\\b",
            "--foo",
            "javascript:alert(1)",
        ] {
            assert!(host(raw).is_err())
        }
        assert!(host(&format!("https://example.org/{}", "x".repeat(8192))).is_err());
        assert_eq!(
            host("https://example.org/signin?code=X#fragment").unwrap(),
            "example.org"
        )
    }
    #[test]
    fn match_saved_identity_first() {
        let mut p = Profile {
            id: Uuid::new_v4(),
            revision: 1,
            app: App::Codex,
            name: "Blue".into(),
            color: "#171717".into(),
            executable: "".into(),
            hash: String::new(),
            arguments: vec![],
            encrypted_env: None,
            created: 0,
            route: Route::System,
        };
        let mut b = Profile {
            id: Uuid::new_v4(),
            app: App::Chrome,
            name: "blue".into(),
            ..p.clone()
        };
        assert_eq!(pair(&[b.clone()], &p), Ok(b.id));
        assert!(pair(&[b.clone(), b.clone()], &p).is_err());
        assert_eq!(pair(&[], &b), Ok(b.id));
        p.route = Route::Proxy {
            endpoint: "http://x:8000".into(),
        };
        assert!(pair(&[b.clone()], &p).is_err());
        b.route = Route::Proxy {
            endpoint: "http://y:8000".into(),
        };
        assert!(pair(&[b.clone()], &p).is_err());
        b.route = Route::Vless {
            connection: Uuid::new_v4(),
        };
        p.route = Route::Vless {
            connection: Uuid::new_v4(),
        };
        assert!(pair(&[b.clone()], &p).is_err());
        p.route = b.route.clone();
        assert_eq!(pair(&[b.clone()], &p), Ok(b.id));
    }
}
