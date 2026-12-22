//! Only runs with an explicit test installation selected by the developer.
use openswitch::{runtime::Runtime, store::*};
use std::{
    io::{Read, Write},
    net::TcpListener,
    path::{Path, PathBuf},
    thread::sleep,
    time::{Duration, Instant},
};

#[test]
#[ignore = "requires OPENSWITCH_TEST_CHROME pointing at a real browser"]
fn chrome_storage_boundary() {
    let path = std::env::var_os("OPENSWITCH_TEST_CHROME").expect("Select Chrome");
    let exe = if path == "discover" {
        openswitch::discovery::discover()
            .into_iter()
            .find(|p| p.app == App::Chrome)
            .expect("Chrome missing")
            .path
    } else {
        PathBuf::from(path)
    };
    let tmp = tempfile::tempdir().unwrap();
    let mut s = Store::open(tmp.path().join("chrome-test")).unwrap();
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    listener.set_nonblocking(true).unwrap();
    let origin = format!("http://{}", listener.local_addr().unwrap());
    let mut rt = Runtime::default();
    let mut ids = vec![];
    let host = Path::new(env!("CARGO_BIN_EXE_openswitch"));
    let hash = inspect(&exe).unwrap().1;
    for label in ["work", "personal"] {
        let d = Draft {
            id: None,
            revision: 0,
            name: label.into(),
            color: "#000000".into(),
            app: App::Chrome,
            executable: exe.clone(),
            hash: hash.clone(),
            arguments: vec![
                "--start-minimized".into(),
                "--no-default-browser-check".into(),
                "--disable-background-networking".into(),
                "--disable-sync".into(),
                format!("{origin}/{label}"),
            ],
            environment: None,
            replace_unreadable: false,
            route: Route::System,
        };
        ids.push(s.save(d).unwrap())
    }
    let run = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        let work = rt.start(&s, ids[0], host).unwrap();
        let personal = rt.start(&s, ids[1], host).unwrap();
        let mut seen = std::collections::HashSet::new();
        let start = Instant::now();
        let (send, events) = std::sync::mpsc::channel();
        let mut sent = false;
        while seen.len() < 3 && start.elapsed() < Duration::from_secs(60) {
            for result in events.try_iter() {
                seen.insert(result);
            }
            if seen.len() == 2 && !sent {
                assert!(openswitch::browser::deliver(
                    &mut rt,
                    &s,
                    work.profile,
                    uuid::Uuid::new_v4(),
                    &origin
                )
                .is_err());
                openswitch::browser::deliver(
                    &mut rt,
                    &s,
                    work.profile,
                    work.run,
                    &format!("{origin}/handoff"),
                )
                .unwrap();
                sent = true;
            }
            if let Ok((mut socket, _)) = listener.accept() {
                // Preconnected sockets may sit idle while the other browser needs a response.
                let tx = send.clone();
                std::thread::spawn(move || {
                    socket
                        .set_read_timeout(Some(Duration::from_secs(5)))
                        .unwrap();
                    use std::io::BufRead;
                    let mut request = String::new();
                    let mut stream = std::io::BufReader::new((&mut socket).take(16384));
                    loop {
                        let begin = request.len();
                        if stream.read_line(&mut request).unwrap_or(0) == 0 {
                            return;
                        }
                        if request[begin..].trim().is_empty() {
                            break;
                        }
                    }
                    let path = request.split_whitespace().nth(1).unwrap_or("");
                    if matches!(
                        path,
                        "/handoff" | "/tab/work" | "/tab/personal" | "/tab/undefined"
                    ) {
                        eprintln!("Local test route {path}");
                    }
                    let body = match path {
                        "/work" | "/personal" => {
                            r#"<script>let v=location.pathname.slice(1);if(!localStorage.marker){localStorage.marker=v;location.reload()}else fetch('/report/'+v+'/'+localStorage.marker)</script>"#
                        }
                        "/handoff" => r#"<script>fetch('/tab/'+localStorage.marker)</script>"#,
                        "/tab/work" | "/report/work/work" | "/report/personal/personal" => {
                            let _ = tx.send(path.to_owned());
                            "ok"
                        }
                        _ => "",
                    };
                    let _=write!(socket,"HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nCache-Control: no-store\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{}",body.len(),body);
                });
            } else {
                sleep(Duration::from_millis(20))
            }
        }
        assert_eq!(seen.len(), 3, "Received markers {seen:?}");
        rt.stop(&s, work.profile).unwrap();
        assert_eq!(
            rt.status(&s, personal.profile).unwrap().unwrap().root.pid,
            personal.root.pid
        );
    }));
    rt.stop_all(&s).unwrap();
    if let Err(p) = run {
        std::panic::resume_unwind(p)
    }
    for id in ids {
        rt.delete(&mut s, id, 1, true).unwrap();
    }
    drop(s);
    tmp.close().unwrap();
}
