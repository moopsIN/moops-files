//! Open in Terminal: start the system terminal in a folder.
//! macOS: Terminal. Windows: Windows Terminal, else PowerShell. Linux: $TERMINAL, then the
//! desktop default, then common terminals in order.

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

/// What to try, in order, for `dir` on this OS. Pure, so it can be tested everywhere.
pub fn candidates(dir: &str, os: &str, env_terminal: Option<&str>) -> Vec<Candidate> {
    match os {
        "macos" => vec![c("open", &["-a", "Terminal", dir])],
        "windows" => vec![
            c("wt.exe", &["-d", dir]),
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

/// The folder to open: the path itself if it's a folder, otherwise its parent.
pub fn folder_for(path: &Path) -> PathBuf {
    if path.is_dir() {
        path.to_path_buf()
    } else {
        path.parent()
            .map_or_else(|| path.to_path_buf(), Path::to_path_buf)
    }
}

pub fn open(path: &Path) -> AppResult<String> {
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
    for cand in candidates(&dir_s, os, env_terminal.as_deref()) {
        let mut cmd = Command::new(&cand.program);
        cmd.args(&cand.args).current_dir(&dir);
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            const CREATE_NEW_CONSOLE: u32 = 0x0000_0010;
            cmd.creation_flags(CREATE_NEW_CONSOLE);
        }
        if cmd.spawn().is_ok() {
            return Ok(cand.program);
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
            candidates("/a b", "macos", None),
            vec![c("open", &["-a", "Terminal", "/a b"])]
        );
    }

    #[test]
    fn windows_prefers_windows_terminal_then_powershell() {
        let v = candidates("C:\\x", "windows", None);
        assert_eq!(v[0], c("wt.exe", &["-d", "C:\\x"]));
        assert_eq!(v[1].program, "powershell.exe");
    }

    #[test]
    fn linux_tries_env_terminal_first_then_known_ones() {
        let v = candidates("/home/me", "linux", Some("foot"));
        assert_eq!(v[0], c("foot", &[]));
        assert_eq!(v[1].program, "x-terminal-emulator");
        assert!(
            v.iter()
                .any(|x| x.program == "gnome-terminal" && x.args.contains(&"/home/me".to_string()))
        );
        assert_eq!(v.last().unwrap().program, "xterm");
        assert_eq!(
            candidates("/h", "linux", Some("  "))
                .first()
                .unwrap()
                .program,
            "x-terminal-emulator"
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
