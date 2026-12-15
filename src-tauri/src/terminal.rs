//! Open in Terminal: start the system terminal in a folder.
//! macOS: Terminal. Windows: Windows Terminal, else PowerShell. Linux: $TERMINAL, then the
//! desktop default, then common terminals in order.
//! Settings → System can name a preferred terminal; it's tried first, the usual order follows.

use crate::error::{AppError, AppResult, ErrorKind};
use std::path::{Path, PathBuf};
use std::process::Command;

/// A program to try and its arguments (the folder is also the working directory).
#[derive(Debug, Clone, PartialEq)]
pub struct Candidate {
    pub program: String,
    pub args: Vec<String>,
}

fn c(program: &str, args: &[&str]) -> Candidate {
    Candidate {
        program: program.into(),
        args: args.iter().map(|s| s.to_string()).collect(),
    }
}

/// A terminal the user can prefer in Settings: a stable id and a display name.
#[derive(Debug, Clone, PartialEq, serde::Serialize)]
pub struct TerminalChoice {
    pub id: String,
    pub label: String,
}

/// macOS terminal apps we know, as (id, app name for `open -a`).
const MAC_APPS: &[(&str, &str)] = &[
    ("terminal", "Terminal"),
    ("iterm", "iTerm"),
    ("warp", "Warp"),
    ("ghostty", "Ghostty"),
    ("kitty", "kitty"),
    ("wezterm", "WezTerm"),
    ("alacritty", "Alacritty"),
    ("hyper", "Hyper"),
];

/// Windows shells/terminals, as (id, label).
const WINDOWS_APPS: &[(&str, &str)] = &[
    ("wt", "Windows Terminal"),
    ("pwsh", "PowerShell 7"),
    ("powershell", "Windows PowerShell"),
    ("cmd", "Command Prompt"),
];

/// The id of a candidate: its program without folders or ".exe" (macOS: the app it opens).
fn id_of(cand: &Candidate) -> String {
    if cand.program == "open" && cand.args.len() >= 2 {
        let app = &cand.args[1];
        return MAC_APPS
            .iter()
            .find(|(_, name)| name == app)
            .map_or_else(|| app.to_lowercase(), |(id, _)| id.to_string());
    }
    let p = cand
        .program
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or(&cand.program);
    p.trim_end_matches(".exe").to_string()
}

/// What to try, in order, for `dir` on this OS, with the preferred terminal (if any) first.
/// Pure, so it can be tested everywhere.
pub fn candidates(
    dir: &str,
    os: &str,
    env_terminal: Option<&str>,
    preferred: Option<&str>,
) -> Vec<Candidate> {
    let mut v = base_candidates(dir, os, env_terminal);
    if let Some(p) = preferred.filter(|p| !p.is_empty() && *p != "auto") {
        if os == "macos" && !v.iter().any(|x| id_of(x) == p) {
            if let Some((_, app)) = MAC_APPS.iter().find(|(id, _)| *id == p) {
                v.insert(0, c("open", &["-a", app, dir]));
            }
        } else if let Some(i) = v.iter().position(|x| id_of(x) == p) {
            let first = v.remove(i);
            v.insert(0, first);
        }
    }
    v
}

fn base_candidates(dir: &str, os: &str, env_terminal: Option<&str>) -> Vec<Candidate> {
    match os {
        "macos" => vec![c("open", &["-a", "Terminal", dir])],
        "windows" => vec![
            c("wt.exe", &["-d", dir]),
            c("pwsh.exe", &["-NoExit", "-NoLogo"]),
            c("powershell.exe", &["-NoExit", "-NoLogo"]),
            c("cmd.exe", &["/K"]),
        ],
        _ => {
            let mut v = Vec::new();
            if let Some(t) = env_terminal.filter(|t| !t.trim().is_empty()) {
                v.push(c(t.trim(), &[]));
            }
            v.extend([
                c("x-terminal-emulator", &[]),
                c("gnome-terminal", &["--working-directory", dir]),
                c("konsole", &["--workdir", dir]),
                c("xfce4-terminal", &["--working-directory", dir]),
                c("kgx", &["--working-directory", dir]),
                c("tilix", &["--working-directory", dir]),
                c("kitty", &["--directory", dir]),
                c("alacritty", &["--working-directory", dir]),
                c("wezterm", &["start", "--cwd", dir]),
                c("foot", &["--working-directory", dir]),
                c("xterm", &[]),
            ]);
            v
        }
    }
}

/// Display name for a candidate, for "Opened … here".
fn label_of(cand: &Candidate) -> String {
    let id = id_of(cand);
    MAC_APPS
        .iter()
        .chain(WINDOWS_APPS)
        .find(|(i, _)| *i == id)
        .map_or(id.clone(), |(_, l)| l.to_string())
}

/// Is `program` on the PATH?
fn on_path(program: &str) -> bool {
    std::env::var_os("PATH")
        .is_some_and(|paths| std::env::split_paths(&paths).any(|d| d.join(program).is_file()))
}

