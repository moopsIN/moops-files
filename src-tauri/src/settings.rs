//! Settings and user themes, stored as JSON in the app config dir.
//! A damaged settings file never stops the app: it is kept as settings.json.bak and defaults load.

use crate::error::{AppError, AppResult, ErrorKind};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Theme {
    pub name: String,
    pub ground: String,
    pub pastels: Vec<String>,
    pub accent: String,
    pub folder: String,
    pub radius: f32,
    pub shadow: f32,
    /// Moops the mascot's colour.
    pub mascot: String,
}

impl Default for Theme {
    fn default() -> Self {
        Self {
            name: "Sherbet".into(),
            ground: "#ffe9d9".into(),
            pastels: ["#ffc8dd", "#bde0fe", "#caf0c4", "#fff1a6", "#dcc8ff"]
                .map(String::from)
                .to_vec(),
            accent: "#ff5d8f".into(),
            folder: "#ffd166".into(),
            radius: 14.0,
            shadow: 1.5,
            mascot: "#5f7d3a".into(),
        }
    }
}

pub fn is_hex(s: &str) -> bool {
    s.len() == 7 && s.starts_with('#') && s[1..].chars().all(|c| c.is_ascii_hexdigit())
}

impl Theme {
    /// Strict check for imported files.
    pub fn validate(&self) -> AppResult<()> {
        let bad = |what: &str| {
            Err(AppError::new(
                ErrorKind::InvalidName,
                format!("Not a Files by Moops theme: {what}"),
            ))
        };
        if self.name.trim().is_empty() || self.name.len() > 60 {
            return bad("needs a name");
        }
        if self.pastels.len() != 5 {
            return bad("needs exactly 5 pastels");
        }
        if ![&self.ground, &self.accent, &self.folder, &self.mascot]
            .into_iter()
            .chain(&self.pastels)
            .all(|c| is_hex(c))
        {
            return bad("colours must look like #ff5d8f");
        }
        if !(0.0..=24.0).contains(&self.radius) || !(0.0..=6.0).contains(&self.shadow) {
            return bad("corners must be 0–24 and shadow 0–6");
        }
        Ok(())
    }

