//! System clipboard for files (and text), so copy / paste works with Finder, Explorer
//! and Linux file managers. "Cut" uses each system's convention (Phase 9):
//! - Windows: Explorer's "Preferred DropEffect" = move (2) next to the files;
//! - Linux: GNOME's `x-special/gnome-copied-files` ("cut\n<uris>") and KDE's `application/x-kde-cutselection`;
//! - macOS: Finder has no cut (copy, then ⌥⌘V moves), so only the app itself remembers a cut.

use crate::error::{AppError, AppResult, ErrorKind};
use clipboard_rs::{Clipboard, ClipboardContent, ClipboardContext};
use serde::Serialize;

#[cfg_attr(not(windows), allow(dead_code))]
const WIN_EFFECT: &str = "Preferred DropEffect";
#[cfg_attr(not(all(unix, not(target_os = "macos"))), allow(dead_code))]
const GNOME: &str = "x-special/gnome-copied-files";
#[cfg_attr(not(all(unix, not(target_os = "macos"))), allow(dead_code))]
const KDE_CUT: &str = "application/x-kde-cutselection";

/// Files on the clipboard, and whether another app (or we) marked them as cut.
#[derive(Debug, Default, Clone, PartialEq, Eq, Serialize)]
pub struct ClipFiles {
    pub paths: Vec<String>,
    pub cut: bool,
}

/// `file://` URI for a path, percent-encoding what URIs don't allow.
#[cfg_attr(not(all(unix, not(target_os = "macos"))), allow(dead_code))]
pub fn file_uri(path: &str) -> String {
    let p = path.replace('\\', "/");
    let p = if p.starts_with('/') {
        p
    } else {
        format!("/{p}")
    };
    let enc: String = p
        .bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' | b'/' | b':' => {
                (b as char).to_string()
            }
            _ => format!("%{b:02X}"),
        })
        .collect();
    format!("file://{enc}")
}

/// The extra clipboard entries that say "cut" (or "copy") on this OS.
fn cut_markers(paths: &[String], cut: bool) -> Vec<ClipboardContent> {
    let _ = (paths, cut);
    #[allow(unused_mut)]
    let mut v = Vec::new();
    #[cfg(windows)]
    v.push(ClipboardContent::Other(
        WIN_EFFECT.into(),
        (if cut { 2u32 } else { 5u32 }).to_le_bytes().to_vec(),
    ));
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let uris: Vec<String> = paths.iter().map(|p| file_uri(p)).collect();
        let body = format!("{}\n{}", if cut { "cut" } else { "copy" }, uris.join("\n"));
        v.push(ClipboardContent::Other(GNOME.into(), body.into_bytes()));
        v.push(ClipboardContent::Other(
            KDE_CUT.into(),
            (if cut { "1" } else { "0" }).as_bytes().to_vec(),
        ));
    }
    v
}

/// Did another file manager mark the clipboard's files as cut?
fn marked_cut(c: &ClipboardContext) -> bool {
    let _ = c;
    #[cfg(windows)]
    if let Ok(b) = c.get_buffer(WIN_EFFECT)
        && b.len() >= 4
    {
        let effect = u32::from_le_bytes([b[0], b[1], b[2], b[3]]);
        return effect & 2 != 0 && effect & 1 == 0; // DROPEFFECT_MOVE without COPY
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        if c.get_buffer(GNOME).is_ok_and(|b| b.starts_with(b"cut")) {
            return true;
        }
        if c.get_buffer(KDE_CUT)
            .is_ok_and(|b| b.first() == Some(&b'1'))
        {
            return true;
        }
    }
    false
}

fn ctx() -> AppResult<ClipboardContext> {
    ClipboardContext::new()
        .map_err(|e| AppError::new(ErrorKind::Io, format!("Clipboard unavailable: {e}")))
}

pub fn write_files(paths: Vec<String>, cut: bool) -> AppResult<()> {
    let mut contents = cut_markers(&paths, cut);
    contents.insert(0, ClipboardContent::Files(paths));
    ctx()?.set(contents).map_err(|e| {
        AppError::new(
            ErrorKind::Io,
            format!("Couldn’t copy to the clipboard: {e}"),
        )
    })
}

