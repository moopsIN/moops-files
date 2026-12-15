//! Reading folders: entries, file kinds and hidden-file detection.

use crate::error::{AppError, AppResult, ErrorKind};
use serde::Serialize;
use std::fs::{self, Metadata};
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

/// File kind, decided from the extension so every OS agrees. Matches `Kind` in src/api.ts.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Dir,
    Img,
    Doc,
    Pdf,
    Code,
    /// Shell scripts (.sh, .ps1, .bat …): terminal icon.
    Script,
    Zip,
    Audio,
    Video,
    Sheet,
    Disk,
    Slides,
    Font,
    Model,
    Ebook,
    App,
    Database,
    Key,
    Calendar,
    Contact,
    Email,
    Web,
    /// Web links / shortcuts (.webloc, .url): globe icon.
    Url,
    Other,
}

pub fn kind_for(name: &str, is_dir: bool) -> Kind {
    let ext = match name.rsplit_once('.') {
        Some((base, ext)) if !base.is_empty() => ext.to_ascii_lowercase(),
        _ => return if is_dir { Kind::Dir } else { Kind::Other },
    };
    if is_dir {
        // macOS app bundles are folders, but people think of them as apps.
        return if ext == "app" { Kind::App } else { Kind::Dir };
    }
    match ext.as_str() {
        "png" | "jpg" | "jpeg" | "gif" | "webp" | "svg" | "heic" | "bmp" | "tif" | "tiff"
        | "ico" | "avif" | "psd" | "raw" | "cr2" | "nef" => Kind::Img,
        "txt" | "md" | "rtf" | "doc" | "docx" | "odt" | "pages" | "tex" | "log" => Kind::Doc,
        "pdf" => Kind::Pdf,
        "rs" | "ts" | "tsx" | "js" | "jsx" | "mjs" | "py" | "rb" | "go" | "java" | "kt"
        | "swift" | "c" | "h" | "cpp" | "hpp" | "cs" | "php" | "css" | "scss" | "json" | "toml"
        | "yaml" | "yml" | "xml" | "sql" | "lua" | "vue" | "svelte" => Kind::Code,
        "sh" | "zsh" | "bash" | "fish" | "ps1" | "bat" | "cmd" | "command" => Kind::Script,
        "zip" | "tar" | "gz" | "tgz" | "bz2" | "xz" | "7z" | "rar" | "zst" => Kind::Zip,
        "mp3" | "wav" | "flac" | "aac" | "m4a" | "ogg" | "opus" | "aiff" | "mid" => Kind::Audio,
        "mp4" | "mov" | "mkv" | "avi" | "webm" | "m4v" | "wmv" => Kind::Video,
        "xls" | "xlsx" | "csv" | "tsv" | "ods" | "numbers" => Kind::Sheet,
        "dmg" | "iso" | "img" | "vhd" | "vhdx" | "vmdk" => Kind::Disk,
        "ppt" | "pptx" | "key" | "odp" => Kind::Slides,
        "ttf" | "otf" | "woff" | "woff2" => Kind::Font,
        "obj" | "fbx" | "stl" | "blend" | "glb" | "gltf" | "3mf" | "usdz" => Kind::Model,
        "epub" | "mobi" | "azw3" => Kind::Ebook,
        "app" | "exe" | "msi" | "pkg" | "deb" | "rpm" | "appimage" | "apk" => Kind::App,
        "db" | "sqlite" | "sqlite3" | "mdb" | "accdb" => Kind::Database,
        "pem" | "crt" | "cer" | "pub" | "p12" | "pfx" | "gpg" | "asc" => Kind::Key,
        "ics" => Kind::Calendar,
        "vcf" => Kind::Contact,
        "eml" | "msg" | "mbox" => Kind::Email,
        "html" | "htm" | "xhtml" => Kind::Web,
        "webloc" | "url" => Kind::Url,
        _ => Kind::Other,
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    pub name: String,
    pub path: String,
    pub kind: Kind,
    /// Bytes; 0 for folders.
    pub size: u64,
    /// Unix time in ms; 0 if unknown.
    pub modified: i64,
    pub hidden: bool,
    pub is_symlink: bool,
    /// Can't be changed (read-only permissions) — shown as a lock badge.
    pub readonly: bool,
}

/// Dotfiles everywhere, plus the OS "hidden" flag on macOS and Windows.
pub fn is_hidden(name: &str, meta: Option<&Metadata>) -> bool {
    if name.starts_with('.') {
        return true;
    }
    let Some(_meta) = meta else { return false };
    #[cfg(target_os = "macos")]
    {
        use std::os::macos::fs::MetadataExt;
        const UF_HIDDEN: u32 = 0x8000;
        if _meta.st_flags() & UF_HIDDEN != 0 {
            return true;
        }
    }
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        const FILE_ATTRIBUTE_HIDDEN: u32 = 0x2;
        if _meta.file_attributes() & FILE_ATTRIBUTE_HIDDEN != 0 {
            return true;
        }
    }
    false
}

fn modified_ms(meta: &Metadata) -> i64 {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map_or(0, |d| d.as_millis() as i64)
}

