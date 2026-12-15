//! Tauri commands: thin wrappers that run file system work off the main thread.

use crate::error::{AppError, AppResult, ErrorKind};
use crate::fs_ops::{self, Entry};
use crate::places::{self, Drive, Places};
use std::path::PathBuf;

async fn blocking<T: Send + 'static>(
    f: impl FnOnce() -> AppResult<T> + Send + 'static,
) -> AppResult<T> {
    tauri::async_runtime::spawn_blocking(f)
        .await
        .map_err(|e| AppError::new(ErrorKind::Io, e.to_string()))?
}

#[tauri::command]
pub async fn list_dir(path: String) -> AppResult<Vec<Entry>> {
    blocking(move || fs_ops::list_dir(&PathBuf::from(path))).await
}

#[tauri::command]
pub async fn count_items(path: String) -> AppResult<fs_ops::Counts> {
    blocking(move || fs_ops::count_items(&PathBuf::from(path))).await
}

#[tauri::command]
pub async fn resolve_dir(input: String) -> AppResult<String> {
    blocking(move || {
        fs_ops::resolve_dir(&input, &places::home()).map(|p| p.to_string_lossy().into_owned())
    })
    .await
}

#[tauri::command]
pub async fn get_places() -> AppResult<Places> {
    blocking(|| Ok(places::places())).await
}

#[tauri::command]
pub async fn storage(path: String) -> AppResult<Option<Drive>> {
    blocking(move || Ok(places::storage_for(&PathBuf::from(path)))).await
}

// ---------- Phase 3: changing files ----------

use crate::bin_ops::{self, Trashed};
use crate::ops::{self, Mode};
use crate::watcher::FolderWatcher;
use serde::Serialize;
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter, State};

fn paths(v: Vec<String>) -> Vec<PathBuf> {
    v.into_iter().map(PathBuf::from).collect()
}
fn strings(v: Vec<PathBuf>) -> Vec<String> {
    v.into_iter()
        .map(|p| p.to_string_lossy().into_owned())
        .collect()
}

#[tauri::command]
pub async fn create_dir(parent: String, name: String) -> AppResult<String> {
    blocking(move || {
        ops::create_dir(&PathBuf::from(parent), &name).map(|p| p.to_string_lossy().into_owned())
    })
    .await
}

#[tauri::command]
pub async fn create_file(parent: String, name: String) -> AppResult<String> {
    blocking(move || {
        ops::create_file(&PathBuf::from(parent), &name).map(|p| p.to_string_lossy().into_owned())
    })
    .await
}

#[tauri::command]
pub async fn rename_item(
    notes: State<'_, Notes>,
    path: String,
    new_name: String,
) -> AppResult<String> {
    let notes = notes.inner().clone();
    blocking(move || {
        let np = ops::rename(&PathBuf::from(&path), &new_name)?
            .to_string_lossy()
            .into_owned();
        let _ = notes.move_path(&path, &np); // a notes hiccup never fails the rename
        Ok(np)
    })
    .await
}

#[tauri::command]
pub async fn delete_permanently(notes: State<'_, Notes>, targets: Vec<String>) -> AppResult<()> {
    let notes = notes.inner().clone();
    blocking(move || {
        ops::delete_permanently(&paths(targets.clone()))?;
        let _ = notes.forget(&targets);
        Ok(())
    })
    .await
}

#[tauri::command]
pub async fn trash_items(targets: Vec<String>) -> AppResult<Vec<Trashed>> {
    blocking(move || bin_ops::trash_items(&paths(targets))).await
}

#[tauri::command]
pub async fn restore_items(items: Vec<Trashed>) -> AppResult<()> {
    blocking(move || bin_ops::restore(&items)).await
}

#[tauri::command]
pub fn open_path(path: String) -> AppResult<()> {
    tauri_plugin_opener::open_path(&path, None::<&str>)
        .map_err(|e| AppError::new(ErrorKind::Io, format!("Couldn’t open it: {e}")))
}

#[tauri::command]
pub fn reveal(path: String) -> AppResult<()> {
    tauri_plugin_opener::reveal_item_in_dir(&path)
        .map_err(|e| AppError::new(ErrorKind::Io, e.to_string()))
}

#[tauri::command]
pub fn watch_dir(
    app: AppHandle,
    window: tauri::Window,
    watcher: State<'_, FolderWatcher>,
    path: String,
) -> AppResult<()> {
    watcher
        .watch(&app, window.label(), &PathBuf::from(path))
        .map_err(|e| AppError::new(ErrorKind::Io, e.to_string()))
}

/// Running copy/move operations, by id, so the UI can cancel them.
#[derive(Default)]
pub struct Ops(Mutex<HashMap<u32, Arc<AtomicBool>>>);

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct OpProgress {
    id: u32,
    done: u64,
    total: u64,
    name: String,
}

