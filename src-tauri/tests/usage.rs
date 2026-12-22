use openswitch::{recipe, store::*, usage};
use std::{fs, process::Command};
#[test]
fn helper_protocol_under_windows_job() {
    let t = tempfile::tempdir().unwrap();
    let resources = t.path().join("resources");
    fs::create_dir_all(&resources).unwrap();
    let source = t.path().join("helper.rs");
    let helper = resources.join("codex.exe");
    fs::write(&source,r##"
    fn main(){
      assert_eq!(std::env::args().skip(1).collect::<Vec<_>>(),["app-server"]);
      let home=std::env::var("CODEX_HOME").unwrap(); assert!(home.ends_with(".codex"));
      let mut lines=std::io::stdin().lines();
      assert!(lines.next().unwrap().unwrap().contains("initialize"));
      println!("{}",r#"{"id":1,"result":{}}"#);
      assert!(lines.next().unwrap().unwrap().contains("initialized"));
      assert!(lines.next().unwrap().unwrap().contains("account/rateLimits/read"));
      println!("{}",r#"{"id":2,"result":{"rateLimits":{"primary":{"usedPercent":8,"windowDurationMins":300}}}}"#);
    }
    "##).unwrap();
    assert!(Command::new("rustc")
        .arg(&source)
        .arg("-o")
        .arg(&helper)
        .status()
        .unwrap()
        .success());
    let exe = t.path().join("gui.exe");
    fs::write(&exe, "GUI").unwrap();
    let mut s = Store::open(t.path().join("test")).unwrap();
    let id = s
        .save(Draft {
            id: None,
            revision: 0,
            name: "test".into(),
            color: "#000000".into(),
            app: App::Codex,
            hash: inspect(&exe).unwrap().1,
            executable: exe,
            arguments: vec![],
            environment: None,
            replace_unreadable: false,
            route: Route::System,
        })
        .unwrap();
    let p = s.catalog.profile(id).unwrap();
    let plan = || recipe::plan(p, s.path(id), None).unwrap();
    let hash = inspect(&helper).unwrap().1;
    assert!(usage::query(p, plan(), "wrong", || true).is_err());
    let result = usage::query(p, plan(), &hash, || true).unwrap();
    assert_eq!(result["windows"][0]["used"], 8);
    assert!(usage::query(p, plan(), &hash, || false).is_err());
}
#[test]
#[ignore = "requires a local Codex desktop installation"]
fn signed_out_codex() {
    let exe = openswitch::discovery::discover()
        .into_iter()
        .find(|p| p.app == App::Codex)
        .expect("Codex not installed")
        .path;
    let t = tempfile::tempdir().unwrap();
    let mut s = Store::open(t.path().join("profiles")).unwrap();
    let id = s
        .save(Draft {
            id: None,
            revision: 0,
            name: "signed out".into(),
            color: "#000000".into(),
            app: App::Codex,
            hash: inspect(&exe).unwrap().1,
            executable: exe,
            arguments: vec![],
            environment: None,
            replace_unreadable: false,
            route: Route::System,
        })
        .unwrap();
    let p = s.catalog.profile(id).unwrap();
    let plan = recipe::plan(p, s.path(id), None).unwrap();
    assert_eq!(
        std::path::Path::new(&plan.env["CODEX_HOME"]),
        s.path(id).join("home/.codex")
    );
    let hash = inspect(&usage::helper(p).unwrap()).unwrap().1;
    let result = usage::query(p, plan, &hash, || true);
    assert_eq!(
        result.unwrap_err(),
        "Codex returned no limits. Check sign-in and provider support."
    );
}