    /// Forgiving repair for our own settings file: bad values fall back to defaults.
    fn repaired(mut self) -> Self {
        let d = Theme::default();
        let fix = |v: &mut String, dflt: &str| {
            if !is_hex(v) {
                *v = dflt.into()
            }
        };
        fix(&mut self.ground, &d.ground);
        fix(&mut self.accent, &d.accent);
        fix(&mut self.folder, &d.folder);
        fix(&mut self.mascot, &d.mascot);
        if self.pastels.len() != 5 {
            self.pastels = d.pastels.clone();
        }
        for (p, dp) in self.pastels.iter_mut().zip(&d.pastels) {
            fix(p, dp);
        }
        if self.name.trim().is_empty() {
            self.name = "Custom".into();
        }
        self.radius = if self.radius.is_finite() {
            self.radius.clamp(0.0, 24.0)
        } else {
            d.radius
        };
        self.shadow = if self.shadow.is_finite() {
            self.shadow.clamp(0.0, 6.0)
        } else {
            d.shadow
        };
        self
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    pub version: u32,
    /// "auto" | "light" | "dark"
    pub appearance: String,
    pub theme: Theme,
    /// "grid" | "list" | "compact"
    pub default_view: String,
    pub default_size: u32,
    /// "home" | "last" | "custom"
    pub start_folder: String,
    pub custom_folder: Option<String>,
    pub last_folder: Option<String>,
    pub show_hidden: bool,
    pub confirm_trash: bool,
    /// Show Moops the mascot (when the window has room).
    pub show_mascot: bool,
    /// Sidebar shown as an icon rail.
    pub sidebar_collapsed: bool,
    /// Sidebar groups the user closed: "places" | "pins" | "drives".
    pub closed_groups: Vec<String>,
    // ---- full Settings page (2026-12-15) ----
    /// "name" | "date" | "size" | "kind"
    pub default_sort: String,
    pub sort_descending: bool,
    pub folders_first: bool,
    /// "double" | "single": how a click opens items.
    pub open_on: String,
    /// "short" | "long" | "relative" | "iso"
    pub date_format: String,
    /// "binary" (1 KB = 1024 B) | "decimal" (1 KB = 1000 B)
    pub size_units: String,
    pub show_extensions: bool,
    pub watch_folders: bool,
    /// Sidebar places the user hid (place ids, or "trash").
    pub hidden_places: Vec<String>,
    /// Sidebar places in the user's order (place ids, or "trash"); missing ones follow.
    pub place_order: Vec<String>,
    pub show_drives: bool,
    /// "system" | "reduce"
    pub motion: String,
    /// "comfortable" | "compact"
    pub density: String,
    /// Right-click menu layouts: item keys in order, "-" for a divider. Empty = default.
    pub menu_file: Vec<String>,
    pub menu_folder: Vec<String>,
    /// Hidden menu items as "file:key" or "folder:key".
    pub menu_hidden: Vec<String>,
    /// Preferred terminal app, or "auto".
    pub terminal: String,
    /// Previews for images and videos in Grid and Compact views (Phase 9).
    pub thumbnails: bool,
    // ---- tabs (Phase 9) ----
    /// Reopen the tabs from last time when the app starts.
    pub reopen_tabs: bool,
    /// Folders open in tabs, in order (saved as they change).
    pub open_tabs: Vec<String>,
    pub active_tab: u32,
    pub tags: BTreeMap<String, String>,
    pub pins: Vec<String>,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            version: 1,
            appearance: "auto".into(),
            theme: Theme::default(),
            default_view: "grid".into(),
            default_size: 88,
            start_folder: "home".into(),
            custom_folder: None,
            last_folder: None,
            show_hidden: false,
            confirm_trash: false,
            show_mascot: true,
            sidebar_collapsed: false,
            closed_groups: Vec::new(),
            default_sort: "name".into(),
            sort_descending: false,
            folders_first: true,
            open_on: "double".into(),
            date_format: "short".into(),
            size_units: "binary".into(),
            show_extensions: true,
            watch_folders: true,
            hidden_places: Vec::new(),
            place_order: Vec::new(),
            show_drives: true,
            motion: "system".into(),
            density: "comfortable".into(),
            menu_file: Vec::new(),
            menu_folder: Vec::new(),
            menu_hidden: Vec::new(),
            terminal: "auto".into(),
            thumbnails: true,
            reopen_tabs: true,
            open_tabs: Vec::new(),
            active_tab: 0,
            tags: BTreeMap::new(),
            pins: Vec::new(),
        }
    }
}

/// Keep short, plain keys only (at most 64 of them); drop repeats unless `dividers` allows "-" again.
fn tidy_keys(list: &mut Vec<String>, dividers: bool) {
    let mut seen = std::collections::HashSet::new();
    list.retain(|k| {
        let plain = !k.is_empty()
            && k.len() <= 64
            && k.chars()
                .all(|c| c.is_ascii_alphanumeric() || "-_:.".contains(c));
        plain && ((dividers && k == "-") || seen.insert(k.clone()))
    });
    list.truncate(64);
}

impl Settings {
    fn repaired(mut self) -> Self {
        let d = Settings::default();
        let pick = |v: &mut String, ok: &[&str], dflt: &str| {
            if !ok.contains(&v.as_str()) {
                *v = dflt.into()
            }
        };
        pick(
            &mut self.appearance,
            &["auto", "light", "dark"],
            &d.appearance,
        );
        pick(
            &mut self.default_view,
            &["grid", "list", "compact"],
            &d.default_view,
        );
        pick(
            &mut self.start_folder,
            &["home", "last", "custom"],
            &d.start_folder,
        );
        self.default_size = self.default_size.clamp(40, 160);
        self.tags.retain(|_, c| is_hex(c));
        self.closed_groups
            .retain(|g| ["places", "pins", "drives"].contains(&g.as_str()));
        self.closed_groups.dedup();
        pick(
            &mut self.default_sort,
            &["name", "date", "size", "kind"],
            &d.default_sort,
        );
        pick(&mut self.open_on, &["double", "single"], &d.open_on);
        pick(
            &mut self.date_format,
            &["short", "long", "relative", "iso"],
            &d.date_format,
        );
        pick(&mut self.size_units, &["binary", "decimal"], &d.size_units);
        pick(&mut self.motion, &["system", "reduce"], &d.motion);
        pick(&mut self.density, &["comfortable", "compact"], &d.density);
        for list in [
            &mut self.hidden_places,
            &mut self.place_order,
            &mut self.menu_hidden,
        ] {
            tidy_keys(list, false);
        }
        tidy_keys(&mut self.menu_file, true);
        tidy_keys(&mut self.menu_folder, true);
        if self.terminal.is_empty()
            || self.terminal.len() > 64
            || self.terminal.chars().any(|c| c.is_control())
        {
            self.terminal = d.terminal.clone();
        }
        self.open_tabs
            .retain(|p| !p.is_empty() && p.len() <= 4096 && !p.contains('\0'));
        self.open_tabs.truncate(30);
        if self.active_tab as usize >= self.open_tabs.len() {
            self.active_tab = 0;
        }
        self.theme = self.theme.repaired();
        self.version = 1;
        self
    }
}