pub const PROGRESS_EVENT: &str = "op-progress";

#[tauri::command]
pub async fn transfer(
    app: AppHandle,
    ops_state: State<'_, Ops>,
    notes: State<'_, Notes>,
    id: u32,
    targets: Vec<String>,
    dest: String,
    mode: Mode,
) -> AppResult<Vec<String>> {
    let flag = Arc::new(AtomicBool::new(false));
    ops_state.0.lock().unwrap().insert(id, flag.clone());
    let notes = notes.inner().clone();
    let moving = matches!(mode, Mode::Move);
    let sources = targets.clone();
    let res = blocking({
        let flag = flag.clone();
        move || {
            let mut report = |done: u64, total: u64, name: &str| {
                let _ = app.emit(
                    PROGRESS_EVENT,
                    OpProgress {
                        id,
                        done,
                        total,
                        name: name.to_string(),
                    },
                );
            };
            let out = ops::transfer(
                &paths(targets),
                &PathBuf::from(dest),
                mode,
                &flag,
                &mut report,
            )
            .map(strings)?;
            if moving {
                for (from, to) in sources.iter().zip(&out) {
                    let _ = notes.move_path(from, to);
                }
            }
            Ok(out)
        }
    })
    .await;
    ops_state.0.lock().unwrap().remove(&id);
    res
}

#[tauri::command]
pub fn cancel_op(ops_state: State<'_, Ops>, id: u32) {
    if let Some(f) = ops_state.0.lock().unwrap().get(&id) {
        f.store(true, Ordering::Relaxed);
    }
}

// ---------- Phase 4: system clipboard ----------

#[tauri::command]
pub async fn clipboard_write_files(targets: Vec<String>, cut: Option<bool>) -> AppResult<()> {
    blocking(move || crate::clip::write_files(targets, cut.unwrap_or(false))).await
}

#[tauri::command]
pub async fn clipboard_read_files() -> AppResult<crate::clip::ClipFiles> {
    blocking(crate::clip::read_files).await
}

#[tauri::command]
pub async fn clipboard_write_text(text: String) -> AppResult<()> {
    blocking(move || crate::clip::write_text(text)).await
}

// ---------- thumbnails (Phase 9) ----------

/// A thumbnail file for an image or video (cached in the app's cache folder), or none.
#[tauri::command]
pub async fn thumbnail(app: AppHandle, path: String) -> AppResult<Option<String>> {
    let cache = app
        .path()
        .app_cache_dir()
        .map_err(|e| AppError::new(ErrorKind::Io, format!("No cache folder: {e}")))?
        .join("thumbs");
    blocking(move || {
        Ok(
            crate::thumbs::thumbnail(&PathBuf::from(path), crate::thumbs::PX, &cache)
                .map(|p| p.to_string_lossy().into_owned()),
        )
    })
    .await
}

// ---------- Computer view ----------

/// Eject the removable drive mounted at `path`.
#[tauri::command]
pub async fn eject_drive(path: String) -> AppResult<()> {
    blocking(move || crate::eject::eject(&path)).await
}

// ---------- folder notes (SQLite) ----------

use crate::notes::Notes;

#[tauri::command]
pub async fn note_get(notes: State<'_, Notes>, path: String) -> AppResult<String> {
    let notes = notes.inner().clone();
    blocking(move || notes.get(&path)).await
}

#[tauri::command]
pub async fn note_set(notes: State<'_, Notes>, path: String, text: String) -> AppResult<()> {
    let notes = notes.inner().clone();
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_millis() as i64);
    blocking(move || notes.set(&path, &text, now)).await
}

#[tauri::command]
pub async fn notes_count(notes: State<'_, Notes>) -> AppResult<u32> {
    let notes = notes.inner().clone();
    blocking(move || notes.count()).await
}

#[tauri::command]
pub async fn notes_clear(notes: State<'_, Notes>) -> AppResult<()> {
    let notes = notes.inner().clone();
    blocking(move || notes.clear()).await
}

// ---------- Phase 5: settings and themes ----------

use crate::settings::{self, Settings, Theme};
use tauri::Manager;