pub fn entry_for(path: &Path) -> Option<Entry> {
    let name = path.file_name()?.to_string_lossy().into_owned();
    let link = fs::symlink_metadata(path).ok()?;
    let is_symlink = link.file_type().is_symlink();
    // Follow symlinks for kind and size; a broken link is shown as a plain "other" file.
    let meta = if is_symlink {
        fs::metadata(path).ok()
    } else {
        Some(link.clone())
    };
    let is_dir = meta.as_ref().is_some_and(Metadata::is_dir);
    Some(Entry {
        kind: kind_for(&name, is_dir),
        size: if is_dir {
            0
        } else {
            meta.as_ref().map_or(0, Metadata::len)
        },
        modified: modified_ms(meta.as_ref().unwrap_or(&link)),
        hidden: is_hidden(&name, Some(&link)),
        is_symlink,
        readonly: meta.as_ref().unwrap_or(&link).permissions().readonly(),
        path: path.to_string_lossy().into_owned(),
        name,
    })
}

/// Everything in `dir`, unsorted (the UI sorts). Unreadable children are skipped.
pub fn list_dir(dir: &Path) -> AppResult<Vec<Entry>> {
    let meta = fs::metadata(dir)?;
    if !meta.is_dir() {
        return Err(AppError::new(
            ErrorKind::NotADirectory,
            format!("{} is not a folder", dir.display()),
        ));
    }
    Ok(fs::read_dir(dir)?
        .filter_map(|e| e.ok())
        .filter_map(|e| entry_for(&e.path()))
        .collect())
}

/// How many visible (non-hidden) files and folders a folder holds, for the info card.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct Counts {
    pub files: usize,
    pub folders: usize,
}

pub fn count_items(dir: &Path) -> AppResult<Counts> {
    let mut c = Counts {
        files: 0,
        folders: 0,
    };
    for e in fs::read_dir(dir)?.filter_map(|e| e.ok()) {
        if is_hidden(&e.file_name().to_string_lossy(), e.metadata().ok().as_ref()) {
            continue;
        }
        if e.path().is_dir() {
            c.folders += 1;
        } else {
            c.files += 1;
        }
    }
    Ok(c)
}

