//! Archives with built-in Rust libraries (decided 2026-12-15; see docs/architecture.md).
//! Create: zip everywhere, tar.gz too (the UI offers it on Linux). Extract: zip, tar, tar.gz/tgz,
//! tar.xz/txz, tar.bz2/tbz2, 7z. No RAR.
//!
//! Extraction runs into a hidden staging folder next to the archive, refuses entries that would
//! land outside it, then applies the smart-folder rule: one top-level folder → that folder;
//! otherwise a folder named after the archive. A failed or cancelled run leaves nothing behind.

use crate::error::{AppError, AppResult, ErrorKind};
use crate::ops::{Progress, numbered_name};
use serde::Deserialize;
use std::fs::{self, File};
use std::io::{self, BufReader, BufWriter, Read, Seek, Write};
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Format {
    Zip,
    Tar,
    TarGz,
    TarXz,
    TarBz2,
    SevenZ,
}

/// Which archive format a file name means, if any.
pub fn detect(name: &str) -> Option<Format> {
    let n = name.to_ascii_lowercase();
    let ends = |s: &str| n.ends_with(s);
    Some(if ends(".zip") {
        Format::Zip
    } else if ends(".tar.gz") || ends(".tgz") {
        Format::TarGz
    } else if ends(".tar.xz") || ends(".txz") {
        Format::TarXz
    } else if ends(".tar.bz2") || ends(".tbz2") || ends(".tbz") {
        Format::TarBz2
    } else if ends(".tar") {
        Format::Tar
    } else if ends(".7z") {
        Format::SevenZ
    } else {
        return None;
    })
}

/// "photos.tar.gz" → "photos".
pub fn base_name(name: &str) -> String {
    let lower = name.to_ascii_lowercase();
    for suf in [
        ".tar.gz", ".tar.xz", ".tar.bz2", ".tgz", ".txz", ".tbz2", ".tbz", ".tar", ".zip", ".7z",
    ] {
        if lower.ends_with(suf) && name.len() > suf.len() {
            return name[..name.len() - suf.len()].to_string();
        }
    }
    name.to_string()
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum CreateFormat {
    Zip,
    Targz,
}

fn cancelled() -> AppError {
    AppError::new(ErrorKind::Cancelled, "Cancelled")
}

fn unsafe_entry() -> AppError {
    AppError::new(
        ErrorKind::InvalidPath,
        "This archive tries to put files outside its folder, so it wasn’t extracted",
    )
}

/// Reports progress at most every ~80 ms and checks for Cancel.
struct Meter<'a> {
    done: u64,
    total: u64,
    last: Instant,
    cancel: &'a AtomicBool,
    progress: Progress<'a>,
}

impl Meter<'_> {
    fn check(&self) -> AppResult<()> {
        if self.cancel.load(Ordering::Relaxed) {
            Err(cancelled())
        } else {
            Ok(())
        }
    }
    fn add(&mut self, n: u64, name: &str) {
        self.done += n;
        if self.last.elapsed() >= Duration::from_millis(80) {
            self.last = Instant::now();
            (self.progress)(self.done.min(self.total), self.total, name);
        }
    }
    fn finish(&mut self) {
        (self.progress)(self.total, self.total, "");
    }
    /// Copy with progress and Cancel checks.
    fn copy(&mut self, from: &mut dyn Read, to: &mut dyn Write, name: &str) -> AppResult<()> {
        let mut buf = vec![0u8; 256 * 1024];
        loop {
            self.check()?;
            let n = from.read(&mut buf)?;
            if n == 0 {
                return Ok(());
            }
            to.write_all(&buf[..n])?;
            self.add(n as u64, name);
        }
    }
}

fn tree_bytes(p: &Path) -> u64 {
    match fs::symlink_metadata(p) {
        Ok(m) if m.is_dir() => fs::read_dir(p)
            .map(|rd| {
                rd.filter_map(Result::ok)
                    .map(|e| tree_bytes(&e.path()))
                    .sum()
            })
            .unwrap_or(0),
        Ok(m) if m.is_file() => m.len(),
        _ => 0,
    }
}

