//! Native macOS menu bar. Custom items emit a "menu" event with the item id; the UI runs it.
//! Keyboard shortcuts reach the page first, so the page handles them while the file list
//! has focus; the menu handles them otherwise (and when clicked).
//! Windows and Linux have no menu bar by design: the toolbar and right-click menus cover it.

#[cfg(target_os = "macos")]
pub fn install(app: &tauri::App) -> tauri::Result<()> {
    use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};
    use tauri::{Emitter, Manager};

    let h = app.handle();
    let item =
        |id: &str, text: &str, accel: Option<&str>| MenuItem::with_id(h, id, text, true, accel);
    let sep = || PredefinedMenuItem::separator(h);

    let app_menu = Submenu::with_items(
        h,
        crate::APP_NAME,
        true,
        &[
            &PredefinedMenuItem::about(
                h,
                Some(&format!("About {}", crate::APP_NAME)),
                Some(tauri::menu::AboutMetadata {
                    name: Some(crate::APP_NAME.into()),
                    version: Some(env!("CARGO_PKG_VERSION").into()),
                    comments: Some("A simple, colourful file manager.".into()),
                    copyright: Some(
                        "© 2026 Moops Design · moops.in · design.moops@gmail.com".into(),
                    ),
                    website: Some("https://moops.in".into()),
                    website_label: Some("moops.in".into()),
                    ..Default::default()
                }),
            )?,
            &sep()?,
            &item("settings", "Settings…", Some("CmdOrCtrl+Comma"))?,
            &sep()?,
            &PredefinedMenuItem::services(h, None)?,
            &sep()?,
            &PredefinedMenuItem::hide(h, None)?,
            &PredefinedMenuItem::hide_others(h, None)?,
            &PredefinedMenuItem::show_all(h, None)?,
            &sep()?,
            &PredefinedMenuItem::quit(h, None)?,
        ],
    )?;
    let file = Submenu::with_items(
        h,
        "File",
        true,
        &[
            &item("new-window", "New Window", Some("CmdOrCtrl+N"))?,
            &item("new-tab", "New Tab", Some("CmdOrCtrl+T"))?,
            &item("close-tab", "Close Tab", Some("CmdOrCtrl+W"))?,
            &sep()?,
            &item("new-folder", "New Folder", Some("CmdOrCtrl+Shift+N"))?,
            &item("new-file", "New File", Some("CmdOrCtrl+Alt+N"))?,
            &sep()?,
            &item("open", "Open", Some("CmdOrCtrl+Down"))?,
            &item("terminal", "Open in Terminal", Some("CmdOrCtrl+Alt+T"))?,
            &sep()?,
            &item("rename", "Rename", None)?,
            &item("duplicate", "Duplicate", Some("CmdOrCtrl+D"))?,
            &item("compress:zip", "Compress", None)?,
            &item("extract", "Extract Here", None)?,
            &item("copy-path", "Copy Path", Some("CmdOrCtrl+Alt+C"))?,
            &sep()?,
            &item("trash", "Move to Trash", Some("CmdOrCtrl+Backspace"))?,
            &item(
                "delete-forever",
                "Delete Forever…",
                Some("CmdOrCtrl+Alt+Backspace"),
            )?,
        ],
    )?;
    let edit = Submenu::with_items(
        h,
        "Edit",
        true,
        &[
            &PredefinedMenuItem::undo(h, None)?,
            &PredefinedMenuItem::redo(h, None)?,
            &sep()?,
            &PredefinedMenuItem::cut(h, None)?,
            &PredefinedMenuItem::copy(h, None)?,
            &PredefinedMenuItem::paste(h, None)?,
            &item("select-all", "Select All", Some("CmdOrCtrl+A"))?,
            &sep()?,
            &item("find", "Find", Some("CmdOrCtrl+F"))?,
        ],
    )?;
    let view = Submenu::with_items(
        h,
        "View",
        true,
        &[
            &item("view-grid", "as Grid", Some("CmdOrCtrl+1"))?,
            &item("view-list", "as List", Some("CmdOrCtrl+2"))?,
            &item("view-compact", "as Compact", Some("CmdOrCtrl+3"))?,
            &sep()?,
            &item("bigger", "Bigger Icons", Some("CmdOrCtrl+Equal"))?,
            &item("smaller", "Smaller Icons", Some("CmdOrCtrl+Minus"))?,
            &item(
                "hidden",
                "Show Hidden Files",
                Some("CmdOrCtrl+Shift+Period"),
            )?,
            &item("info", "Show Info Panel", Some("CmdOrCtrl+I"))?,
            &item("sidebar", "Show or Hide Sidebar", Some("CmdOrCtrl+Alt+S"))?,
            &sep()?,
            &item("refresh", "Refresh", Some("CmdOrCtrl+R"))?,
        ],
    )?;
    let go = Submenu::with_items(
        h,
        "Go",
        true,
        &[
            &item("back", "Back", Some("CmdOrCtrl+BracketLeft"))?,
            &item("forward", "Forward", Some("CmdOrCtrl+BracketRight"))?,
            &item("up", "Enclosing Folder", Some("CmdOrCtrl+Up"))?,
            &sep()?,
            &item("go-home", "Home", Some("CmdOrCtrl+Shift+H"))?,
            &item("go-desktop", "Desktop", Some("CmdOrCtrl+Shift+D"))?,
            &item("go-documents", "Documents", Some("CmdOrCtrl+Shift+O"))?,
            &item("go-downloads", "Downloads", Some("CmdOrCtrl+Alt+L"))?,
            &sep()?,
            &item("go-to", "Go to Folder…", Some("CmdOrCtrl+L"))?,
        ],
    )?;
    let window = Submenu::with_items(
        h,
        "Window",
        true,
        &[
            &PredefinedMenuItem::minimize(h, None)?,
            &PredefinedMenuItem::maximize(h, None)?,
            &PredefinedMenuItem::fullscreen(h, None)?,
            &sep()?,
            &PredefinedMenuItem::close_window(h, None)?,
        ],
    )?;

    app.set_menu(Menu::with_items(
        h,
        &[&app_menu, &file, &edit, &view, &go, &window],
    )?)?;
    app.on_menu_event(|app, e| {
        let id = e.id().0.as_str();
        if id == "new-window" {
            let _ = crate::window::new_window(app, None);
            return;
        }
        // Only the window in front acts on a menu command.
        let focused = app
            .webview_windows()
            .into_iter()
            .find(|(_, w)| w.is_focused().unwrap_or(false))
            .map(|(label, _)| label);
        let _ = match focused {
            Some(label) => app.emit_to(tauri::EventTarget::labeled(label.as_str()), "menu", id),
            None => app.emit("menu", id),
        };
    });
    Ok(())
}

#[cfg(not(target_os = "macos"))]
pub fn install(_app: &tauri::App) -> tauri::Result<()> {
    Ok(())
}
