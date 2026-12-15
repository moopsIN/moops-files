//! Open with…: which apps can open a file, and opening it with the one chosen.
//! - macOS: NSWorkspace lists the apps; `open -a` opens with one.
//! - Windows: the system "Open with" picker (listing handlers needs COM; the picker is native).
//! - Linux: installed .desktop entries whose MimeType matches; Exec line launches.

use crate::error::{AppError, AppResult, ErrorKind};
use serde::Serialize;
use std::path::Path;
use std::process::Command;

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AppChoice {
    pub name: String,
    /// macOS: app bundle path. Linux: path to the .desktop file. Windows: unused.
    pub id: String,
    pub is_default: bool,
}

/// "list": we show the apps in a submenu. "picker": the OS shows its own chooser (Windows).
pub const MODE: &str = if cfg!(windows) { "picker" } else { "list" };

// Windows uses the system picker, so these only run on macOS and Linux (and in tests).
#[cfg_attr(windows, allow(dead_code))]
const MAX_APPS: usize = 24;

#[cfg_attr(windows, allow(dead_code))]
fn sort_and_trim(mut v: Vec<AppChoice>) -> Vec<AppChoice> {
    v.sort_by(|a, b| {
        b.is_default
            .cmp(&a.is_default)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    v.dedup_by(|a, b| a.name.eq_ignore_ascii_case(&b.name));
    v.truncate(MAX_APPS);
    v
}

fn spawn_err(e: std::io::Error) -> AppError {
    AppError::new(ErrorKind::Io, format!("Couldn’t open it: {e}"))
}

// ---------- macOS ----------
#[cfg(target_os = "macos")]
pub fn apps_for(file: &Path) -> AppResult<Vec<AppChoice>> {
    use objc2_app_kit::NSWorkspace;
    use objc2_foundation::{NSString, NSURL};
    let ws = NSWorkspace::sharedWorkspace();
    let url = NSURL::fileURLWithPath(&NSString::from_str(&file.to_string_lossy()));
    let default = ws
        .URLForApplicationToOpenURL(&url)
        .and_then(|u| u.path())
        .map(|p| p.to_string());
    let apps = ws.URLsForApplicationsToOpenURL(&url);
    let v = apps
        .iter()
        .filter_map(|u| u.path().map(|p| p.to_string()))
        .map(|p| AppChoice {
            name: Path::new(&p)
                .file_stem()
                .map_or_else(|| p.clone(), |s| s.to_string_lossy().into_owned()),
            is_default: default.as_deref() == Some(p.as_str()),
            id: p,
        })
        .collect();
    Ok(sort_and_trim(v))
}

#[cfg(target_os = "macos")]
pub fn open_with(file: &Path, app_id: &str) -> AppResult<()> {
    Command::new("open")
        .arg("-a")
        .arg(app_id)
        .arg(file)
        .spawn()
        .map(|_| ())
        .map_err(spawn_err)
}

// ---------- Windows ----------
#[cfg(windows)]
pub fn apps_for(_file: &Path) -> AppResult<Vec<AppChoice>> {
    Ok(Vec::new())
}

#[cfg(windows)]
pub fn open_with(file: &Path, _app_id: &str) -> AppResult<()> {
    // The system "Open with" dialog for this file.
    Command::new("rundll32.exe")
        .arg("shell32.dll,OpenAs_RunDLL")
        .arg(file)
        .spawn()
        .map(|_| ())
        .map_err(spawn_err)
}

// ---------- Linux (and other freedesktop systems) ----------
#[cfg(all(unix, not(target_os = "macos")))]
pub fn apps_for(file: &Path) -> AppResult<Vec<AppChoice>> {
    let mime = if file.is_dir() {
        "inode/directory".to_string()
    } else {
        mime_guess::from_path(file)
            .first_raw()
            .unwrap_or("application/octet-stream")
            .to_string()
    };
    let default = Command::new("xdg-mime")
        .args(["query", "default", &mime])
        .output()
        .ok()
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .filter(|s| !s.is_empty());
    let mut v = Vec::new();
    for dir in desktop::app_dirs() {
        for f in desktop::desktop_files(&dir) {
            let Ok(text) = std::fs::read_to_string(&f) else {
                continue;
            };
            let Some(app) = desktop::parse(&text) else {
                continue;
            };
            if !desktop::handles(&app.mime_types, &mime) {
                continue;
            }
            let file_name = f
                .file_name()
                .map(|n| n.to_string_lossy().into_owned())
                .unwrap_or_default();
            v.push(AppChoice {
                is_default: default.as_deref() == Some(file_name.as_str()),
                name: app.name,
                id: f.to_string_lossy().into_owned(),
            });
        }
    }
    Ok(sort_and_trim(v))
}

#[cfg(all(unix, not(target_os = "macos")))]
pub fn open_with(file: &Path, app_id: &str) -> AppResult<()> {
    let text = std::fs::read_to_string(app_id)?;
    let app = desktop::parse(&text)
        .ok_or_else(|| AppError::new(ErrorKind::NotFound, "That app can’t be started"))?;
    let args = desktop::exec_args(&app.exec, &file.to_string_lossy());
    let (prog, rest) = args
        .split_first()
        .ok_or_else(|| AppError::new(ErrorKind::NotFound, "That app can’t be started"))?;
    Command::new(prog)
        .args(rest)
        .spawn()
        .map(|_| ())
        .map_err(spawn_err)
}

/// Freedesktop .desktop parsing. Pure functions, compiled and tested on every OS.
#[cfg_attr(not(all(unix, not(target_os = "macos"))), allow(dead_code))]
pub mod desktop {
    use std::path::{Path, PathBuf};

    #[derive(Debug, Clone, PartialEq)]
    pub struct DesktopApp {
        pub name: String,
        pub exec: String,
        pub mime_types: Vec<String>,
    }

    /// Read the [Desktop Entry] group. Skips hidden, NoDisplay and non-application entries.
    pub fn parse(text: &str) -> Option<DesktopApp> {
        let (mut name, mut exec, mut mimes) = (None, None, Vec::new());
        let (mut in_entry, mut hidden, mut is_app) = (false, false, true);
        for line in text.lines().map(str::trim) {
            if line.starts_with('[') {
                in_entry = line == "[Desktop Entry]";
                continue;
            }
            if !in_entry || line.starts_with('#') {
                continue;
            }
            let Some((k, v)) = line.split_once('=') else {
                continue;
            };
            match k.trim() {
                "Name" => name = Some(v.trim().to_string()),
                "Exec" => exec = Some(v.trim().to_string()),
                "MimeType" => {
                    mimes = v
                        .split(';')
                        .map(str::trim)
                        .filter(|s| !s.is_empty())
                        .map(String::from)
                        .collect()
                }
                "NoDisplay" | "Hidden" => hidden |= v.trim().eq_ignore_ascii_case("true"),
                "Type" => is_app = v.trim() == "Application",
                _ => {}
            }
        }
        if hidden || !is_app {
            return None;
        }
        Some(DesktopApp {
            name: name?,
            exec: exec?,
            mime_types: mimes,
        })
    }

    /// Does an app that lists `mime_types` open files of type `mime`? Supports "text/*".
    pub fn handles(mime_types: &[String], mime: &str) -> bool {
        mime_types.iter().any(|m| {
            m == mime
                || m.strip_suffix("/*")
                    .is_some_and(|top| mime.split('/').next() == Some(top))
        })
    }

    /// Split an Exec line (honouring quotes) and put the file in place of %f/%F/%u/%U.
    /// Other field codes are dropped; if there was no file code, the file goes last.
    pub fn exec_args(exec: &str, file: &str) -> Vec<String> {
        let mut out = Vec::new();
        let mut used = false;
        for tok in tokenize(exec) {
            match tok.as_str() {
                "%f" | "%F" | "%u" | "%U" => {
                    out.push(file.to_string());
                    used = true;
                }
                t if t.len() == 2 && t.starts_with('%') => {} // %i %c %k …
                t => out.push(t.replace("%%", "%")),
            }
        }
        if !used {
            out.push(file.to_string());
        }
        out
    }

    fn tokenize(s: &str) -> Vec<String> {
        let (mut out, mut cur, mut quoted, mut chars) =
            (Vec::new(), String::new(), false, s.chars().peekable());
        while let Some(ch) = chars.next() {
            match ch {
                '"' => quoted = !quoted,
                '\\' if quoted => {
                    if let Some(n) = chars.next() {
                        cur.push(n);
                    }
                }
                c if c.is_whitespace() && !quoted => {
                    if !cur.is_empty() {
                        out.push(std::mem::take(&mut cur));
                    }
                }
                c => cur.push(c),
            }
        }
        if !cur.is_empty() {
            out.push(cur);
        }
        out
    }

    /// Where .desktop files live (XDG data dirs + Flatpak exports).
    pub fn app_dirs() -> Vec<PathBuf> {
        let home = dirs::home_dir().unwrap_or_default();
        let data_home = std::env::var("XDG_DATA_HOME")
            .map(PathBuf::from)
            .unwrap_or_else(|_| home.join(".local/share"));
        let data_dirs =
            std::env::var("XDG_DATA_DIRS").unwrap_or_else(|_| "/usr/local/share:/usr/share".into());
        let mut v = vec![data_home.join("applications")];
        v.extend(
            data_dirs
                .split(':')
                .filter(|s| !s.is_empty())
                .map(|d| Path::new(d).join("applications")),
        );
        v.push(home.join(".local/share/flatpak/exports/share/applications"));
        v.push(PathBuf::from("/var/lib/flatpak/exports/share/applications"));
        v
    }

    pub fn desktop_files(dir: &Path) -> Vec<PathBuf> {
        let mut out = Vec::new();
        let Ok(rd) = std::fs::read_dir(dir) else {
            return out;
        };
        for e in rd.filter_map(Result::ok) {
            let p = e.path();
            if p.is_dir() {
                out.extend(desktop_files(&p));
            } else if p.extension().is_some_and(|x| x == "desktop") {
                out.push(p);
            }
        }
        out
    }
}

#[cfg(test)]
mod tests {
    use super::desktop::*;
    use super::*;

    const GEDIT: &str = "[Desktop Entry]\nName=Text Editor\nName[de]=Texteditor\nExec=gedit %U\nType=Application\nMimeType=text/plain;text/x-markdown;\n\n[Desktop Action new-window]\nName=New Window\nExec=gedit --new-window\n";

    #[test]
    fn parses_the_desktop_entry_group_only() {
        let a = parse(GEDIT).unwrap();
        assert_eq!(a.name, "Text Editor");
        assert_eq!(a.exec, "gedit %U");
        assert_eq!(a.mime_types, vec!["text/plain", "text/x-markdown"]);
    }

    #[test]
    fn skips_hidden_and_non_apps() {
        assert!(parse("[Desktop Entry]\nName=X\nExec=x\nNoDisplay=true\n").is_none());
        assert!(parse("[Desktop Entry]\nName=X\nExec=x\nType=Link\n").is_none());
        assert!(parse("[Desktop Entry]\nName=X\n").is_none()); // no Exec
    }

    #[test]
    fn matches_exact_and_wildcard_types() {
        let m = vec!["text/plain".to_string(), "image/*".to_string()];
        assert!(handles(&m, "text/plain"));
        assert!(handles(&m, "image/png"));
        assert!(!handles(&m, "text/html"));
    }

    #[test]
    fn builds_launch_arguments() {
        assert_eq!(exec_args("gedit %U", "/a b.txt"), vec!["gedit", "/a b.txt"]);
        assert_eq!(
            exec_args("\"/opt/My App/run\" --x %f %i", "/f"),
            vec!["/opt/My App/run", "--x", "/f"]
        );
        assert_eq!(exec_args("viewer", "/f"), vec!["viewer", "/f"]); // no field code: file goes last
        assert_eq!(exec_args("echo 100%%", "/f"), vec!["echo", "100%", "/f"]);
    }

    #[test]
    fn default_app_first_then_by_name_without_duplicates() {
        let a = |n: &str, d: bool| AppChoice {
            name: n.into(),
            id: n.into(),
            is_default: d,
        };
        let v = sort_and_trim(vec![
            a("Zed", false),
            a("atom", false),
            a("Preview", true),
            a("Atom", false),
        ]);
        assert_eq!(
            v.iter().map(|x| x.name.as_str()).collect::<Vec<_>>(),
            ["Preview", "atom", "Zed"]
        );
    }

    #[test]
    fn mode_matches_platform() {
        assert_eq!(MODE, if cfg!(windows) { "picker" } else { "list" });
    }
}

#[cfg(all(test, target_os = "macos"))]
mod macos_real {
    /// Asks macOS for real; run with `cargo test -- --ignored apps_for_a_text_file`.
    #[test]
    #[ignore]
    fn apps_for_a_text_file() {
        let d = tempfile::tempdir().unwrap();
        let f = d.path().join("note.txt");
        std::fs::write(&f, b"hi").unwrap();
        let apps = super::apps_for(&f).unwrap();
        eprintln!("{apps:#?}");
        assert!(apps.iter().any(|a| a.name == "TextEdit"));
        assert!(apps.first().unwrap().is_default);
    }
}