/// All entries under `root`, as (absolute path, archive-relative path with '/').
fn walk(root: &Path, rel: &str, out: &mut Vec<(PathBuf, String)>) -> io::Result<()> {
    out.push((root.to_path_buf(), rel.to_string()));
    let meta = fs::symlink_metadata(root)?;
    if meta.is_dir() {
        let mut kids: Vec<_> = fs::read_dir(root)?.filter_map(Result::ok).collect();
        kids.sort_by_key(|e| e.file_name());
        for e in kids {
            let name = e.file_name().to_string_lossy().into_owned();
            walk(&e.path(), &format!("{rel}/{name}"), out)?;
        }
    }
    Ok(())
}

#[cfg(unix)]
fn mode_of(m: &fs::Metadata) -> u32 {
    use std::os::unix::fs::PermissionsExt;
    m.permissions().mode() & 0o7777
}
#[cfg(not(unix))]
fn mode_of(m: &fs::Metadata) -> u32 {
    if m.is_dir() {
        0o755
    } else if m.permissions().readonly() {
        0o444
    } else {
        0o644
    }
}

// ---------- create ----------

/// Compress `sources` into a new archive in `dest_dir`. Returns the archive's path.
/// One item → "name.zip"; several → "Archive.zip"; free names ("Archive 2.zip") if taken.
pub fn compress(
    sources: &[PathBuf],
    dest_dir: &Path,
    fmt: CreateFormat,
    cancel: &AtomicBool,
    progress: Progress,
) -> AppResult<PathBuf> {
    if sources.is_empty() {
        return Err(AppError::new(ErrorKind::InvalidPath, "Nothing to compress"));
    }
    let ext = match fmt {
        CreateFormat::Zip => ".zip",
        CreateFormat::Targz => ".tar.gz",
    };
    let stem = if sources.len() == 1 {
        sources[0]
            .file_name()
            .map_or_else(|| "Archive".into(), |n| n.to_string_lossy().into_owned())
    } else {
        "Archive".into()
    };
    let name = numbered_archive_name(dest_dir, &stem, ext);
    let target = dest_dir.join(&name);
    let part = dest_dir.join(format!(".{name}.part"));
    let mut meter = Meter {
        done: 0,
        total: sources.iter().map(|s| tree_bytes(s)).sum(),
        last: Instant::now(),
        cancel,
        progress,
    };
    let result = (|| -> AppResult<()> {
        let mut entries = Vec::new();
        for s in sources {
            let rel = s
                .file_name()
                .ok_or_else(|| AppError::new(ErrorKind::InvalidPath, "Can’t compress a drive"))?
                .to_string_lossy()
                .into_owned();
            walk(s, &rel, &mut entries)?;
        }
        let file = BufWriter::new(File::create(&part)?);
        match fmt {
            CreateFormat::Zip => write_zip(file, &entries, &mut meter)?,
            CreateFormat::Targz => write_targz(file, &entries, &mut meter)?,
        }
        fs::rename(&part, &target)?;
        Ok(())
    })();
    if let Err(e) = result {
        let _ = fs::remove_file(&part);
        return Err(e);
    }
    meter.finish();
    Ok(target)
}

/// "Archive.zip" → "Archive 2.zip" (keeps double extensions like .tar.gz together).
fn numbered_archive_name(dir: &Path, stem: &str, ext: &str) -> String {
    if !dir.join(format!("{stem}{ext}")).exists() {
        return format!("{stem}{ext}");
    }
    (2..)
        .map(|k| format!("{stem} {k}{ext}"))
        .find(|n| !dir.join(n).exists())
        .expect("unbounded")
}

fn write_zip<W: Write + Seek>(
    out: W,
    entries: &[(PathBuf, String)],
    meter: &mut Meter,
) -> AppResult<()> {
    use zip::CompressionMethod;
    use zip::write::SimpleFileOptions;
    let zerr = |e: zip::result::ZipError| {
        AppError::new(ErrorKind::Io, format!("Couldn’t write the zip: {e}"))
    };
    let mut zw = zip::ZipWriter::new(out);
    for (abs, rel) in entries {
        meter.check()?;
        let meta = fs::symlink_metadata(abs)?;
        let opts = SimpleFileOptions::default()
            .compression_method(CompressionMethod::Deflated)
            .unix_permissions(mode_of(&meta));
        if meta.file_type().is_symlink() {
            let target = fs::read_link(abs)?;
            zw.add_symlink(rel, target.to_string_lossy(), opts)
                .map_err(zerr)?;
        } else if meta.is_dir() {
            zw.add_directory(format!("{rel}/"), opts).map_err(zerr)?;
        } else {
            zw.start_file(rel, opts.large_file(meta.len() >= u32::MAX as u64))
                .map_err(zerr)?;
            meter.copy(&mut File::open(abs)?, &mut zw, rel)?;
        }
    }
    zw.finish().map_err(zerr)?;
    Ok(())
}

