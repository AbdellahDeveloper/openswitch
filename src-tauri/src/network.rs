use crate::{runtime::Job, store::*, Result};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use serde_json::{json, Value};
use std::{
    collections::BTreeMap,
    io::{Read, Write},
    net::{IpAddr, TcpListener},
    os::windows::{io::AsRawHandle, process::CommandExt},
    path::PathBuf,
    process::{Command, Stdio},
    thread::sleep,
    time::{Duration, Instant},
};
use uuid::Uuid;
use windows_sys::Win32::{
    NetworkManagement::IpHelper::*,
    System::{JobObjects::AssignProcessToJobObject, Threading::CREATE_NO_WINDOW},
};
pub const PIN: &str = "15C2D007954AC53BA69B80EC91242786B3C0B71D52649165B4CA1D5CC96EF8F1";
fn dns(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 253
        && s.parse::<IpAddr>().is_err()
        && s.split('.').all(|l| {
            !l.is_empty()
                && l.len() <= 63
                && !l.starts_with('-')
                && !l.ends_with('-')
                && l.bytes().all(|b| b == b'-' || b.is_ascii_alphanumeric())
        })
}
pub fn config(raw: &str, port: u16) -> Result<Value> {
    if raw.len() > 32768 || raw.trim() != raw || raw.chars().any(char::is_control) {
        return Err("Invalid connection".into());
    }
    let u = url::Url::parse(raw).map_err(|_| "Invalid VLESS address")?;
    let host = u.host_str().ok_or("Missing host")?.trim_matches(['[', ']']);
    if u.scheme() != "vless"
        || u.password().is_some()
        || !matches!(u.path(), "" | "/")
        || u.port().unwrap_or_default() == 0
        || !dns(host) && host.parse::<IpAddr>().is_err()
    {
        return Err("Invalid VLESS endpoint".into());
    }
    let user = Uuid::parse_str(u.username()).map_err(|_| "Invalid UUID")?;
    if !user.to_string().eq_ignore_ascii_case(u.username()) {
        return Err("Expected hyphenated UUID".into());
    }
    let mut params = BTreeMap::new();
    for (k, v) in u.query_pairs() {
        if v.chars().any(char::is_control)
            || params.insert(k.into_owned(), v.into_owned()).is_some()
        {
            return Err("Invalid or duplicate connection field".into());
        }
    }
    let get = |k: &str| params.get(k).map(String::as_str).unwrap_or_default();
    let net = get("type");
    let sec = get("security");
    let fp = get("fp");
    if !matches!(get("encryption"), "none" | "")
        || !matches!(sec, "reality" | "tls")
        || !dns(get("sni"))
        || !matches!(
            fp,
            "" | "chrome"
                | "firefox"
                | "safari"
                | "ios"
                | "android"
                | "edge"
                | "random"
                | "randomized"
        )
    {
        return Err("Check encryption, security, fingerprint and server name".into());
    }
    let mut allowed = vec!["type", "security", "sni", "fp", "encryption"];
    let mut user = json!({"id":user,"encryption":"none"});
    let mut stream = json!({"network":net,"security":sec});
    let mut tls = json!({"serverName":get("sni"),"fingerprint":if fp.is_empty(){"chrome"}else{fp}});
    match net {
        "tcp" if sec == "reality" && get("flow") == "xtls-rprx-vision" => {
            allowed.push("flow");
            user["flow"] = json!(get("flow"))
        }
        "grpc" => {
            allowed.extend(["serviceName", "authority", "mode", "alpn"]);
            let service = get("serviceName");
            if !(1..=1024).contains(&service.len())
                || !matches!(get("mode"), "" | "gun")
                || !matches!(get("alpn"), "" | "h2")
                || (!get("authority").is_empty() && !dns(get("authority")))
            {
                return Err("Invalid gRPC settings".into());
            }
            stream["grpcSettings"] = json!({"serviceName":service,"multiMode":false});
            if !get("authority").is_empty() {
                stream["grpcSettings"]["authority"] = json!(get("authority"))
            }
            if !get("alpn").is_empty() {
                tls["alpn"] = json!(["h2"])
            }
        }
        _ => return Err("Use gRPC with TLS or REALITY, or TCP with REALITY and Vision".into()),
    }
    if sec == "reality" {
        let sid = get("sid");
        let pq = get("pqv");
        if fp.is_empty()
            || URL_SAFE_NO_PAD
                .decode(get("pbk"))
                .map_or(true, |x| x.len() != 32)
            || sid.len() > 16
            || sid.len() % 2 == 1
            || !sid.bytes().all(|c| c.is_ascii_hexdigit())
            || !pq.is_empty()
                && (!(32..=4096).contains(&pq.len())
                    || !pq
                        .bytes()
                        .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-')))
        {
            return Err("Invalid REALITY fields".into());
        }
        for (k, dst) in [
            ("pbk", "publicKey"),
            ("sid", "shortId"),
            ("spx", "spiderX"),
            ("pqv", "mldsa65Verify"),
        ] {
            allowed.push(k);
            if params.contains_key(k) {
                tls[dst] = json!(get(k))
            }
        }
    }
    if params.keys().any(|k| !allowed.contains(&k.as_str())) {
        return Err("Unsupported connection field".into());
    }
    stream[format!("{sec}Settings")] = tls;
    Ok(
        json!({"log":{"loglevel":"none"},"inbounds":[{"listen":"127.0.0.1","port":port,"protocol":"socks","settings":{"auth":"noauth","udp":false}}],"outbounds":[{"protocol":"vless","settings":{"vnext":[{"address":host,"port":u.port(),"users":[user]}]},"streamSettings":stream}]}),
    )
}
pub fn rows() -> Result<Vec<MIB_TCPROW_OWNER_PID>> {
    let mut len = 0u32;
    unsafe {
        for _ in 0..4 {
            let mut buf = vec![0u32; (len as usize).div_ceil(4)];
            let rc = GetExtendedTcpTable(
                if buf.is_empty() {
                    std::ptr::null_mut()
                } else {
                    buf.as_mut_ptr().cast()
                },
                &mut len,
                0,
                2,
                TCP_TABLE_OWNER_PID_ALL,
                0,
            );
            if len > 32 * 1024 * 1024 {
                break;
            }
            if rc == 122 {
                continue;
            }
            if rc != 0 || buf.is_empty() {
                break;
            }
            let n = buf[0] as usize;
            if n > (buf.len() - 1) * 4 / std::mem::size_of::<MIB_TCPROW_OWNER_PID>() {
                break;
            }
            return Ok(std::slice::from_raw_parts(
                buf.as_ptr().add(1).cast::<MIB_TCPROW_OWNER_PID>(),
                n,
            )
            .to_vec());
        }
    }
    Err("TCP evidence unavailable".into())
}
fn local(r: &MIB_TCPROW_OWNER_PID) -> bool {
    r.dwLocalAddr == u32::from_ne_bytes([127, 0, 0, 1])
}
pub fn wait_closed(pid: u32, port: u16) -> Result<()> {
    let deadline = Instant::now() + Duration::from_secs(5);
    while owns(pid, port)? {
        if Instant::now() > deadline {
            return Err("Listener shutdown is unconfirmed".into());
        }
        sleep(Duration::from_millis(50))
    }
    Ok(())
}
pub fn owns(pid: u32, port: u16) -> Result<bool> {
    Ok(rows()?.iter().any(|r| {
        r.dwState == 2
            && local(r)
            && r.dwOwningPid == pid
            && u16::from_be(r.dwLocalPort as u16) == port
    }))
}
pub fn observed(job: &Job, pid: u32, port: u16) -> Result<bool> {
    let table = rows()?;
    Ok(table.iter().any(|s| {
        s.dwState == 5
            && local(s)
            && s.dwRemoteAddr == s.dwLocalAddr
            && s.dwOwningPid == pid
            && u16::from_be(s.dwLocalPort as u16) == port
            && table.iter().any(|c| {
                c.dwState == 5
                    && local(c)
                    && c.dwRemoteAddr == c.dwLocalAddr
                    && c.dwLocalPort == s.dwRemotePort
                    && c.dwRemotePort == s.dwLocalPort
                    && job.contains(c.dwOwningPid)
            })
    }))
}
pub fn bundled() -> Result<PathBuf> {
    Ok(std::env::current_exe()
        .map_err(err)?
        .parent()
        .ok_or("Unknown installation")?
        .join("tools/xray.exe"))
}
pub fn link(s: &Store, id: Uuid) -> Result<String> {
    let c = s
        .catalog
        .connections
        .iter()
        .find(|c| c.id == id)
        .ok_or("Unknown connection")?;
    unseal(&c.secret, &format!("link/{id}"))
}
pub struct Sidecar {
    pub job: Job,
    pub port: u16,
    pub pid: u32,
}
impl Sidecar {
    pub fn start(s: &Store, id: Uuid, run: Uuid) -> Result<Self> {
        let port = TcpListener::bind("127.0.0.1:0")
            .map_err(err)?
            .local_addr()
            .map_err(err)?
            .port();
        let config = config(&link(s, id)?, port)?;
        let (exe, hash) = s.catalog.xray.clone().unwrap_or((bundled()?, PIN.into()));
        let _lock = approved(&exe, &hash).map_err(|_| {
            "Xray missing or changed. Restore the verified bundle or choose a trusted executable."
        })?;
        let job = Job::create(run, "xray")?;
        let mut child = Command::new(exe)
            .args(["run", "-config", "stdin:"])
            .current_dir(&s.root)
            .env_clear()
            .env(
                "SystemRoot",
                std::env::var_os("SystemRoot").ok_or("Missing Windows root")?,
            )
            .creation_flags(CREATE_NO_WINDOW)
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .map_err(err)?;
        // Xray waits for config on stdin. Assign ownership before sending any secret.
        if unsafe { AssignProcessToJobObject(job.handle(), child.as_raw_handle()) } == 0 {
            let _ = child.kill();
            return Err("Could not own Xray job".into());
        }
        child
            .stdin
            .take()
            .ok_or("Xray pipe missing")?
            .write_all(config.to_string().as_bytes())
            .map_err(err)?;
        let end = Instant::now() + Duration::from_secs(5);
        while Instant::now() < end {
            if owns(child.id(), port)? && job.contains(child.id()) {
                return Ok(Self {
                    job,
                    port,
                    pid: child.id(),
                });
            }
            if child.try_wait().map_err(err)?.is_some() {
                break;
            }
            sleep(Duration::from_millis(100))
        }
        Err("Xray did not start a verified listener".into())
    }
    pub fn endpoint(&self) -> String {
        format!("socks5://127.0.0.1:{}", self.port)
    }
}
pub fn probe(endpoint: Option<&str>) -> Result<String> {
    probe_url(endpoint, "https://api.ipify.org")
}
fn probe_url(endpoint: Option<&str>, target: &str) -> Result<String> {
    let root =
        PathBuf::from(std::env::var_os("SystemRoot").ok_or("Windows system directory missing")?);
    let mut cmd = Command::new(root.join("System32/curl.exe"));
    cmd.args([
        "--disable",
        "--silent",
        "--fail",
        "--max-time",
        "15",
        "--max-filesize",
        "127",
        "--write-out",
        "\n%{http_code}",
    ])
    .creation_flags(CREATE_NO_WINDOW)
    .stderr(Stdio::null())
    .stdin(Stdio::null())
    .stdout(Stdio::piped());
    if let Some(endpoint) = endpoint {
        cmd.env_clear().env("SystemRoot", &root).args([
            "--proxy",
            &proxy(endpoint)?,
            "--noproxy",
            "",
        ]);
    }
    let mut child = cmd.arg(target).spawn().map_err(err)?;
    let mut bytes = Vec::new();
    let mut pipe = child.stdout.take().ok_or("No probe output")?;
    let result = pipe.by_ref().take(132).read_to_end(&mut bytes);
    drop(pipe);
    if result.is_err() || bytes.len() >= 132 {
        let _ = child.kill();
        return Err("Invalid network response".into());
    }
    if !child.wait().map_err(err)?.success() {
        return Err("Route failed. Check connectivity, proxy and the IP service.".into());
    }
    let s = String::from_utf8(bytes).map_err(err)?;
    let ip = s
        .strip_suffix("\n200")
        .ok_or("Unexpected network response")?;
    ip.trim()
        .parse::<IpAddr>()
        .map(|x| x.to_string())
        .map_err(|_| "Invalid IP response".into())
}
pub fn test(s: &Store, route: &Route) -> Result<String> {
    match route {
        Route::System => probe(None),
        Route::Proxy { endpoint } => probe(Some(endpoint)),
        Route::Vless { connection } => {
            let side = Sidecar::start(s, *connection, Uuid::new_v4())?;
            let reply = probe(Some(&side.endpoint()));
            let live = owns(side.pid, side.port)?;
            side.job.stop()?;
            wait_closed(side.pid, side.port)?;
            let reply = reply?;
            if !live {
                return Err("Listener lost".into());
            }
            Ok(reply)
        }
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    const TLS:&str="vless://22fd5b09-7057-43c9-bc5f-9055fd4ddcd8@127.0.0.1:443?security=tls&type=grpc&serviceName=test&sni=example.com";
    #[test]
    fn transport_rules() {
        let cfg = config(TLS, 8989).unwrap();
        assert_eq!(
            cfg["outbounds"][0]["streamSettings"]["grpcSettings"]["serviceName"],
            "test"
        );
        for suffix in [
            "&other=oops",
            "&type=tcp",
            "&pbk=foo",
            "&alpn=http/1.1",
            "&flow=bad",
        ] {
            assert!(config(&format!("{TLS}{suffix}"), 123).is_err())
        }
        let reality = TLS.replace(
            "security=tls",
            &format!(
                "security=reality&fp=chrome&pbk={}&sid=ab",
                URL_SAFE_NO_PAD.encode([1; 32])
            ),
        );
        assert!(config(&reality, 123).is_ok());
        let tcp = reality.replace(
            "type=grpc&serviceName=test",
            "type=tcp&flow=xtls-rprx-vision",
        );
        assert!(config(&tcp, 123).is_ok());
        assert!(config(&tcp.replace("sid=ab", "sid=abc"), 123).is_err())
    }
    #[test]
    fn listener_and_preflight() {
        let server = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = server.local_addr().unwrap().port();
        assert!(owns(std::process::id(), port).unwrap());
        let worker = std::thread::spawn(move || {
            let (mut stream, _) = server.accept().unwrap();
            let mut line = [0; 4096];
            let n = stream.read(&mut line).unwrap();
            assert!(String::from_utf8_lossy(&line[..n]).starts_with("GET http://example.invalid/"));
            stream
                .write_all(
                    b"HTTP/1.1 200 OK\r\nConnection: close\r\nContent-Length: 9\r\n\r\n127.0.0.1",
                )
                .unwrap();
        });
        let proxy = format!("http://127.0.0.1:{port}");
        assert_eq!(
            probe_url(Some(&proxy), "http://example.invalid/").unwrap(),
            "127.0.0.1"
        );
        worker.join().unwrap();
        assert!(probe_url(Some(&proxy), "http://example.invalid/").is_err())
    }
    #[test]
    fn pinned_xray_opens_only_temporary_listener() {
        let tmp = tempfile::tempdir().unwrap();
        let mut s = Store::open(tmp.path().to_owned()).unwrap();
        let id = Uuid::new_v4();
        s.catalog.xray = Some((
            PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tools/xray.exe"),
            PIN.into(),
        ));
        s.catalog.connections.push(Connection {
            id,
            name: "Test".into(),
            secret: seal(TLS, &format!("link/{id}")).unwrap(),
        });
        let x = Sidecar::start(&s, id, Uuid::new_v4()).unwrap();
        assert!(owns(x.pid, x.port).unwrap());
        assert!(x.job.contains(x.pid));
        let (pid, port) = (x.pid, x.port);
        x.job.stop().unwrap();
        wait_closed(pid, port).unwrap();
        assert!(!owns(pid, port).unwrap());
        assert!(std::fs::read_dir(&s.root)
            .unwrap()
            .all(|e| e.unwrap().file_name() == ".manager.lock"))
    }
}
