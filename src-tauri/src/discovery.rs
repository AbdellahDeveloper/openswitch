use crate::store::{read_limited, App};
use serde::Serialize;
use std::{
    fs,
    path::{Path, PathBuf},
    ptr::{null, null_mut},
};
use windows_sys::Win32::{System::Registry::*, UI::Controls::Dialogs::*};
fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain([0]).collect()
}
fn value(h: HKEY, k: &str, n: &str) -> Option<String> {
    let mut buf = vec![0u16; 32768];
    let mut len = (buf.len() * 2) as u32;
    let code = unsafe {
        RegGetValueW(
            h,
            wide(k).as_ptr(),
            wide(n).as_ptr(),
            RRF_RT_REG_SZ | RRF_RT_REG_EXPAND_SZ,
            null_mut(),
            buf.as_mut_ptr().cast(),
            &mut len,
        )
    };
    if code != 0 || len < 2 {
        return None;
    }
    Some(
        String::from_utf16_lossy(&buf[..len as usize / 2 - 1])
            .trim()
            .to_owned(),
    )
}
fn subkeys(root: HKEY, key: &str, mut visit: impl FnMut(HKEY, &str)) {
    let mut h = null_mut();
    unsafe {
        if RegOpenKeyExW(root, wide(key).as_ptr(), 0, KEY_READ, &mut h) != 0 {
            return;
        }
        let mut buf = [0u16; 512];
        for i in 0..10000 {
            let mut n = buf.len() as u32;
            if RegEnumKeyExW(
                h,
                i,
                buf.as_mut_ptr(),
                &mut n,
                null(),
                null_mut(),
                null_mut(),
                null_mut(),
            ) != 0
            {
                break;
            }
            visit(h, &String::from_utf16_lossy(&buf[..n as usize]));
        }
        RegCloseKey(h);
    }
}

// Electron installers can use a package ID for the folder and a product
// name for the executable. Never treat an updater or uninstaller as the app.
const DESKTOP_APPS: &[(App, &[&str], &[&str])] = &[
    (
        App::ZCode,
        &["ZCode", "@zcodedesktop", "ZCode Desktop"],
        &["ZCode.exe"],
    ),
    (
        App::KimiCode,
        &["Kimi Code", "KimiCode", "kimi-code"],
        &["Kimi Code.exe", "KimiCode.exe", "kimi-code.exe"],
    ),
    (
        App::Antigravity,
        &["Antigravity", "Google Antigravity", "Antigravity IDE"],
        &["Antigravity.exe", "Antigravity IDE.exe"],
    ),
];

fn registered_app(
    display: &str,
    get: impl Fn(&str) -> Option<String>,
    add: &mut impl FnMut(App, PathBuf),
) {
    for &(app, names, executables) in DESKTOP_APPS {
        if !names.iter().any(|name| {
            display
                .get(..name.len())
                .is_some_and(|s| s.eq_ignore_ascii_case(name))
                && (display.len() == name.len() || display[name.len()..].starts_with(' '))
        }) {
            continue;
        }
        if let Some(icon) = get("DisplayIcon") {
            // DisplayIcon often contains a quoted file name and an icon index.
            let path = icon
                .rsplit_once(',')
                .filter(|(_, index)| index.trim().parse::<i32>().is_ok())
                .map_or(icon.as_str(), |(path, _)| path);
            let path = Path::new(path.trim().trim_matches('"'));
            if path
                .file_name()
                .is_some_and(|n| executables.iter().any(|exe| n.eq_ignore_ascii_case(exe)))
            {
                add(app, path.into());
            }
        }
        if let Some(location) = get("InstallLocation") {
            for exe in executables {
                add(app, Path::new(location.trim_matches('"')).join(exe));
            }
        }
    }
}

