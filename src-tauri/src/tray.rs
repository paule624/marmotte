//! Marmotte in the menu bar (macOS) or the tray (Linux, Windows).
//! Closing the window only hides it: the app keeps watching from the tray, and "Quit" really quits.

use tauri::image::Image;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager, Runtime, Window, WindowEvent, Wry};

const TRAY_ID: &str = "marmotte";

/// The menu items whose text the frontend sets, in the app's language.
struct Items {
    status: MenuItem<Wry>,
    open: MenuItem<Wry>,
    quit: MenuItem<Wry>,
}

pub fn create(app: &AppHandle) -> tauri::Result<()> {
    // The frontend replaces these with translated text as soon as it loads.
    let status = MenuItem::with_id(app, "status", "Marmotte", false, None::<&str>)?;
    let open = MenuItem::with_id(app, "open", "Open Marmotte", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit Marmotte", true, Some("CmdOrCtrl+Q"))?;
    let menu = Menu::with_items(
        app,
        &[&status, &PredefinedMenuItem::separator(app)?, &open, &quit],
    )?;
    app.manage(Items { status, open, quit });

    TrayIconBuilder::with_id(TRAY_ID)
        .icon_templated(Image::from_bytes(include_bytes!("../icons/tray.png"))?)
        .tooltip("Marmotte")
        .menu(&menu)
        .show_menu_on_left_click(cfg!(target_os = "macos"))
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => show(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            // Linux and Windows: a left click opens the window, the right click shows the menu.
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
                && cfg!(not(target_os = "macos"))
            {
                show(tray.app_handle());
            }
        })
        .build(app)?;
    Ok(())
}

pub fn set_text(app: &AppHandle, status: &str, open: &str, quit: &str) {
    if let Some(items) = app.try_state::<Items>() {
        let _ = items.status.set_text(status);
        let _ = items.open.set_text(open);
        let _ = items.quit.set_text(quit);
    }
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        let _ = tray.set_tooltip(Some(format!("Marmotte · {status}")));
    }
}

pub fn show<R: Runtime>(app: &AppHandle<R>) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

/// Closing the window hides it; the app keeps running in the tray.
pub fn on_window_event<R: Runtime>(window: &Window<R>, event: &WindowEvent) {
    if let WindowEvent::CloseRequested { api, .. } = event {
        api.prevent_close();
        let _ = window.hide();
    }
}
