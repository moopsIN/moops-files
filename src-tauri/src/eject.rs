//! Eject a removable drive (Computer view). macOS: `diskutil eject`. Linux: `gio mount -e`,
//! then `udisksctl`/`umount`. Windows: the shell's own Eject verb, through PowerShell.

use crate::error::{AppError, AppResult, ErrorKind};
use std::process::Command;

/// One way to try: a program and its arguments.
#[derive(Debug, Clone, PartialEq)]
pub struct Step {
    pub program: String,
    pub args: Vec<String>,
}

fn step(program: &str, args: &[&str]) -> Step {
    Step {
        program: program.into(),
        args: args.iter().map(|s| s.to_string()).collect(),
    }
}

/// What to try, in order, to eject the drive mounted at `mount`. Pure, so it's testable anywhere.
pub fn steps(mount: &str, os: &str) -> Vec<Step> {
    match os {
        "macos" => vec![step("diskutil", &["eject", mount])],
        "windows" => {
            // "E:\" → "E:"; quotes doubled for PowerShell's single-quoted string.
            let letter = mount.trim_end_matches(['\\', '/']).replace('\'', "''");
            let script = format!(
                "$d=(New-Object -ComObject Shell.Application).Namespace(17).ParseName('{letter}'); if(-not $d){{exit 2}}; $d.InvokeVerb('Eject')"
            );
            vec![step(
                "powershell.exe",
                &["-NoProfile", "-NonInteractive", "-Command", &script],
            )]
        }
        _ => vec![
            step("gio", &["mount", "-e", mount]),
            step("udisksctl", &["unmount", "--object-path-from-mount", mount]),
            step("umount", &[mount]),
        ],
    }
}

/// Eject `mount`. Succeeds when one of the steps exits cleanly.
pub fn eject(mount: &str) -> AppResult<()> {
    let mut last = String::new();
    for s in steps(mount, std::env::consts::OS) {
        let mut cmd = Command::new(&s.program);
        cmd.args(&s.args);
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x0800_0000;
            cmd.creation_flags(CREATE_NO_WINDOW);
        }
        match cmd.output() {
            Ok(o) if o.status.success() => return Ok(()),
            Ok(o) => last = String::from_utf8_lossy(&o.stderr).trim().to_string(),
            Err(_) => continue,
        }
    }
    let detail = if last.to_lowercase().contains("busy") || last.to_lowercase().contains("in use") {
        "Something is still using it. Close any open files on it and try again."
    } else {
        "Make sure nothing on it is open, then try again."
    };
    Err(AppError::new(
        ErrorKind::Io,
        format!("Couldn’t eject that drive. {detail}"),
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn macos_uses_diskutil() {
        assert_eq!(
            steps("/Volumes/My USB", "macos"),
            vec![step("diskutil", &["eject", "/Volumes/My USB"])]
        );
    }

    #[test]
    fn windows_uses_the_shell_eject_verb_on_the_drive_letter() {
        let s = steps("E:\\", "windows");
        assert_eq!(s[0].program, "powershell.exe");
        let script = s[0].args.last().unwrap();
        assert!(script.contains("ParseName('E:')"));
        assert!(script.contains("InvokeVerb('Eject')"));
        // A stray quote can't break out of the PowerShell string.
        assert!(
            steps("O'K:\\", "windows")[0]
                .args
                .last()
                .unwrap()
                .contains("ParseName('O''K:')")
        );
    }

    #[test]
    fn linux_tries_gio_then_udisks_then_umount() {
        let s = steps("/media/me/USB", "linux");
        let programs: Vec<_> = s.iter().map(|x| x.program.as_str()).collect();
        assert_eq!(programs, ["gio", "udisksctl", "umount"]);
        assert!(
            s.iter()
                .all(|x| x.args.contains(&"/media/me/USB".to_string()))
        );
    }
}
