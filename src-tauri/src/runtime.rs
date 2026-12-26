//! One private named Windows job per run. The guardian keeps a second handle
//! alive across GUI exits. A DPAPI receipt describes ownership, never a command.
use crate::{
    recipe::{codex_package_name, plan, Plan},
    store::*,
    Result,
};
use serde::{Deserialize, Serialize};
use std::{
    collections::HashMap,
    fs,
    io::{Read, Write},
    mem::size_of,
    os::windows::{
        io::{AsRawHandle, FromRawHandle, OwnedHandle},
        process::CommandExt,
    },
    path::{Path, PathBuf},
    process::{Command, Stdio},
    ptr::{null, null_mut},
    thread::sleep,
    time::{Duration, Instant},
};
use uuid::Uuid;
use windows_sys::Win32::{
    Foundation::*,
    Security::{
        GetTokenInformation, TokenElevation, TokenLinkedToken, TOKEN_ELEVATION, TOKEN_LINKED_TOKEN,
        TOKEN_QUERY,
    },
    Storage::Packaging::Appx::GetPackageFullName,
    System::{JobObjects::*, Threading::*},
};
fn os() -> String {
    std::io::Error::last_os_error().to_string()
}
fn wide(text: &str) -> Vec<u16> {
    text.encode_utf16().chain([0]).collect()
}
fn owned(raw: HANDLE) -> Result<OwnedHandle> {
    if raw.is_null() || raw == INVALID_HANDLE_VALUE {
        Err(os())
    } else {
        Ok(unsafe { OwnedHandle::from_raw_handle(raw) })
    }
}
// When started elevated, ChatGPT relaunches via the Windows shell. The new
// process retains --user-data-dir but loses CODEX_HOME and can escape our job.
// Start with this user's standard token and the original environment instead.
fn codex_launch_token() -> Result<Option<OwnedHandle>> {
    let mut raw = null_mut();
    let mut len = 0;
    let mut elevation = TOKEN_ELEVATION::default();
    let mut linked = TOKEN_LINKED_TOKEN::default();
    unsafe {
        if OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut raw) == 0 {
            return Err(os());
        }
        let current = owned(raw)?;
        if GetTokenInformation(
            current.as_raw_handle(),
            TokenElevation,
            (&mut elevation as *mut TOKEN_ELEVATION).cast(),
            size_of::<TOKEN_ELEVATION>() as u32,
            &mut len,
        ) == 0
        {
            return Err(os());
        }
        if elevation.TokenIsElevated == 0 {
            return Ok(None);
        }
        if GetTokenInformation(
            current.as_raw_handle(),
            TokenLinkedToken,
            (&mut linked as *mut TOKEN_LINKED_TOKEN).cast(),
            size_of::<TOKEN_LINKED_TOKEN>() as u32,
            &mut len,
        ) == 0
        {
            return Err(os());
        }
    }
    owned(linked.LinkedToken).map(Some)
}

