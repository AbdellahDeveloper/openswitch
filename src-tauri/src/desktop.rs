use openswitch::{
    discovery::{discover, picker},
    runtime::Runtime,
    store::*,
    Result,
};
use serde_json::{json, Value};
use std::{
    path::Path,
    process::Command,
    sync::{Arc, Mutex},
};
use tauri::{Emitter, Manager};
use uuid::Uuid;
#[derive(Default)]
pub struct Desktop {
    store: Option<Store>,
    runs: Runtime,
    bridges: std::collections::HashMap<Uuid, Option<String>>,
}
pub type State = Arc<Mutex<Desktop>>;
impl Desktop {
    fn listen(&mut self, state: &State, id: Uuid, run: Uuid) {
        if self.bridges.contains_key(&run) {
            return;
        }
        self.bridges.insert(run, None);
        let state = Arc::downgrade(state);
        std::thread::spawn(move || {
            let result = openswitch::browser::serve(run, |url| {
                let manager = state.upgrade().ok_or("Manager closed")?;
                let mut d = manager.lock().map_err(|_| "Unavailable")?;
                let Desktop {
                    store,
                    runs,
                    bridges,
                } = &mut *d;
                let result = openswitch::browser::deliver(
                    runs,
                    store.as_ref().ok_or("No store")?,
                    id,
                    run,
                    &url,
                );
                bridges.insert(run, result.clone().err());
                result
            });
            if let Some(m) = state.upgrade() {
                if let Ok(mut d) = m.lock() {
                    if let Err(reason) = result {
                        d.bridges.insert(run, Some(reason));
                    } else {
                        d.bridges.remove(&run);
                    }
                }
            }
        });
    }
    pub fn handle(&mut self, action: &str, input: Value) -> Result<Value> {
        // A second window that never acquired the catalog has no runs to stop.
        if action == "quit" && self.store.is_none() {
            return Ok(Value::Null);
        }
        let root = openswitch::store_root()?;
        if self.store.is_none() {
            self.store = Some(Store::open(root)?)
        }
        let s = self.store.as_mut().unwrap();
        let rt = &mut self.runs;
        let id = || {
            input["id"]
                .as_str()
                .and_then(|v| Uuid::parse_str(v).ok())
                .ok_or_else(|| "Invalid profile ID".to_owned())
        };
        match action {
            "list" => {
                let mut items = vec![];
                for p in &s.catalog.profiles {
                    let receipt = rt.status(s, p.id);
                    let generation = receipt
                        .as_ref()
                        .ok()
                        .and_then(|r| r.as_ref())
                        .map(|r| r.run);
                    let status = match receipt {
                        Ok(Some(r)) if r.manager == std::process::id() => "Running",
                        Ok(Some(_)) => "Restored",
                        Ok(None) => "Stopped",
                        Err(_) => "Unknown",
                    };
                    let mut row = serde_json::to_value(p).map_err(err)?;
                    row.as_object_mut().unwrap().remove("encryptedEnv");
                    row["status"] = json!(status);
                    row["run"] = json!(generation);
                    let pairing = openswitch::browser::pair(&s.catalog.profiles, p);
                    row["browser"] = json!(pairing.as_ref().ok());
                    row["linkError"] = json!(generation
                        .and_then(|run| self.bridges.get(&run).cloned().flatten())
                        .or_else(|| pairing.err()));
                    row["path"] = json!(s.path(p.id));
                    row["missing"] = json!(!p.executable.is_file());
                    items.push(row)
                }
                Ok(json!({"profiles":items,"revision":s.catalog.revision}))
            }
            "connections" => Ok(
                json!({"items":s.catalog.connections.iter().map(|c|json!({"id":c.id,"name":c.name})).collect::<Vec<_>>(),"custom":s.catalog.xray.as_ref().map(|v|v.0.clone())}),
            ),
            "read_connection" => Ok(json!(openswitch::network::link(s, id()?)?)),
            "test_connection" => Ok(json!(openswitch::network::test(
                s,
                &Route::Vless { connection: id()? }
            )?)),
            "test_route" => {
                let id = id()?;
                let route = &s.catalog.profile(id)?.route;
                if let Some(r) = rt.status(s, id)? {
                    if let Some((pid, port)) = r.sidecar {
                        if !openswitch::network::owns(pid, port)? {
                            return Err("Restart required".into());
                        }
                        return Ok(json!(openswitch::network::probe(Some(&format!(
                            "socks5://127.0.0.1:{port}"
                        )))?));
                    }
                }
                Ok(json!(openswitch::network::test(s, route)?))
            }
            "connection" | "remove_connection" | "xray" => {
                for p in &s.catalog.profiles {
                    rt.require_stopped(s, p.id)?
                }
                let mut c = s.catalog.clone();
                if action == "xray" {
                    c.xray = if let Some(path) = input["path"].as_str() {
                        let h = input["hash"].as_str().ok_or("Review the executable")?;
                        approved(Path::new(path), h)?;
                        Some((path.into(), h.into()))
                    } else {
                        None
                    };
                } else if action == "remove_connection" {
                    let key = id()?;
                    c.connections.retain(|x| x.id != key);
                } else {
                    let key = if input["id"].is_null() {
                        Uuid::new_v4()
                    } else {
                        id()?
                    };
                    let name = input["name"]
                        .as_str()
                        .ok_or("Missing name")?
                        .trim()
                        .to_string();
                    let raw = input["link"].as_str().ok_or("Missing link")?;
                    openswitch::network::config(raw, 1234)?;
                    let secret = seal(raw, &format!("link/{key}"))?;
                    c.connections.retain(|x| x.id != key);
                    c.connections.push(Connection {
                        id: key,
                        name,
                        secret,
                    })
                }
                s.commit(c)?;
                Ok(Value::Null)
            }
            "save" => {
                let draft: Draft = serde_json::from_value(input).map_err(err)?;
                if let Some(id) = draft.id {
                    rt.require_stopped(s, id)?
                }
                Ok(json!(s.save(draft)?))
            }
            "environment" => Ok(json!(s.catalog.profile(id()?)?.env()?)),
            "open_link" => {
                let run = serde_json::from_value(input["run"].clone()).map_err(err)?;
                openswitch::browser::deliver(
                    rt,
                    s,
                    id()?,
                    run,
                    input["url"].as_str().ok_or("Missing address")?,
                )?;
                self.bridges.entry(run).and_modify(|x| *x = None);
                Ok(Value::Null)
            }
            "launch" => {
                let id = id()?;

                let host = std::env::current_exe().map_err(err)?;
                rt.start(s, id, &host)?;
                Ok(Value::Null)
            }
            "stop" => {
                rt.stop(s, id()?)?;
                Ok(Value::Null)
            }
            "delete" => {
                rt.delete(
                    s,
                    id()?,
                    input["revision"].as_u64().ok_or("Missing revision")?,
                    input["erase"].as_bool().unwrap_or(false),
                )?;
                Ok(Value::Null)
            }
            "quit" => {
                rt.stop_all(s)?;
                Ok(Value::Null)
            }
            "folder" | "config" => {
                let p = s.catalog.profile(id()?)?;
                let dir = s.path(p.id);
                let (app, path) = if action == "folder" {
                    ("explorer.exe", dir)
                } else {
                    (
                        "notepad.exe",
                        match p.app {
                            App::Codex => dir.join("home/.codex/config.toml"),
                            App::Claude => dir.join("user-data/claude_desktop_config.json"),
                            _ => return Err("No known configuration file".into()),
                        },
                    )
                };
                guard(&path)?;
                if !path.exists() {
                    return Err("File not created yet. Start this profile first.".into());
                }
                let windows = std::path::PathBuf::from(
                    std::env::var_os("SystemRoot").ok_or("Missing system folder")?,
                );
                Command::new(windows.join(app))
                    .arg(path)
                    .spawn()
                    .map_err(err)?;
                Ok(Value::Null)
            }
            "history" => {
                let file = s.root.join("activity.jsonl");
                if !file.exists() {
                    return Ok(json!([]));
                }
                let raw = read_limited(&file, 8 * 1024 * 1024)?;
                let rows: Vec<Value> = raw
                    .split(|b| *b == b'\n')
                    .rev()
                    .filter_map(|line| serde_json::from_slice(line).ok())
                    .take(200)
                    .collect();
                Ok(json!(rows))
            }
            _ => Err("Unsupported operation".into()),
        }
    }
}
fn usage_request(state: &State, input: &Value, review: bool) -> Result<Value> {
    use openswitch::{network, recipe, runtime::Job, usage};
    let id: Uuid = serde_json::from_value(input["id"].clone()).map_err(err)?;
    let run: Uuid = serde_json::from_value(input["run"].clone()).map_err(err)?;
    let (profile, receipt, root) = {
        let mut d = state.lock().map_err(|_| "Busy")?;
        let Desktop { store, runs, .. } = &mut *d;
        let s = store.as_ref().ok_or("Manager closed")?;
        let r = runs
            .status(s, id)?
            .filter(|r| r.run == run)
            .ok_or("Start this profile first")?;
        (s.catalog.profile(id)?.clone(), r, s.path(id))
    };
    if review {
        let path = usage::helper(&profile)?;
        let hash = inspect(&path)?.1;
        return Ok(json!({"path":path,"hash":hash}));
    }
    let hash = input["hash"].as_str().ok_or("Approve usage helper")?;
    let app = Job::open(run, "app")?.ok_or("Stopped")?;
    let valid = || app.active().is_ok_and(|n| n > 0);
    if let Some((pid, port)) = receipt.sidecar {
        if !Job::open(run, "xray")?.is_some_and(|j| j.contains(pid)) || !network::owns(pid, port)? {
            return Err("Restart the route".into());
        }
        network::probe(Some(&format!("socks5://127.0.0.1:{port}")))?;
    }
    let plan = recipe::plan(&profile, root, receipt.sidecar.map(|(_, port)| port))?;
    let result = usage::query(&profile, plan, hash, valid)?;
    if !valid() {
        return Err("Profile stopped".into());
    }
    Ok(result)
}
fn tray_readings(app: &tauri::AppHandle, input: &Value) -> Result<Value> {
    use tauri::menu::MenuBuilder;
    let Some(tray) = app.tray_by_id("workspace") else {
        return Err("Tray unavailable".into());
    };
    let mut menu = MenuBuilder::new(app)
        .text("open", "Open OpenSwitch")
        .text("profiles", "Profiles")
        .separator();
    let mut tip = "OpenSwitch".to_string();
    if let Some(rows) = input["rows"].as_array() {
        for row in rows.iter().take(500) {
            let Some(id) = row["id"].as_str().and_then(|s| Uuid::parse_str(s).ok()) else {
                continue;
            };
            let line = row["label"]
                .as_str()
                .unwrap_or("")
                .chars()
                .filter(|c| !c.is_control())
                .take(128)
                .collect::<String>();
            if tip.encode_utf16().count() + line.encode_utf16().count() < 125 {
                tip.push('\n');
                tip.push_str(&line);
            }
            menu = menu.text(format!("profile-{id}"), line.replace('&', "&&"));
        }
    }
    let menu = menu
        .separator()
        .text("period-five", "Five hours")
        .text("period-week", "Week")
        .text("period-both", "Both periods")
        .text("usage-settings", "Display and alerts…")
        .separator()
        .text("quit", "Quit OpenSwitch…")
        .build()
        .map_err(err)?;
    tray.set_menu(Some(menu)).map_err(err)?;
    tray.set_tooltip(Some(tip)).map_err(err)?;
    Ok(Value::Null)
}
#[tauri::command]
pub async fn api(
    window: tauri::WebviewWindow,
    state: tauri::State<'_, State>,
    action: String,
    input: Value,
) -> Result<Value> {
    if action == "tray_readings" {
        return tray_readings(window.app_handle(), &input);
    }
    if action == "hide" {
        window.hide().map_err(err)?;
        return Ok(Value::Null);
    }
    let state = state.inner().clone();
    let quit = action == "quit";
    let result = tauri::async_runtime::spawn_blocking(move || -> Result<Value> {
        match action.as_str() {
            "discover" => Ok(json!(discover())),
            "open_repository" => {
                // Only the fixed project address may leave this webview.
                open::that("https://github.com/AbdellahDeveloper/openswitch").map_err(err)?;
                Ok(Value::Null)
            }
            "usage_review"|"usage_read"=>usage_request(&state,&input,action=="usage_review"),
 "health"=>{
 let id:Uuid=serde_json::from_value(input["id"].clone()).map_err(err)?;
 let r={
 let mut d=state.try_lock().map_err(|_|"Busy")?;
 let Desktop{store,runs,..}=&mut *d;
 runs.status(store.as_ref().ok_or("Unavailable")?,id)?.ok_or("Stopped")?
 };
 let(pid,port)=r.sidecar.ok_or("Not a managed route")?;
 let side=openswitch::runtime::Job::open(r.run,"xray")?;
 let app=openswitch::runtime::Job::open(r.run,"app")?.ok_or("Stopped")?;
 let live=||side.as_ref().is_some_and(|job|job.contains(pid))&&openswitch::network::owns(pid,port).unwrap_or(false);
 if !live(){return Ok(json!({"run":r.run,"state":"Restart required"}))}
 let observed=openswitch::network::observed(&app,pid,port).ok();
 let ip=openswitch::network::probe(Some(&format!("socks5://127.0.0.1:{port}"))).ok();
 if !live(){return Ok(json!({"run":r.run,"state":"Restart required"}))}
 Ok(json!({"run":r.run,"state":if ip.is_some(){"Available"}else{"Unavailable"},"ip":ip,"observed":observed}))
 },
            "pick" => Ok(json!(picker())),
            "inspect" => {
                let path = Path::new(input["path"].as_str().ok_or("Missing path")?);
                let (_, hash) = inspect(path)?;
                Ok(json!(hash))
            }
            _ => {
                let mut d=state.lock().map_err(|_|"Manager state unavailable")?;
                let result=d.handle(&action,input)?;
                if action=="list"||action=="launch" {
                    let snapshot=if action=="launch"{d.handle("list",Value::Null)?}else{result.clone()};
                    let mut active=std::collections::HashSet::new();
                    for p in snapshot["profiles"].as_array().into_iter().flatten(){
                        if p["app"]=="Chrome"{continue}
                        if let (Ok(id),Ok(run))=(serde_json::from_value::<Uuid>(p["id"].clone()),serde_json::from_value::<Uuid>(p["run"].clone())){
                            active.insert(run);d.listen(&state,id,run);
                        }
                    }
                    d.bridges.retain(|key,_|active.contains(key));
                }
                Ok(result)
            },
        }
    })
    .await
    .map_err(err)??;
    if quit {
        window.app_handle().exit(0)
    }
    Ok(result)
}
pub fn tray(app: &tauri::App) -> tauri::Result<()> {
    use tauri::{
        menu::MenuBuilder,
        tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    };
    let menu = MenuBuilder::new(app)
        .text("open", "Open OpenSwitch")
        .text("profiles", "Profiles")
        .separator()
        .text("quit", "Quit OpenSwitch…")
        .build()?;
    fn show(app: &tauri::AppHandle) {
        if let Some(w) = app.get_webview_window("main") {
            let _ = w.show();
            let _ = w.unminimize();
            let _ = w.set_focus();
        }
    }
    let mut b = TrayIconBuilder::with_id("workspace")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .tooltip("OpenSwitch");
    if let Some(icon) = app.default_window_icon() {
        b = b.icon(icon.clone())
    }
    b.on_menu_event(|app, event| {
        show(app);
        let _ = app.emit("tray-action", event.id().as_ref());
    })
    .on_tray_icon_event(|tray, event| {
        if matches!(
            event,
            TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            }
        ) {
            show(tray.app_handle())
        }
    })
    .build(app)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn quit_without_owning_the_catalog_does_not_open_it() {
        let mut manager = Desktop::default();
        assert_eq!(manager.handle("quit", Value::Null), Ok(Value::Null));
        assert!(manager.store.is_none());
    }
}