fn config_dir(app: &AppHandle) -> AppResult<PathBuf> {
    app.path()
        .app_config_dir()
        .map_err(|e| AppError::new(ErrorKind::Io, format!("No settings folder: {e}")))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LoadedSettings {
    settings: Settings,
    /// A damaged settings file was set aside as settings.json.bak.
    recovered: bool,
}

#[tauri::command]
pub async fn get_settings(app: AppHandle) -> AppResult<LoadedSettings> {
    let dir = config_dir(&app)?;
    blocking(move || {
        let (settings, recovered) = settings::load(&dir);
        Ok(LoadedSettings {
            settings,
            recovered,
        })
    })
    .await
}

#[tauri::command]
pub async fn save_settings(
    app: AppHandle,
    window: tauri::Window,
    settings: Settings,
) -> AppResult<Settings> {
    let dir = config_dir(&app)?;
    let saved = blocking(move || settings::save(&dir, settings)).await?;
    // Other windows pick up the change (tabs stay per window).
    for (label, _) in app.webview_windows() {
        if label != window.label() {
            let _ = app.emit_to(
                tauri::EventTarget::labeled(label.as_str()),
                "settings-changed",
                &saved,
            );
        }
    }
    Ok(saved)
}

/// ⌘N / Ctrl+N: another window, optionally at `path`.
#[tauri::command]
pub fn new_window(app: AppHandle, path: Option<String>) -> AppResult<()> {
    crate::window::new_window(&app, path)
        .map_err(|e| AppError::new(ErrorKind::Io, format!("Couldn’t open a window: {e}")))
}

/// Start an OS drag of `paths` from this window (call while the mouse button is held).
#[tauri::command]
pub fn start_drag(window: tauri::WebviewWindow, paths: Vec<String>) -> AppResult<()> {
    let icon = include_bytes!("../icons/64x64.png").to_vec();
    let w = window.clone();
    window
        .run_on_main_thread(move || {
            crate::dragout::start(&w, paths.into_iter().map(PathBuf::from).collect(), icon);
        })
        .map_err(|e| AppError::new(ErrorKind::Io, e.to_string()))
}

/// Modifier keys held right now (for drops: ⌥/Ctrl copy, ⌘/Shift move). Linux: unknown (all false).
#[tauri::command]
pub fn modifier_keys() -> crate::keys::Modifiers {
    crate::keys::now()
}

/// Settings → Advanced: the settings file's path.
#[tauri::command]
pub fn settings_file(app: AppHandle) -> AppResult<String> {
    Ok(settings::file_path(&config_dir(&app)?)
        .to_string_lossy()
        .into_owned())
}

#[tauri::command]
pub async fn export_settings(settings: Settings, path: String) -> AppResult<()> {
    blocking(move || settings::export_all(&settings, &PathBuf::from(path))).await
}

/// Read an exported settings file and make it current (saved right away).
#[tauri::command]
pub async fn import_settings(app: AppHandle, path: String) -> AppResult<Settings> {
    let dir = config_dir(&app)?;
    blocking(move || settings::save(&dir, settings::import_all(&PathBuf::from(path))?)).await
}

/// Settings → System → Open at login.
#[tauri::command]
pub fn autostart_get(app: AppHandle) -> AppResult<bool> {
    use tauri_plugin_autostart::ManagerExt;
    app.autolaunch()
        .is_enabled()
        .map_err(|e| AppError::new(ErrorKind::Unsupported, e.to_string()))
}

#[tauri::command]
pub fn autostart_set(app: AppHandle, on: bool) -> AppResult<bool> {
    use tauri_plugin_autostart::ManagerExt;
    let al = app.autolaunch();
    let r = if on { al.enable() } else { al.disable() };
    r.map_err(|e| {
        AppError::new(
            ErrorKind::Unsupported,
            format!("Couldn’t change opening at login: {e}"),
        )
    })?;
    al.is_enabled()
        .map_err(|e| AppError::new(ErrorKind::Unsupported, e.to_string()))
}

#[tauri::command]
pub async fn list_themes(app: AppHandle) -> AppResult<Vec<Theme>> {
    let dir = config_dir(&app)?;
    blocking(move || Ok(settings::list_themes(&dir))).await
}

#[tauri::command]
pub async fn save_theme(app: AppHandle, theme: Theme) -> AppResult<Theme> {
    let dir = config_dir(&app)?;
    blocking(move || settings::save_theme(&dir, theme)).await
}

#[tauri::command]
pub async fn delete_theme(app: AppHandle, name: String) -> AppResult<()> {
    let dir = config_dir(&app)?;
    blocking(move || settings::delete_theme(&dir, &name)).await
}

#[tauri::command]
pub async fn import_theme(app: AppHandle, path: String) -> AppResult<Theme> {
    let dir = config_dir(&app)?;
    blocking(move || settings::import_theme(&dir, &PathBuf::from(path))).await
}

#[tauri::command]
pub async fn export_theme(theme: Theme, path: String) -> AppResult<()> {
    blocking(move || settings::export_theme(&theme, &PathBuf::from(path))).await
}

// ---------- Phase 6: startup timing ----------

/// Process start, for measuring cold start. Set in lib.rs `run()`.
pub static STARTED: std::sync::OnceLock<std::time::Instant> = std::sync::OnceLock::new();

/// Called by the UI once the first folder is on screen. With MOOPS_TIMING set, prints the time
/// since launch to stderr; MOOPS_TIMING=exit also quits (for scripted measurements).
#[tauri::command]
pub fn mark_ready(app: AppHandle) {
    let Ok(mode) = std::env::var("MOOPS_TIMING") else {
        return;
    };
    if let Some(t) = STARTED.get() {
        eprintln!(
            "moopsfiles: first folder on screen after {} ms",
            t.elapsed().as_millis()
        );
    }
    #[cfg(target_os = "macos")]
    {
        use tauri::Manager;
        if let Some(w) = app.get_webview_window(crate::window::MAIN_LABEL) {
            let w2 = w.clone();
            let _ = w.run_on_main_thread(move || {
                if let Some((top, h)) = crate::window::traffic_light_metrics(&w2) {
                    eprintln!(
                        "moopsfiles: traffic lights top={top:.1} height={h:.1} centre={:.1} (toolbar centre 30)",
                        top + h / 2.0
                    );
                }
            });
            std::thread::sleep(std::time::Duration::from_millis(150));
        }
    }
    if mode == "exit" {
        app.exit(0);
    }
}

// ---------- Trash button ----------

use crate::trash_view::{self, TrashEntry};

#[tauri::command]
pub fn trash_mode() -> &'static str {
    trash_view::MODE
}

