//! Folder notes (user request 2026-12-15): a short note per folder, kept in a small SQLite
//! database (`notes.db` in the app data folder). Up to 300 characters each; an empty note removes
//! its row. Notes follow folders renamed or moved inside MoopsFiles and go when a folder is
//! deleted forever (moving to Trash keeps them, in case it's put back).

use crate::error::{AppError, AppResult, ErrorKind};
use rusqlite::{Connection, OptionalExtension, params};
use std::path::{MAIN_SEPARATOR, Path};
use std::sync::{Arc, Mutex};

pub const MAX_CHARS: usize = 300;

/// Shared handle to the notes database. `None` when it couldn't be opened: notes are then
/// unavailable, and everything else keeps working.
#[derive(Clone, Default)]
pub struct Notes(Arc<Mutex<Option<Connection>>>);

fn db_err(e: rusqlite::Error) -> AppError {
    AppError::new(ErrorKind::Io, format!("Notes database: {e}"))
}

impl Notes {
    /// Open (or create) the database at `file`. Failures leave notes unavailable.
    pub fn open(file: &Path) -> Self {
        let conn = (|| -> rusqlite::Result<Connection> {
            if let Some(dir) = file.parent() {
                let _ = std::fs::create_dir_all(dir);
            }
            let c = Connection::open(file)?;
            setup(&c)?;
            Ok(c)
        })();
        Self(Arc::new(Mutex::new(conn.ok())))
    }

    #[cfg(test)]
    pub fn in_memory() -> Self {
        let c = Connection::open_in_memory().unwrap();
        setup(&c).unwrap();
        Self(Arc::new(Mutex::new(Some(c))))
    }

    fn with<T>(&self, f: impl FnOnce(&Connection) -> rusqlite::Result<T>) -> AppResult<T> {
        let guard = self.0.lock().unwrap_or_else(|p| p.into_inner());
        let c = guard
            .as_ref()
            .ok_or_else(|| AppError::new(ErrorKind::Unsupported, "Notes aren’t available"))?;
        f(c).map_err(db_err)
    }

    /// The note for `path`, or "" when there is none.
    pub fn get(&self, path: &str) -> AppResult<String> {
        self.with(|c| {
            c.query_row("SELECT text FROM notes WHERE path = ?1", [path], |r| {
                r.get(0)
            })
            .optional()
            .map(Option::unwrap_or_default)
        })
    }

    /// Save the note for `path` (blank removes it). Longer than [`MAX_CHARS`] is refused.
    pub fn set(&self, path: &str, text: &str, now_ms: i64) -> AppResult<()> {
        if text.chars().count() > MAX_CHARS {
            return Err(AppError::new(
                ErrorKind::InvalidName,
                format!("Notes can be up to {MAX_CHARS} characters"),
            ));
        }
        self.with(|c| {
            if text.trim().is_empty() {
                c.execute("DELETE FROM notes WHERE path = ?1", [path])?;
            } else {
                c.execute(
                    "INSERT INTO notes (path, text, updated) VALUES (?1, ?2, ?3)
                     ON CONFLICT(path) DO UPDATE SET text = excluded.text, updated = excluded.updated",
                    params![path, text, now_ms],
                )?;
            }
            Ok(())
        })
    }

    /// `from` (and everything inside it) is now at `to`.
    pub fn move_path(&self, from: &str, to: &str) -> AppResult<()> {
        if from == to {
            return Ok(());
        }
        let inside = format!("{from}{MAIN_SEPARATOR}");
        self.with(|c| {
            // Anything already at the destination is replaced by what moved there.
            c.execute(
                "DELETE FROM notes WHERE path = ?1 OR substr(path, 1, length(?2)) = ?2",
                params![to, format!("{to}{MAIN_SEPARATOR}")],
            )?;
            c.execute(
                "UPDATE notes SET path = ?2 || substr(path, length(?1) + 1)
                 WHERE path = ?1 OR substr(path, 1, length(?3)) = ?3",
                params![from, to, inside],
            )?;
            Ok(())
        })
    }