/// The terminals installed here, for the Settings page.
pub fn installed() -> Vec<TerminalChoice> {
    let ch = |id: &str, label: &str| TerminalChoice {
        id: id.into(),
        label: label.into(),
    };
    match std::env::consts::OS {
        "macos" => {
            let home = std::env::var_os("HOME").map(PathBuf::from);
            MAC_APPS
                .iter()
                .filter(|(_, app)| {
                    let bundle = format!("{app}.app");
                    *app == "Terminal"
                        || Path::new("/Applications").join(&bundle).exists()
                        || home
                            .as_ref()
                            .is_some_and(|h| h.join("Applications").join(&bundle).exists())
                })
                .map(|(id, app)| ch(id, app))
                .collect()
        }
        "windows" => WINDOWS_APPS
            .iter()
            .filter(|(id, _)| *id == "cmd" || on_path(&format!("{id}.exe")))
            .map(|(id, l)| ch(id, l))
            .collect(),
        _ => base_candidates("", "linux", None)
            .iter()
            .map(id_of)
            .filter(|id| id != "x-terminal-emulator" && on_path(id))
            .map(|id| ch(&id, &id))
            .collect(),
    }
}

/// The folder to open: the path itself if it's a folder, otherwise its parent.
pub fn folder_for(path: &Path) -> PathBuf {
    if path.is_dir() {
        path.to_path_buf()
    } else {
        path.parent()
            .map_or_else(|| path.to_path_buf(), Path::to_path_buf)
    }
}

/// Open a terminal in `path` (or its folder). Returns the terminal's name.
pub fn open(path: &Path, preferred: Option<&str>) -> AppResult<String> {
    let dir = folder_for(path);
    if !dir.is_dir() {
        return Err(AppError::new(
            ErrorKind::NotFound,
            "That folder no longer exists",
        ));
    }
    let dir_s = dir.to_string_lossy().into_owned();
    let os = std::env::consts::OS;
    let env_terminal = std::env::var("TERMINAL").ok();
    for cand in candidates(&dir_s, os, env_terminal.as_deref(), preferred) {
        let mut cmd = Command::new(&cand.program);
        cmd.args(&cand.args).current_dir(&dir);
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            const CREATE_NEW_CONSOLE: u32 = 0x0000_0010;
            cmd.creation_flags(CREATE_NEW_CONSOLE);
        }
        if cmd.spawn().is_ok() {
            return Ok(label_of(&cand));
        }
    }
    Err(AppError::new(
        ErrorKind::Unsupported,
        "Couldn’t find a terminal app to open",
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn macos_uses_terminal_app() {
        assert_eq!(
            candidates("/a b", "macos", None, None),
            vec![c("open", &["-a", "Terminal", "/a b"])]
        );
    }

    #[test]
    fn windows_prefers_windows_terminal_then_powershell_7_then_powershell() {
        let v = candidates("C:\\x", "windows", None, None);
        assert_eq!(v[0], c("wt.exe", &["-d", "C:\\x"]));
        assert_eq!(v[1].program, "pwsh.exe");
        assert_eq!(v[2].program, "powershell.exe");
    }

    #[test]
    fn linux_tries_env_terminal_first_then_known_ones() {
        let v = candidates("/home/me", "linux", Some("foot"), None);
        assert_eq!(v[0], c("foot", &[]));
        assert_eq!(v[1].program, "x-terminal-emulator");
        assert!(
            v.iter()
                .any(|x| x.program == "gnome-terminal" && x.args.contains(&"/home/me".to_string()))
        );
        assert_eq!(v.last().unwrap().program, "xterm");
        assert_eq!(
            candidates("/h", "linux", Some("  "), None)
                .first()
                .unwrap()
                .program,
            "x-terminal-emulator"
        );
    }

    #[test]
    fn a_preferred_terminal_goes_first_and_the_usual_ones_follow() {
        let mac = candidates("/x", "macos", None, Some("iterm"));
        assert_eq!(mac[0], c("open", &["-a", "iTerm", "/x"]));
        assert_eq!(mac[1], c("open", &["-a", "Terminal", "/x"]));
        assert_eq!(label_of(&mac[0]), "iTerm");
        assert_eq!(candidates("/x", "macos", None, Some("auto")).len(), 1);
        assert_eq!(candidates("/x", "macos", None, Some("terminal")).len(), 1);
        let win = candidates("C:\\x", "windows", None, Some("cmd"));
        assert_eq!(win[0].program, "cmd.exe");
        assert_eq!(win[1].program, "wt.exe");
        assert_eq!(label_of(&win[1]), "Windows Terminal");
        let lin = candidates("/h", "linux", None, Some("kitty"));
        assert_eq!(lin[0], c("kitty", &["--directory", "/h"]));
        // Unknown choices change nothing.
        assert_eq!(
            candidates("/h", "linux", None, Some("nope")),
            candidates("/h", "linux", None, None)
        );
    }

    #[test]
    fn files_open_in_their_folder() {
        let d = tempfile::tempdir().unwrap();
        let f = d.path().join("a.txt");
        std::fs::write(&f, b"").unwrap();
        assert_eq!(folder_for(&f), d.path());
        assert_eq!(folder_for(d.path()), d.path());
    }
}