/// Turn what the user typed in the path bar into a real folder path.
/// Accepts `~`, `~/x` and absolute paths; refuses relative paths and files.
pub fn resolve_dir(input: &str, home: &Path) -> AppResult<PathBuf> {
    let s = input.trim();
    let path = if s == "~" {
        home.to_path_buf()
    } else if let Some(rest) = s.strip_prefix("~/").or_else(|| s.strip_prefix("~\\")) {
        home.join(rest)
    } else {
        PathBuf::from(s)
    };
    if s.is_empty() || !path.is_absolute() {
        return Err(AppError::new(
            ErrorKind::InvalidPath,
            format!("“{s}” isn’t a full path"),
        ));
    }
    let path = fs::canonicalize(&path)
        .map_err(|_| AppError::new(ErrorKind::NotFound, format!("Can’t find “{s}”")))?;
    if !path.is_dir() {
        return Err(AppError::new(
            ErrorKind::NotADirectory,
            format!("“{s}” is a file, not a folder"),
        ));
    }
    Ok(path)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs::File;
    use std::io::Write;
    use tempfile::tempdir;

    fn names(v: &[Entry]) -> Vec<String> {
        let mut n: Vec<_> = v.iter().map(|e| e.name.clone()).collect();
        n.sort();
        n
    }

    #[test]
    fn kinds_from_extensions() {
        assert_eq!(kind_for("photo.JPG", false), Kind::Img);
        assert_eq!(kind_for("notes.md", false), Kind::Doc);
        assert_eq!(kind_for("main.rs", false), Kind::Code);
        assert_eq!(kind_for("build.sh", false), Kind::Script);
        assert_eq!(kind_for("setup.bat", false), Kind::Script);
        assert_eq!(kind_for("a.tar.gz", false), Kind::Zip);
        assert_eq!(kind_for("Budget.xlsx", false), Kind::Sheet);
        assert_eq!(kind_for("setup.dmg", false), Kind::Disk);
        assert_eq!(kind_for("Makefile", false), Kind::Other);
        assert_eq!(kind_for(".zshrc", false), Kind::Other); // dotfile, no extension
        assert_eq!(kind_for("photos.jpg", true), Kind::Dir);
        assert_eq!(kind_for("Safari.app", true), Kind::App);
        assert_eq!(kind_for("Pitch.key", false), Kind::Slides);
        assert_eq!(kind_for("Archivo.ttf", false), Kind::Font);
        assert_eq!(kind_for("chair.blend", false), Kind::Model);
        assert_eq!(kind_for("novel.epub", false), Kind::Ebook);
        assert_eq!(kind_for("setup.exe", false), Kind::App);
        assert_eq!(kind_for("cache.sqlite", false), Kind::Database);
        assert_eq!(kind_for("server.pem", false), Kind::Key);
        assert_eq!(kind_for("trip.ics", false), Kind::Calendar);
        assert_eq!(kind_for("sam.vcf", false), Kind::Contact);
        assert_eq!(kind_for("invoice.eml", false), Kind::Email);
        assert_eq!(kind_for("index.html", false), Kind::Web);
        assert_eq!(kind_for("Docs.webloc", false), Kind::Url);
    }

    #[test]
    fn lists_files_folders_and_unicode_names() {
        let d = tempdir().unwrap();
        fs::create_dir(d.path().join("Photos")).unwrap();
        File::create(d.path().join("résumé.pdf"))
            .unwrap()
            .write_all(b"12345")
            .unwrap();
        File::create(d.path().join("日本.txt")).unwrap();
        let v = list_dir(d.path()).unwrap();
        assert_eq!(names(&v), ["Photos", "résumé.pdf", "日本.txt"]);
        let pdf = v.iter().find(|e| e.name == "résumé.pdf").unwrap();
        assert_eq!((pdf.kind, pdf.size), (Kind::Pdf, 5));
        assert!(pdf.modified > 0);
        let photos = v.iter().find(|e| e.name == "Photos").unwrap();
        assert_eq!((photos.kind, photos.size), (Kind::Dir, 0));
    }

    #[test]
    fn flags_read_only_files() {
        let d = tempdir().unwrap();
        let f = d.path().join("locked.txt");
        File::create(&f).unwrap();
        let mut perm = fs::metadata(&f).unwrap().permissions();
        perm.set_readonly(true);
        fs::set_permissions(&f, perm.clone()).unwrap();
        File::create(d.path().join("open.txt")).unwrap();
        let v = list_dir(d.path()).unwrap();
        assert!(v.iter().find(|e| e.name == "locked.txt").unwrap().readonly);
        assert!(!v.iter().find(|e| e.name == "open.txt").unwrap().readonly);
        #[allow(clippy::permissions_set_readonly_false)]
        perm.set_readonly(false); // let tempdir clean up on Windows
        fs::set_permissions(&f, perm).unwrap();
    }

    #[test]
    fn marks_dotfiles_hidden() {
        let d = tempdir().unwrap();
        File::create(d.path().join(".secret")).unwrap();
        File::create(d.path().join("plain.txt")).unwrap();
        let v = list_dir(d.path()).unwrap();
        assert!(v.iter().find(|e| e.name == ".secret").unwrap().hidden);
        assert!(!v.iter().find(|e| e.name == "plain.txt").unwrap().hidden);
        assert_eq!(
            count_items(d.path()).unwrap(),
            Counts {
                files: 1,
                folders: 0
            }
        );
        fs::create_dir(d.path().join("sub")).unwrap();
        assert_eq!(
            count_items(d.path()).unwrap(),
            Counts {
                files: 1,
                folders: 1
            }
        );
    }

    #[cfg(unix)]
    #[test]
    fn follows_symlinks_and_survives_broken_ones() {
        let d = tempdir().unwrap();
        fs::create_dir(d.path().join("real")).unwrap();
        std::os::unix::fs::symlink(d.path().join("real"), d.path().join("link")).unwrap();
        std::os::unix::fs::symlink(d.path().join("gone"), d.path().join("broken")).unwrap();
        let v = list_dir(d.path()).unwrap();
        let link = v.iter().find(|e| e.name == "link").unwrap();
        assert!(link.is_symlink && link.kind == Kind::Dir);
        let broken = v.iter().find(|e| e.name == "broken").unwrap();
        assert!(broken.is_symlink && broken.kind == Kind::Other);
    }

    #[test]
    fn listing_a_file_or_missing_path_is_an_error() {
        let d = tempdir().unwrap();
        let f = d.path().join("f.txt");
        File::create(&f).unwrap();
        assert_eq!(list_dir(&f).unwrap_err().kind, ErrorKind::NotADirectory);
        assert_eq!(
            list_dir(&d.path().join("nope")).unwrap_err().kind,
            ErrorKind::NotFound
        );
    }

    #[test]
    fn resolves_typed_paths() {
        let d = tempdir().unwrap();
        let home = fs::canonicalize(d.path()).unwrap();
        fs::create_dir(home.join("Docs")).unwrap();
        File::create(home.join("f.txt")).unwrap();
        assert_eq!(resolve_dir("~", &home).unwrap(), home);
        assert_eq!(resolve_dir("  ~/Docs  ", &home).unwrap(), home.join("Docs"));
        assert_eq!(
            resolve_dir(home.join("Docs").to_str().unwrap(), &home).unwrap(),
            home.join("Docs")
        );
        assert_eq!(
            resolve_dir("Docs", &home).unwrap_err().kind,
            ErrorKind::InvalidPath
        );
        assert_eq!(
            resolve_dir("", &home).unwrap_err().kind,
            ErrorKind::InvalidPath
        );
        assert_eq!(
            resolve_dir("~/nope", &home).unwrap_err().kind,
            ErrorKind::NotFound
        );
        assert_eq!(
            resolve_dir("~/f.txt", &home).unwrap_err().kind,
            ErrorKind::NotADirectory
        );
    }
}
