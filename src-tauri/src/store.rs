use crate::{Clock, Result, SystemClock};
use base64::{engine::general_purpose::STANDARD, Engine};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    collections::{BTreeMap, HashSet},
    fs::{self, File, OpenOptions},
    io::{Read, Write},
    os::windows::fs::{MetadataExt, OpenOptionsExt},
    path::{Path, PathBuf},
};
use uuid::Uuid;
use windows_sys::Win32::{
    Foundation::{LocalFree, ERROR_LOCK_VIOLATION, ERROR_SHARING_VIOLATION},
    Security::Cryptography::{
        CryptProtectData, CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    },
    Storage::FileSystem::{FILE_ATTRIBUTE_REPARSE_POINT, FILE_SHARE_READ},
};

pub fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}
pub fn guard(path: &Path) -> Result<()> {
    if !path.is_absolute()
        || path
            .components()
            .any(|c| matches!(c, std::path::Component::ParentDir))
    {
        return Err("Unsafe path".into());
    }
    for p in path.ancestors() {
        match fs::symlink_metadata(p) {
            Ok(m) if m.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0 => {
                return Err("Linked folders are not supported".into())
            }
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => return Err(err(e)),
            _ => (),
        }
    }
    Ok(())
}
pub fn ensure(p: &Path) -> Result<()> {
    guard(p)?;
    fs::create_dir_all(p).map_err(err)?;
    guard(p)
}
pub fn protect(bytes: &[u8], purpose: &str, decode: bool) -> Result<Vec<u8>> {
    use std::ptr::{null, null_mut};
    let blob = |b: &[u8]| CRYPT_INTEGER_BLOB {
        cbData: b.len() as u32,
        pbData: b.as_ptr().cast_mut(),
    };
    if bytes.len() > 4 * 1024 * 1024 {
        return Err("Protected value too large".into());
    }
    let mut out = CRYPT_INTEGER_BLOB::default();
    let entropy = blob(purpose.as_bytes());
    // DPAPI owns the output buffer until LocalFree. No machine-wide flag.
    unsafe {
        let ok = if decode {
            CryptUnprotectData(
                &blob(bytes),
                null_mut(),
                &entropy,
                null(),
                null(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut out,
            )
        } else {
            CryptProtectData(
                &blob(bytes),
                null(),
                &entropy,
                null(),
                null(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut out,
            )
        };
        if ok == 0 || out.pbData.is_null() {
            return Err("Windows could not access protected data".into());
        }
        let data = std::slice::from_raw_parts_mut(out.pbData, out.cbData as usize);
        let copy = data.to_vec();
        data.fill(0);
        LocalFree(out.pbData.cast());
        Ok(copy)
    }
}
pub fn seal(s: &str, purpose: &str) -> Result<String> {
    Ok(STANDARD.encode(protect(s.as_bytes(), purpose, false)?))
}
pub fn unseal(s: &str, purpose: &str) -> Result<String> {
    String::from_utf8(protect(&STANDARD.decode(s).map_err(err)?, purpose, true)?).map_err(err)
}
pub fn atomic(path: &Path, bytes: &[u8]) -> Result<()> {
    guard(path)?;
    let tmp = path.with_extension(format!("{}.tmp", Uuid::new_v4()));
    let mut f = OpenOptions::new()
        .create_new(true)
        .write(true)
        .open(&tmp)
        .map_err(err)?;
    let outcome = (|| {
        f.write_all(bytes).map_err(err)?;
        f.sync_all().map_err(err)?;
        drop(f);
        fs::rename(&tmp, path).map_err(err)
    })();
    if outcome.is_err() {
        let _ = fs::remove_file(tmp);
    }
    outcome
}
pub fn read_limited(path: &Path, limit: u64) -> Result<Vec<u8>> {
    guard(path)?;
    let mut b = vec![];
    File::open(path)
        .map_err(err)?
        .take(limit + 1)
        .read_to_end(&mut b)
        .map_err(err)?;
    if b.len() as u64 > limit {
        return Err("File exceeds size limit".into());
    }
    Ok(b)
}
pub fn inspect(path: &Path) -> Result<(File, String)> {
    if !path.is_absolute()
        || !path
            .extension()
            .is_some_and(|e| e.eq_ignore_ascii_case("exe"))
        || path.to_string_lossy().starts_with(r"\\")
    {
        return Err("Select an absolute local executable".into());
    }
    guard(path)?;
    let mut f = OpenOptions::new()
        .read(true)
        .share_mode(FILE_SHARE_READ)
        .open(path)
        .map_err(err)?;
    let mut hash = Sha256::new();
    std::io::copy(&mut f, &mut hash).map_err(err)?;
    Ok((f, format!("{:X}", hash.finalize())))
}
pub fn approved(path: &Path, expected: &str) -> Result<File> {
    let (f, digest) = inspect(path)?;
    if digest != expected {
        return Err("File changed. Review the new version before launching.".into());
    }
    Ok(f)
}
#[derive(Clone, Copy, Serialize, Deserialize, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum App {
    Codex,
    Claude,
    Chrome,
    ZCode,
    KimiCode,
    Antigravity,
}

#[derive(Clone, Serialize, Deserialize, Debug, PartialEq, Eq, Default)]
#[serde(tag = "kind", deny_unknown_fields)]
pub enum Route {
    #[default]
    System,
    Proxy {
        endpoint: String,
    },
    Vless {
        connection: Uuid,
    },
}
#[derive(Clone, Serialize, Deserialize, Debug, PartialEq)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Profile {
    pub id: Uuid,
    pub revision: u64,
    pub name: String,
    pub color: String,
    pub app: App,
    pub executable: PathBuf,
    pub hash: String,
    pub arguments: Vec<String>,
    pub encrypted_env: Option<String>,
    pub route: Route,
    pub created: u64,
}
#[derive(Deserialize, Clone)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Draft {
    pub id: Option<Uuid>,
    pub revision: u64,
    pub name: String,
    pub color: String,
    pub app: App,
    pub executable: PathBuf,
    pub hash: String,
    pub arguments: Vec<String>,
    pub environment: Option<String>,
    pub replace_unreadable: bool,
    pub route: Route,
}
#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(deny_unknown_fields)]
pub struct Connection {
    pub id: Uuid,
    pub name: String,
    pub secret: String,
}
#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(deny_unknown_fields)]
pub struct Catalog {
    pub schema: u8,
    pub revision: u64,
    pub profiles: Vec<Profile>,
    pub connections: Vec<Connection>,
    pub xray: Option<(PathBuf, String)>,
}