    /// Forget notes for `paths` and everything inside them (deleted forever).
    pub fn forget(&self, paths: &[String]) -> AppResult<()> {
        self.with(|c| {
            for p in paths {
                c.execute(
                    "DELETE FROM notes WHERE path = ?1 OR substr(path, 1, length(?2)) = ?2",
                    params![p, format!("{p}{MAIN_SEPARATOR}")],
                )?;
            }
            Ok(())
        })
    }

    /// How many folders have a note.
    pub fn count(&self) -> AppResult<u32> {
        self.with(|c| c.query_row("SELECT COUNT(*) FROM notes", [], |r| r.get(0)))
    }

    /// Settings → Advanced → Clear all folder notes.
    pub fn clear(&self) -> AppResult<()> {
        self.with(|c| c.execute("DELETE FROM notes", []).map(|_| ()))
    }
}

fn setup(c: &Connection) -> rusqlite::Result<()> {
    c.execute_batch(
        "CREATE TABLE IF NOT EXISTS notes (
            path    TEXT PRIMARY KEY NOT NULL,
            text    TEXT NOT NULL,
            updated INTEGER NOT NULL
         );
         PRAGMA user_version = 1;",
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn p(parts: &[&str]) -> String {
        let s = MAIN_SEPARATOR.to_string();
        format!("{s}{}", parts.join(&s))
    }

    #[test]
    fn set_get_and_blank_removes() {
        let n = Notes::in_memory();
        assert_eq!(n.get("/a").unwrap(), "");
        n.set("/a", "hello", 1).unwrap();
        n.set("/a", "hello again", 2).unwrap();
        assert_eq!(n.get("/a").unwrap(), "hello again");
        assert_eq!(n.count().unwrap(), 1);
        n.set("/a", "  \n ", 3).unwrap();
        assert_eq!(n.get("/a").unwrap(), "");
        assert_eq!(n.count().unwrap(), 0);
    }

    #[test]
    fn longer_than_300_characters_is_refused() {
        let n = Notes::in_memory();
        n.set("/a", &"é".repeat(300), 1).unwrap(); // characters, not bytes
        let e = n.set("/a", &"x".repeat(301), 1).unwrap_err();
        assert_eq!(e.kind, ErrorKind::InvalidName);
        assert_eq!(n.get("/a").unwrap().chars().count(), 300);
    }

    #[test]
    fn notes_follow_a_moved_folder_and_its_children_but_not_lookalikes() {
        let n = Notes::in_memory();
        n.set(&p(&["a", "b"]), "b", 1).unwrap();
        n.set(&p(&["a", "b", "c"]), "c", 1).unwrap();
        n.set(&p(&["a", "bc"]), "lookalike", 1).unwrap();
        n.set(&p(&["x"]), "old note at the destination", 1).unwrap();
        n.move_path(&p(&["a", "b"]), &p(&["x"])).unwrap();
        assert_eq!(n.get(&p(&["x"])).unwrap(), "b");
        assert_eq!(n.get(&p(&["x", "c"])).unwrap(), "c");
        assert_eq!(n.get(&p(&["a", "b"])).unwrap(), "");
        assert_eq!(n.get(&p(&["a", "bc"])).unwrap(), "lookalike");
    }

    #[test]
    fn forget_removes_a_folder_and_what_was_inside() {
        let n = Notes::in_memory();
        n.set(&p(&["a"]), "a", 1).unwrap();
        n.set(&p(&["a", "b"]), "b", 1).unwrap();
        n.set(&p(&["ab"]), "keep", 1).unwrap();
        n.forget(&[p(&["a"])]).unwrap();
        assert_eq!(n.count().unwrap(), 1);
        n.clear().unwrap();
        assert_eq!(n.count().unwrap(), 0);
    }

    #[test]
    fn opens_a_file_and_keeps_notes_between_runs() {
        let d = tempfile::tempdir().unwrap();
        let f = d.path().join("deeper").join("notes.db");
        Notes::open(&f).set("/a", "kept", 1).unwrap();
        assert_eq!(Notes::open(&f).get("/a").unwrap(), "kept");
    }

    #[test]
    fn an_unopenable_database_just_turns_notes_off() {
        let n = Notes::default();
        assert_eq!(n.get("/a").unwrap_err().kind, ErrorKind::Unsupported);
    }
}