const FILE: &str = "settings.json";

/// Load settings. Returns (settings, recovered) where `recovered` means a damaged file was set aside.
pub fn load(dir: &Path) -> (Settings, bool) {
    let path = dir.join(FILE);
    let Ok(text) = fs::read_to_string(&path) else {
        return (Settings::default(), false);
    };
    match serde_json::from_str::<Settings>(&text) {
        Ok(s) => (s.repaired(), false),
        Err(_) => {
            let _ = fs::rename(&path, dir.join("settings.json.bak"));
            (Settings::default(), true)
        }
    }
}

/// Write atomically (temp file + rename) so a crash never leaves half a file.
fn write_json<T: Serialize>(path: &Path, v: &T) -> AppResult<()> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let tmp = path.with_extension("json.tmp");
    let text =
        serde_json::to_string_pretty(v).map_err(|e| AppError::new(ErrorKind::Io, e.to_string()))?;
    fs::write(&tmp, text)?;
    fs::rename(&tmp, path)?;
    Ok(())
}

pub fn save(dir: &Path, s: Settings) -> AppResult<Settings> {
    let s = s.repaired();
    write_json(&dir.join(FILE), &s)?;
    Ok(s)
}

/// Where the settings file lives (for Settings → Advanced).
pub fn file_path(dir: &Path) -> PathBuf {
    dir.join(FILE)
}

/// Settings → Advanced → Export: every setting, as a JSON file the user picked.
pub fn export_all(s: &Settings, file: &Path) -> AppResult<()> {
    write_json(file, &s.clone().repaired())
}

/// Settings → Advanced → Import: read an exported file. Bad values are repaired; anything else is refused.
pub fn import_all(file: &Path) -> AppResult<Settings> {
    let not_ours = || AppError::new(ErrorKind::InvalidName, "Not a Files by Moops settings file");
    let text = fs::read_to_string(file)?;
    let v: serde_json::Value = serde_json::from_str(&text).map_err(|_| not_ours())?;
    // Exports always carry "version"; a theme file or other JSON doesn't.
    if !v.get("version").is_some_and(|x| x.is_u64()) {
        return Err(not_ours());
    }
    let s: Settings = serde_json::from_value(v).map_err(|_| not_ours())?;
    Ok(s.repaired())
}

// ---------- user themes ----------

fn themes_dir(dir: &Path) -> PathBuf {
    dir.join("themes")
}

pub fn slug(name: &str) -> String {
    let s: String = name
        .trim()
        .to_lowercase()
        .chars()
        .map(|c| if c.is_alphanumeric() { c } else { '-' })
        .collect();
    let s = s
        .split('-')
        .filter(|p| !p.is_empty())
        .collect::<Vec<_>>()
        .join("-");
    if s.is_empty() { "theme".into() } else { s }
}

pub fn list_themes(dir: &Path) -> Vec<Theme> {
    let mut v: Vec<Theme> = fs::read_dir(themes_dir(dir))
        .into_iter()
        .flatten()
        .filter_map(Result::ok)
        .filter(|e| e.path().extension().is_some_and(|x| x == "json"))
        .filter_map(|e| serde_json::from_str::<Theme>(&fs::read_to_string(e.path()).ok()?).ok())
        .filter(|t| t.validate().is_ok())
        .collect();
    v.sort_by_key(|t| t.name.to_lowercase());
    v
}

/// Save (or overwrite, by name) a user theme.
pub fn save_theme(dir: &Path, t: Theme) -> AppResult<Theme> {
    t.validate()?;
    write_json(&themes_dir(dir).join(format!("{}.json", slug(&t.name))), &t)?;
    Ok(t)
}