pub fn valid_name(name: &str) -> bool {
    (1..=60).contains(&name.encode_utf16().count())
        && name.trim() == name
        && !name.chars().any(char::is_control)
}
pub fn valid_hash(s: &str) -> bool {
    s.len() == 64 && s.bytes().all(|b| b.is_ascii_hexdigit())
}
pub fn environment(raw: &str, app: App) -> Result<BTreeMap<String, String>> {
    if raw.len() > 262144 || raw.contains('\0') {
        return Err("Invalid or oversized environment".into());
    }
    let mut map = BTreeMap::new();
    for (i, row) in raw.lines().enumerate() {
        let row = row.trim();
        if row.is_empty() || row.starts_with('#') {
            continue;
        }
        let (k, v) = row
            .strip_prefix("export ")
            .unwrap_or(row)
            .split_once('=')
            .ok_or_else(|| format!("Expected KEY=VALUE on line {}", i + 1))?;
        let k = k.trim().to_ascii_uppercase();
        let reserved="PATH PATHEXT COMSPEC SYSTEMROOT WINDIR HOME USERPROFILE APPDATA LOCALAPPDATA TEMP TMP HOMEDRIVE HOMEPATH HTTP_PROXY HTTPS_PROXY ALL_PROXY NO_PROXY BROWSER".split_whitespace().any(|x|k==x)
 || "CODEX_ CLAUDE_ ZCODE_ KIMI_ ELECTRON_ NODE_ XDG_ DOTNET_ COR_ CORECLR_ OPENSWITCH_".split_whitespace().any(|x|k.starts_with(x))
 || (app==App::Antigravity && (k=="DEV_URL"||k=="SSH_TTY"||"AGY_ ANTIGRAVITY_ JETSKI_ CODEIUM_ GEMINI_".split_whitespace().any(|x|k.starts_with(x))));
        if k.is_empty()
            || !k
                .bytes()
                .enumerate()
                .all(|(j, c)| c.is_ascii_alphabetic() || c == b'_' || j != 0 && c.is_ascii_digit())
            || reserved
            || map.contains_key(&k)
        {
            return Err(format!(
                "Invalid, reserved or duplicate key on line {}",
                i + 1
            ));
        }
        let v = v.trim();
        let v = if v.len() > 1
            && ((v.starts_with('"') && v.ends_with('"'))
                || (v.starts_with('\'') && v.ends_with('\'')))
        {
            &v[1..v.len() - 1]
        } else {
            v
        };
        map.insert(k, v.to_owned());
    }
    Ok(map)
}
pub fn validate_args(args: &[String], app: App) -> Result<()> {
    if args.len() > 100 {
        return Err("Up to 100 arguments".into());
    }
    for a in args {
        let norm = a.trim_start_matches(['-', '/']).to_ascii_lowercase();
        let key = norm.split(['=', ' ']).next().unwrap_or("");
        if a.is_empty()||a=="--"||a.trim_start()!=a||a.encode_utf16().count()>8192||a.chars().any(char::is_control)
 ||(a.starts_with(['-','/'])&&("user-data-dir profile-directory proxy no-proxy inspect remote-debugging js-flags load-extension no-sandbox app utility type eval require ignore-certificate disable-web-security disk-cache-dir host-resolver allow-insecure disable-features enable-features disable-blink enable-blink".split_whitespace().any(|x|norm.starts_with(x))
 || matches!(key,"e"|"r")||app==App::KimiCode&&(norm.starts_with("screenshot-diagnostics")||key=="restore-lid-sleep-on-uninstall")
 ||app==App::Antigravity&&matches!(key,"password-store"|"use-mock-keychain"|"wsl-distro"|"extensions-dir"))){return Err("Invalid argument or managed switch".into())}
    }
    Ok(())
}
pub fn proxy(raw: &str) -> Result<String> {
    let u = url::Url::parse(raw).map_err(err)?;
    if !matches!(u.scheme(), "http" | "https" | "socks5")
        || u.host().is_none()
        || u.port_or_known_default().unwrap_or(0) == 0
        || raw.contains(['@', '\\'])
        || raw.chars().any(char::is_whitespace)
        || u.query().is_some()
        || u.fragment().is_some()
        || !matches!(u.path(), "" | "/")
    {
        return Err("Use http, https or socks5 with a host and port, without credentials.".into());
    }
    Ok(u.as_str().trim_end_matches('/').into())
}
impl Profile {
    pub fn env(&self) -> Result<String> {
        self.encrypted_env
            .as_deref()
            .map(|v| unseal(v, &self.id.to_string()))
            .unwrap_or(Ok(String::new()))
    }
}
impl Catalog {
    pub fn profile(&self, id: Uuid) -> Result<&Profile> {
        self.profiles
            .iter()
            .find(|p| p.id == id)
            .ok_or_else(|| "Profile missing".into())
    }
    pub fn validate(&self) -> Result<()> {
        let mut ids = HashSet::new();
        let mut names = HashSet::new();
        if self.schema != 1 || self.profiles.len() > 500 || self.connections.len() > 50 {
            return Err("Unsupported catalog version or capacity exceeded".into());
        }
        for c in &self.connections {
            if !valid_name(&c.name)
                || c.id.is_nil()
                || !ids.insert(c.id)
                || !names.insert(c.name.to_lowercase())
                || c.secret.is_empty()
            {
                return Err("Invalid or duplicate connection".into());
            }
        }
        if self
            .xray
            .as_ref()
            .is_some_and(|(path, h)| !path.is_absolute() || !valid_hash(h))
        {
            return Err("Invalid Xray approval".into());
        }
        for p in &self.profiles {
            if p.id.is_nil()
                || !ids.insert(p.id)
                || p.revision == 0
                || !valid_name(&p.name)
                || !valid_hash(&p.hash)
                || !p.executable.is_absolute()
                || !p
                    .executable
                    .extension()
                    .is_some_and(|e| e.eq_ignore_ascii_case("exe"))
                || p.color.len() != 7
                || !p.color.starts_with('#')
                || !p.color[1..].bytes().all(|b| b.is_ascii_hexdigit())
            {
                return Err("Invalid profile name, color, ID, approval or file".into());
            }
            validate_args(&p.arguments, p.app)?;
            match &p.route {
                Route::Proxy { endpoint } if proxy(endpoint)? != *endpoint => {
                    return Err("Invalid proxy".into())
                }
                Route::Vless { connection }
                    if !self.connections.iter().any(|c| c.id == *connection) =>
                {
                    return Err("Connection still in use or missing".into())
                }
                _ => (),
            }
        }
        Ok(())
    }
}
pub struct Store {
    pub root: PathBuf,
    pub catalog: Catalog,
    _lock: File,
}
impl Store {
    pub fn open(root: PathBuf) -> Result<Self> {
        Self::try_open(root)?.ok_or_else(|| {
            "Another copy of OpenSwitch is using these profiles. Open it from the system tray, or quit it and retry here. Quitting stops its running profiles.".to_owned()
        })
    }
    // Only a conflicting file lock is a second launch. Keep real storage errors visible.
    pub fn try_open(root: PathBuf) -> Result<Option<Self>> {
        ensure(&root)?;
        let lock = root.join(".manager.lock");
        guard(&lock)?;
        let handle = match OpenOptions::new()
            .create(true)
            .truncate(false)
            .write(true)
            .share_mode(0)
            .open(lock)
        {
            Ok(handle) => handle,
            Err(error) => {
                if matches!(
                    error.raw_os_error().map(|code| code as u32),
                    Some(ERROR_SHARING_VIOLATION | ERROR_LOCK_VIOLATION)
                ) {
                    return Ok(None);
                }
                return Err(format!(
                    "Cannot open the profiles folder {}. Check that you have write access. ({error})",
                    root.display()
                ));
            }
        };
        let path = root.join("catalog.json");
        let catalog: Catalog = if path.try_exists().map_err(err)? {
            serde_json::from_slice(&read_limited(&path, 4194304)?).map_err(err)?
        } else {
            Catalog {
                schema: 1,
                revision: 0,
                profiles: vec![],
                connections: vec![],
                xray: None,
            }
        };
        catalog.validate()?;
        Ok(Some(Self {
            root,
            catalog,
            _lock: handle,
        }))
    }
    pub fn path(&self, id: Uuid) -> PathBuf {
        self.root.join("Profiles").join(id.to_string())
    }
    pub fn prepare(&self, id: Uuid) -> Result<PathBuf> {
        let root = self.path(id);
        for rel in [
            "home/.codex",
            "home/.zcode",
            "home/.kimi-code",
            "home/Downloads",
            "home/AppData/Roaming",
            "home/AppData/Local",
            "home/AppData/LocalLow",
            "user-data/session",
            "roaming",
            "local",
            "temp",
            "cache",
        ] {
            ensure(&root.join(rel))?
        }
        Ok(root)
    }
    pub fn commit(&mut self, mut next: Catalog) -> Result<()> {
        if next.revision != self.catalog.revision {
            return Err("Catalog changed. Refresh and try again.".into());
        }
        next.revision = next.revision.checked_add(1).ok_or("Revision exhausted")?;
        next.validate()?;
        let b = serde_json::to_vec_pretty(&next).map_err(err)?;
        if b.len() > 4194304 {
            return Err("Catalog exceeds 4 MiB".into());
        }
        atomic(&self.root.join("catalog.json"), &b)?;
        self.catalog = next;
        Ok(())
    }
    pub fn save(&mut self, mut d: Draft) -> Result<Uuid> {
        let original = d.id.map(|id| self.catalog.profile(id)).transpose()?;
        if original.map_or(0, |p| p.revision) != d.revision
            || original.is_some_and(|p| p.app != d.app)
        {
            return Err("Profile changed. Reopen settings.".into());
        }
        crate::recipe::check_kind(d.app, &d.executable)?;
        let _file = approved(&d.executable, &d.hash)?;
        let id = d.id.unwrap_or_else(Uuid::new_v4);
        let secret = if let Some(ref s) = d.environment {
            if original.is_some_and(|p| p.env().is_err()) && !d.replace_unreadable {
                return Err("Confirm replacement of inaccessible values".into());
            }
            environment(s, d.app)?;
            if s.is_empty() {
                None
            } else {
                Some(seal(s, &id.to_string())?)
            }
        } else if let Some(old) = original {
            old.env()?;
            old.encrypted_env.clone()
        } else {
            None
        };
        if let Route::Proxy { endpoint } = &mut d.route {
            *endpoint = proxy(endpoint)?
        }
        let p = Profile {
            id,
            revision: d.revision.checked_add(1).ok_or("Revision exhausted")?,
            created: original.map_or_else(|| SystemClock.now(), |p| p.created),
            name: d.name.trim().into(),
            color: d.color.to_ascii_uppercase(),
            app: d.app,
            executable: d.executable,
            hash: d.hash,
            route: d.route,
            arguments: d.arguments,
            encrypted_env: secret,
        };
        let mut next = self.catalog.clone();
        next.profiles.retain(|p| p.id != id);
        next.profiles.push(p);
        next.validate()?;
        self.prepare(id)?;
        self.commit(next)?;
        self.record(id, if d.id.is_some() { "updated" } else { "created" });
        Ok(id)
    }
    pub fn record(&self, id: Uuid, action: &str) {
        let path = self.root.join("activity.jsonl");
        if guard(&path).is_err() {
            return;
        }
        if let Ok(mut f) = OpenOptions::new().create(true).append(true).open(path) {
            let _ = writeln!(
                f,
                "{}",
                serde_json::json!({"at":SystemClock.now(),"id":id,"action":action})
            );
        }
    }
}