// Starting the Store executable directly loses the package identity required
// by Skydive. Use the package-specific alias, never an alias found on PATH.
struct CodexPackage<'a> {
    name: &'a str,
    alias: PathBuf,
}
impl<'a> CodexPackage<'a> {
    fn resolve(exe: &'a Path) -> Result<Option<Self>> {
        let Some(name) = codex_package_name(exe) else {
            return Ok(None);
        };
        // Resolve against the Windows user's LocalAppData, before applying
        // the child's private LOCALAPPDATA.
        let alias = std::env::var_os("LOCALAPPDATA")
            .map(PathBuf::from)
            .filter(|p| p.is_absolute())
            .ok_or("Missing local application data directory")?
            .join(r"Microsoft\WindowsApps\OpenAI.Codex_2p2nqsd0c76g0\chatgpt-desktop.exe");
        if fs::symlink_metadata(&alias).is_err() {
            return Err("Codex launch alias unavailable. Check the chatgpt-desktop.exe app execution alias in Windows Settings.".into());
        }
        Ok(Some(Self { name, alias }))
    }
    // A Store update can retarget the alias between approval and launch.
    // Check the suspended process against the exact image we locked and hashed.
    fn verify(&self, process: HANDLE, expected: &str) -> Result<()> {
        let mut buf = vec![0u16; 32768];
        let mut len = buf.len() as u32;
        let code = unsafe { GetPackageFullName(process, &mut len, buf.as_mut_ptr()) };
        if code != ERROR_SUCCESS {
            return Err(format!(
                "Cannot verify Codex package identity (Windows error {code})"
            ));
        }
        let package = String::from_utf16_lossy(&buf[..len as usize - 1]);
        len = buf.len() as u32;
        if unsafe { QueryFullProcessImageNameW(process, 0, buf.as_mut_ptr(), &mut len) } == 0 {
            return Err(os());
        }
        let image = String::from_utf16_lossy(&buf[..len as usize]);
        if !package.eq_ignore_ascii_case(self.name)
            || !image.eq_ignore_ascii_case(&expected.replace('/', "\\"))
        {
            return Err(
                "Codex package changed. Review the installed executable before launching.".into(),
            );
        }
        Ok(())
    }
}
fn quote(s: &str) -> String {
    let mut r = String::from("\"");
    let mut n = 0;
    for ch in s.chars() {
        if ch == '\\' {
            n += 1;
            continue;
        }
        r.push_str(&"\\".repeat(if ch == '"' { 2 * n + 1 } else { n }));
        n = 0;
        r.push(ch);
    }
    r.push_str(&"\\".repeat(2 * n));
    r.push('"');
    r
}
fn stamp(h: HANDLE) -> Result<u64> {
    let (mut a, mut b, mut c, mut d) = (
        FILETIME::default(),
        FILETIME::default(),
        FILETIME::default(),
        FILETIME::default(),
    );
    if unsafe { GetProcessTimes(h, &mut a, &mut b, &mut c, &mut d) } == 0 {
        return Err(os());
    }
    Ok((a.dwHighDateTime as u64) << 32 | a.dwLowDateTime as u64)
}
fn process(pid: u32) -> Result<OwnedHandle> {
    owned(unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid) })
}
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Identity {
    pub pid: u32,
    pub created: u64,
}
impl Identity {
    fn from(pid: u32) -> Result<Self> {
        Ok(Self {
            pid,
            created: stamp(process(pid)?.as_raw_handle())?,
        })
    }
    fn verify(&self) -> Result<OwnedHandle> {
        let p = process(self.pid)?;
        let mut exit = 0;
        if stamp(p.as_raw_handle())? != self.created
            || unsafe { GetExitCodeProcess(p.as_raw_handle(), &mut exit) } == 0
            || exit != STILL_ACTIVE as u32
        {
            return Err("Process identity changed".into());
        }
        Ok(p)
    }
}
pub struct Job(OwnedHandle);
impl Job {
    pub(crate) fn handle(&self) -> HANDLE {
        self.0.as_raw_handle()
    }
    fn name(run: Uuid, role: &str) -> Vec<u16> {
        wide(&format!("Local\\OpenSwitch-{}-{role}", run.simple()))
    }
    pub fn open(run: Uuid, role: &str) -> Result<Option<Self>> {
        // JOB_OBJECT_QUERY and JOB_OBJECT_TERMINATE
        let raw = unsafe { OpenJobObjectW(4 | 8, 0, Self::name(run, role).as_ptr()) };
        if raw.is_null() && unsafe { GetLastError() } == ERROR_FILE_NOT_FOUND {
            return Ok(None);
        }
        let job = Self(owned(raw)?);
        let mut info = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
        unsafe {
            if QueryInformationJobObject(
                job.handle(),
                JobObjectExtendedLimitInformation,
                (&mut info as *mut JOBOBJECT_EXTENDED_LIMIT_INFORMATION).cast(),
                size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
                null_mut(),
            ) == 0
                || info.BasicLimitInformation.LimitFlags != JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
            {
                return Err("Unexpected job policy".into());
            }
        }
        Ok(Some(job))
    }
    pub fn create(run: Uuid, role: &str) -> Result<Self> {
        let name = Self::name(run, role);
        unsafe {
            SetLastError(0);
            let raw = CreateJobObjectW(null(), name.as_ptr());
            let code = GetLastError();
            let job = Self(owned(raw)?);
            if code == ERROR_ALREADY_EXISTS {
                return Err("Duplicate run identifier".into());
            }
            let mut info = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
            info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            if SetInformationJobObject(
                job.handle(),
                JobObjectExtendedLimitInformation,
                (&info as *const JOBOBJECT_EXTENDED_LIMIT_INFORMATION).cast(),
                size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
            ) == 0
            {
                return Err(os());
            }
            Ok(job)
        }
    }
    pub fn contains(&self, pid: u32) -> bool {
        let Ok(p) = process(pid) else { return false };
        let mut yes = 0;
        unsafe { IsProcessInJob(p.as_raw_handle(), self.handle(), &mut yes) != 0 && yes != 0 }
    }
    pub fn active(&self) -> Result<u32> {
        let mut info = JOBOBJECT_BASIC_ACCOUNTING_INFORMATION::default();
        if unsafe {
            QueryInformationJobObject(
                self.handle(),
                JobObjectBasicAccountingInformation,
                (&mut info as *mut JOBOBJECT_BASIC_ACCOUNTING_INFORMATION).cast(),
                size_of::<JOBOBJECT_BASIC_ACCOUNTING_INFORMATION>() as u32,
                null_mut(),
            )
        } == 0
        {
            return Err(os());
        }
        Ok(info.ActiveProcesses)
    }
    pub fn stop(&self) -> Result<()> {
        if self.active()? != 0 && unsafe { TerminateJobObject(self.handle(), 0) } == 0 {
            return Err(os());
        }
        let deadline = Instant::now() + Duration::from_secs(5);
        while self.active()? != 0 {
            if Instant::now() > deadline {
                return Err("Termination is unconfirmed".into());
            }
            sleep(Duration::from_millis(25))
        }
        Ok(())
    }
    pub fn start(&self, p: &Plan) -> Result<Identity> {
        self.spawn(p, None, None).map(|(id, _)| id)
    }
    pub fn run_chrome_helper(&self, p: &Plan) -> Result<()> {
        let (_, process) = self.spawn(p, None, None)?;
        let mut code = u32::MAX;
        let ok = unsafe {
            WaitForSingleObject(process.as_raw_handle(), 2000) == WAIT_OBJECT_0
                && GetExitCodeProcess(process.as_raw_handle(), &mut code) != 0
                // Chromium returns NORMAL_EXIT_PROCESS_NOTIFIED (21) on a successful tab handoff.
                && matches!(code,0|21)
        };
        self.stop()?;
        if ok {
            Ok(())
        } else {
            Err(if code == u32::MAX {
                "Chrome handoff timed out".into()
            } else {
                format!("Chrome handoff failed (code {code})")
            })
        }
    }
    fn spawn(
        &self,
        p: &Plan,
        token: Option<&OwnedHandle>,
        package: Option<&CodexPackage<'_>>,
    ) -> Result<(Identity, OwnedHandle)> {
        let exe = p.exe.to_str().ok_or("Invalid executable path")?;
        let line = std::iter::once(exe)
            .chain(p.args.iter().map(String::as_str))
            .map(quote)
            .collect::<Vec<_>>()
            .join(" ");
        if line.contains('\0') || line.encode_utf16().count() >= 32767 {
            return Err("Invalid or oversized command line".into());
        }
        let mut cmd = wide(&line);
        let mut env = Vec::new();
        for (k, v) in &p.env {
            if v.contains('\0') || k.contains(['\0', '=']) {
                return Err("Invalid environment".into());
            }
            env.extend(wide(&format!("{k}={v}")));
        }
        env.push(0);
        // Keep the original executable as argv[0] and change only lpApplicationName.
        let application = match package {
            Some(pkg) => wide(pkg.alias.to_str().ok_or("Invalid Codex alias path")?),
            None => wide(exe),
        };
        let cwd = wide(p.cwd.to_str().ok_or("Invalid working directory")?);
        let si = STARTUPINFOW {
            cb: size_of::<STARTUPINFOW>() as u32,
            ..Default::default()
        };
        let mut pi = PROCESS_INFORMATION::default();
        // No handles inherited. Never resume a target outside its assigned job.
        unsafe {
            let flags = CREATE_SUSPENDED | CREATE_UNICODE_ENVIRONMENT | CREATE_NO_WINDOW;
            let created = if let Some(token) = token {
                CreateProcessWithTokenW(
                    token.as_raw_handle(),
                    0,
                    application.as_ptr(),
                    cmd.as_mut_ptr(),
                    flags,
                    env.as_ptr().cast(),
                    cwd.as_ptr(),
                    &si,
                    &mut pi,
                )
            } else {
                CreateProcessW(
                    application.as_ptr(),
                    cmd.as_mut_ptr(),
                    null(),
                    null(),
                    0,
                    flags,
                    env.as_ptr().cast(),
                    cwd.as_ptr(),
                    &si,
                    &mut pi,
                )
            };
            if created == 0 {
                return Err(os());
            }
            let process = owned(pi.hProcess)?;
            let thread = owned(pi.hThread)?;
            if let Some(pkg) = package {
                if let Err(e) = pkg.verify(process.as_raw_handle(), exe) {
                    TerminateProcess(process.as_raw_handle(), 1);
                    return Err(e);
                }
            }
            if AssignProcessToJobObject(self.handle(), process.as_raw_handle()) == 0
                || ResumeThread(thread.as_raw_handle()) == u32::MAX
            {
                let e = os();
                TerminateProcess(process.as_raw_handle(), 1);
                return Err(e);
            }
            Ok((
                Identity {
                    pid: pi.dwProcessId,
                    created: stamp(process.as_raw_handle())?,
                },
                process,
            ))
        }
    }
}
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Receipt {
    pub profile: Uuid,
    pub revision: u64,
    pub run: Uuid,
    pub root: Identity,
    pub guardian: Identity,
    pub manager: u32,
    pub sidecar: Option<(u32, u16)>,
}
impl Receipt {
    fn path(&self, base: &Path) -> PathBuf {
        base.join("runtime").join(format!("{}.run", self.profile))
    }
    fn load(base: &Path, id: Uuid) -> Result<Option<Self>> {
        let path = base.join("runtime").join(format!("{id}.run"));
        if !path.try_exists().map_err(err)? {
            return Ok(None);
        }
        let r: Self = serde_json::from_slice(&protect(
            &read_limited(&path, 32768)?,
            &format!("run/{id}"),
            true,
        )?)
        .map_err(err)?;
        if r.profile != id || r.run.is_nil() {
            return Err("Invalid receipt".into());
        }
        Ok(Some(r))
    }
    fn write(&self, base: &Path) -> Result<()> {
        ensure(&base.join("runtime"))?;
        atomic(
            &self.path(base),
            &protect(
                &serde_json::to_vec(self).map_err(err)?,
                &format!("run/{}", self.profile),
                false,
            )?,
        )
    }
}
pub fn guardian() -> Result<()> {
    let mut s = vec![];
    std::io::stdin()
        .take(32768)
        .read_to_end(&mut s)
        .map_err(err)?;
    let r: Receipt = serde_json::from_slice(&s).map_err(err)?;
    if r.guardian.pid != std::process::id() {
        return Err("Guardian mismatch".into());
    }
    r.guardian.verify()?;
    let job = Job::open(r.run, "app")?.ok_or("Run closed")?;
    if job.active()? == 0 {
        return Err("Application closed".into());
    }
    let _sidecar = if let Some((pid, port)) = r.sidecar {
        let side = Job::open(r.run, "xray")?.ok_or("Xray closed")?;
        if !side.contains(pid) || !crate::network::owns(pid, port)? {
            return Err("Listener lost".into());
        }
        Some(side)
    } else {
        None
    };
    println!("READY {}", r.run);
    std::io::stdout().flush().map_err(err)?;
    while job.active()? != 0 {
        sleep(Duration::from_millis(250))
    }
    Ok(())
}
fn hold(r: &mut Receipt, executable: &Path) -> Result<()> {
    let mut g = Command::new(executable)
        .arg("--guardian")
        .creation_flags(CREATE_NO_WINDOW)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(err)?;
    let result = (|| {
        r.guardian = Identity::from(g.id())?;
        g.stdin
            .take()
            .ok_or("No guardian pipe")?
            .write_all(&serde_json::to_vec(r).map_err(err)?)
            .map_err(err)?;
        let mut pipe = g.stdout.take().ok_or("Missing acknowledgment")?;
        let expected = format!("READY {}", r.run);
        let (tx, rx) = std::sync::mpsc::channel();
        std::thread::spawn(move || {
            use std::io::BufRead;
            let mut line = String::new();
            if std::io::BufReader::new((&mut pipe).take(128))
                .read_line(&mut line)
                .is_ok()
            {
                let _ = tx.send(line);
            }
        });
        if rx.recv_timeout(Duration::from_secs(8)).map_err(err)?.trim() != expected {
            return Err("Guardian did not acknowledge run".into());
        }
        Ok(())
    })();
    if result.is_err() {
        let _ = g.kill();
        let _ = g.wait();
    }
    result
}
#[derive(Default)]
pub struct Runtime {
    handles: HashMap<Uuid, Job>,
}
impl Runtime {
    pub fn status(&mut self, s: &Store, id: Uuid) -> Result<Option<Receipt>> {
        let Some(r) = Receipt::load(&s.root, id)? else {
            if self.handles.contains_key(&id) {
                return Err("Missing run receipt".into());
            }
            return Ok(None);
        };
        let job = Job::open(r.run, "app")?;
        if job.as_ref().map(|j| j.active()).transpose()?.unwrap_or(0) == 0 {
            self.handles.remove(&id);
            fs::remove_file(r.path(&s.root)).map_err(err)?;
            return Ok(None);
        }
        if s.catalog.profile(id)?.revision != r.revision {
            return Err("Running profile changed".into());
        }
        let job = job.unwrap();
        if !self.handles.contains_key(&id) {
            r.guardian.verify()?;
            if let Ok(p) = r.root.verify() {
                if !job.contains(r.root.pid) || stamp(p.as_raw_handle())? != r.root.created {
                    return Err("Process membership changed".into());
                }
            }
            self.handles.insert(id, job);
        }
        Ok(Some(r))
    }
    pub fn require_stopped(&mut self, s: &Store, id: Uuid) -> Result<()> {
        if self.status(s, id)?.is_some() {
            return Err("Stop this profile first".into());
        }
        Ok(())
    }
    pub fn start(&mut self, s: &Store, id: Uuid, host: &Path) -> Result<Receipt> {
        self.require_stopped(s, id)?;
        let p = s.catalog.profile(id)?;
        let _lock = approved(&p.executable, &p.hash)?;
        let run = Uuid::new_v4();
        let dir = s.prepare(id)?;
        let side = if let Route::Vless { connection } = p.route {
            let x = crate::network::Sidecar::start(s, connection, run)?;
            crate::network::probe(Some(&x.endpoint()))?;
            if !crate::network::owns(x.pid, x.port)? {
                return Err("Listener lost".into());
            }
            Some(x)
        } else {
            None
        };
        let mut plan = plan(p, dir, side.as_ref().map(|x| x.port))?;
        if p.app != App::Chrome {
            plan.env
                .insert("BROWSER".into(), host.to_string_lossy().into_owned());
            plan.env.insert("OPENSWITCH_BRIDGE".into(), run.to_string());
        }
        if matches!(p.route, Route::Proxy { .. }) || p.app == App::Claude && side.is_some() {
            crate::network::probe(plan.env.get("ALL_PROXY").map(String::as_str))?;
        }
        let _final = approved(&p.executable, &p.hash)?;
        let job = Job::create(run, "app")?;
        let root = if p.app == App::Codex {
            let package = CodexPackage::resolve(&plan.exe)?;
            let token = codex_launch_token().map_err(|e| format!(
                "Could not start an isolated ChatGPT profile. Restart OpenSwitch without administrator privileges. ({e})"
            ))?;
            job.spawn(&plan, token.as_ref(), package.as_ref())?.0
        } else {
            job.start(&plan)?
        };
        sleep(Duration::from_millis(800));
        if job.active()? == 0 {
            return Err("Application exited immediately".into());
        }
        let mut r = Receipt {
            profile: id,
            sidecar: side.as_ref().map(|x| (x.pid, x.port)),
            revision: p.revision,
            run,
            root,
            manager: std::process::id(),
            guardian: Identity { pid: 0, created: 0 },
        };
        hold(&mut r, host)?;
        if let Err(e) = r.write(&s.root) {
            job.stop()?;
            return Err(e);
        }
        self.handles.insert(id, job);
        s.record(id, "started");
        Ok(r)
    }
    pub fn stop(&mut self, s: &Store, id: Uuid) -> Result<()> {
        if let Some(r) = self.status(s, id)? {
            self.handles
                .get(&id)
                .ok_or("Ownership unconfirmed")?
                .stop()?;
            if r.sidecar.is_some() {
                if let Some(side) = Job::open(r.run, "xray")? {
                    side.stop()?;
                    if let Some((pid, port)) = r.sidecar {
                        crate::network::wait_closed(pid, port)?;
                    }
                }
            }
            self.handles.remove(&id);
            fs::remove_file(r.path(&s.root)).map_err(err)?;
            s.record(id, "stopped")
        }
        Ok(())
    }
    pub fn stop_all(&mut self, s: &Store) -> Result<()> {
        let mut errors = Vec::new();
        for p in &s.catalog.profiles {
            if let Err(e) = self.stop(s, p.id) {
                errors.push(e)
            }
        }
        if errors.is_empty() {
            Ok(())
        } else {
            Err(errors.join(", "))
        }
    }
    pub fn delete(&mut self, s: &mut Store, id: Uuid, revision: u64, erase: bool) -> Result<()> {
        if s.catalog.profile(id)?.revision != revision {
            return Err("Stale deletion request".into());
        }
        let p = s.catalog.profile(id)?;
        let bash = if p.app == App::KimiCode {
            p.executable
                .parent()
                .map(|d| d.join("resources/windows-bash/usr"))
        } else {
            None
        };
        let stopped = self.stop(s, id).is_ok();
        if !stopped {
            ensure(&s.root.join("runtime"))?;
            atomic(
                &s.root.join("runtime").join(format!("{id}.removed")),
                b"retained",
            )?
        }
        let mut c = s.catalog.clone();
        c.profiles.retain(|p| p.id != id);
        s.commit(c)?;
        s.record(id, "removed");
        if !stopped {
            return Err("Record removed. Ownership unknown, data retained.".into());
        }
        if erase {
            erase_tree(&s.path(id), bash.as_deref())
                .map_err(|e| format!("Record removed. Data cleanup failed: {e}"))?
        }
        Ok(())
    }
}
// Kimi creates two directory junctions into its own bundled shell.
// Inspect the link itself. Never enumerate or erase its destination.
fn known_bash_link(root: &Path, p: &Path, bash: &Path) -> bool {
    let Some(rel) = p.strip_prefix(root.join("user-data/windows-bash")).ok() else {
        return false;
    };
    let parts = rel
        .iter()
        .map(|x| x.to_str().unwrap_or(""))
        .collect::<Vec<_>>();
    let [version, "usr", leaf @ ("lib" | "share")] = parts.as_slice() else {
        return false;
    };
    if version.len() != 64 || !version.bytes().all(|v| v.is_ascii_hexdigit()) {
        return false;
    }
    points_to(p, &bash.join(leaf))
}
// WinINet creates this legacy alias when ChatGPT initializes a private home.
// Allow only the exact sibling target within the same profile.
fn cache_alias(root: &Path) -> PathBuf {
    root.join("home/AppData/Local/Microsoft/Windows/INetCache/Content.IE5")
}
fn known_cache_link(root: &Path, p: &Path) -> bool {
    p == cache_alias(root) && points_to(p, &p.with_file_name("IE"))
}
fn points_to(p: &Path, expected: &Path) -> bool {
    let Ok(target) = fs::read_link(p) else {
        return false;
    };
    let Some(raw) = target.to_str() else {
        return false;
    };
    let expected = expected.to_string_lossy().replace('/', r"\");
    raw.strip_prefix(r"\\?\")
        .unwrap_or(raw)
        .eq_ignore_ascii_case(&expected)
}
fn erase_tree(path: &Path, bash: Option<&Path>) -> Result<()> {
    fn validate(root: &Path, p: &Path, bash: Option<&Path>) -> Result<()> {
        if let Err(e) = guard(p) {
            if known_cache_link(root, p) || bash.is_some_and(|b| known_bash_link(root, p, b)) {
                return Ok(());
            }
            return Err(e);
        }
        if p.is_dir() {
            for entry in fs::read_dir(p).map_err(err)? {
                validate(root, &entry.map_err(err)?.path(), bash)?
            }
        }
        Ok(())
    }
    // A signalled job can still have pending Windows file teardown.
    let deadline = Instant::now() + Duration::from_secs(30);
    loop {
        validate(path, path, bash)?;
        if !path.try_exists().map_err(err)? {
            return Ok(());
        }
        // Windows denies directory listing on the compatibility junction.
        // Unlink it without enumerating it, after validating the whole tree.
        let alias = cache_alias(path);
        if known_cache_link(path, &alias) {
            fs::remove_dir(alias).map_err(err)?;
        }
        match fs::remove_dir_all(path) {
            Ok(()) => return Ok(()),
            Err(e)
                if matches!(e.raw_os_error(), Some(5 | 32 | 33 | 145))
                    && Instant::now() < deadline =>
            {
                sleep(Duration::from_millis(150))
            }
            Err(e) => return Err(err(e)),
        }
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn codex_alias_only_for_the_store_desktop_entry() {
        let name = "OpenAI.Codex_26.1218.6710.0_x64__2p2nqsd0c76g0";
        let package = Path::new(r"D:\WindowsApps").join(name);
        assert_eq!(
            codex_package_name(&package.join("app/ChatGPT.exe")),
            Some(name)
        );
        for other in [
            package.join("app/resources/codex.exe"),
            package.join("app/Codex.exe"),
            PathBuf::from(r"C:\Programs\ChatGPT.exe"),
            PathBuf::from(r"C:\WindowsApps\OpenAI.Codex_1_x64__other\app\ChatGPT.exe"),
            Path::new(r"C:\Downloads")
                .join(name)
                .join("app/ChatGPT.exe"),
        ] {
            assert_eq!(codex_package_name(&other), None);
        }
    }
    #[test]
    fn codex_alias_without_package_identity_is_rejected_before_resume() {
        let job = Job::create(Uuid::new_v4(), "app").unwrap();
        let exe = std::env::current_exe().unwrap();
        let package = CodexPackage {
            name: "OpenAI.Codex_1_x64__2p2nqsd0c76g0",
            alias: exe.clone(),
        };
        let plan = Plan {
            exe,
            cwd: std::env::current_dir().unwrap(),
            args: vec!["--list".into()],
            env: std::env::vars().collect(),
        };
        let error = job.spawn(&plan, None, Some(&package)).unwrap_err();
        assert!(error.contains("package identity"), "{error}");
        assert_eq!(job.active().unwrap(), 0);
    }
    #[test]
    fn erase_waits_for_transient_sharing_violation() {
        use std::os::windows::fs::OpenOptionsExt;
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("private");
        fs::create_dir(&path).unwrap();
        let file = fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .share_mode(0)
            .open(path.join("busy"))
            .unwrap();
        let releasing = std::thread::spawn(move || {
            sleep(Duration::from_millis(550));
            drop(file)
        });
        erase_tree(&path, None).unwrap();
        releasing.join().unwrap();
        assert!(!path.exists());
    }
    fn junction(link: &Path, target: &Path) {
        let result=Command::new("powershell.exe").args(["-NoProfile","-NonInteractive","-Command","New-Item -ItemType Junction -Path $env:TEST_LINK -Target $env:TEST_DIR -ErrorAction Stop | Out-Null"])
            .env("TEST_LINK",link).env("TEST_DIR",target).creation_flags(CREATE_NO_WINDOW).status().unwrap();
        assert!(result.success());
    }
    #[test]
    fn cache_junction_must_stay_in_the_profile() {
        let tmp = tempfile::tempdir().unwrap();
        let root = tmp.path().join("profile");
        let cache = root.join("home/AppData/Local/Microsoft/Windows/INetCache");
        let link = cache.join("Content.IE5");
        let outside = tmp.path().join("IE");
        fs::create_dir_all(cache.join("IE")).unwrap();
        fs::create_dir(&outside).unwrap();
        junction(&link, &outside);
        assert!(erase_tree(&root, None).is_err());
        fs::remove_dir(&link).unwrap();
        junction(&link, &cache.join("IE"));
        erase_tree(&root, None).unwrap();
        assert!(!root.exists());
        assert!(outside.exists());
    }
    #[test]
    fn shell_junctions_are_never_followed() {
        let temp = tempfile::tempdir().unwrap();
        let root = temp.path().join("profile");
        let bash = temp.path().join("resources/windows-bash/usr");
        let target = bash.join("lib");
        let usr = root
            .join("user-data/windows-bash")
            .join("a".repeat(64))
            .join("usr");
        fs::create_dir_all(&usr).unwrap();
        fs::create_dir_all(&target).unwrap();
        fs::write(target.join("outside"), "safe").unwrap();
        let link = usr.join("lib");
        junction(&link, &target);
        assert!(erase_tree(&root, None).is_err());
        assert!(erase_tree(&root, Some(temp.path())).is_err());
        assert!(link.exists());
        erase_tree(&root, Some(&bash)).unwrap();
        assert!(!root.exists());
        assert!(target.join("outside").is_file());
    }
    #[test]
    fn quoting() {
        assert_eq!(quote("a b"), "\"a b\"");
        assert_eq!(quote("x\\"), "\"x\\\\\"");
        assert_eq!(quote("a\"x"), "\"a\\\"x\"")
    }
    #[test]
    fn no_job_reuse() {
        let id = Uuid::new_v4();
        let j = Job::create(id, "app").unwrap();
        assert!(Job::create(id, "app").is_err());
        assert_eq!(j.active().unwrap(), 0);
        drop(j);
        assert!(Job::open(id, "app").unwrap().is_none())
    }
}