fn write_targz<W: Write>(
    out: W,
    entries: &[(PathBuf, String)],
    meter: &mut Meter,
) -> AppResult<()> {
    let gz = flate2::write::GzEncoder::new(out, flate2::Compression::default());
    let mut tb = tar::Builder::new(gz);
    tb.follow_symlinks(false);
    for (abs, rel) in entries {
        meter.check()?;
        let meta = fs::symlink_metadata(abs)?;
        let mut h = tar::Header::new_gnu();
        h.set_metadata(&meta);
        if meta.file_type().is_symlink() {
            h.set_entry_type(tar::EntryType::Symlink);
            h.set_size(0);
            tb.append_link(&mut h, rel, fs::read_link(abs)?)?;
        } else if meta.is_dir() {
            h.set_entry_type(tar::EntryType::Directory);
            h.set_size(0);
            tb.append_data(&mut h, format!("{rel}/"), io::empty())?;
        } else {
            let mut f = File::open(abs)?;
            let mut buf = Vec::with_capacity(meta.len() as usize);
            meter.copy(&mut f, &mut buf, rel)?;
            tb.append_data(&mut h, rel, buf.as_slice())?;
        }
    }
    tb.into_inner()?.finish()?.flush()?;
    Ok(())
}

// ---------- extract ----------

/// Join an archive entry path onto `root`, refusing anything that could escape it.
pub fn safe_join(root: &Path, entry: &Path) -> Option<PathBuf> {
    let mut out = root.to_path_buf();
    let mut any = false;
    for c in entry.components() {
        match c {
            Component::Normal(p) => {
                out.push(p);
                any = true;
            }
            Component::CurDir => {}
            _ => return None, // "..", "/", "C:\"
        }
    }
    any.then_some(out)
}

/// A symlink target is allowed only if it stays inside `root` (relative, no climbing out).
fn link_stays_inside(root: &Path, link_at: &Path, target: &Path) -> bool {
    if target.is_absolute() {
        return false;
    }
    let mut cur = link_at.parent().unwrap_or(root).to_path_buf();
    for c in target.components() {
        match c {
            Component::Normal(p) => cur.push(p),
            Component::ParentDir => {
                if !cur.pop() || !cur.starts_with(root) {
                    return false;
                }
            }
            Component::CurDir => {}
            _ => return false,
        }
    }
    cur.starts_with(root)
}

#[cfg(unix)]
fn make_symlink(target: &Path, at: &Path) -> io::Result<()> {
    std::os::unix::fs::symlink(target, at)
}
#[cfg(not(unix))]
fn make_symlink(_target: &Path, _at: &Path) -> io::Result<()> {
    Ok(()) // Windows needs special rights for symlinks; skip them
}

#[cfg(unix)]
fn set_mode(p: &Path, mode: u32) {
    use std::os::unix::fs::PermissionsExt;
    if mode != 0 {
        let _ = fs::set_permissions(p, fs::Permissions::from_mode(mode & 0o777));
    }
}
#[cfg(not(unix))]
fn set_mode(_p: &Path, _mode: u32) {}

fn write_file(
    root: &Path,
    rel: &Path,
    data: &mut dyn Read,
    mode: u32,
    meter: &mut Meter,
) -> AppResult<()> {
    let dest = safe_join(root, rel).ok_or_else(unsafe_entry)?;
    if let Some(parent) = dest.parent() {
        fs::create_dir_all(parent)?;
    }
    let mut f = BufWriter::new(File::create(&dest)?);
    meter.copy(data, &mut f, &rel.to_string_lossy())?;
    f.flush()?;
    drop(f);
    set_mode(&dest, mode);
    Ok(())
}

