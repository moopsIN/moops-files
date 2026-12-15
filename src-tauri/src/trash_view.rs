//! The Trash button.
//! - macOS: ~/.Trash is privacy-protected (only Finder may list it), so we ask Finder to open it.
//! - Windows / Linux: an in-app list with Put back, Delete forever and Empty Trash.

use crate::error::{AppError, AppResult, ErrorKind};
use crate::fs_ops::{Kind, kind_for};
use serde::Serialize;

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TrashEntry {
    /// Opaque id from the OS (Linux: .trashinfo path; Windows: shell parsing name).
    pub id: String,
    pub name: String,
    /// Where it was before it went to the Trash.
    pub original: String,
    pub kind: Kind,
    /// Bytes for files; 0 for folders.
    pub size: u64,
    /// Unix ms when it was deleted.
    pub deleted: i64,
}

#[cfg_attr(target_os = "macos", allow(dead_code))] // used by the Windows/Linux list and tests
pub fn entry(
    id: String,
    name: String,
    parent: &std::path::Path,
    deleted_secs: i64,
    is_dir: bool,
    bytes: u64,
) -> TrashEntry {
    TrashEntry {
        kind: kind_for(&name, is_dir),
        size: if is_dir { 0 } else { bytes },
        original: parent.join(&name).to_string_lossy().into_owned(),
        deleted: deleted_secs.max(0) * 1000,
        id,
        name,
    }
}

/// "native": the OS file manager shows the Trash (macOS). "integrated": we list it.
pub const MODE: &str = if cfg!(target_os = "macos") {
    "native"
} else {
    "integrated"
};

#[cfg(target_os = "macos")]
pub fn open_native() -> AppResult<()> {
    let trash = crate::places::home().join(".Trash");
    tauri_plugin_opener::open_path(&trash, None::<&str>).map_err(|e| {
        AppError::new(
            ErrorKind::Io,
            format!("Couldn’t open the Trash in Finder: {e}"),
        )
    })
}

#[cfg(not(target_os = "macos"))]
pub fn open_native() -> AppResult<()> {
    Err(AppError::new(
        ErrorKind::Unsupported,
        "The Trash is shown inside Files by Moops on this system",
    ))
}

#[cfg(not(target_os = "macos"))]
mod integrated {
    use super::*;
    use trash::TrashItemSize;
    use trash::os_limited;

    fn err(e: trash::Error) -> AppError {
        AppError::new(ErrorKind::Io, format!("Trash: {e}"))
    }

    pub fn list() -> AppResult<Vec<TrashEntry>> {
        let items = os_limited::list().map_err(err)?;
        Ok(items
            .iter()
            .map(|i| {
                let (is_dir, bytes) = match os_limited::metadata(i).map(|m| m.size) {
                    Ok(TrashItemSize::Entries(_)) => (true, 0),
                    Ok(TrashItemSize::Bytes(b)) => (false, b),
                    Err(_) => (false, 0),
                };
                entry(
                    i.id.to_string_lossy().into_owned(),
                    i.name.to_string_lossy().into_owned(),
                    &i.original_parent,
                    i.time_deleted,
                    is_dir,
                    bytes,
                )
            })
            .collect())
    }

    fn pick(ids: &[String]) -> AppResult<Vec<trash::TrashItem>> {
        let all = os_limited::list().map_err(err)?;
        let picked: Vec<_> = all
            .into_iter()
            .filter(|i| ids.iter().any(|id| *id == i.id.to_string_lossy()))
            .collect();
        if picked.len() != ids.len() {
            return Err(AppError::new(
                ErrorKind::NotFound,
                "Some items are no longer in the Trash",
            ));
        }
        Ok(picked)
    }

    pub fn restore(ids: &[String]) -> AppResult<()> {
        let items = pick(ids)?;
        for i in &items {
            if i.original_path().exists() {
                return Err(AppError::new(
                    ErrorKind::AlreadyExists,
                    format!(
                        "Something new is already at {}",
                        i.original_path().display()
                    ),
                ));
            }
        }
        os_limited::restore_all(items).map_err(err)
    }

    pub fn purge(ids: &[String]) -> AppResult<()> {
        os_limited::purge_all(pick(ids)?).map_err(err)
    }

    pub fn empty() -> AppResult<()> {
        os_limited::purge_all(os_limited::list().map_err(err)?).map_err(err)
    }
}

#[cfg(not(target_os = "macos"))]
pub use integrated::{empty, list, purge, restore};

#[cfg(target_os = "macos")]
fn native_only<T>() -> AppResult<T> {
    Err(AppError::new(
        ErrorKind::Unsupported,
        "On macOS the Trash opens in Finder",
    ))
}
#[cfg(target_os = "macos")]
pub fn list() -> AppResult<Vec<TrashEntry>> {
    native_only()
}
#[cfg(target_os = "macos")]
pub fn restore(_: &[String]) -> AppResult<()> {
    native_only()
}
#[cfg(target_os = "macos")]
pub fn purge(_: &[String]) -> AppResult<()> {
    native_only()
}
#[cfg(target_os = "macos")]
pub fn empty() -> AppResult<()> {
    native_only()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::Path;

    #[test]
    fn builds_entries_with_kind_original_and_ms() {
        let e = entry(
            "id1".into(),
            "report.pdf".into(),
            Path::new("/home/me/Docs"),
            1_700_000_000,
            false,
            2048,
        );
        assert_eq!(e.kind, Kind::Pdf);
        let expected = Path::new("/home/me/Docs").join("report.pdf"); // "\\" on Windows
        assert_eq!(e.original, expected.to_string_lossy());
        assert_eq!((e.size, e.deleted), (2048, 1_700_000_000_000));
        let d = entry(
            "id2".into(),
            "Photos.old".into(),
            Path::new("/home/me"),
            -5,
            true,
            99,
        );
        assert_eq!((d.kind, d.size, d.deleted), (Kind::Dir, 0, 0));
    }

    #[test]
    fn mode_matches_the_platform() {
        assert_eq!(
            MODE,
            if cfg!(target_os = "macos") {
                "native"
            } else {
                "integrated"
            }
        );
    }
}
