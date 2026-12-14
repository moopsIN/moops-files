//! Changing files: create, rename, copy / move (with progress and cancel), delete forever.

use crate::error::{AppError, AppResult, ErrorKind};
use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

/// Characters no file name may contain on any of our platforms.
const BAD_CHARS: &[char] = &['/', '\\', ':', '*', '?', '"', '<', '>', '|', '\0'];

/// Validate a single file or folder name typed by the user.
pub fn validate_name(name: &str) -> AppResult<&str> {
    let n = name.trim();
    if n.is_empty() || n == "." || n == ".." {
        return Err(AppError::new(
            ErrorKind::InvalidName,
            "Names can’t be empty",
        ));
    }
    if let Some(c) = n.chars().find(|c| BAD_CHARS.contains(c) || c.is_control()) {
        let shown = if c.is_control() {
            "control characters".to_string()
        } else {
            format!("“{c}”")
        };
        return Err(AppError::new(
            ErrorKind::InvalidName,
            format!("Names can’t contain {shown}"),
        ));
    }
    if n.len() > 255 {
        return Err(AppError::new(
            ErrorKind::InvalidName,
            "That name is too long",
        ));
    }
    Ok(n)
}

fn split_ext(name: &str, is_dir: bool) -> (&str, &str) {
    match name.rfind('.') {
        Some(i) if i > 0 && !is_dir => (&name[..i], &name[i..]),
        _ => (name, ""),
    }
}

/// A free name in `dir` for a copy of `name`: "a.txt" → "a copy.txt" → "a copy 2.txt".
pub fn copy_name(dir: &Path, name: &str, is_dir: bool) -> String {
    if !dir.join(name).exists() {
        return name.to_string();
    }
    let (base, ext) = split_ext(name, is_dir);
    (1..)
        .map(|k| {
            if k == 1 {
                format!("{base} copy{ext}")
            } else {
                format!("{base} copy {k}{ext}")
            }
        })
        .find(|c| !dir.join(c).exists())
        .expect("unbounded")
}

/// A free name for something new: "untitled folder" → "untitled folder 2".
pub fn numbered_name(dir: &Path, name: &str, is_dir: bool) -> String {
    if !dir.join(name).exists() {
        return name.to_string();
    }
    let (base, ext) = split_ext(name, is_dir);
    (2..)
        .map(|k| format!("{base} {k}{ext}"))
        .find(|c| !dir.join(c).exists())
        .expect("unbounded")
}

pub fn create_dir(parent: &Path, name: &str) -> AppResult<PathBuf> {
    let name = numbered_name(parent, validate_name(name)?, true);
    let p = parent.join(name);
    fs::create_dir(&p)?;
    Ok(p)
}

pub fn create_file(parent: &Path, name: &str) -> AppResult<PathBuf> {
    let name = numbered_name(parent, validate_name(name)?, false);
    let p = parent.join(name);
    fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&p)?;
    Ok(p)
}

pub fn rename(path: &Path, new_name: &str) -> AppResult<PathBuf> {
    let new_name = validate_name(new_name)?;
    let parent = path
        .parent()
        .ok_or_else(|| AppError::new(ErrorKind::InvalidPath, "Can’t rename a drive"))?;
    let target = parent.join(new_name);
    let same_entry = path
        .file_name()
        .is_some_and(|n| n.to_string_lossy().eq_ignore_ascii_case(new_name));
    // A case-only change on a case-insensitive disk "exists" already; allow it.
    if target.exists() && !same_entry {
        return Err(AppError::new(
            ErrorKind::AlreadyExists,
            format!("“{new_name}” already exists here"),
        ));
    }
    fs::rename(path, &target)?;
    Ok(target)
}

pub fn delete_permanently(paths: &[PathBuf]) -> AppResult<()> {
    for p in paths {
        let meta = fs::symlink_metadata(p)?;
        if meta.is_dir() {
            fs::remove_dir_all(p)?
        } else {
            fs::remove_file(p)?
        }
    }
    Ok(())
}