pub fn write_text(text: String) -> AppResult<()> {
    ctx()?.set_text(text).map_err(|e| {
        AppError::new(
            ErrorKind::Io,
            format!("Couldn’t copy to the clipboard: {e}"),
        )
    })
}

/// Files on the clipboard as plain paths (empty if none), and whether they were cut.
pub fn read_files() -> AppResult<ClipFiles> {
    let c = ctx()?;
    let paths: Vec<String> = c
        .get_files()
        .unwrap_or_default()
        .iter()
        .filter_map(|s| normalize(s))
        .collect();
    let cut = !paths.is_empty() && marked_cut(&c);
    Ok(ClipFiles { paths, cut })
}

/// Turn what the clipboard gives us ("file:///a%20b", "/a b", "C:\x") into a plain path.
pub fn normalize(raw: &str) -> Option<String> {
    let s = raw.trim().trim_end_matches('\0');
    if s.is_empty() {
        return None;
    }
    let Some(rest) = s.strip_prefix("file://") else {
        return Some(s.to_string());
    };
    let rest = rest.strip_prefix("localhost").unwrap_or(rest);
    let decoded = percent_decode(rest)?;
    // "file:///C:/Users/x" -> "C:\Users\x"
    let b = decoded.as_bytes();
    if b.len() >= 3 && b[0] == b'/' && b[1].is_ascii_alphabetic() && b[2] == b':' {
        return Some(decoded[1..].replace('/', "\\"));
    }
    Some(decoded)
}

fn percent_decode(s: &str) -> Option<String> {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            let hex = std::str::from_utf8(&b[i + 1..i + 3]).ok()?;
            out.push(u8::from_str_radix(hex, 16).ok()?);
            i += 3;
        } else {
            out.push(b[i]);
            i += 1;
        }
    }
    String::from_utf8(out).ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn file_uris_are_encoded_and_round_trip() {
        assert_eq!(
            file_uri("/home/me/My File#1.txt"),
            "file:///home/me/My%20File%231.txt"
        );
        assert_eq!(
            file_uri("C:\\Users\\me\\a b.txt"),
            "file:///C:/Users/me/a%20b.txt"
        );
        for p in ["/home/me/My File#1.txt", "/tmp/ünï.txt"] {
            assert_eq!(normalize(&file_uri(p)).unwrap(), p);
        }
    }

    #[test]
    fn normalizes_clipboard_paths() {
        assert_eq!(
            normalize("/Users/me/a b.txt").as_deref(),
            Some("/Users/me/a b.txt")
        );
        assert_eq!(
            normalize("file:///Users/me/a%20b.txt").as_deref(),
            Some("/Users/me/a b.txt")
        );
        assert_eq!(
            normalize("file://localhost/tmp/x").as_deref(),
            Some("/tmp/x")
        );
        assert_eq!(
            normalize("file:///home/me/r%C3%A9sum%C3%A9.pdf").as_deref(),
            Some("/home/me/résumé.pdf")
        );
        assert_eq!(
            normalize("file:///C:/Users/me/x.txt").as_deref(),
            Some("C:\\Users\\me\\x.txt")
        );
        assert_eq!(normalize("C:\\Users\\me").as_deref(), Some("C:\\Users\\me"));
        assert_eq!(normalize("  \0").as_deref(), None);
        assert_eq!(normalize("file:///bad%ZZ"), None);
    }

    /// Uses the real system clipboard, so it only runs on request: `cargo test -- --ignored`.
    #[test]
    #[ignore]
    fn file_round_trip() {
        let d = tempfile::tempdir().unwrap();
        let f = d.path().join("clip test.txt");
        std::fs::write(&f, b"x").unwrap();
        let p = std::fs::canonicalize(&f)
            .unwrap()
            .to_string_lossy()
            .into_owned();
        write_files(vec![p.clone()], true).unwrap();
        let read = read_files().unwrap();
        // macOS has no "cut" on the clipboard; Windows and Linux carry the flag.
        assert_eq!(read.cut, !cfg!(target_os = "macos"));
        let got: Vec<String> = read
            .paths
            .iter()
            .map(|s| {
                std::fs::canonicalize(s)
                    .unwrap()
                    .to_string_lossy()
                    .into_owned()
            })
            .collect();
        assert_eq!(got, vec![p]);
    }
}
