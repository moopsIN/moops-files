mod archive;
mod bin_ops;
mod clip;
mod commands;
mod eject;
mod error;
mod fs_ops;
mod menu;
mod notes;
mod openwith;
mod ops;
mod places;
mod settings;
mod terminal;
mod trash_view;
mod watcher;
mod window;

/// App name shown in logs and, later, in About.
pub const APP_NAME: &str = "MoopsFiles";

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let _ = commands::STARTED.set(std::time::Instant::now());
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        .invoke_handler(tauri::generate_handler![
            commands::list_dir,
            commands::count_items,
            commands::resolve_dir,
            commands::get_places,
            commands::storage,
            commands::create_dir,
            commands::create_file,
            commands::rename_item,
            commands::delete_permanently,
            commands::trash_items,
            commands::restore_items,
            commands::open_path,
            commands::reveal,
            commands::watch_dir,
            commands::transfer,
            commands::cancel_op,
            commands::clipboard_write_files,
            commands::clipboard_read_files,
            commands::clipboard_write_text,
            commands::get_settings,
            commands::save_settings,
            commands::list_themes,
            commands::save_theme,
            commands::delete_theme,
            commands::import_theme,
            commands::export_theme,
            commands::mark_ready,
            commands::trash_mode,
            commands::open_system_trash,
            commands::trash_list,
            commands::trash_restore,
            commands::trash_purge,
            commands::trash_empty,
            commands::open_terminal,
            commands::terminal_choices,
            commands::settings_file,
            commands::export_settings,
            commands::import_settings,
            commands::autostart_get,
            commands::autostart_set,
            commands::note_get,
            commands::note_set,
            commands::notes_count,
            commands::notes_clear,
            commands::eject_drive,
            commands::open_with_mode,
            commands::apps_for,
            commands::open_with,
            commands::compress,
            commands::extract,
        ])
        .manage(commands::Ops::default())
        .manage(watcher::FolderWatcher::default())
        .setup(|app| {
            use tauri::Manager;
            // Folder notes live in a small SQLite file in the app data folder.
            let db = app.path().app_data_dir().map(|d| d.join("notes.db"));
            app.manage(db.map_or_else(|_| notes::Notes::default(), |f| notes::Notes::open(&f)));
            menu::install(app)?;
            window::create_main(app)?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running MoopsFiles");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn app_name_is_set() {
        assert_eq!(APP_NAME, "MoopsFiles");
    }
}
