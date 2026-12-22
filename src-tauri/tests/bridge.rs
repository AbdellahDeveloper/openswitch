use openswitch::{browser, recipe::Plan, runtime::Job};
use std::{env, fs, thread, time::Duration};
use uuid::Uuid;

#[test]
fn test_client() {
    let Ok(run) = env::var("TEST_BRIDGE_RUN") else {
        return;
    };
    let id = Uuid::parse_str(&run).unwrap();
    thread::sleep(Duration::from_millis(700));
    browser::send(id, "https://example.test/from-child").unwrap();
    fs::write("accepted", "yes").unwrap();
}

#[test]
fn sender_must_belong_to_this_job() {
    let dir = tempfile::tempdir().unwrap();
    let run = Uuid::new_v4();
    let job = Job::create(run, "app").unwrap();
    let mut vars = std::collections::BTreeMap::new();
    vars.insert("SYSTEMROOT".into(), env::var("SystemRoot").unwrap());
    vars.insert("TEST_BRIDGE_RUN".into(), run.to_string());
    let plan = Plan {
        exe: env::current_exe().unwrap(),
        cwd: dir.path().into(),
        args: vec!["--exact".into(), "test_client".into()],
        env: vars,
    };
    job.start(&plan).unwrap();
    let (tx, rx) = std::sync::mpsc::channel();
    let server = thread::spawn(move || {
        browser::serve(run, |link| tx.send(link).map_err(|_| "Closed".into()))
    });
    assert!(browser::send(run, "https://example.test/outside").is_err());
    assert_eq!(
        rx.recv_timeout(Duration::from_secs(10)).unwrap(),
        "https://example.test/from-child"
    );
    server.join().unwrap().unwrap();
    assert!(dir.path().join("accepted").is_file());
}