fn desktop_candidates(root: &Path, add: &mut impl FnMut(App, PathBuf)) {
    for &(app, folders, executables) in DESKTOP_APPS {
        for dir in folders {
            for exe in executables {
                add(app, root.join(dir).join(exe));
            }
        }
    }
}
fn package_gui(base: &Path) -> Option<PathBuf> {
    use quick_xml::{events::Event, Reader};
    let bytes = read_limited(&base.join("AppxManifest.xml"), 2097152).ok()?;
    let mut xml = Reader::from_reader(bytes.as_slice());
    loop {
        match xml.read_event().ok()? {
            Event::Start(tag) | Event::Empty(tag)
                if tag.local_name().as_ref() == b"Application" =>
            {
                let attr = tag.try_get_attribute("Executable").ok()??;
                let rel = attr.unescape_value().ok()?;
                let path = Path::new(rel.as_ref());
                if path
                    .components()
                    .all(|c| matches!(c, std::path::Component::Normal(_)))
                    && path.extension()?.eq_ignore_ascii_case("exe")
                {
                    return Some(base.join(path));
                }
                return None;
            }
            Event::Eof | Event::DocType(_) => return None,
            _ => (),
        }
    }
}
#[derive(Serialize, Clone, Debug)]
pub struct Installation {
    pub app: App,
    pub path: PathBuf,
}
pub fn discover() -> Vec<Installation> {
    let mut files = Vec::new();
    let mut seen = std::collections::HashSet::new();
    let mut add = |app, path: PathBuf| {
        if path.is_absolute()
            && !path.to_string_lossy().starts_with(r"\\")
            && path.is_file()
            && crate::recipe::check_kind(app, &path).is_ok()
            && seen.insert(path.to_string_lossy().to_lowercase())
        {
            files.push(Installation { app, path })
        }
    };
    for root in ["ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"]
        .iter()
        .filter_map(std::env::var_os)
        .map(PathBuf::from)
    {
        add(
            App::Chrome,
            root.join(r"Google\Chrome\Application\chrome.exe"),
        );
        for parent in [root.clone(), root.join("Programs")] {
            add(App::Codex, parent.join(r"Codex\Codex.exe"));
            desktop_candidates(&parent, &mut add);
        }
    }
    if let Some(local) = std::env::var_os("LOCALAPPDATA") {
        let dir = PathBuf::from(local).join("AnthropicClaude");
        let latest = fs::read_dir(&dir)
            .into_iter()
            .flatten()
            .flatten()
            .filter_map(|e| {
                let v = e
                    .file_name()
                    .to_str()?
                    .strip_prefix("app-")?
                    .split('.')
                    .map(str::parse::<u32>)
                    .collect::<std::result::Result<Vec<_>, _>>()
                    .ok()?;
                let path = e.path().join("claude.exe");
                path.is_file().then_some((v, path))
            })
            .max();
        add(
            App::Claude,
            latest
                .map(|v| v.1)
                .unwrap_or_else(|| dir.join("claude.exe")),
        );
    }
    for h in [HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE] {
        let paths = [
            (App::Chrome, "chrome.exe"),
            (App::Claude, "Claude.exe"),
            (App::Codex, "Codex.exe"),
        ];
        for (kind, name) in paths.into_iter().chain(
            DESKTOP_APPS
                .iter()
                .flat_map(|&(app, _, names)| names.iter().map(move |&name| (app, name))),
        ) {
            if let Some(p) = value(
                h,
                &format!(r"Software\Microsoft\Windows\CurrentVersion\App Paths\{name}"),
                "",
            ) {
                add(kind, p.trim_matches('"').into())
            }
        }
        for prefix in [r"Software", r"Software\WOW6432Node"] {
            subkeys(
                h,
                &format!(r"{prefix}\Microsoft\Windows\CurrentVersion\Uninstall"),
                |key, entry| {
                    if let Some(display) = value(key, entry, "DisplayName") {
                        registered_app(&display, |name| value(key, entry, name), &mut add);
                    }
                },
            );
        }
    }
    let key = r"Software\Classes\Local Settings\Software\Microsoft\Windows\CurrentVersion\AppModel\Repository\Packages";
    subkeys(HKEY_CURRENT_USER, key, |h, package| {
        let app = if package.starts_with("OpenAI.Codex_") {
            App::Codex
        } else if package.starts_with("Claude_") || package.starts_with("Anthropic.Claude_") {
            App::Claude
        } else {
            return;
        };
        if let Some(p) = value(h, package, "PackageRootFolder")
            .and_then(|root| package_gui(Path::new(root.trim_matches('"'))))
        {
            add(app, p)
        }
    });
    files.sort_by_key(|x| x.app);
    files
}
pub fn picker() -> Option<String> {
    let mut buf = vec![0u16; 32768];
    let filter = wide("Windows applications\0*.exe\0");
    let mut o = OPENFILENAMEW {
        lStructSize: std::mem::size_of::<OPENFILENAMEW>() as u32,
        lpstrFilter: filter.as_ptr(),
        lpstrFile: buf.as_mut_ptr(),
        nMaxFile: 32768,
        Flags: OFN_NOCHANGEDIR | OFN_FILEMUSTEXIST | OFN_PATHMUSTEXIST | OFN_EXPLORER,
        ..Default::default()
    };
    if unsafe { GetOpenFileNameW(&mut o) } == 0 {
        return None;
    }
    Some(String::from_utf16_lossy(
        &buf[..buf.iter().position(|c| *c == 0)?],
    ))
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn desktop_layouts_and_custom_installs() {
        let t = tempfile::tempdir().unwrap();
        let root = t.path();
        let mut candidates = Vec::new();
        desktop_candidates(root, &mut |app, path| candidates.push((app, path)));
        for (kind, relative) in [
            (App::KimiCode, r"Kimi Code\Kimi Code.exe"),
            (App::KimiCode, r"kimi-code\KimiCode.exe"),
            (App::ZCode, r"@zcodedesktop\ZCode.exe"),
            (App::ZCode, r"ZCode\ZCode.exe"),
            (App::Antigravity, r"Antigravity\Antigravity.exe"),
            (App::Antigravity, r"Antigravity IDE\Antigravity IDE.exe"),
        ] {
            assert!(candidates.contains(&(kind, root.join(relative))));
        }
        for (display, app, exe) in [
            ("Kimi Code 1.7.2", App::KimiCode, "Kimi Code.exe"),
            ("ZCode", App::ZCode, "ZCode.exe"),
            (
                "Antigravity IDE (User)",
                App::Antigravity,
                "Antigravity IDE.exe",
            ),
        ] {
            let path = root.join("Custom, Apps").join(exe);
            for key in ["DisplayIcon", "InstallLocation"] {
                let mut found = Vec::new();
                registered_app(
                    display,
                    |name| {
                        (name == key).then(|| {
                            if key == "DisplayIcon" {
                                format!(r#""{}",0"#, path.display())
                            } else {
                                path.parent().unwrap().display().to_string()
                            }
                        })
                    },
                    &mut |app, path| found.push((app, path)),
                );
                assert!(found.contains(&(app, path.clone())));
            }
        }
        for display in ["ZCode", "Kimi Code", "Antigravity"] {
            registered_app(
                display,
                |key| (key == "DisplayIcon").then(|| r"C:\App\Uninstall.exe,0".into()),
                &mut |_, _| panic!("unexpected uninstaller"),
            );
        }
    }
    #[test]
    fn local_discovery_returns_unique_files() {
        let mut paths = std::collections::HashSet::new();
        for item in discover() {
            eprintln!("{:?}", item.app);
            assert!(item.path.is_absolute() && item.path.is_file());
            assert!(paths.insert(item.path.to_string_lossy().to_lowercase()));
        }
    }
    #[test]
    fn manifest_selection() {
        let t = tempfile::tempdir().unwrap();
        for (v, ok) in [
            (r"app\ChatGPT.exe", true),
            (r"..\other.exe", false),
            (r"D:\outside.exe", false),
            ("notepad.txt", false),
        ] {
            fs::write(t.path().join("AppxManifest.xml"),format!(r#"<Package><Applications><Application Executable="{v}" /></Applications></Package>"#)).unwrap();
            assert_eq!(package_gui(t.path()).is_some(), ok);
        }
    }
}