pub fn delete_theme(dir: &Path, name: &str) -> AppResult<()> {
    let p = themes_dir(dir).join(format!("{}.json", slug(name)));
    if p.exists() {
        fs::remove_file(p)?;
    }
    Ok(())
}

/// Read a theme file someone shared, check it, and add it to the user's themes.
pub fn import_theme(dir: &Path, file: &Path) -> AppResult<Theme> {
    let text = fs::read_to_string(file)?;
    let t: Theme = serde_json::from_str(&text).map_err(|_| {
        AppError::new(
            ErrorKind::InvalidName,
            "Not a Files by Moops theme: the file isn’t valid JSON",
        )
    })?;
    save_theme(dir, t)
}

pub fn export_theme(t: &Theme, file: &Path) -> AppResult<()> {
    t.validate()?;
    write_json(file, t)
}

#[cfg(test)]
#[allow(clippy::field_reassign_with_default)] // tweak one field at a time for readability
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn missing_file_gives_defaults() {
        let d = tempdir().unwrap();
        assert_eq!(load(d.path()), (Settings::default(), false));
    }

    #[test]
    fn older_files_get_moops_defaults() {
        let d = tempdir().unwrap();
        fs::write(
            d.path().join("settings.json"),
            r##"{"theme":{"name":"Old","accent":"#123456"}}"##,
        )
        .unwrap();
        let (s, _) = load(d.path());
        assert!(s.show_mascot);
        assert_eq!(s.theme.mascot, "#5f7d3a");
        assert_eq!(s.theme.accent, "#123456");
    }

    #[test]
    fn settings_page_values_are_repaired() {
        let d = tempdir().unwrap();
        fs::write(
            d.path().join("settings.json"),
            r#"{"defaultSort":"colour","openOn":"single","dateFormat":"iso","sizeUnits":"x",
                "motion":"reduce","density":"tiny","terminal":"",
                "menuFile":["open","-","-","open","bad key!"],"hiddenPlaces":["music","music"]}"#,
        )
        .unwrap();
        let (s, _) = load(d.path());
        assert_eq!(s.default_sort, "name");
        assert_eq!(s.open_on, "single");
        assert_eq!(s.date_format, "iso");
        assert_eq!(s.size_units, "binary");
        assert_eq!(s.motion, "reduce");
        assert_eq!(s.density, "comfortable");
        assert_eq!(s.terminal, "auto");
        assert_eq!(s.menu_file, ["open", "-", "-"]);
        assert_eq!(s.hidden_places, ["music"]);
        assert!(s.folders_first && s.show_extensions && s.watch_folders && s.show_drives);
    }

    #[test]
    fn export_then_import_keeps_everything_and_refuses_other_files() {
        let d = tempdir().unwrap();
        let mut s = Settings::default();
        s.date_format = "iso".into();
        s.menu_hidden = vec!["file:copy".into()];
        s.pins = vec!["/a".into()];
        let f = d.path().join("out.json");
        export_all(&s, &f).unwrap();
        assert_eq!(import_all(&f).unwrap(), s);
        fs::write(&f, r##"{"name":"T","accent":"#123456"}"##).unwrap();
        assert!(import_all(&f).is_err());
        fs::write(&f, "not json").unwrap();
        assert!(import_all(&f).is_err());
        assert_eq!(file_path(d.path()), d.path().join("settings.json"));
    }

    #[test]
    fn tabs_are_kept_within_limits() {
        let d = tempdir().unwrap();
        let (s, _) = load(d.path());
        assert!(s.reopen_tabs && s.open_tabs.is_empty());
        let mut many: Vec<String> = (0..40).map(|i| format!("/f{i}")).collect();
        many.push(String::new());
        fs::write(
            d.path().join("settings.json"),
            serde_json::json!({ "openTabs": many, "activeTab": 99 }).to_string(),
        )
        .unwrap();
        let (s, _) = load(d.path());
        assert_eq!(s.open_tabs.len(), 30);
        assert_eq!(s.active_tab, 0);
    }

    #[test]
    fn sidebar_state_defaults_and_drops_unknown_groups() {
        let d = tempdir().unwrap();
        let (s, _) = load(d.path());
        assert!(!s.sidebar_collapsed);
        assert!(s.closed_groups.is_empty());
        fs::write(
            d.path().join("settings.json"),
            r#"{"sidebarCollapsed":true,"closedGroups":["drives","nope","pins"]}"#,
        )
        .unwrap();
        let (s, _) = load(d.path());
        assert!(s.sidebar_collapsed);
        assert_eq!(s.closed_groups, ["drives", "pins"]);
    }

    #[test]
    fn unknown_old_fields_are_ignored() {
        // e.g. "glass" from a removed feature
        let d = tempdir().unwrap();
        fs::write(
            d.path().join("settings.json"),
            r#"{"appearance":"dark","glass":true}"#,
        )
        .unwrap();
        let (s, recovered) = load(d.path());
        assert!(!recovered);
        assert_eq!(s.appearance, "dark");
    }

    #[test]
    fn saves_and_loads_round_trip() {
        let d = tempdir().unwrap();
        let mut s = Settings::default();
        s.appearance = "dark".into();
        s.pins = vec!["/a".into()];
        s.tags.insert("/b".into(), "#3a86ff".into());
        s.theme.accent = "#123abc".into();
        save(d.path(), s.clone()).unwrap();
        assert_eq!(load(d.path()), (s, false));
        assert!(!d.path().join("settings.json.tmp").exists());
    }

    #[test]
    fn corrupt_file_is_kept_aside_and_defaults_load() {
        let d = tempdir().unwrap();
        fs::write(d.path().join("settings.json"), "{ not json").unwrap();
        assert_eq!(load(d.path()), (Settings::default(), true));
        assert_eq!(
            fs::read_to_string(d.path().join("settings.json.bak")).unwrap(),
            "{ not json"
        );
    }

    #[test]
    fn bad_values_are_repaired_and_missing_fields_defaulted() {
        let d = tempdir().unwrap();
        fs::write(
            d.path().join("settings.json"),
            r##"{"appearance":"purple","defaultSize":999,"theme":{"accent":"red","radius":99,"pastels":["#000000"]},"tags":{"/x":"nope","/y":"#2ec4a6"}}"##,
        )
        .unwrap();
        let (s, recovered) = load(d.path());
        assert!(!recovered);
        assert_eq!(s.appearance, "auto");
        assert_eq!(s.default_size, 160);
        assert_eq!(s.theme.accent, Theme::default().accent);
        assert_eq!(s.theme.radius, 24.0);
        assert_eq!(s.theme.pastels.len(), 5);
        assert_eq!(s.tags.len(), 1);
        assert_eq!(s.default_view, "grid"); // missing field
    }

    #[test]
    fn validates_imported_themes_strictly() {
        assert!(Theme::default().validate().is_ok());
        let mut t = Theme::default();
        t.accent = "pink".into();
        assert_eq!(t.validate().unwrap_err().kind, ErrorKind::InvalidName);
        let mut t = Theme::default();
        t.pastels.pop();
        assert!(t.validate().is_err());
        let mut t = Theme::default();
        t.shadow = 9.0;
        assert!(t.validate().is_err());
    }

    #[test]
    fn user_themes_save_list_overwrite_delete() {
        let d = tempdir().unwrap();
        let mut a = Theme::default();
        a.name = "Night Market!".into();
        save_theme(d.path(), a.clone()).unwrap();
        assert!(d.path().join("themes/night-market.json").exists());
        a.accent = "#000000".into();
        save_theme(d.path(), a.clone()).unwrap(); // same name overwrites
        assert_eq!(list_themes(d.path()), vec![a.clone()]);
        delete_theme(d.path(), "Night Market!").unwrap();
        assert!(list_themes(d.path()).is_empty());
    }

    #[test]
    fn import_and_export() {
        let d = tempdir().unwrap();
        let file = d.path().join("shared.json");
        let mut t = Theme::default();
        t.name = "Shared".into();
        export_theme(&t, &file).unwrap();
        let cfg = d.path().join("cfg");
        assert_eq!(import_theme(&cfg, &file).unwrap(), t);
        assert_eq!(list_themes(&cfg), vec![t]);
        fs::write(&file, "nope").unwrap();
        assert!(
            import_theme(&cfg, &file)
                .unwrap_err()
                .message
                .contains("valid JSON")
        );
    }

    #[test]
    fn slugs_are_file_safe() {
        assert_eq!(slug("  Night Market! "), "night-market");
        assert_eq!(slug("../../etc"), "etc");
        assert_eq!(slug("///"), "theme");
    }
}
