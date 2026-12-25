mod common;
use openswitch::{runtime::Runtime, store::*};
use std::{
    fs,
    path::{Path, PathBuf},
    process::Command,
    thread::sleep,
    time::{Duration, Instant},
};
use tempfile::{tempdir, TempDir};
fn prepare() -> (TempDir, Store, Draft) {
    let tmp = tempdir().unwrap();
    let exe = tmp.path().join("test target.exe");
    assert!(Command::new("rustc")
        .args(["--edition", "2021", "examples/tree.rs", "-o"])
        .arg(&exe)
        .status()
        .unwrap()
        .success());
    let store = Store::open(tmp.path().join("profiles")).unwrap();
    let hash = inspect(&exe).unwrap().1;
    (
        tmp,
        store,
        Draft {
            id: None,
            revision: 0,
            name: "Example".into(),
            color: "#000000".into(),
            app: App::Codex,
            executable: exe,
            hash,
            arguments: vec![],
            environment: None,
            replace_unreadable: false,
            route: Route::System,
        },
    )
}
fn wait(path: &Path) {
    let start = Instant::now();
    while !path.exists() {
        assert!(
            start.elapsed() < Duration::from_secs(20),
            "missing {}",
            path.display()
        );
        sleep(Duration::from_millis(25))
    }
}
fn host() -> PathBuf {
    PathBuf::from(env!("CARGO_BIN_EXE_openswitch"))
}
#[test]
fn codex_account_changes_stay_in_their_profile_across_restarts() {
    if !common::codex_fixture_available() {
        return;
    }
    let (_tmp, mut s, draft) = prepare();
    let a = s.save(draft.clone()).unwrap();
    let b = s.save(draft).unwrap();
    let mut runtime = Runtime::default();
    for (id, account) in [(a, "first"), (b, "second")] {
        let home = s.path(id).join("home");
        fs::write(home.join("fixture.enabled"), "").unwrap();
        fs::write(home.join(".codex/account.fixture"), account).unwrap();
    }
    let check = |runtime: &mut Runtime, id, expected: &str| {
        let observed = s.path(id).join("home/observed.fixture");
        runtime.start(&s, id, &host()).unwrap();
        wait(&observed);
        assert_eq!(fs::read_to_string(&observed).unwrap(), expected);
        fs::remove_file(observed).unwrap();
    };
    check(&mut runtime, a, "first");
    check(&mut runtime, b, "second");
    runtime.stop(&s, a).unwrap();
    fs::write(s.path(a).join("home/.codex/account.fixture"), "changed").unwrap();
    check(&mut runtime, a, "changed");
    runtime.stop(&s, b).unwrap();
    check(&mut runtime, b, "second");
    runtime.stop_all(&s).unwrap();
}
// Keep exercising guardian and crash recovery even without a linked token.
fn prepare_lifecycle() -> (TempDir, Store, Draft) {
    let (tmp, store, mut draft) = prepare();
    if !common::codex_fixture_available() {
        draft.app = App::Claude;
    }
    (tmp, store, draft)
}
#[test]
fn isolated_trees_and_guardian() {
    let (_tmp, mut s, d) = prepare_lifecycle();
    let a = s.save(d.clone()).unwrap();
    let b = s.save(d).unwrap();
    for id in [a, b] {
        fs::write(s.path(id).join("home/fixture.enabled"), "").unwrap();
    }
    let mut r = Runtime::default();
    let a1 = r.start(&s, a, &host()).unwrap();
    let b1 = r.start(&s, b, &host()).unwrap();
    for id in [a, b] {
        wait(&s.path(id).join("home/node-2"))
    }
    assert_ne!(a1.root.pid, b1.root.pid);
    assert!(r.start(&s, a, &host()).is_err());
    let base = s.root.clone();
    drop(r);
    drop(s);
    let mut s = Store::open(base).unwrap();
    let mut r = Runtime::default();
    assert_eq!(r.status(&s, a).unwrap().unwrap().root.pid, a1.root.pid);
    assert_eq!(r.status(&s, b).unwrap().unwrap().run, b1.run);
    r.stop(&s, a).unwrap();
    assert!(r.status(&s, a).unwrap().is_none());
    assert_eq!(r.status(&s, b).unwrap().unwrap().root.pid, b1.root.pid);
    r.delete(&mut s, b, 1, false).unwrap();
    assert!(s.path(b).join("home/node-1").exists());
    r.delete(&mut s, a, 1, true).unwrap();
    assert!(!s.path(a).exists());
    assert!(s.catalog.profiles.is_empty());
}
#[test]
fn crashed_owner() {
    let Ok(root) = std::env::var("OPENSWITCH_FIXTURE_OWNER") else {
        return;
    };
    let s = Store::open(PathBuf::from(root)).unwrap();
    let mut rt = Runtime::default();
    let r = rt.start(&s, s.catalog.profiles[0].id, &host()).unwrap();
    fs::write(s.root.join("ready"), r.root.pid.to_string()).unwrap();
    sleep(Duration::from_secs(45));
}
#[test]
fn force_gui_loss() {
    let (_tmp, mut s, d) = prepare_lifecycle();
    let a = s.save(d).unwrap();
    fs::write(s.path(a).join("home/fixture.enabled"), "").unwrap();
    let root = s.root.clone();
    drop(s);
    let mut owner = Command::new(std::env::current_exe().unwrap())
        .env("OPENSWITCH_FIXTURE_OWNER", &root)
        .args(["--exact", "crashed_owner"])
        .spawn()
        .unwrap();
    wait(&root.join("ready"));
    owner.kill().unwrap();
    owner.wait().unwrap();
    let s = Store::open(root.clone()).unwrap();
    let mut r = Runtime::default();
    assert_eq!(
        r.status(&s, a).unwrap().unwrap().root.pid.to_string(),
        fs::read_to_string(root.join("ready")).unwrap()
    );
    r.stop_all(&s).unwrap();
    assert!(r.status(&s, a).unwrap().is_none());
}
#[test]
fn unverified_runtime_retains_data() {
    let (_tmp, mut s, d) = prepare();
    let a = s.save(d).unwrap();
    let mut r = Runtime::default();
    fs::create_dir_all(s.root.join("runtime")).unwrap();
    fs::write(s.root.join("runtime").join(format!("{a}.run")), "corrupt").unwrap();
    assert!(r.start(&s, a, &host()).is_err());
    assert!(r.delete(&mut s, a, 1, true).is_err());
    assert!(s.path(a).is_dir());
    assert!(s.catalog.profiles.is_empty())
}