/// Extract `archive` next to itself. Returns the folder (or single top-level folder) created.
pub fn extract(archive: &Path, cancel: &AtomicBool, progress: Progress) -> AppResult<PathBuf> {
    let file_name = archive
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    let fmt = detect(&file_name).ok_or_else(|| {
        AppError::new(
            ErrorKind::Unsupported,
            "Files by Moops can’t open this kind of archive",
        )
    })?;
    let parent = archive
        .parent()
        .ok_or_else(|| AppError::new(ErrorKind::InvalidPath, "No folder to extract into"))?;
    let staging = parent.join(format!(
        ".moops-extract-{}",
        std::process::id() as u64 * 1000 + (Instant::now().elapsed().subsec_nanos() as u64 % 1000)
    ));
    fs::create_dir(&staging)?;
    let mut meter = Meter {
        done: 0,
        total: fs::metadata(archive)?.len(),
        last: Instant::now(),
        cancel,
        progress,
    };
    let result = (|| -> AppResult<PathBuf> {
        match fmt {
            Format::Zip => extract_zip(archive, &staging, &mut meter)?,
            Format::SevenZ => extract_7z(archive, &staging, &mut meter)?,
            Format::Tar => extract_tar(&mut Counted::open(archive)?, &staging, &mut meter)?,
            Format::TarGz => extract_tar(
                &mut flate2::read::GzDecoder::new(Counted::open(archive)?),
                &staging,
                &mut meter,
            )?,
            Format::TarBz2 => extract_tar(
                &mut bzip2_rs::DecoderReader::new(Counted::open(archive)?),
                &staging,
                &mut meter,
            )?,
            Format::TarXz => {
                // lzma-rs decompresses whole streams; go through a temp file in staging.
                let tmp = staging.join(".moops.tar");
                {
                    let mut input = BufReader::new(File::open(archive)?);
                    let mut out = BufWriter::new(File::create(&tmp)?);
                    lzma_rs::xz_decompress(&mut input, &mut out).map_err(|e| {
                        AppError::new(ErrorKind::Io, format!("Couldn’t read the .xz: {e}"))
                    })?;
                    out.flush()?;
                }
                meter.check()?;
                meter.total = fs::metadata(&tmp)?.len();
                extract_tar(&mut Counted::open(&tmp)?, &staging, &mut meter)?;
                fs::remove_file(&tmp)?;
            }
        }
        place(&staging, parent, &base_name(&file_name))
    })();
    if result.is_err() {
        let _ = fs::remove_dir_all(&staging);
    }
    if result.is_ok() {
        meter.finish();
    }
    result
}

/// Smart folder: one top-level folder → move it out as-is; otherwise rename staging after the archive.
fn place(staging: &Path, parent: &Path, base: &str) -> AppResult<PathBuf> {
    let top: Vec<_> = fs::read_dir(staging)?.filter_map(Result::ok).collect();
    if top.len() == 1 && top[0].file_type()?.is_dir() {
        let name = top[0].file_name().to_string_lossy().into_owned();
        let dest = parent.join(numbered_name(parent, &name, true));
        fs::rename(top[0].path(), &dest)?;
        fs::remove_dir(staging)?;
        return Ok(dest);
    }
    let dest = parent.join(numbered_name(
        parent,
        if base.is_empty() { "Archive" } else { base },
        true,
    ));
    fs::rename(staging, &dest)?;
    Ok(dest)
}

/// A file reader that counts bytes for progress (tar formats stream through it).
struct Counted {
    inner: BufReader<File>,
    pub read: u64,
}
impl Counted {
    fn open(p: &Path) -> io::Result<Self> {
        Ok(Self {
            inner: BufReader::new(File::open(p)?),
            read: 0,
        })
    }
}
impl Read for Counted {
    fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
        let n = self.inner.read(buf)?;
        self.read += n as u64;
        Ok(n)
    }
}

fn extract_zip(archive: &Path, root: &Path, meter: &mut Meter) -> AppResult<()> {
    let zerr = |e: zip::result::ZipError| {
        AppError::new(ErrorKind::Io, format!("Couldn’t read the zip: {e}"))
    };
    let mut za = zip::ZipArchive::new(BufReader::new(File::open(archive)?)).map_err(zerr)?;
    // Refuse the whole archive if any entry would escape (checked before writing anything).
    for i in 0..za.len() {
        if za.by_index_raw(i).map_err(zerr)?.enclosed_name().is_none() {
            return Err(unsafe_entry());
        }
    }
    meter.total = (0..za.len())
        .filter_map(|i| za.by_index_raw(i).ok().map(|f| f.size()))
        .sum::<u64>()
        .max(1);
    for i in 0..za.len() {
        meter.check()?;
        let mut f = za.by_index(i).map_err(zerr)?;
        let rel = f.enclosed_name().ok_or_else(unsafe_entry)?;
        if f.is_dir() {
            fs::create_dir_all(safe_join(root, &rel).ok_or_else(unsafe_entry)?)?;
        } else if f.is_symlink() {
            let mut target = String::new();
            f.read_to_string(&mut target)?;
            let at = safe_join(root, &rel).ok_or_else(unsafe_entry)?;
            if link_stays_inside(root, &at, Path::new(&target)) {
                if let Some(p) = at.parent() {
                    fs::create_dir_all(p)?;
                }
                make_symlink(Path::new(&target), &at)?;
            }
        } else {
            let mode = f.unix_mode().unwrap_or(0);
            write_file(root, &rel, &mut f, mode, meter)?;
        }
    }
    Ok(())
}

