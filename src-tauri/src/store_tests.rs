use super::{recipe::*, store::*};
use std::{fs, path::Path};
use tempfile::{tempdir, TempDir};
use uuid::Uuid;
fn fixture() -> (TempDir, Store, Draft) {
    let tmp = tempdir().unwrap();
    let root = tmp.path().join("Test Profiles");
    let store = Store::open(root).unwrap();
    let exe = tmp.path().join("browser.exe");
    fs::write(&exe, "fixture").unwrap();
    let hash = inspect(&exe).unwrap().1;
    (
        tmp,
        store,
        Draft {
            id: None,
            revision: 0,
            name: "Work".into(),
            color: "#111111".into(),
            app: App::Chrome,
            executable: exe,
            hash,
            arguments: vec![],
            environment: Some("TEST_SECRET=private-canary".into()),
            replace_unreadable: false,
            route: Route::System,
        },
    )
}
#[test]
fn exclusive_store_and_persistence() {
    let (_tmp, mut s, d) = fixture();
    let root = s.root.clone();
    let message = Store::open(root.clone()).err().unwrap();
    assert!(message.contains("Another copy of OpenSwitch"));
    assert!(message.contains("system tray"));
    let id = s.save(d).unwrap();
    drop(s);
    let text = fs::read_to_string(root.join("catalog.json")).unwrap();
    assert!(!text.contains("private-canary"));
    let s = Store::open(root).unwrap();
    assert_eq!(
        s.catalog.profile(id).unwrap().env().unwrap(),
        "TEST_SECRET=private-canary"
    );
    assert!(s.path(id).join("home/AppData/LocalLow").is_dir());
}
#[test]
fn rejects_broken_catalog_without_rewriting() {
    let (_tmp, s, _) = fixture();
    let p = s.root.join("catalog.json");
    let root = s.root.clone();
    drop(s);
    for data in [
        b"{".to_vec(),
        br#"{"schema":2,"revision":1,"profiles":[],"connections":[],"xray":null}"#.to_vec(),
        br#"{"schema":1,"schema":1,"revision":1,"profiles":[],"connections":[]}"#.to_vec(),
        vec![0; 4194305],
    ] {
        fs::write(&p, &data).unwrap();
        let message = Store::open(root.clone()).err().unwrap();
        assert!(!message.contains("Another copy of OpenSwitch"));
        assert_eq!(fs::read(&p).unwrap(), data);
    }
}
#[test]
fn save_is_transactional() {
    let (_tmp, mut s, mut d) = fixture();
    let id = s.save(d.clone()).unwrap();
    d.id = Some(id);
    d.revision = 1;
    d.name = "Personal".into();
    s.save(d.clone()).unwrap();
    let before = fs::read(s.root.join("catalog.json")).unwrap();
    assert!(s.save(d.clone()).is_err());
    d.revision = 2;
    d.arguments = vec!["--proxy-server=http://localhost".into()];
    assert!(s.save(d.clone()).is_err());
    d.arguments.clear();
    fs::write(&d.executable, "new version").unwrap();
    assert!(s.save(d.clone()).is_err());
    assert_eq!(before, fs::read(s.root.join("catalog.json")).unwrap());
    assert_eq!(s.catalog.revision, 2);
}
#[test]
fn locked_catalog_does_not_publish() {
    use std::os::windows::fs::OpenOptionsExt;
    let (_tmp, mut s, d) = fixture();
    s.save(d.clone()).unwrap();
    let _handle = fs::OpenOptions::new()
        .read(true)
        .share_mode(1)
        .open(s.root.join("catalog.json"))
        .unwrap();
    assert!(s.save(d).is_err());
    assert_eq!(s.catalog.profiles.len(), 1);
    assert!(!fs::read_dir(&s.root).unwrap().any(|f| f
        .unwrap()
        .path()
        .extension()
        .is_some_and(|ext| ext == "tmp")));
}
#[test]
fn replacement_requires_consent() {
    let (_tmp, mut s, mut d) = fixture();
    let id = s.save(d.clone()).unwrap();
    let mut c = s.catalog.clone();
    c.profiles[0].encrypted_env = Some("invalid".into());
    s.commit(c).unwrap();
    d.id = Some(id);
    d.revision = 1;
    d.environment = Some("".into());
    assert!(s.save(d.clone()).is_err());
    d.replace_unreadable = true;
    s.save(d).unwrap();
    assert_eq!(s.catalog.profile(id).unwrap().env().unwrap(), "");
}
#[test]
fn environment_grammar() {
    let m = environment("# x\nexport y='a == b'\r\nZ=one # two\nA=", App::Chrome).unwrap();
    assert_eq!(m["Y"], "a == b");
    assert_eq!(m["Z"], "one # two");
    assert_eq!(m["A"], "");
    for v in [
        "Path=z",
        "A=1\na=2",
        "NODE_OPTIONS=x",
        "SSH_TTY=x",
        "A=\0",
        "2A=3",
        "oops",
        "ALL_PROXY=p",
        "BROWSER=some",
        "HOME=z",
    ] {
        assert!(environment(v, App::Antigravity).is_err(), "{v}")
    }
}
#[test]
fn switches_and_proxy() {
    for s in [
        "--user-data-dir=x",
        "/no-sandbox",
        "-TYPE",
        "--inspect-brk",
        "--",
        "--e=abc",
        "--enable-features=x",
        "--password-store=y",
        "--extensions-dir=x",
    ] {
        assert!(validate_args(&[s.into()], App::Antigravity).is_err())
    }
    assert!(validate_args(&["--screenshot-diagnostics".into()], App::KimiCode).is_err());
    for bad in [
        "ftp://host:12",
        "socks5://host",
        "http://foo@host:89",
        "http://host/f",
        "http://host:0",
        "https://host?q",
        "http://host#x",
    ] {
        assert!(proxy(bad).is_err(), "{bad}")
    }
    assert_eq!(
        proxy("http://EXAMPLE.com:80/").unwrap(),
        "http://example.com"
    );
}
#[test]
fn antigravity_ide_uses_private_extension_storage() {
    let (tmp, mut s, mut d) = fixture();
    d.app = App::Antigravity;
    d.executable = tmp.path().join("Antigravity IDE.exe");
    fs::write(&d.executable, "fixture").unwrap();
    let resources = tmp.path().join("resources/app");
    fs::create_dir_all(resources.join("out")).unwrap();
    fs::write(resources.join("out/main.js"), []).unwrap();
    fs::write(
        resources.join("product.json"),
        r#"{"applicationName":"other"}"#,
    )
    .unwrap();
    assert!(s.save(d.clone()).is_err());
    fs::write(
        resources.join("product.json"),
        r#"{"applicationName":"antigravity-ide"}"#,
    )
    .unwrap();
    let id = s.save(d).unwrap();
    let launch = plan(s.catalog.profile(id).unwrap(), s.path(id), None).unwrap();
    assert!(launch.args.contains(&format!(
        "--extensions-dir={}",
        s.path(id)
            .join(r"home\.antigravity-ide\extensions")
            .display()
    )));
    assert!(!launch.env.contains_key("SSH_TTY"));
}
#[test]
fn store_codex_keeps_windows_alias_lookup_and_private_account_storage() {
    let (_tmp, mut store, mut draft) = fixture();
    draft.app = App::Codex;
    let id = store.save(draft).unwrap();
    let root = store.path(id);
    let mut profile = store.catalog.profile(id).unwrap().clone();
    profile.executable = Path::new(r"C:\Program Files\WindowsApps")
        .join("OpenAI.Codex_26.1218.6710.0_x64__2p2nqsd0c76g0/app/ChatGPT.exe");
    let launch = plan(&profile, root.clone(), None).unwrap();
    for key in ["USERPROFILE", "HOMEDRIVE", "HOMEPATH"] {
        assert_eq!(launch.env.get(key), std::env::var(key).ok().as_ref());
    }
    for (key, dir) in [
        ("HOME", "home"),
        ("CODEX_HOME", "home/.codex"),
        ("CODEX_ELECTRON_USER_DATA_PATH", "user-data"),
        ("APPDATA", "roaming"),
        ("LOCALAPPDATA", "local"),
        ("TEMP", "temp"),
    ] {
        assert_eq!(Path::new(&launch.env[key]), root.join(dir), "{key}");
    }
}
#[test]
fn two_private_launch_plans_for_every_adapter() {
    let (tmp, mut s, mut d) = fixture();
    for app in [
        App::Codex,
        App::Chrome,
        App::Claude,
        App::KimiCode,
        App::ZCode,
        App::Antigravity,
    ] {
        d.app = app;
        if app == App::Antigravity {
            d.executable = tmp.path().join("Antigravity.exe");
            fs::write(&d.executable, "fixture").unwrap();
            assert!(s.save(d.clone()).is_err());
            fs::create_dir_all(tmp.path().join("resources/bin")).unwrap();
            for v in ["resources/bin/language_server.exe", "resources/app.asar"] {
                fs::write(tmp.path().join(v), []).unwrap()
            }
        }
        let a = s.save(d.clone()).unwrap();
        let b = s.save(d.clone()).unwrap();
        let first = plan(s.catalog.profile(a).unwrap(), s.path(a), None).unwrap();
        let second = plan(s.catalog.profile(b).unwrap(), s.path(b), None).unwrap();
        assert_ne!(first.args[0], second.args[0]);
        assert_ne!(first.env["HOME"], second.env["HOME"]);
        for (id, launch) in [(a, &first), (b, &second)] {
            assert_eq!(
                launch.args.iter().any(|arg| arg == "--do-not-de-elevate"),
                app == App::Codex
            );
            if app == App::Codex {
                assert_eq!(
                    Path::new(&launch.env["CODEX_HOME"]),
                    s.path(id).join("home/.codex")
                );
                assert_eq!(
                    Path::new(&launch.env["CODEX_ELECTRON_USER_DATA_PATH"]),
                    s.path(id).join("user-data")
                );
            }
        }
        assert!(!first.env.contains_key("ALL_PROXY"));
        assert!(first.env.values().all(|s| !s.contains(&b.to_string())));
        if !matches!(app, App::Chrome | App::Claude) {
            assert_eq!(first.env["HOME"], first.env["USERPROFILE"])
        }
        let mut p = s.catalog.profile(a).unwrap().clone();
        p.route = Route::Vless {
            connection: Uuid::new_v4(),
        };
        assert!(plan(&p, s.path(a), None).is_err());
        assert_eq!(
            plan(&p, s.path(a), Some(8100)).unwrap().env["HTTP_PROXY"],
            if app == App::Claude {
                "http://127.0.0.1:8100"
            } else {
                "socks5://127.0.0.1:8100"
            }
        );
    }
}
#[test]
fn capacity_and_references() {
    let (_tmp, mut s, d) = fixture();
    s.save(d).unwrap();
    let mut c = s.catalog.clone();
    let p = c.profiles[0].clone();
    c.profiles.push(p.clone());
    assert!(c.validate().is_err());
    c.profiles.clear();
    for _ in 0..501 {
        c.profiles.push(Profile {
            id: Uuid::new_v4(),
            ..p.clone()
        })
    }
    assert!(c.validate().is_err());
    c.profiles.truncate(1);
    c.profiles[0].route = Route::Vless {
        connection: Uuid::new_v4(),
    };
    assert!(c.validate().is_err());
    c.profiles.clear();
    for i in 0..51 {
        c.connections.push(Connection {
            id: Uuid::new_v4(),
            name: i.to_string(),
            secret: "test".into(),
        })
    }
    assert!(c.validate().is_err())
}
