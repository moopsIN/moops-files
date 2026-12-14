//! System clipboard for files (and text), so copy / paste works with Finder, Explorer
//! and Linux file managers. Cut is tracked by the app: no OS has a real "cut" for files.

use crate::error::{AppError, AppResult, ErrorKind};
use clipboard_rs::{Clipboard, ClipboardContext};

fn ctx() -> AppResult<ClipboardContext> {
    ClipboardContext::new()
        .map_err(|e| AppError::new(ErrorKind::Io, format!("Clipboard unavailable: {e}")))
}

pub fn write_files(paths: Vec<String>) -> AppResult<()> {
    ctx()?.set_files(paths).map_err(|e| {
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

/// Files on the clipboard as plain paths; empty if it holds no files.
pub fn read_files() -> AppResult<Vec<String>> {
    Ok(ctx()?
        .get_files()
        .unwrap_or_default()
        .iter()
        .filter_map(|s| normalize(s))
        .collect())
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
        write_files(vec![p.clone()]).unwrap();
        let got: Vec<String> = read_files()
            .unwrap()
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
