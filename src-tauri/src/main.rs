#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod desktop;
use tauri::Manager;

#[tauri::command]
fn desktop_info(window: tauri::WebviewWindow) -> openswitch::Result<serde_json::Value> {
    let dir = openswitch::store_root()?;
    if cfg!(debug_assertions) && std::env::args().any(|a| a == "--verify-desktop") {
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        std::fs::write(dir.join("desktop.ok"), env!("CARGO_PKG_VERSION"))
            .map_err(|e| e.to_string())?;
        window.app_handle().exit(0);
    } else {
        window.show().map_err(|e| e.to_string())?;
    }
    Ok(
        serde_json::json!({"version":env!("CARGO_PKG_VERSION"),"storage":dir,"cpu":std::env::consts::ARCH}),
    )
}
fn main() {
    if let Some(key) = std::env::var_os("OPENSWITCH_BRIDGE") {
        let args = std::env::args().collect::<Vec<_>>();
        let status = args.len() == 2
            && uuid::Uuid::parse_str(&key.to_string_lossy())
                .is_ok_and(|id| openswitch::browser::send(id, &args[1]).is_ok());
        std::process::exit(if status { 0 } else { 1 })
    }
    if std::env::args().nth(1).as_deref() == Some("--guardian") {
        if openswitch::runtime::guardian().is_err() {
            std::process::exit(1)
        }
        return;
    }
    tauri::Builder::default()
        .manage(desktop::State::default())
        .setup(|app| {
            desktop::tray(app)?;
            Ok(())
        })
        .on_window_event(|w, e| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = e {
                api.prevent_close();
                let _ = w.hide();
            }
        })
        .invoke_handler(tauri::generate_handler![desktop_info, desktop::api])
        .run(tauri::generate_context!())
        .expect("OpenSwitch desktop");
}