// ---------- copy / move ----------

#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Mode {
    Copy,
    Move,
}

/// Called with (bytes done, bytes total, current file name) at most every ~80 ms.
pub type Progress<'a> = &'a mut dyn FnMut(u64, u64, &str);

fn tree_size(p: &Path) -> u64 {
    match fs::symlink_metadata(p) {
        Ok(m) if m.is_dir() => fs::read_dir(p)
            .map(|rd| {
                rd.filter_map(Result::ok)
                    .map(|e| tree_size(&e.path()))
                    .sum()
            })
            .unwrap_or(0),
        Ok(m) => m.len(),
        Err(_) => 0,
    }
}

struct Copier<'a> {
    done: u64,
    total: u64,
    last: Instant,
    cancel: &'a AtomicBool,
    progress: Progress<'a>,
}

impl Copier<'_> {
    fn check(&self) -> AppResult<()> {
        if self.cancel.load(Ordering::Relaxed) {
            Err(AppError::new(ErrorKind::Cancelled, "Cancelled"))
        } else {
            Ok(())
        }
    }

    fn tick(&mut self, name: &str, force: bool) {
        if force || self.last.elapsed() >= Duration::from_millis(80) {
            self.last = Instant::now();
            (self.progress)(self.done, self.total, name);
        }
    }

    fn copy_tree(&mut self, src: &Path, dst: &Path) -> AppResult<()> {
        self.check()?;
        let meta = fs::symlink_metadata(src)?;
        let name = src
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_default();
        if meta.file_type().is_symlink() {
            #[cfg(unix)]
            std::os::unix::fs::symlink(fs::read_link(src)?, dst)?;
            #[cfg(not(unix))]
            fs::copy(src, dst)?;
        } else if meta.is_dir() {
            fs::create_dir(dst)?;
            for e in fs::read_dir(src)? {
                let e = e?;
                self.copy_tree(&e.path(), &dst.join(e.file_name()))?;
            }
        } else {
            let mut from = fs::File::open(src)?;
            let mut to = fs::OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(dst)?;
            let mut buf = vec![0u8; 1 << 20];
            loop {
                self.check()?;
                let n = from.read(&mut buf)?;
                if n == 0 {
                    break;
                }
                to.write_all(&buf[..n])?;
                self.done += n as u64;
                self.tick(&name, false);
            }
            to.set_permissions(meta.permissions())?;
        }
        Ok(())
    }
}

