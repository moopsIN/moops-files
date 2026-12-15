//! Watches the open folder and tells the UI when it changes (debounced).

use notify::{RecommendedWatcher, RecursiveMode};
use notify_debouncer_mini::{DebounceEventResult, Debouncer, new_debouncer};
use std::collections::HashMap;
use std::path::Path;
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Emitter, EventTarget};

pub const EVENT: &str = "dir-changed";

/// One watch per window (each window shows its own folder).
#[derive(Default)]
pub struct FolderWatcher(Mutex<HashMap<String, Debouncer<RecommendedWatcher>>>);

impl FolderWatcher {
    /// Watch `path` (not recursive) for the window `label`, replacing that window's previous watch.
    pub fn watch(&self, app: &AppHandle, label: &str, path: &Path) -> notify::Result<()> {
        let app = app.clone();
        let target = label.to_string();
        let watched = path.to_string_lossy().into_owned();
        let mut d = new_debouncer(
            Duration::from_millis(150),
            move |res: DebounceEventResult| {
                if res.is_ok() {
                    let _ = app.emit_to(EventTarget::labeled(target.as_str()), EVENT, &watched);
                }
            },
        )?;
        d.watcher().watch(path, RecursiveMode::NonRecursive)?;
        self.0.lock().unwrap().insert(label.to_string(), d);
        Ok(())
    }

    /// Stop watching for a closed window.
    pub fn forget(&self, label: &str) {
        self.0.lock().unwrap().remove(label);
    }
}