fn extract_tar(reader: &mut dyn Read, root: &Path, meter: &mut Meter) -> AppResult<()> {
    let mut ar = tar::Archive::new(reader);
    for entry in ar.entries()? {
        meter.check()?;
        let mut e = entry?;
        let rel = e.path()?.into_owned();
        let at = safe_join(root, &rel).ok_or_else(unsafe_entry)?;
        let mode = e.header().mode().unwrap_or(0);
        match e.header().entry_type() {
            tar::EntryType::Directory => fs::create_dir_all(&at)?,
            tar::EntryType::Symlink => {
                if let Some(target) = e.link_name()?
                    && link_stays_inside(root, &at, &target)
                {
                    if let Some(p) = at.parent() {
                        fs::create_dir_all(p)?;
                    }
                    make_symlink(&target, &at)?;
                }
            }
            tar::EntryType::Regular | tar::EntryType::Continuous | tar::EntryType::GNUSparse => {
                write_file(root, &rel, &mut e, mode, meter)?
            }
            _ => {} // hard links, devices, fifos: skipped
        }
    }
    Ok(())
}

fn extract_7z(archive: &Path, root: &Path, meter: &mut Meter) -> AppResult<()> {
    let mut failure: Option<AppError> = None;
    let res =
        sevenz_rust2::decompress_file_with_extract_fn(archive, root, |entry, reader, _default| {
            let rel = PathBuf::from(entry.name().replace('\\', "/"));
            let mut step = || -> AppResult<()> {
                meter.check()?;
                let at = safe_join(root, &rel).ok_or_else(unsafe_entry)?;
                if entry.is_directory() {
                    fs::create_dir_all(at)?;
                } else {
                    write_file(root, &rel, reader, 0, meter)?;
                }
                Ok(())
            };
            match step() {
                Ok(()) => Ok(true),
                Err(e) => {
                    failure = Some(e);
                    Err(sevenz_rust2::Error::Other("stopped".into()))
                }
            }
        });
    if let Some(e) = failure {
        return Err(e);
    }
    res.map_err(|e| AppError::new(ErrorKind::Io, format!("Couldn’t read the 7z: {e}")))
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    fn noop() -> impl FnMut(u64, u64, &str) {
        |_, _, _| {}
    }
    fn go() -> AtomicBool {
        AtomicBool::new(false)
    }
    fn tree(root: &Path) {
        fs::create_dir_all(root.join("sub/deeper")).unwrap();
        fs::create_dir_all(root.join("empty")).unwrap();
        fs::write(root.join("a.txt"), b"alpha").unwrap();
        fs::write(root.join("sub/résumé.pdf"), vec![7u8; 70_000]).unwrap();
        fs::write(root.join("sub/deeper/日本.md"), b"deep").unwrap();
    }
    fn same_tree(a: &Path, b: &Path) {
        assert_eq!(
            fs::read(a.join("a.txt")).unwrap(),
            fs::read(b.join("a.txt")).unwrap()
        );
        assert_eq!(
            fs::read(a.join("sub/résumé.pdf")).unwrap(),
            fs::read(b.join("sub/résumé.pdf")).unwrap()
        );
        assert_eq!(fs::read(b.join("sub/deeper/日本.md")).unwrap(), b"deep");
        assert!(b.join("empty").is_dir());
    }

    #[test]
    fn detects_formats_and_base_names() {
        assert_eq!(detect("A.ZIP"), Some(Format::Zip));
        assert_eq!(detect("x.tgz"), Some(Format::TarGz));
        assert_eq!(detect("x.tar.xz"), Some(Format::TarXz));
        assert_eq!(detect("x.tbz2"), Some(Format::TarBz2));
        assert_eq!(detect("x.tar"), Some(Format::Tar));
        assert_eq!(detect("x.7z"), Some(Format::SevenZ));
        assert_eq!(detect("x.rar"), None);
        assert_eq!(base_name("photos.tar.gz"), "photos");
        assert_eq!(base_name("v1.2.zip"), "v1.2");
    }

    #[test]
    fn refuses_paths_that_escape() {
        let r = Path::new("/r");
        assert_eq!(
            safe_join(r, Path::new("a/b")),
            Some(PathBuf::from("/r/a/b"))
        );
        assert_eq!(safe_join(r, Path::new("./a")), Some(PathBuf::from("/r/a")));
        assert_eq!(safe_join(r, Path::new("../evil")), None);
        assert_eq!(safe_join(r, Path::new("a/../../evil")), None);
        assert_eq!(safe_join(r, Path::new("/etc/passwd")), None);
        assert!(link_stays_inside(
            r,
            Path::new("/r/a/link"),
            Path::new("../b")
        ));
        assert!(!link_stays_inside(
            r,
            Path::new("/r/a/link"),
            Path::new("../../etc")
        ));
        assert!(!link_stays_inside(
            r,
            Path::new("/r/link"),
            Path::new("/etc/passwd")
        ));
    }

    #[test]
    fn zip_round_trip_single_folder_extracts_as_is() {
        let d = tempdir().unwrap();
        let src = d.path().join("Project");
        tree(&src);
        let mut last = (0, 0);
        let mut seen = |done, total, _: &str| last = (done, total);
        let z = compress(
            std::slice::from_ref(&src),
            d.path(),
            CreateFormat::Zip,
            &go(),
            &mut seen,
        )
        .unwrap();
        assert!(z.ends_with("Project.zip"));
        assert_eq!(last.0, last.1);
        fs::rename(&src, d.path().join("Original")).unwrap();
        let out = extract(&z, &go(), &mut noop()).unwrap();
        assert_eq!(out, d.path().join("Project")); // one top-level folder → no double nesting
        same_tree(&d.path().join("Original"), &out);
        let again = extract(&z, &go(), &mut noop()).unwrap();
        assert_eq!(again, d.path().join("Project 2"));
    }

    #[test]
    fn several_items_make_archive_zip_and_extract_into_a_named_folder() {
        let d = tempdir().unwrap();
        fs::write(d.path().join("x.txt"), b"x").unwrap();
        fs::write(d.path().join("y.txt"), b"y").unwrap();
        let z = compress(
            &[d.path().join("x.txt"), d.path().join("y.txt")],
            d.path(),
            CreateFormat::Zip,
            &go(),
            &mut noop(),
        )
        .unwrap();
        assert!(z.ends_with("Archive.zip"));
        let z2 = compress(
            &[d.path().join("x.txt"), d.path().join("y.txt")],
            d.path(),
            CreateFormat::Zip,
            &go(),
            &mut noop(),
        )
        .unwrap();
        assert!(z2.ends_with("Archive 2.zip"));
        let out = extract(&z, &go(), &mut noop()).unwrap();
        assert_eq!(out, d.path().join("Archive")); // loose files → folder named after the archive
        assert_eq!(fs::read(out.join("y.txt")).unwrap(), b"y");
        assert!(!fs::read_dir(d.path()).unwrap().any(|e| {
            e.unwrap()
                .file_name()
                .to_string_lossy()
                .starts_with(".moops")
        }));
    }

    #[test]
    fn targz_round_trip() {
        let d = tempdir().unwrap();
        let src = d.path().join("Stuff");
        tree(&src);
        let t = compress(
            std::slice::from_ref(&src),
            d.path(),
            CreateFormat::Targz,
            &go(),
            &mut noop(),
        )
        .unwrap();
        assert!(t.ends_with("Stuff.tar.gz"));
        fs::rename(&src, d.path().join("Original")).unwrap();
        let out = extract(&t, &go(), &mut noop()).unwrap();
        same_tree(&d.path().join("Original"), &out);
    }

    fn plain_tar(root: &Path) -> Vec<u8> {
        let mut b = tar::Builder::new(Vec::new());
        b.append_dir_all("pkg", root).unwrap();
        b.into_inner().unwrap()
    }

    #[test]
    fn extracts_tar_xz_and_tar_bz2() {
        let d = tempdir().unwrap();
        let src = d.path().join("src");
        tree(&src);
        let raw = plain_tar(&src);
        let mut xz = Vec::new();
        lzma_rs::xz_compress(&mut raw.as_slice(), &mut xz).unwrap();
        fs::write(d.path().join("pkg.tar.xz"), xz).unwrap();
        let mut bz = bzip2::write::BzEncoder::new(Vec::new(), bzip2::Compression::default());
        bz.write_all(&raw).unwrap();
        fs::write(d.path().join("pkg.tbz2"), bz.finish().unwrap()).unwrap();
        fs::write(d.path().join("pkg.tar"), &raw).unwrap();
        for (file, folder) in [
            ("pkg.tar.xz", "pkg"),
            ("pkg.tbz2", "pkg 2"),
            ("pkg.tar", "pkg 3"),
        ] {
            let out = extract(&d.path().join(file), &go(), &mut noop()).unwrap();
            assert_eq!(out, d.path().join(folder), "{file}");
            same_tree(&src, &out);
        }
    }

    #[test]
    fn extracts_7z() {
        let d = tempdir().unwrap();
        let src = d.path().join("Seven");
        tree(&src);
        let z = d.path().join("Seven.7z");
        sevenz_rust2::compress_to_path(&src, &z).unwrap();
        let out = extract(&z, &go(), &mut noop()).unwrap();
        assert!(out.join("a.txt").exists() || out.join("Seven/a.txt").exists());
        let base = if out.join("a.txt").exists() {
            out.clone()
        } else {
            out.join("Seven")
        };
        assert_eq!(fs::read(base.join("sub/deeper/日本.md")).unwrap(), b"deep");
    }

    #[test]
    fn refuses_zip_with_escaping_entry_and_leaves_nothing() {
        let d = tempdir().unwrap();
        let z = d.path().join("evil.zip");
        let mut zw = zip::ZipWriter::new(File::create(&z).unwrap());
        zw.start_file("ok.txt", zip::write::SimpleFileOptions::default())
            .unwrap();
        zw.write_all(b"ok").unwrap();
        zw.start_file("../escaped.txt", zip::write::SimpleFileOptions::default())
            .unwrap();
        zw.write_all(b"bad").unwrap();
        zw.finish().unwrap();
        let e = extract(&z, &go(), &mut noop()).unwrap_err();
        assert_eq!(e.kind, ErrorKind::InvalidPath);
        assert!(!d.path().parent().unwrap().join("escaped.txt").exists());
        let names: Vec<_> = fs::read_dir(d.path())
            .unwrap()
            .map(|e| e.unwrap().file_name())
            .collect();
        assert_eq!(names, vec![std::ffi::OsString::from("evil.zip")]);
    }

    #[test]
    fn refuses_tar_with_escaping_entry() {
        let d = tempdir().unwrap();
        let mut h = tar::Header::new_old();
        let name = b"../escaped.txt";
        h.as_old_mut().name[..name.len()].copy_from_slice(name);
        h.set_size(3);
        h.set_mode(0o644);
        h.set_entry_type(tar::EntryType::Regular);
        h.set_cksum();
        let mut b = tar::Builder::new(Vec::new());
        b.append(&h, &b"bad"[..]).unwrap();
        fs::write(d.path().join("evil.tar"), b.into_inner().unwrap()).unwrap();
        assert_eq!(
            extract(&d.path().join("evil.tar"), &go(), &mut noop())
                .unwrap_err()
                .kind,
            ErrorKind::InvalidPath
        );
        assert!(!d.path().parent().unwrap().join("escaped.txt").exists());
    }

    #[test]
    fn cancel_leaves_nothing_behind() {
        let d = tempdir().unwrap();
        let src = d.path().join("Big");
        tree(&src);
        let stop = AtomicBool::new(true);
        assert_eq!(
            compress(
                std::slice::from_ref(&src),
                d.path(),
                CreateFormat::Zip,
                &stop,
                &mut noop()
            )
            .unwrap_err()
            .kind,
            ErrorKind::Cancelled
        );
        let z = compress(
            std::slice::from_ref(&src),
            d.path(),
            CreateFormat::Zip,
            &go(),
            &mut noop(),
        )
        .unwrap();
        assert_eq!(
            extract(&z, &stop, &mut noop()).unwrap_err().kind,
            ErrorKind::Cancelled
        );
        let names: Vec<String> = fs::read_dir(d.path())
            .unwrap()
            .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
            .collect();
        let mut names = names;
        names.sort();
        assert_eq!(names, vec!["Big", "Big.zip"]);
    }
}
