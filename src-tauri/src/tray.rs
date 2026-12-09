//! Marmotte in the menu bar (macOS) or the tray (Linux, Windows).
//! Closing the window only hides it: the app keeps watching from the tray, and "Quit" really quits.
//!
//! The frontend builds the menu (it knows the projects and the app's language) and sends it with
//! `set_tray_menu`. A click on an item is sent back as a `tray-action` event carrying its id.
//! Ids starting with `win:` also bring the window to the front.

use serde::Deserialize;
use tauri::image::Image;
use tauri::menu::{
    CheckMenuItem, IsMenuItem, Menu, MenuItem, MenuItemKind, PredefinedMenuItem, Submenu,
};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, Runtime, Window, WindowEvent, Wry};

const TRAY_ID: &str = "marmotte";

/// One line of the tray menu, as the frontend describes it.
#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum Entry {
    Item {
        id: String,
        text: String,
        #[serde(default = "yes")]
        enabled: bool,
        #[serde(default)]
        accelerator: Option<String>,
    },
    Check {
        id: String,
        text: String,
        checked: bool,
    },
    Submenu {
        text: String,
        items: Vec<Entry>,
    },
    Separator,
}

fn yes() -> bool {
    true
}

pub fn create(app: &AppHandle) -> tauri::Result<()> {
    // Until the frontend sends its menu (in the app's language).
    let menu = build(
        app,
        &[
            Entry::Item {
                id: "open".into(),
                text: "Open Marmotte".into(),
                enabled: true,
                accelerator: None,
            },
            Entry::Item {
                id: "quit".into(),
                text: "Quit Marmotte".into(),
                enabled: true,
                accelerator: Some("CmdOrCtrl+Q".into()),
            },
        ],
    )?;

    TrayIconBuilder::with_id(TRAY_ID)
        .icon_templated(Image::from_bytes(include_bytes!("../icons/tray.png"))?)
        .tooltip("Marmotte")
        .menu(&menu)
        .show_menu_on_left_click(cfg!(target_os = "macos"))
        .on_menu_event(|app, event| {
            let id = event.id().as_ref();
            match id {
                "open" => show(app),
                "quit" => app.exit(0),
                _ => {
                    if id.starts_with("win:") {
                        show(app);
                    }
                    let _ = app.emit("tray-action", id.to_string());
                }
            }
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

fn items(app: &AppHandle, entries: &[Entry]) -> tauri::Result<Vec<MenuItemKind<Wry>>> {
    let mut out: Vec<MenuItemKind<Wry>> = Vec::new();
    for e in entries {
        out.push(match e {
            Entry::Item {
                id,
                text,
                enabled,
                accelerator,
            } => MenuItem::with_id(app, id, text, *enabled, accelerator.as_deref())?.kind(),
            Entry::Check { id, text, checked } => {
                CheckMenuItem::with_id(app, id, text, true, *checked, None::<&str>)?.kind()
            }
            Entry::Submenu { text, items: sub } => {
                let children = items(app, sub)?;
                let refs: Vec<&dyn IsMenuItem<Wry>> =
                    children.iter().map(|k| k as &dyn IsMenuItem<Wry>).collect();
                Submenu::with_items(app, text, !sub.is_empty(), &refs)?.kind()
            }
            Entry::Separator => PredefinedMenuItem::separator(app)?.kind(),
        });
    }
    Ok(out)
}

fn build(app: &AppHandle, entries: &[Entry]) -> tauri::Result<Menu<Wry>> {
    let all = items(app, entries)?;
    let refs: Vec<&dyn IsMenuItem<Wry>> = all.iter().map(|k| k as &dyn IsMenuItem<Wry>).collect();
    Menu::with_items(app, &refs)
}

pub fn set_menu(app: &AppHandle, entries: &[Entry], tooltip: &str) -> tauri::Result<()> {
    let menu = build(app, entries)?;
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        tray.set_menu(Some(menu))?;
        tray.set_tooltip(Some(format!("Marmotte · {tooltip}")))?;
    }
    Ok(())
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
