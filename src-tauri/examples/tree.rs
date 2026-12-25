use std::{
    fs,
    process::{self, Command},
    thread,
    time::Duration,
};
fn main() {
    let home = std::env::var_os("HOME").expect("test HOME");
    let dir = std::path::Path::new(&home);
    assert!(dir.join("fixture.enabled").is_file());
    let depth = std::env::var("FIXTURE_DEPTH")
        .unwrap_or_else(|_| "0".into())
        .parse::<usize>()
        .unwrap();
    if depth == 2 && dir.join(".codex/account.fixture").exists() {
        // Model the app server resolving its account independently of Chromium.
        let codex = std::path::PathBuf::from(std::env::var_os("CODEX_HOME").unwrap());
        assert_eq!(codex, dir.join(".codex"));
        let account = fs::read(codex.join("account.fixture")).unwrap();
        fs::write(dir.join("observed.fixture"), account).unwrap();
    }
    fs::write(dir.join(format!("node-{depth}")), process::id().to_string()).unwrap();
    let mut child = (depth < 2).then(|| {
        Command::new(std::env::current_exe().unwrap())
            .env("FIXTURE_DEPTH", (depth + 1).to_string())
            .spawn()
            .unwrap()
    });
    for _ in 0..600 {
        if dir.join("finish").exists() {
            break;
        }
        thread::sleep(Duration::from_millis(100))
    }
    if let Some(ref mut c) = child {
        c.wait().unwrap();
    }
}
