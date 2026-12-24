#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod desktop;
mod instance;
use openswitch::store::err;
use tauri::{LogicalSize, Manager};

fn size_window(window: &tauri::WebviewWindow, compact: bool) -> tauri::Result<()> {
    let config = &window.app_handle().config().app.windows[0];
    let minimum = if compact {
        None
    } else {
        config
            .min_width
            .zip(config.min_height)
            .map(|(w, h)| LogicalSize::new(w, h))
    };
    window.set_resizable(!compact)?;
    window.set_maximizable(!compact)?;
    window.set_min_size(minimum)?;
    window.set_size(if compact {
        LogicalSize::new(500., 320.)
    } else {
        LogicalSize::new(config.width, config.height)
    })?;
    window.center()
}

#[tauri::command]
fn desktop_info(window: tauri::WebviewWindow) -> openswitch::Result<serde_json::Value> {
    let dir = openswitch::store_root().inspect_err(|_| {
        let _ = window.show();
    })?;
    #[cfg(debug_assertions)]
    if std::env::args().any(|a| a == "--verify-desktop") {
        desktop::verify_tray(window.app_handle())?;
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        std::fs::write(dir.join("desktop.ok"), env!("CARGO_PKG_VERSION"))
            .map_err(|e| e.to_string())?;
        window.app_handle().exit(0);
        return Ok(serde_json::Value::Null);
    }
    let ready = desktop::start(window.app_handle(), &dir);
    let compact = !matches!(ready, Ok(true));
    let was_compact = !window.is_resizable().map_err(err)?;
    if was_compact != compact {
        size_window(&window, compact).map_err(err)?;
    }
    if !window.is_visible().map_err(err)? {
        window.show().map_err(err)?;
    }
    if !ready? {
        return Ok(serde_json::json!({"busy":true, "owner":instance::owner(&dir)}));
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
        .on_window_event(|w, e| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = e {
                if w.app_handle().tray_by_id("workspace").is_some() {
                    api.prevent_close();
                    let _ = w.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![desktop_info, desktop::api])
        .run(tauri::generate_context!())
        .expect("OpenSwitch desktop");
}
