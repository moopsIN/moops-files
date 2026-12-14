//! Watches the open folder and tells the UI when it changes (debounced).

use notify::{RecommendedWatcher, RecursiveMode};
use notify_debouncer_mini::{DebounceEventResult, Debouncer, new_debouncer};
use std::path::Path;
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Emitter};

pub const EVENT: &str = "dir-changed";

#[derive(Default)]
pub struct FolderWatcher(Mutex<Option<Debouncer<RecommendedWatcher>>>);

impl FolderWatcher {
    /// Watch `path` (not recursive), replacing any previous watch.
    pub fn watch(&self, app: &AppHandle, path: &Path) -> notify::Result<()> {
        let app = app.clone();
        let watched = path.to_string_lossy().into_owned();
        let mut d = new_debouncer(
            Duration::from_millis(150),
            move |res: DebounceEventResult| {
                if res.is_ok() {
                    let _ = app.emit(EVENT, &watched);
                }
            },
        )?;
        d.watcher().watch(path, RecursiveMode::NonRecursive)?;
        *self.0.lock().unwrap() = Some(d);
        Ok(())
    }
}
