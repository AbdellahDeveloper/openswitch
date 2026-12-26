//! Real apps require an explicit executable or "discover" and --ignored.
mod common;
use openswitch::{
    discovery::discover,
    runtime::{Job, Runtime},
    store::*,
    Result,
};
use std::{
    fs,
    path::{Path, PathBuf},
    process::Command,
    thread::sleep,
    time::{Duration, Instant},
};
const APPS: [App; 6] = [
    App::Chrome,
    App::Claude,
    App::Codex,
    App::ZCode,
    App::Antigravity,
    App::KimiCode,
];
// Check the live process independently of the launcher's alias selection.
fn check_store_identity(pid: u32, exe: &Path) -> Result<()> {
    use windows_sys::Win32::{
        Foundation::{CloseHandle, ERROR_SUCCESS},
        Storage::Packaging::Appx::GetPackageFullName,
        System::Threading::{OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION},
    };
    let Some(package) = exe.parent().and_then(Path::parent) else {
        return Ok(());
    };
    if !exe.ends_with("app/ChatGPT.exe") || !package.join("AppxManifest.xml").is_file() {
        return Ok(());
    }
    let mut buf = [0u16; 256];
    let mut len = buf.len() as u32;
    let code = unsafe {
        let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if process.is_null() {
            return Err(err(std::io::Error::last_os_error()));
        }
        let code = GetPackageFullName(process, &mut len, buf.as_mut_ptr());
        CloseHandle(process);
        code
    };
    if code != ERROR_SUCCESS {
        return Err(format!("Codex PID {pid} missing package identity ({code})"));
    }
    let actual = String::from_utf16_lossy(&buf[..len as usize - 1]);
    if !package
        .file_name()
        .is_some_and(|name| name.eq_ignore_ascii_case(std::ffi::OsStr::new(&actual)))
    {
        return Err(format!("Unexpected Codex package {actual}"));
    }
    eprintln!("Codex PID {pid} package {actual}");
    Ok(())
}
fn pair(app: App, exe: PathBuf, real: bool) -> Result<()> {
    let tmp = tempfile::tempdir().map_err(err)?;
    let mut s = Store::open(tmp.path().join("profiles"))?;
    let hash = inspect(&exe)?.1;
    let mut rt = Runtime::default();
    let host = Path::new(env!("CARGO_BIN_EXE_openswitch"));
    let check = (|| -> Result<()> {
        let mut started = Vec::new();
        for label in ["blue", "red"] {
            let id = s.save(Draft {
                id: None,
                revision: 0,
                name: label.into(),
                color: "#171717".into(),
                app,
                executable: exe.clone(),
                hash: hash.clone(),
                arguments: if real && app == App::Chrome {
                    vec!["--headless=new".into(), "about:blank".into()]
                } else {
                    vec![]
                },
                environment: None,
                replace_unreadable: false,
                route: Route::System,
            })?;
            let home = s.path(id).join("home");
            if !real {
                fs::write(home.join("fixture.enabled"), "").map_err(err)?;
            }
            let r = rt.start(&s, id, host)?;
            if real && app == App::Codex {
                check_store_identity(r.root.pid, &exe)?;
            }
            // A cold ChatGPT profile also stages the bundled runtime before
            // its account database becomes available.
            let timeout = if real && app == App::Codex { 120 } else { 30 };
            let until = Instant::now() + Duration::from_secs(timeout);
            let profile = s.path(id).join("user-data");
            loop {
                let wrote = if real {
                    // The manager creates an empty session folder itself. Require
                    // a nonempty file written by the app in its private Chromium root.
                    fs::read_dir(&profile).map_err(err)?.flatten().any(|entry| {
                        entry.file_type().is_ok_and(|t| t.is_file())
                            && entry.metadata().is_ok_and(|m| m.len() > 0)
                    })
                } else {
                    home.join("node-2").exists()
                };
                // A shell relaunch can preserve Chromium storage while losing
                // CODEX_HOME. Require writes by both the desktop and app server.
                let account_ready = !real
                    || app != App::Codex
                    || (home.join(".codex/.codex-global-state.json").is_file()
                        && fs::read_dir(home.join(".codex"))
                            .map_err(err)?
                            .flatten()
                            .any(|entry| {
                                entry.path().extension().is_some_and(|ext| ext == "sqlite")
                                    && entry.metadata().is_ok_and(|m| m.is_file() && m.len() > 0)
                            }));
                if wrote && account_ready {
                    break;
                }
                if Instant::now() > until || rt.status(&s, id)?.is_none() {
                    if !account_ready {
                        return Err(format!(
                            "{app:?} {label} did not initialize its private CODEX_HOME"
                        ));
                    }
                    return Err(format!("{app:?} {label} missing isolated profile output"));
                }
                sleep(Duration::from_millis(200));
            }
            started.push((id, r));
        }
        if real {
            sleep(Duration::from_secs(5))
        }
        let [(a, first), (b, second)] = &started[..] else {
            unreachable!()
        };
        if first.root.pid == second.root.pid || s.path(*a) == s.path(*b) {
            return Err("Duplicate identity".into());
        }
        for (id, r) in &started {
            let job = Job::open(r.run, "app")?.ok_or("missing job")?;
            if !job.contains(r.root.pid) || rt.status(&s, *id)?.is_none() {
                return Err(format!("{app:?} exited before verification"));
            }
            eprintln!("{app:?} pid {} tree {}", r.root.pid, job.active()?);
        }
        rt.stop(&s, *a)?;
        sleep(Duration::from_millis(400));
        if rt.status(&s, *a)?.is_some()
            || rt.status(&s, *b)?.map(|r| r.root.pid) != Some(second.root.pid)
        {
            return Err("Stop isolation failed".into());
        }
        rt.stop(&s, *b)?;
        if rt.status(&s, *b)?.is_some() {
            return Err("Still running".into());
        }
        for (id, _) in started {
            let path = s.path(id);
            rt.delete(&mut s, id, 1, true)?;
            if path.exists() {
                return Err("Profile was not erased".into());
            }
        }
        Ok(())
    })();
    rt.stop_all(&s)?;
    drop(s);
    check?;
    tmp.close().map_err(err)
}
#[test]
fn all_recipes_start_distinct_trees() -> Result<()> {
    let root = tempfile::tempdir().map_err(err)?;
    let exe = root.path().join("Antigravity.exe");
    let markers = root.path().join("resources");
    fs::create_dir_all(markers.join("bin")).map_err(err)?;
    for name in ["app.asar", "bin/language_server.exe"] {
        fs::write(markers.join(name), "").map_err(err)?;
    }
    let built = Command::new("rustc")
        .args(["--edition", "2021", "examples/tree.rs", "-o"])
        .arg(&exe)
        .status()
        .map_err(err)?;
    assert!(built.success());
    for app in APPS {
        if app == App::Codex && !common::codex_fixture_available() {
            continue;
        }
        pair(app, exe.clone(), false)?
    }
    Ok(())
}
#[test]
#[ignore = "opens selected real applications in disposable profiles"]
fn live_apps() -> Result<()> {
    let found = discover();
    let mut count = 0;
    let mut errors = vec![];
    for app in APPS {
        let Ok(value) = std::env::var(format!("OPENSWITCH_TEST_{app:?}").to_uppercase()) else {
            continue;
        };
        count += 1;
        let exe = if value == "discover" {
            found.iter().find(|p| p.app == app).map(|p| p.path.clone())
        } else {
            Some(PathBuf::from(value))
        };
        eprintln!("Live {app:?}");
        let res = exe
            .ok_or_else(|| "No installation discovered".to_owned())
            .and_then(|path| pair(app, path, true));
        match res {
            Ok(()) => eprintln!("PASS {app:?}"),
            Err(e) => {
                eprintln!("FAIL {app:?} {e}");
                errors.push(format!("{app:?}: {e}"));
            }
        }
    }
    if count == 0 {
        return Err("Select at least one installation".into());
    }
    if !errors.is_empty() {
        return Err(errors.join(", "));
    }
    Ok(())
}
