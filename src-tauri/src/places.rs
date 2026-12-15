//! Well-known folders, drives and storage usage.

use serde::Serialize;
use std::path::{Path, PathBuf};
use sysinfo::Disks;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Place {
    pub id: &'static str,
    pub label: &'static str,
    pub path: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Drive {
    pub name: String,
    pub path: String,
    pub total: u64,
    pub available: u64,
    pub removable: bool,
    /// Network share (SMB, NFS, AFP, WebDAV…), for the drive icon.
    pub network: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Places {
    pub home: String,
    pub places: Vec<Place>,
    pub drives: Vec<Drive>,
}

pub fn home() -> PathBuf {
    dirs::home_dir().unwrap_or_else(|| PathBuf::from("/"))
}

fn well_known() -> Vec<Place> {
    let candidates: [(&str, &str, Option<PathBuf>); 6] = [
        ("home", "Home", dirs::home_dir()),
        ("desktop", "Desktop", dirs::desktop_dir()),
        ("documents", "Documents", dirs::document_dir()),
        ("downloads", "Downloads", dirs::download_dir()),
        ("pictures", "Pictures", dirs::picture_dir()),
        ("music", "Music", dirs::audio_dir()),
    ];
    candidates
        .into_iter()
        .filter_map(|(id, label, p)| {
            p.filter(|p| p.is_dir()).map(|p| Place {
                id,
                label,
                path: p.to_string_lossy().into_owned(),
            })
        })
        .collect()
}

/// Mount points worth showing in the sidebar (hides system volumes).
pub fn is_user_drive(mount: &str) -> bool {
    #[cfg(target_os = "macos")]
    {
        mount == "/" || (mount.starts_with("/Volumes/") && !mount.starts_with("/Volumes/Recovery"))
    }
    #[cfg(windows)]
    {
        let _ = mount;
        true
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        mount == "/"
            || ["/media/", "/mnt/", "/run/media/"]
                .iter()
                .any(|p| mount.starts_with(p))
    }
}

fn drives() -> Vec<Drive> {
    let Ok(disks) = Disks::new_with_refreshed_list() else {
        return Vec::new();
    };
    let mut v: Vec<Drive> = disks
        .iter()
        .filter(|d| is_user_drive(&d.mount_point().to_string_lossy()))
        .map(|d| {
            let path = d.mount_point().to_string_lossy().into_owned();
            let name = d.name().to_string_lossy().into_owned();
            Drive {
                name: if name.is_empty() || name == path {
                    drive_label(&path)
                } else {
                    name
                },
                path,
                total: d.total_space(),
                available: d.available_space(),
                removable: d.is_removable(),
                network: is_network_fs(&d.file_system().to_string_lossy()),
            }
        })
        .collect();
    v.sort_by(|a, b| a.path.cmp(&b.path));
    v.dedup_by(|a, b| a.path == b.path);
    v
}

pub fn is_network_fs(fs: &str) -> bool {
    let fs = fs.to_ascii_lowercase();
    [
        "smbfs",
        "smb",
        "cifs",
        "nfs",
        "afpfs",
        "webdav",
        "fuse.sshfs",
        "9p",
    ]
    .iter()
    .any(|n| fs == *n || fs.starts_with(&format!("{n}4")))
}

fn drive_label(path: &str) -> String {
    match path {
        "/" => "Main drive".into(),
        p => Path::new(p)
            .file_name()
            .map_or_else(|| p.to_string(), |n| n.to_string_lossy().into_owned()),
    }
}

pub fn places() -> Places {
    Places {
        home: home().to_string_lossy().into_owned(),
        places: well_known(),
        drives: drives(),
    }
}

/// The drive holding `path`: the mounted disk with the longest matching mount point.
pub fn storage_for(path: &Path) -> Option<Drive> {
    let disks = Disks::new_with_refreshed_list().ok()?;
    disks
        .iter()
        .filter(|d| path.starts_with(d.mount_point()))
        .max_by_key(|d| d.mount_point().as_os_str().len())
        .map(|d| {
            let mount = d.mount_point().to_string_lossy().into_owned();
            Drive {
                name: drive_label(if is_user_drive(&mount) { &mount } else { "/" }),
                path: mount,
                total: d.total_space(),
                available: d.available_space(),
                removable: d.is_removable(),
                network: is_network_fs(&d.file_system().to_string_lossy()),
            }
        })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn home_exists() {
        assert!(home().is_dir());
    }

    #[test]
    fn places_include_home_first() {
        let p = places();
        assert_eq!(p.places.first().map(|p| p.id), Some("home"));
        assert!(p.places.iter().all(|p| Path::new(&p.path).is_dir()));
    }

    #[test]
    fn storage_for_home_has_sane_numbers() {
        if let Some(d) = storage_for(&home()) {
            assert!(d.total > 0 && d.available <= d.total);
        }
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn hides_macos_system_volumes() {
        assert!(is_user_drive("/"));
        assert!(is_user_drive("/Volumes/USB"));
        assert!(!is_user_drive("/System/Volumes/Data"));
        assert!(!is_user_drive("/private/var/vm"));
    }

    #[test]
    fn recognises_network_file_systems() {
        for fs in ["smbfs", "NFS", "nfs4", "cifs", "afpfs", "webdav"] {
            assert!(is_network_fs(fs), "{fs}");
        }
        for fs in ["apfs", "ext4", "ntfs", "exfat", "btrfs"] {
            assert!(!is_network_fs(fs), "{fs}");
        }
    }

    #[test]
    fn labels_root_as_main_drive() {
        assert_eq!(drive_label("/"), "Main drive");
    }
}
