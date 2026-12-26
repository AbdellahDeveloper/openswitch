use crate::{
    store::{environment, guard, proxy, validate_args, App, Profile, Route},
    Result,
};
use std::{
    collections::BTreeMap,
    path::{Path, PathBuf},
};
pub struct Plan {
    pub exe: PathBuf,
    pub cwd: PathBuf,
    pub args: Vec<String>,
    pub env: BTreeMap<String, String>,
}
fn antigravity_ide(path: &Path) -> bool {
    path.file_name()
        .is_some_and(|n| n.eq_ignore_ascii_case("Antigravity IDE.exe"))
}
pub fn check_kind(kind: App, path: &Path) -> Result<()> {
    if kind == App::Antigravity {
        let parent = path.parent().ok_or("Application path missing")?;
        if antigravity_ide(path) {
            let app = parent.join("resources/app");
            let product = crate::store::read_limited(&app.join("product.json"), 2097152)
                .ok()
                .and_then(|bytes| serde_json::from_slice::<serde_json::Value>(&bytes).ok());
            if app.join("out/main.js").is_file()
                && product.is_some_and(|p| p["applicationName"] == "antigravity-ide")
            {
                return Ok(());
            }
            return Err("Select the Antigravity desktop installation".into());
        }
        if !path
            .file_name()
            .is_some_and(|n| n.eq_ignore_ascii_case("Antigravity.exe"))
            || !parent.join("resources/app.asar").is_file()
            || !parent.join("resources/bin/language_server.exe").is_file()
        {
            return Err("Select the Antigravity desktop installation".into());
        }
    }
    Ok(())
}
pub(crate) fn codex_package_name(exe: &Path) -> Option<&str> {
    let app = exe.parent()?;
    let package = app.parent()?;
    let name = package.file_name()?.to_str()?;
    let lower = name.to_ascii_lowercase();
    (exe.file_name()?.eq_ignore_ascii_case("ChatGPT.exe")
        && app.file_name()?.eq_ignore_ascii_case("app")
        && package
            .parent()?
            .file_name()?
            .eq_ignore_ascii_case("WindowsApps")
        && lower.starts_with("openai.codex_")
        && lower.ends_with("__2p2nqsd0c76g0"))
    .then_some(name)
}
pub fn plan(p: &Profile, root: PathBuf, managed: Option<u16>) -> Result<Plan> {
    guard(&root)?;
    check_kind(p.app, &p.executable)?;
    validate_args(&p.arguments, p.app)?;
    let mut env = BTreeMap::new();
    for k in "SystemRoot WINDIR COMSPEC PATH PATHEXT USERNAME USERDOMAIN USERPROFILE HOMEDRIVE HOMEPATH ProgramFiles ProgramFiles(x86) ProgramW6432 ProgramData PUBLIC OS PROCESSOR_ARCHITECTURE NUMBER_OF_PROCESSORS SESSIONNAME APPDATA LOCALAPPDATA TEMP TMP".split_whitespace(){
 if let Ok(v)=std::env::var(k){env.insert(k.to_ascii_uppercase(),v);}
 }
    env.extend(environment(&p.env()?, p.app)?);
    let path = |sub: &str| {
        root.join(sub.replace('/', "\\"))
            .to_string_lossy()
            .into_owned()
    };
    let home = path("home");
    let u = path("user-data");
    for (k, d) in [
        ("HOME", "home"),
        ("APPDATA", "roaming"),
        ("LOCALAPPDATA", "local"),
        ("TEMP", "temp"),
        ("TMP", "temp"),
        ("XDG_CONFIG_HOME", "roaming"),
        ("XDG_CACHE_HOME", "cache"),
    ] {
        env.insert(k.into(), path(d));
    }
    // Skydive resolves WindowsApps through the Windows known folders rooted
    // at USERPROFILE. Keep the OS profile for Store Codex while HOME,
    // CODEX_HOME and Electron storage remain private to this profile.
    let store_codex = p.app == App::Codex && codex_package_name(&p.executable).is_some();
    if !matches!(p.app, App::Chrome | App::Claude) && !store_codex {
        if home.as_bytes().get(1) != Some(&b':') {
            return Err("Private home requires a local drive".into());
        }
        env.insert("USERPROFILE".into(), home.clone());
        env.insert("HOMEDRIVE".into(), home[..2].into());
        env.insert("HOMEPATH".into(), home[2..].into());
    }
    let keys: &[(&str, &str)] = match p.app {
        App::Chrome => &[],
        App::Codex => &[
            ("CODEX_HOME", "home/.codex"),
            ("CODEX_ELECTRON_USER_DATA_PATH", "user-data"),
        ],
        App::Claude => &[("CLAUDE_USER_DATA_DIR", "user-data")],
        App::ZCode => {
            env.insert(
                "ZCODE_DESKTOP_USE_ELECTRON_DEFAULT_USER_DATA".into(),
                "0".into(),
            );
            &[
                ("ZCODE_DATA_BASE_DIR", "home"),
                ("ZCODE_DESKTOP_HOME_DIR", "home"),
                ("ZCODE_HOME", "home/.zcode"),
                ("ZCODE_DESKTOP_USER_DATA_DIR", "user-data"),
                ("ZCODE_DESKTOP_SESSION_DATA_DIR", "user-data/session"),
            ]
        }
        App::KimiCode => &[("KIMI_CODE_HOME", "home/.kimi-code")],
        App::Antigravity if antigravity_ide(&p.executable) => {
            guard(&root.join("home/.antigravity-ide"))?;
            &[]
        }
        App::Antigravity => {
            guard(&root.join("home/.gemini"))?;
            guard(&root.join("home/.agy-desktop-host"))?;
            env.insert("SSH_TTY".into(), "/dev/pts/0".into());
            &[("AGY_DESKTOP_HOST_DIR", "home/.agy-desktop-host")]
        }
    };
    for &(k, d) in keys {
        env.insert(k.into(), path(d));
    }
    let mut args = vec![format!("--user-data-dir={u}"), "--no-first-run".into()];
    if p.app == App::Antigravity && antigravity_ide(&p.executable) {
        args.push(format!(
            "--extensions-dir={}",
            path("home/.antigravity-ide/extensions")
        ));
    }
    if p.app == App::Codex {
        // Runtime starts ChatGPT with standard permissions. Keep the initial
        // process so a shell relaunch cannot discard the private account home.
        args.push("--do-not-de-elevate".into());
    }
    let endpoint = match &p.route {
        Route::System => None,
        Route::Proxy { endpoint } => Some(proxy(endpoint)?),
        Route::Vless { .. } => {
            let port = managed
                .filter(|n| *n != 0)
                .ok_or("A verified local listener is required")?;
            let scheme = if p.app == App::Claude {
                "http"
            } else {
                "socks5"
            };
            Some(format!("{scheme}://127.0.0.1:{port}"))
        }
    };
    if let Some(v) = endpoint {
        args.push(format!("--proxy-server={v}"));
        for key in ["HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY"] {
            env.insert(key.into(), v.clone());
        }
        env.insert("NO_PROXY".into(), "localhost,127.0.0.1,::1".into());
    }
    args.extend(p.arguments.clone());
    Ok(Plan {
        exe: p.executable.clone(),
        cwd: root,
        args,
        env,
    })
}