#[tauri::command]
pub fn open_system_trash() -> AppResult<()> {
    trash_view::open_native()
}

#[tauri::command]
pub async fn trash_list() -> AppResult<Vec<TrashEntry>> {
    blocking(trash_view::list).await
}

#[tauri::command]
pub async fn trash_restore(ids: Vec<String>) -> AppResult<()> {
    blocking(move || trash_view::restore(&ids)).await
}

#[tauri::command]
pub async fn trash_purge(ids: Vec<String>) -> AppResult<()> {
    blocking(move || trash_view::purge(&ids)).await
}

#[tauri::command]
pub async fn trash_empty() -> AppResult<()> {
    blocking(trash_view::empty).await
}

// ---------- Phase 7: Open in Terminal ----------

#[tauri::command]
pub async fn open_terminal(path: String, preferred: Option<String>) -> AppResult<String> {
    blocking(move || crate::terminal::open(&PathBuf::from(path), preferred.as_deref())).await
}

/// Terminals installed here, for Settings → System.
#[tauri::command]
pub async fn terminal_choices() -> AppResult<Vec<crate::terminal::TerminalChoice>> {
    blocking(|| Ok(crate::terminal::installed())).await
}

// ---------- Phase 7: Open with… ----------

use crate::openwith::{self, AppChoice};

#[tauri::command]
pub fn open_with_mode() -> &'static str {
    openwith::MODE
}

#[tauri::command]
pub async fn apps_for(path: String) -> AppResult<Vec<AppChoice>> {
    blocking(move || openwith::apps_for(&PathBuf::from(path))).await
}

#[tauri::command]
pub async fn open_with(path: String, app: String) -> AppResult<()> {
    blocking(move || openwith::open_with(&PathBuf::from(path), &app)).await
}

// ---------- Phase 7: archives ----------

use crate::archive::{self, CreateFormat};

/// Shared runner for long jobs with progress events and Cancel (copy/move, compress, extract).
async fn run_op<T: Send + 'static>(
    app: AppHandle,
    ops_state: State<'_, Ops>,
    id: u32,
    job: impl FnOnce(&AtomicBool, &mut dyn FnMut(u64, u64, &str)) -> AppResult<T> + Send + 'static,
) -> AppResult<T> {
    let flag = Arc::new(AtomicBool::new(false));
    ops_state.0.lock().unwrap().insert(id, flag.clone());
    let res = blocking({
        let flag = flag.clone();
        move || {
            let mut report = |done: u64, total: u64, name: &str| {
                let _ = app.emit(
                    PROGRESS_EVENT,
                    OpProgress {
                        id,
                        done,
                        total,
                        name: name.to_string(),
                    },
                );
            };
            job(&flag, &mut report)
        }
    })
    .await;
    ops_state.0.lock().unwrap().remove(&id);
    res
}

#[tauri::command]
pub async fn compress(
    app: AppHandle,
    ops_state: State<'_, Ops>,
    id: u32,
    targets: Vec<String>,
    dest: String,
    format: CreateFormat,
) -> AppResult<String> {
    run_op(app, ops_state, id, move |cancel, progress| {
        archive::compress(
            &paths(targets),
            &PathBuf::from(dest),
            format,
            cancel,
            progress,
        )
        .map(|p| p.to_string_lossy().into_owned())
    })
    .await
}

#[tauri::command]
pub async fn extract(
    app: AppHandle,
    ops_state: State<'_, Ops>,
    id: u32,
    path: String,
) -> AppResult<String> {
    run_op(app, ops_state, id, move |cancel, progress| {
        archive::extract(&PathBuf::from(path), cancel, progress)
            .map(|p| p.to_string_lossy().into_owned())
    })
    .await
}
