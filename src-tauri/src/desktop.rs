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
}
pub type State = Arc<Mutex<Desktop>>;
impl Desktop {
    pub fn handle(&mut self, action: &str, input: Value) -> Result<Value> {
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
                    let status = match rt.status(s, p.id) {
                        Ok(Some(r)) if r.manager == std::process::id() => "Running",
                        Ok(Some(_)) => "Restored",
                        Ok(None) => "Stopped",
                        Err(_) => "Unknown",
                    };
                    let mut row = serde_json::to_value(p).map_err(err)?;
                    row.as_object_mut().unwrap().remove("encryptedEnv");
                    row["status"] = json!(status);
                    row["path"] = json!(s.path(p.id));
                    row["missing"] = json!(!p.executable.is_file());
                    items.push(row)
                }
                Ok(json!({"profiles":items,"revision":s.catalog.revision}))
            }
            "save" => {
                let draft: Draft = serde_json::from_value(input).map_err(err)?;
                if let Some(id) = draft.id {
                    rt.require_stopped(s, id)?
                }
                Ok(json!(s.save(draft)?))
            }
            "environment" => Ok(json!(s.catalog.profile(id()?)?.env()?)),
            "launch" => {
                let id = id()?;
                if s.catalog.profile(id)?.route != Route::System {
                    return Err("A verified route is required".into());
                }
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
#[tauri::command]
pub async fn api(
    window: tauri::WebviewWindow,
    state: tauri::State<'_, State>,
    action: String,
    input: Value,
) -> Result<Value> {
    if action == "hide" {
        window.hide().map_err(err)?;
        return Ok(Value::Null);
    }
    let state = state.inner().clone();
    let quit = action == "quit";
    let result = tauri::async_runtime::spawn_blocking(move || -> Result<Value> {
        match action.as_str() {
            "discover" => Ok(json!(discover())),
            "pick" => Ok(json!(picker())),
            "inspect" => {
                let path = Path::new(input["path"].as_str().ok_or("Missing path")?);
                let (_, hash) = inspect(path)?;
                Ok(json!(hash))
            }
            _ => state
                .lock()
                .map_err(|_| "Manager state unavailable")?
                .handle(&action, input),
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
    let mut b = TrayIconBuilder::new()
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
