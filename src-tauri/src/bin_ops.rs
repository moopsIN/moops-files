//! Move to the system Trash / Recycle Bin, and put things back (Undo).
//! - macOS: NSFileManager tells us where each item landed, so Undo moves it straight back.
//! - Windows / Linux: the `trash` crate; Undo finds the newest matching item and restores it.

use crate::error::{AppError, AppResult, ErrorKind};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Trashed {
    pub original: String,
    /// Where it is now, when the OS tells us (macOS).
    #[cfg_attr(not(target_os = "macos"), allow(dead_code))]
    pub in_trash: Option<String>,
}

fn trash_err(e: impl std::fmt::Display) -> AppError {
    AppError::new(ErrorKind::Io, format!("Couldn’t move to Trash: {e}"))
}

#[cfg(target_os = "macos")]
fn trash_one(path: &Path) -> AppResult<Trashed> {
    use objc2_foundation::{NSFileManager, NSString, NSURL};
    let url = NSURL::fileURLWithPath(&NSString::from_str(&path.to_string_lossy()));
    let mut out = None;
    NSFileManager::defaultManager()
        .trashItemAtURL_resultingItemURL_error(&url, Some(&mut out))
        .map_err(|e| trash_err(e.localizedDescription()))?;
    Ok(Trashed {
        original: path.to_string_lossy().into_owned(),
        in_trash: out.and_then(|u| u.path()).map(|p| p.to_string()),
    })
}

#[cfg(not(target_os = "macos"))]
fn trash_one(path: &Path) -> AppResult<Trashed> {
    trash::delete(path).map_err(trash_err)?;
    Ok(Trashed {
        original: path.to_string_lossy().into_owned(),
        in_trash: None,
    })
}

pub fn trash_items(paths: &[PathBuf]) -> AppResult<Vec<Trashed>> {
    paths.iter().map(|p| trash_one(p)).collect()
}

fn check_free(original: &Path) -> AppResult<()> {
    if original.exists() {
        return Err(AppError::new(
            ErrorKind::AlreadyExists,
            format!("Something new is already at {}", original.display()),
        ));
    }
    Ok(())
}

#[cfg(target_os = "macos")]
pub fn restore(items: &[Trashed]) -> AppResult<()> {
    for t in items {
        let from = t
            .in_trash
            .as_deref()
            .ok_or_else(|| AppError::new(ErrorKind::Unsupported, "Can’t find it in the Trash"))?;
        let to = Path::new(&t.original);
        check_free(to)?;
        std::fs::rename(from, to)?;
    }
    Ok(())
}

#[cfg(not(target_os = "macos"))]
pub fn restore(items: &[Trashed]) -> AppResult<()> {
    let all = trash::os_limited::list().map_err(trash_err)?;
    let mut picks = Vec::new();
    for t in items {
        let orig = Path::new(&t.original);
        check_free(orig)?;
        let found = all
            .iter()
            .filter(|i| {
                Some(i.original_parent.as_path()) == orig.parent()
                    && orig.file_name() == Some(i.name.as_os_str())
            })
            .max_by_key(|i| i.time_deleted)
            .ok_or_else(|| {
                AppError::new(
                    ErrorKind::NotFound,
                    format!("Can’t find {} in the Trash", t.original),
                )
            })?;
        picks.push(found.clone());
    }
    trash::os_limited::restore_all(picks).map_err(trash_err)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Uses the real Trash, so it only runs on request: `cargo test -- --ignored`.
    #[test]
    #[ignore]
    fn trash_and_restore_round_trip() {
        let home = dirs::home_dir().unwrap();
        let d = tempfile::tempdir_in(home).unwrap();
        let f = d.path().join("moops-trash-test.txt");
        std::fs::write(&f, b"bye").unwrap();
        let t = trash_items(std::slice::from_ref(&f)).unwrap();
        assert!(!f.exists());
        restore(&t).unwrap();
        assert_eq!(std::fs::read(&f).unwrap(), b"bye");
    }

    #[test]
    fn restore_refuses_to_overwrite() {
        let d = tempfile::tempdir().unwrap();
        let f = d.path().join("here.txt");
        std::fs::write(&f, b"new").unwrap();
        let t = Trashed {
            original: f.to_string_lossy().into_owned(),
            in_trash: Some("/nowhere".into()),
        };
        assert_eq!(restore(&[t]).unwrap_err().kind, ErrorKind::AlreadyExists);
    }
}