/// Copy or move `sources` into `dest`. Returns the new paths.
/// Name clashes get "name copy", "name copy 2"... Moving within the same folder is a no-op.
pub fn transfer(
    sources: &[PathBuf],
    dest: &Path,
    mode: Mode,
    cancel: &AtomicBool,
    progress: Progress,
) -> AppResult<Vec<PathBuf>> {
    if !dest.is_dir() {
        return Err(AppError::new(
            ErrorKind::NotADirectory,
            "You can only paste into a folder",
        ));
    }
    let dest_real = fs::canonicalize(dest)?;
    for src in sources {
        let src_real = fs::canonicalize(src)?;
        if src_real.is_dir()
            && dest_real.starts_with(&src_real)
            && !(mode == Mode::Move && src_real.parent() == Some(&dest_real))
        {
            return Err(AppError::new(
                ErrorKind::InvalidPath,
                "A folder can’t go inside itself",
            ));
        }
    }
    let total = if mode == Mode::Copy {
        sources.iter().map(|s| tree_size(s)).sum()
    } else {
        0
    };
    let mut c = Copier {
        done: 0,
        total,
        last: Instant::now(),
        cancel,
        progress,
    };
    let mut out = Vec::new();
    for src in sources {
        let name = src
            .file_name()
            .ok_or_else(|| AppError::new(ErrorKind::InvalidPath, "Can’t copy a drive"))?;
        let name = name.to_string_lossy();
        if mode == Mode::Move
            && src.parent().map(fs::canonicalize).transpose()?.as_deref()
                == Some(dest_real.as_path())
        {
            out.push(src.clone());
            continue;
        }
        let is_dir = fs::symlink_metadata(src)?.is_dir();
        let target = dest.join(copy_name(dest, &name, is_dir));
        match mode {
            Mode::Copy => {
                if let Err(e) = c.copy_tree(src, &target) {
                    let _ = delete_permanently(std::slice::from_ref(&target)); // no half-copied leftovers
                    return Err(e);
                }
            }
            Mode::Move => {
                if fs::rename(src, &target).is_err() {
                    // Different drive: copy, then remove the original.
                    c.total += tree_size(src);
                    if let Err(e) = c.copy_tree(src, &target) {
                        let _ = delete_permanently(std::slice::from_ref(&target));
                        return Err(e);
                    }
                    delete_permanently(std::slice::from_ref(src))?;
                }
            }
        }
        out.push(target);
    }
    c.tick("", true);
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    fn write(p: &Path, bytes: &[u8]) {
        fs::write(p, bytes).unwrap();
    }
    fn noop() -> impl FnMut(u64, u64, &str) {
        |_, _, _| {}
    }

    #[test]
    fn validates_names() {
        assert_eq!(validate_name("  ok.txt ").unwrap(), "ok.txt");
        for bad in ["", "  ", ".", "..", "a/b", "a\\b", "a:b", "x?", "tab\tname"] {
            assert_eq!(
                validate_name(bad).unwrap_err().kind,
                ErrorKind::InvalidName,
                "{bad:?}"
            );
        }
        assert!(validate_name(&"a".repeat(256)).is_err());
    }

    #[test]
    fn picks_free_copy_and_numbered_names() {
        let d = tempdir().unwrap();
        assert_eq!(copy_name(d.path(), "a.txt", false), "a.txt");
        write(&d.path().join("a.txt"), b"");
        assert_eq!(copy_name(d.path(), "a.txt", false), "a copy.txt");
        write(&d.path().join("a copy.txt"), b"");
        assert_eq!(copy_name(d.path(), "a.txt", false), "a copy 2.txt");
        fs::create_dir(d.path().join("v1.2")).unwrap();
        assert_eq!(copy_name(d.path(), "v1.2", true), "v1.2 copy"); // folders keep dots
        assert_eq!(numbered_name(d.path(), "a.txt", false), "a 2.txt");
    }

    #[test]
    fn creates_folders_and_files_with_free_names() {
        let d = tempdir().unwrap();
        assert!(
            create_dir(d.path(), "untitled folder")
                .unwrap()
                .ends_with("untitled folder")
        );
        assert!(
            create_dir(d.path(), "untitled folder")
                .unwrap()
                .ends_with("untitled folder 2")
        );
        assert!(
            create_file(d.path(), "untitled.txt")
                .unwrap()
                .ends_with("untitled.txt")
        );
        assert!(
            create_file(d.path(), "untitled.txt")
                .unwrap()
                .ends_with("untitled 2.txt")
        );
        assert_eq!(
            create_dir(d.path(), "a/b").unwrap_err().kind,
            ErrorKind::InvalidName
        );
    }

    #[test]
    fn renames_and_refuses_clashes() {
        let d = tempdir().unwrap();
        let a = d.path().join("a.txt");
        write(&a, b"1");
        write(&d.path().join("b.txt"), b"2");
        assert_eq!(
            rename(&a, "b.txt").unwrap_err().kind,
            ErrorKind::AlreadyExists
        );
        let c = rename(&a, "c.txt").unwrap();
        assert_eq!(fs::read(&c).unwrap(), b"1");
        let upper = rename(&c, "C.txt").unwrap(); // case-only change works
        assert!(upper.ends_with("C.txt"));
    }

    #[test]
    fn copies_trees_with_progress_and_clash_names() {
        let d = tempdir().unwrap();
        let src = d.path().join("src");
        fs::create_dir_all(src.join("inner")).unwrap();
        write(&src.join("inner/f.bin"), &[7u8; 3000]);
        let dest = d.path().join("dest");
        fs::create_dir(&dest).unwrap();
        let cancel = AtomicBool::new(false);
        let mut last = (0, 0);
        let mut seen = |done: u64, total: u64, _: &str| last = (done, total);
        let out = transfer(
            std::slice::from_ref(&src),
            &dest,
            Mode::Copy,
            &cancel,
            &mut seen,
        )
        .unwrap();
        assert_eq!(out, vec![dest.join("src")]);
        assert_eq!(fs::read(dest.join("src/inner/f.bin")).unwrap().len(), 3000);
        assert_eq!(last, (3000, 3000));
        let again = transfer(
            std::slice::from_ref(&src),
            &dest,
            Mode::Copy,
            &cancel,
            &mut noop(),
        )
        .unwrap();
        assert_eq!(again, vec![dest.join("src copy")]);
        assert!(src.exists());
    }

    #[test]
    fn moves_and_skips_same_folder() {
        let d = tempdir().unwrap();
        let f = d.path().join("f.txt");
        write(&f, b"x");
        let sub = d.path().join("sub");
        fs::create_dir(&sub).unwrap();
        let cancel = AtomicBool::new(false);
        assert_eq!(
            transfer(
                std::slice::from_ref(&f),
                d.path(),
                Mode::Move,
                &cancel,
                &mut noop()
            )
            .unwrap(),
            vec![f.clone()]
        );
        let out = transfer(
            std::slice::from_ref(&f),
            &sub,
            Mode::Move,
            &cancel,
            &mut noop(),
        )
        .unwrap();
        assert_eq!(out, vec![sub.join("f.txt")]);
        assert!(!f.exists() && sub.join("f.txt").exists());
    }

    #[test]
    fn refuses_folder_into_itself() {
        let d = tempdir().unwrap();
        let a = d.path().join("a");
        fs::create_dir_all(a.join("b")).unwrap();
        let cancel = AtomicBool::new(false);
        for mode in [Mode::Copy, Mode::Move] {
            let e = transfer(
                std::slice::from_ref(&a),
                &a.join("b"),
                mode,
                &cancel,
                &mut noop(),
            )
            .unwrap_err();
            assert_eq!(e.kind, ErrorKind::InvalidPath);
        }
        // Duplicating a folder next to itself is fine.
        assert!(
            transfer(
                std::slice::from_ref(&a),
                d.path(),
                Mode::Copy,
                &cancel,
                &mut noop()
            )
            .unwrap()[0]
                .ends_with("a copy")
        );
    }

    #[test]
    fn cancelling_leaves_no_partial_copy() {
        let d = tempdir().unwrap();
        let src = d.path().join("big");
        fs::create_dir(&src).unwrap();
        write(&src.join("a.bin"), &[1u8; 4096]);
        let dest = d.path().join("dest");
        fs::create_dir(&dest).unwrap();
        let cancel = AtomicBool::new(true); // user pressed Cancel
        let e = transfer(
            std::slice::from_ref(&src),
            &dest,
            Mode::Copy,
            &cancel,
            &mut noop(),
        )
        .unwrap_err();
        assert_eq!(e.kind, ErrorKind::Cancelled);
        assert!(!dest.join("big").exists(), "partial copy removed");
        assert!(src.join("a.bin").exists(), "source untouched");
    }

    #[test]
    fn deletes_permanently() {
        let d = tempdir().unwrap();
        let f = d.path().join("f");
        let g = d.path().join("g");
        write(&f, b"");
        fs::create_dir_all(g.join("h")).unwrap();
        delete_permanently(&[f.clone(), g.clone()]).unwrap();
        assert!(!f.exists() && !g.exists());
        assert_eq!(
            delete_permanently(&[f]).unwrap_err().kind,
            ErrorKind::NotFound
        );
    }
}
