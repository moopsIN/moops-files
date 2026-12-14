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
pub async fn count_items(path: String) -> AppResult<usize> {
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
