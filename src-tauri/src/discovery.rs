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
            .trim_matches('"')
            .to_owned(),
    )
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
        for (app, dir) in [
            (App::ZCode, "ZCode"),
            (App::KimiCode, "Kimi Code"),
            (App::Antigravity, "Antigravity"),
            (App::Codex, "Codex"),
        ] {
            for parent in [root.clone(), root.join("Programs")] {
                add(app, parent.join(dir).join(format!("{dir}.exe")))
            }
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
    for (kind, name) in [
        (App::Chrome, "chrome"),
        (App::Claude, "Claude"),
        (App::Codex, "Codex"),
        (App::KimiCode, "Kimi Code"),
        (App::ZCode, "ZCode"),
        (App::Antigravity, "Antigravity"),
    ] {
        for h in [HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE] {
            if let Some(p) = value(
                h,
                &format!(r"Software\Microsoft\Windows\CurrentVersion\App Paths\{name}.exe"),
                "",
            ) {
                add(kind, p.into())
            }
        }
    }
    let key = r"Software\Classes\Local Settings\Software\Microsoft\Windows\CurrentVersion\AppModel\Repository\Packages";
    let mut h = null_mut();
    unsafe {
        if RegOpenKeyExW(HKEY_CURRENT_USER, wide(key).as_ptr(), 0, KEY_READ, &mut h) == 0 {
            for i in 0..10000 {
                let mut buf = [0u16; 512];
                let mut n = 512u32;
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
                let package = String::from_utf16_lossy(&buf[..n as usize]);
                let app = if package.starts_with("OpenAI.Codex_") {
                    App::Codex
                } else if package.starts_with("Claude_") || package.starts_with("Anthropic.Claude_")
                {
                    App::Claude
                } else {
                    continue;
                };
                if let Some(p) = value(h, &package, "PackageRootFolder")
                    .and_then(|root| package_gui(Path::new(&root)))
                {
                    add(app, p)
                }
            }
            RegCloseKey(h);
        }
    }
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
