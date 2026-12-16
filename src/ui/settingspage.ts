// The full Settings page (user request 2026-12-15). It opens inside the main window: the sidebar
// area lists the sections, the files area shows one section at a time, and a search finds any
// setting. Everything saves as you change it, like the quick panel.
import { api, asAppError, type Places, type Settings, type TerminalChoice } from "../api";
import { shortcutLabel, revealLabel, type Combo } from "../keys";
import { formatDate, formatSize, moveItem, orderByIds } from "../logic";
import { canHide, DIVIDER, layoutFor, MENU_ITEMS, type MenuName } from "../menuconfig";
import type { Os } from "../platform";
import { clearFolderViews } from "../prefs";
import { DEFAULT_SETTINGS, type SettingsStore } from "../settings";
import { applyTheme } from "../theme";
import { confirmDialog } from "./confirm";
import { esc } from "./icons";
import { chip, createThemeControls } from "./themecontrols";
import appIcon from "../assets/icon.svg?raw";

export interface SettingsPageOptions {
  nav: HTMLElement;
  page: HTMLElement;
  store: SettingsStore;
  os: Os;
  toast: (m: string) => void;
  /** Settings changed: the app brings the screen in line. */
  onSettings: (patch: Partial<Settings>) => void;
  places: () => Places | null;
  /** Pinned folders, and replacing them (order or removal). */
  pins: () => string[];
  setPins: (pins: string[]) => void;
  /** All folder notes were cleared (the open note empties). */
  onNotesCleared: () => void;
  /** The page opened or closed (the app swaps what's on screen). */
  onToggle: (open: boolean) => void;
}

export interface SettingsPage {
  open: (section?: SectionId) => void;
  close: () => void;
  isOpen: () => boolean;
}

type SectionId = "general" | "files" | "sidebar" | "appearance" | "menus" | "system" | "shortcuts" | "advanced" | "about";

interface Row {
  label: string;
  hint?: string;
  /** Extra words that should find this row in search. */
  keywords?: string;
  control: () => string;
  /** The control sits under the label instead of beside it. */
  wide?: boolean;
}
interface Group { title: string; rows: Row[]; /** No visible title (the card speaks for itself). */ bare?: boolean }
interface Section { id: SectionId; label: string; intro: string; icon: string; groups: () => Group[] }

const svg = (d: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICONS: Record<SectionId, string> = {
  general: svg('<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>'),
  files: svg('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>'),
  sidebar: svg('<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M9.5 4v16M5.5 8.5h1.5M5.5 12h1.5"/>'),
  appearance: svg('<path d="M12 3a9 9 0 1 0 0 18c1.4 0 2-1 2-2 0-1.5-1.5-1.8-1.5-3.2 0-1 .8-1.8 1.8-1.8H17a4 4 0 0 0 4-4c0-3.9-4-7-9-7z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7" r="1"/><circle cx="15" cy="7" r="1"/>'),
  menus: svg('<rect x="4" y="3" width="16" height="18" rx="2.5"/><path d="M8 8h8M8 12h8M8 16h5"/>'),
  system: svg('<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>'),
  shortcuts: svg('<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>'),
  advanced: svg('<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>'),
  about: svg('<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>'),
};

const OS_NAME: Record<Os, string> = { mac: "macOS", windows: "Windows", linux: "Linux" };
const REPO = "https://github.com/moopsIN/moops-files";
/** Who makes Files by Moops (Settings → About). */
export const MAKER = { name: "Moops Design", site: "moops.in", siteUrl: "https://moops.in", email: "design.moops@gmail.com" };
export const TAGLINE = "A simple, colourful file manager.";

export function mountSettingsPage(o: SettingsPageOptions): SettingsPage {
  let section: SectionId = "general";
  let query = "";
  let opened = false;
  let terminals: TerminalChoice[] | null = null;
  let autostart: boolean | null = null;
  let version = "";
  let settingsPath = "";
  let notesCount: number | null = null;
  const st = () => o.store.get();

  const tc = createThemeControls({ store: o.store, toast: o.toast, render: () => renderPage(), onSettings: o.onSettings });

  function set(patch: Partial<Settings>) {
    o.store.update(patch);
    o.onSettings(patch);
    renderPage();
  }

  // ---------- small control builders (data-* attributes are handled in one place below) ----------
  const sw = (key: keyof Settings, label: string, on = Boolean(st()[key])) =>
    `<input type="checkbox" role="switch" class="switch" data-set-bool="${key}" data-fid="b-${key}" aria-label="${esc(label)}" ${on ? "checked" : ""}>`;
  const choice = <K extends keyof Settings>(key: K, label: string, options: [Settings[K], string][]) =>
    `<span class="chips" role="group" aria-label="${esc(label)}">${options.map(([v, l]) =>
      `<button type="button" class="chip${st()[key] === v ? " on" : ""}" data-set="${key}" data-value="${esc(String(v))}" data-fid="c-${key}-${esc(String(v))}" aria-pressed="${st()[key] === v}">${esc(l)}</button>`).join("")}</span>`;
  const range = (key: keyof Settings, label: string, min: number, max: number, step: number, unit = "") =>
    `<span class="rng"><input type="range" data-set-num="${key}" data-fid="r-${key}" min="${min}" max="${max}" step="${step}" value="${Number(st()[key])}" aria-label="${esc(label)}"><output data-out="${key}">${Number(st()[key])}${unit}</output></span>`;
  const btn = (act: string, label: string, extra = "") =>
    `<button type="button" class="btn" data-adv="${act}" data-fid="a-${act}" ${extra}>${esc(label)}</button>`;
  const iconBtn = (attrs: string, label: string, glyph: string, disabled = false) =>
    `<button type="button" class="ibtn" ${attrs} aria-label="${esc(label)}" title="${esc(label)}" ${disabled ? "disabled" : ""}>${glyph}</button>`;
  const UP = svg('<path d="m6 15 6-6 6 6"/>'), DOWN = svg('<path d="m6 9 6 6 6-6"/>'), X = svg('<path d="M7 7l10 10M17 7 7 17"/>');
  const note = (text: string) => `<span class="mut">${esc(text)}</span>`;

  // ---------- sections ----------
  const SECTIONS: Section[] = [
    {
      id: "general", label: "General", icon: ICONS.general,
      intro: "How Files by Moops starts and how folders open.",
      groups: () => {
        const s = st();
        return [
          { title: "Tabs", rows: [
            { label: "Reopen tabs next time", hint: "Your tabs come back when Files by Moops starts. Off: it opens one tab at the start folder below.", keywords: "tabs restore session remember",
              control: () => sw("reopenTabs", "Reopen tabs next time") },
          ] },
          { title: "Starting up", rows: [
            { label: "Start in", hint: s.startFolder === "custom" && s.customFolder ? s.customFolder : "The folder shown when Files by Moops opens.", keywords: "home last folder launch open",
              control: () => `<span class="chips">${chip("data-start", "home", "Home", s.startFolder === "home")}${chip("data-start", "last", "Last folder", s.startFolder === "last")}${chip("data-start", "custom", "Choose…", s.startFolder === "custom")}</span>` },
          ] },
          { title: "New folders open with", rows: [
            { label: "View", hint: "Folders you've changed keep their own view.", keywords: "grid list compact default",
              control: () => choice("defaultView", "Default view", [["grid", "Grid"], ["list", "List"], ["compact", "Compact"]]) },
            { label: "Icon size", keywords: "zoom bigger smaller default size", control: () => range("defaultSize", "Default icon size", 40, 160, 4, "px") },
            { label: "Sort by", keywords: "order name date modified size kind type",
              control: () => choice("defaultSort", "Sort by", [["name", "Name"], ["date", "Modified"], ["size", "Size"], ["kind", "Kind"]]) },
            { label: "Sort order", control: () => `<span class="chips"><button type="button" class="chip${!s.sortDescending ? " on" : ""}" data-set="sortDescending" data-value="false" data-fid="c-desc-0" aria-pressed="${!s.sortDescending}">Ascending</button><button type="button" class="chip${s.sortDescending ? " on" : ""}" data-set="sortDescending" data-value="true" data-fid="c-desc-1" aria-pressed="${s.sortDescending}">Descending</button></span>` },
          ] },
          { title: "Clicking", rows: [
            { label: "Open items with", hint: "Single click opens files and folders straight away; ⌘/Ctrl or Shift still select.", keywords: "double click single click",
              control: () => choice("openOn", "Open items with", [["double", "Double-click"], ["single", "Single click"]]) },
          ] },
        ];
      },
    },
    {
      id: "files", label: "Files & folders", icon: ICONS.files,
      intro: "What you see in a folder, and how careful Files by Moops is.",
      groups: () => {
        const s = st();
        const sample = Date.now() - 3 * 3_600_000;
        return [
          { title: "Showing files", rows: [
            { label: "Show hidden files", hint: "Files starting with a dot, and system files.", keywords: "dotfiles", control: () => sw("showHidden", "Show hidden files") },
            { label: "Show thumbnails", hint: "Previews of images and videos in Grid and Compact views. List view keeps icons.", keywords: "preview thumbnail picture photo video image",
              control: () => sw("thumbnails", "Show thumbnails") },
            { label: "Show file extensions", hint: "Like .pdf or .jpg. Renaming always shows the full name.", keywords: "extension suffix type", control: () => sw("showExtensions", "Show file extensions") },
            { label: "Folders before files", hint: "Off mixes folders in with files.", keywords: "folders first sort", control: () => sw("foldersFirst", "Folders before files") },
            { label: "Dates", hint: `For example: ${formatDate(sample, s.dateFormat)}`, keywords: "date format time modified relative iso",
              control: () => choice("dateFormat", "Date style", [["short", "8 Dec 2026"], ["long", "With time"], ["relative", "3 h ago"], ["iso", "2026-12-08"]]) },
            { label: "Sizes", hint: `1.5 million bytes shows as ${formatSize(1_500_000, s.sizeUnits)}`, keywords: "kb mb gb units bytes",
              control: () => choice("sizeUnits", "Size units", [["binary", "1 KB = 1024 bytes"], ["decimal", "1 KB = 1000 bytes"]]) },
          ] },
          { title: "Safety", rows: [
            { label: "Ask before moving to Trash", hint: "Deleting forever always asks first.", keywords: "confirm delete bin recycle", control: () => sw("confirmTrash", "Ask before moving to Trash") },
          ] },
          { title: "Live updates", rows: [
            { label: "Watch folders for changes", hint: "Shows new and changed files right away. Turn off for slow network drives.", keywords: "refresh auto watch network",
              control: () => sw("watchFolders", "Watch folders for changes") },
          ] },
          { title: "Folder notes", rows: [
            { label: "Notes", hint: "The Notes card keeps a short note (up to 300 characters) for each folder, saved as you type. Notes follow folders you rename or move in Files by Moops.", keywords: "notes memo jot paper", control: () => "" },
          ] },
        ];
      },
    },
    {
      id: "sidebar", label: "Sidebar", icon: ICONS.sidebar,
      intro: "Which places show in the sidebar, and in what order.",
      groups: () => [
        { title: "Layout", rows: [
          { label: "Collapse to icons", hint: "Also ⌥⌘S / Ctrl+Alt+S, or the button above the sidebar.", keywords: "rail narrow hide sidebar", control: () => sw("sidebarCollapsed", "Collapse the sidebar to icons") },
          { label: "Show drives", keywords: "disks usb volumes network", control: () => sw("showDrives", "Show drives") },
        ] },
        { title: "Places", rows: [{ label: "Places", hint: "Turn places on or off and move them up or down.", keywords: "home desktop documents downloads pictures music trash order", wide: true, control: placesEditor }] },
        { title: "Pinned folders", rows: [{ label: "Pinned folders", hint: "Pin folders from their right-click menu.", keywords: "pins favourites favorites", wide: true, control: pinsEditor }] },
      ],
    },
    {
      id: "appearance", label: "Appearance", icon: ICONS.appearance,
      intro: "Theme, colours, shape and motion. The Theme button has the same controls for quick changes.",
      groups: () => [
        { title: "Theme", rows: [
          { label: "Appearance", hint: "Auto follows your system's light or dark mode.", keywords: "dark light mode", control: () => tc.appearance() },
          { label: "Presets", keywords: "theme sherbet mint lilac lemon sky peach", wide: true, control: () => tc.presets() + tc.manage() },
        ] },
        { title: "Colours", rows: [{ label: "Colours", hint: "Folders and Moops use curated colours so they always read well with the outlines.", keywords: "background accent folder pastel moops colour color", wide: true, control: () => `<div class="tcols">${tc.colours()}</div>` }] },
        { title: "Shape", rows: [{ label: "Corners and shadow", hint: "Corners round every card and button; shadow sets the hard offset under them.", keywords: "radius rounded shadow", wide: true, control: () => `<div class="tcols">${tc.shape()}</div>` }] },
        { title: "Comfort", rows: [
          { label: "Motion", hint: "Reduce turns off animations, even if your system allows them.", keywords: "animation reduce motion accessibility",
            control: () => choice("motion", "Motion", [["system", "Follow system"], ["reduce", "Reduce"]]) },
          { label: "Density", hint: "Compact fits more on screen.", keywords: "compact spacing size", control: () => choice("density", "Density", [["comfortable", "Comfortable"], ["compact", "Compact"]]) },
        ] },
      ],
    },
    {
      id: "menus", label: "Right-click menu", icon: ICONS.menus,
      intro: "Choose which items the right-click menus show, and their order. Dividers group them.",
      groups: () => [
        { title: "On files and folders", rows: [{ label: "File menu", keywords: "context menu right click items order", wide: true, control: () => menuEditor("file") }] },
        { title: "On empty space", rows: [{ label: "Folder menu", keywords: "context menu right click background", wide: true, control: () => menuEditor("folder") }] },
      ],
    },
    {
      id: "system", label: "System", icon: ICONS.system,
      intro: `How Files by Moops works with ${OS_NAME[o.os]}.`,
      groups: () => [
        { title: "Apps", rows: [
          { label: "Open in Terminal uses", hint: "Automatic picks the usual one. If your choice can't start, the usual one is used.", keywords: "terminal shell console iterm warp powershell cmd", control: terminalControl },
          { label: "Opening files", hint: "Files open in their default app. Right-click → Open with… picks another.", keywords: "default app open with", control: () => "" },
        ] },
        { title: "Startup", rows: [
          { label: "Open at login", hint: "Start Files by Moops when you sign in.", keywords: "autostart launch startup boot", control: autostartControl },
        ] },
        { title: "Trash", rows: [
          { label: "Trash", hint: o.os === "mac" ? "The Trash button opens the Trash in Finder (macOS keeps it private)." : "The Trash opens inside Files by Moops, where you can put things back.", keywords: "bin recycle", control: () => "" },
        ] },
      ],
    },
    {
      id: "shortcuts", label: "Shortcuts", icon: ICONS.shortcuts,
      intro: "Keyboard shortcuts work while the files area has focus.",
      groups: () => SHORTCUT_GROUPS.map((g) => ({
        title: g.title,
        rows: g.items.map(([label, combo]) => ({ label, keywords: "keyboard shortcut key", control: () => `<kbd>${esc(keyLabel(combo, o.os))}</kbd>` })),
      })),
    },
    {
      id: "advanced", label: "Advanced", icon: ICONS.advanced,
      intro: "Your settings file, moving settings between computers, and starting over.",
      groups: () => [
        { title: "Settings file", rows: [
          { label: "Location", hint: settingsPath || "…", keywords: "json config path folder", control: () => btn("reveal", revealLabel(o.os)) },
          { label: "Export settings", hint: "Everything on this page, plus tags and pinned folders, as one file.", keywords: "backup save", control: () => btn("export", "Export…") },
          { label: "Import settings", hint: "Replaces your current settings with an exported file.", keywords: "restore load", control: () => btn("import", "Import…") },
        ] },
        { title: "Start over", rows: [
          { label: "Forget folder views", hint: "Every folder goes back to the default view and icon size.", keywords: "reset views size", control: () => btn("forget-views", "Forget") },
          { label: "Clear all folder notes", hint: notesCount === null ? "…" : notesCount === 0 ? "No folder has a note yet." : `${notesCount} ${notesCount === 1 ? "folder has" : "folders have"} a note, kept in a small database on this computer.`, keywords: "notes memo delete",
            control: () => btn("clear-notes", "Clear…", notesCount ? "" : "disabled") },
          { label: "Reset all settings", hint: "Back to how Files by Moops came. Tags and pinned folders are kept.", keywords: "defaults factory", control: () => btn("reset", "Reset…", 'style="--b:var(--p1)"') },
        ] },
      ],
    },
    {
      id: "about", label: "About", icon: ICONS.about,
      intro: "Who makes Files by Moops, and which version you have.",
      groups: () => [
        { title: "Files by Moops", bare: true, rows: [
          { label: "Files by Moops", keywords: "about name version description", wide: true, control: () =>
            `<div class="about-hero"><span class="about-icon">${appIcon}</span><span class="about-text"><b class="about-name">Files by Moops</b><span class="about-line">${esc(TAGLINE)}</span><span class="about-ver">Version ${esc(version || "…")}</span></span></div>` },
        ] },
        { title: "Made by", rows: [
          { label: MAKER.name, hint: "Design and development", keywords: "about us team company maker moops design", control: () => "" },
          { label: "Website", hint: MAKER.site, keywords: "about us web site moops.in", control: () => btn("site", "Visit") },
          { label: "Email", hint: MAKER.email, keywords: "about us contact mail support feedback", control: () => btn("mail", "Write") },
        ] },
        { title: "This copy", rows: [
          { label: "Version", keywords: "version update", control: () => `<span class="val">${esc(version || "…")}</span>` },
          { label: "System", control: () => `<span class="val">${OS_NAME[o.os]}</span>` },
          { label: "Built with", control: () => `<span class="val">Rust and Tauri 2</span>` },
          { label: "Licence", control: () => `<span class="val">MIT</span>` },
          { label: "Newer versions", hint: "New releases are on GitHub. Files by Moops doesn't update itself yet.", keywords: "update upgrade release download", control: () => btn("releases", "Open") },
          { label: "Source code", hint: "github.com/moopsIN/moops-files", keywords: "github repo", control: () => btn("repo", "Open") },
        ] },
      ],
    },
  ];
  const sectionOf = (id: SectionId) => SECTIONS.find((x) => x.id === id)!;

  // ---------- editors ----------
  function placesEditor(): string {
    const p = o.places();
    if (!p) return note("Loading…");
    const s = st();
    const list = orderByIds(p.places, s.placeOrder);
    const rows = list.map((pl, i) =>
      `<li><span class="lname">${esc(pl.label)}</span><span class="lacts">${iconBtn(`data-place-move="${esc(pl.id)}" data-by="-1" data-fid="pm-${esc(pl.id)}-u"`, `Move ${pl.label} up`, UP, i === 0)}${iconBtn(`data-place-move="${esc(pl.id)}" data-by="1" data-fid="pm-${esc(pl.id)}-d"`, `Move ${pl.label} down`, DOWN, i === list.length - 1)}<input type="checkbox" role="switch" class="switch" data-place="${esc(pl.id)}" data-fid="ps-${esc(pl.id)}" aria-label="Show ${esc(pl.label)}" ${s.hiddenPlaces.includes(pl.id) ? "" : "checked"}></span></li>`).join("");
    const trash = `<li><span class="lname">Trash</span><span class="lacts"><input type="checkbox" role="switch" class="switch" data-place="trash" data-fid="ps-trash" aria-label="Show Trash" ${s.hiddenPlaces.includes("trash") ? "" : "checked"}></span></li>`;
    return `<ul class="olist">${rows}${trash}</ul>${s.placeOrder.length ? `<button type="button" class="linkbtn" data-adv="places-reset" data-fid="a-places-reset">Reset order</button>` : ""}`;
  }

  function pinsEditor(): string {
    const pins = o.pins();
    if (!pins.length) return note("Nothing pinned yet.");
    const name = (p: string) => p.slice(Math.max(p.lastIndexOf("/"), p.lastIndexOf("\\")) + 1) || p;
    return `<ul class="olist">${pins.map((p, i) =>
      `<li><span class="lname" title="${esc(p)}">${esc(name(p))}</span><span class="lacts">${iconBtn(`data-pin-move="${i}" data-by="-1" data-fid="pn-${i}-u"`, `Move ${name(p)} up`, UP, i === 0)}${iconBtn(`data-pin-move="${i}" data-by="1" data-fid="pn-${i}-d"`, `Move ${name(p)} down`, DOWN, i === pins.length - 1)}${iconBtn(`data-pin-remove="${i}" data-fid="pn-${i}-x"`, `Unpin ${name(p)}`, X)}</span></li>`).join("")}</ul>`;
  }

  const layoutKey = (m: MenuName) => (m === "file" ? "menuFile" : "menuFolder") as "menuFile" | "menuFolder";
  function menuEditor(m: MenuName): string {
    const s = st();
    const layout = layoutFor(m, s[layoutKey(m)]);
    const label = (k: string) => MENU_ITEMS[m].find((i) => i.key === k)?.label ?? k;
    const shown = (k: string) => !s.menuHidden.includes(`${m}:${k}`) || !canHide(m, k);
    const rows = layout.map((k, i) => {
      const moves = `${iconBtn(`data-menu-move="${m}" data-i="${i}" data-by="-1" data-fid="mm-${m}-${i}-u"`, `Move ${k === DIVIDER ? "divider" : label(k)} up`, UP, i === 0)}${iconBtn(`data-menu-move="${m}" data-i="${i}" data-by="1" data-fid="mm-${m}-${i}-d"`, `Move ${k === DIVIDER ? "divider" : label(k)} down`, DOWN, i === layout.length - 1)}`;
      if (k === DIVIDER) return `<li class="div"><span class="lname">Divider</span><span class="lacts">${moves}${iconBtn(`data-menu-divider-remove="${m}" data-i="${i}" data-fid="md-${m}-${i}"`, "Remove divider", X)}</span></li>`;
      const fixed = !canHide(m, k);
      return `<li class="${shown(k) ? "" : "off"}"><span class="lname">${esc(label(k))}${fixed ? ` <span class="mut">· always shown</span>` : ""}</span><span class="lacts">${moves}<input type="checkbox" role="switch" class="switch" data-menu-toggle="${m}" data-key="${esc(k)}" data-fid="mt-${m}-${esc(k)}" aria-label="Show ${esc(label(k))}" ${shown(k) ? "checked" : ""} ${fixed ? "disabled" : ""}></span></li>`;
    }).join("");
    const preview = layout.filter((k) => k === DIVIDER || shown(k))
      .reduce<string[]>((acc, k) => (k === DIVIDER && (!acc.length || acc[acc.length - 1] === DIVIDER) ? acc : [...acc, k]), [])
      .filter((k, i, a) => !(k === DIVIDER && i === a.length - 1))
      .map((k) => (k === DIVIDER ? "<hr>" : `<span>${esc(label(k))}</span>`)).join("");
    return `<div class="menued"><ul class="olist">${rows}</ul><div class="menuprev" aria-label="Preview"><span class="mut">Preview</span><div class="mp">${preview}</div></div></div>
      <div class="acts"><button type="button" class="btn" data-menu-divider-add="${m}" data-fid="ma-${m}">Add divider</button>${s[layoutKey(m)].length || s.menuHidden.some((h) => h.startsWith(`${m}:`)) ? `<button type="button" class="btn" data-menu-reset="${m}" data-fid="mr-${m}">Reset to default</button>` : ""}</div>`;
  }

  function terminalControl(): string {
    if (!terminals) return note("Looking…");
    const cur = st().terminal;
    const opts = [{ id: "auto", label: "Automatic" }, ...terminals];
    if (cur !== "auto" && !terminals.some((t) => t.id === cur)) opts.push({ id: cur, label: `${cur} (not found)` });
    return `<select data-terminal data-fid="terminal" aria-label="Terminal app">${opts.map((t) => `<option value="${esc(t.id)}" ${t.id === cur ? "selected" : ""}>${esc(t.label)}</option>`).join("")}</select>`;
  }
  function autostartControl(): string {
    if (autostart === null) return note("…");
    return `<input type="checkbox" role="switch" class="switch" data-autostart data-fid="autostart" aria-label="Open at login" ${autostart ? "checked" : ""}>`;
  }

  // ---------- rendering ----------
  // A wide row named like its group shows just its hint (the group title already names it).
  const rowHtml = (r: Row, g: Group) => {
    const named = !(r.wide && r.label === g.title);
    const head = named || r.hint
      ? `<div class="sl">${named ? `<span class="st">${esc(r.label)}</span>` : ""}${r.hint ? `<span class="sh">${esc(r.hint)}</span>` : ""}</div>`
      : "";
    return `<div class="sr${r.wide ? " wide" : ""}">${head}<div class="sc">${r.control()}</div></div>`;
  };
  const groupHtml = (g: Group) =>
    `<section class="sg" aria-label="${esc(g.title)}">${g.bare ? "" : `<h3>${esc(g.title)}</h3>`}${g.rows.map((r) => rowHtml(r, g)).join("")}</section>`;

  function renderNav() {
    o.nav.innerHTML = `
      <label class="sfind"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m21 21-5.5-5.5"/></svg><input id="sfind" type="search" placeholder="Find a setting" autocomplete="off" spellcheck="false" aria-label="Find a setting" value="${esc(query)}"></label>
      <div class="nav" role="tablist" aria-orientation="vertical" aria-label="Settings sections">${SECTIONS.map((x) =>
        `<button type="button" role="tab" id="stab-${x.id}" aria-controls="setpage" data-section="${x.id}" aria-selected="${!query && section === x.id}" tabindex="${section === x.id ? 0 : -1}" class="${!query && section === x.id ? "on" : ""}">${x.icon}<span>${esc(x.label)}</span></button>`).join("")}</div>`;
  }

  function matches(sec: Section, r: Row, words: string[]) {
    const hay = `${r.label} ${r.hint ?? ""} ${r.keywords ?? ""} ${sec.label}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  }

  function renderPage() {
    if (!opened) return;
    const fid = (document.activeElement as HTMLElement | null)?.closest?.("#setpage") ? (document.activeElement as HTMLElement).dataset.fid ?? tc.focusKey(document.activeElement) : null;
    const scroll = o.page.querySelector(".sbody")?.scrollTop ?? 0;
    let title: string, intro: string, body: string;
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length) {
      const hits = SECTIONS.map((sec) => ({ sec, groups: sec.groups().map((g) => ({ ...g, rows: g.rows.filter((r) => matches(sec, r, words)) })).filter((g) => g.rows.length) }))
        .filter((x) => x.groups.length);
      title = "Search";
      intro = hits.length ? `Settings matching “${query.trim()}”.` : `Nothing matches “${query.trim()}”.`;
      body = hits.map(({ sec, groups }) => `<h2 class="shit">${esc(sec.label)}</h2>${groups.map(groupHtml).join("")}`).join("");
    } else {
      const sec = sectionOf(section);
      title = sec.label;
      intro = sec.intro;
      body = sec.groups().map(groupHtml).join("");
    }
    o.page.setAttribute("aria-labelledby", "sp-title");
    o.page.innerHTML = `
      <header class="shead"><div><h1 id="sp-title">${esc(title)}</h1><p class="mut">${esc(intro)}</p></div><button type="button" class="btn" data-adv="done" data-fid="done" style="--b:var(--p4)">Done</button></header>
      <div class="sbody" role="tabpanel" tabindex="0" aria-labelledby="sp-title">${body}</div>`;
    const sb = o.page.querySelector<HTMLElement>(".sbody")!;
    sb.scrollTop = scroll;
    if (fid) (o.page.querySelector<HTMLElement>(`[data-fid="${CSS.escape(fid)}"]`) ?? null)?.focus({ preventScroll: true });
    tc.refocus(o.page, fid && !o.page.querySelector(`[data-fid="${CSS.escape(fid)}"]`) ? fid : null);
  }

  function show(id: SectionId) {
    section = id;
    query = "";
    renderNav();
    renderPage();
    o.page.querySelector<HTMLElement>(".sbody")!.scrollTop = 0;
  }

  // ---------- events ----------
  o.nav.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-section]");
    if (b) { show(b.dataset.section as SectionId); b.focus(); }
  });
  o.nav.addEventListener("input", (e) => {
    const t = e.target as HTMLInputElement;
    if (t.id !== "sfind") return;
    query = t.value;
    o.nav.querySelectorAll<HTMLElement>("[data-section]").forEach((b) => {
      const on = !query && b.dataset.section === section;
      b.classList.toggle("on", on);
      b.setAttribute("aria-selected", String(on));
    });
    renderPage();
  });
  o.nav.addEventListener("keydown", (e) => {
    const t = e.target as HTMLElement;
    if (t.id === "sfind" && e.key === "Escape" && query) { e.stopPropagation(); t.blur(); (t as HTMLInputElement).value = ""; query = ""; renderNav(); renderPage(); o.nav.querySelector<HTMLInputElement>("#sfind")?.focus(); return; }
    if (!t.dataset.section || (e.key !== "ArrowDown" && e.key !== "ArrowUp")) return;
    e.preventDefault();
    const i = SECTIONS.findIndex((x) => x.id === t.dataset.section);
    const next = SECTIONS[(i + (e.key === "ArrowDown" ? 1 : SECTIONS.length - 1)) % SECTIONS.length].id;
    show(next);
    o.nav.querySelector<HTMLElement>(`[data-section="${next}"]`)?.focus();
  });

  o.page.addEventListener("click", async (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("button");
    if (!b || (b as HTMLButtonElement).disabled) return;
    if (await tc.click(b)) return;
    const s = st();
    if (b.dataset.set) {
      const key = b.dataset.set as keyof Settings;
      const raw = b.dataset.value!;
      const value = raw === "true" ? true : raw === "false" ? false : raw;
      return set({ [key]: value } as Partial<Settings>);
    }
    if (b.dataset.start) {
      if (b.dataset.start !== "custom") return set({ startFolder: b.dataset.start as Settings["startFolder"] });
      const p = await api.pickFolder().catch(() => null);
      if (p) set({ startFolder: "custom", customFolder: p });
      return;
    }
    if (b.dataset.placeMove) {
      const p = o.places();
      if (!p) return;
      const ids = orderByIds(p.places, s.placeOrder).map((x) => x.id);
      return set({ placeOrder: moveItem(ids, ids.indexOf(b.dataset.placeMove), Number(b.dataset.by)) });
    }
    if (b.dataset.pinMove) { o.setPins(moveItem(o.pins(), Number(b.dataset.pinMove), Number(b.dataset.by))); o.onSettings({}); return renderPage(); }
    if (b.dataset.pinRemove) { o.setPins(o.pins().filter((_, i) => i !== Number(b.dataset.pinRemove))); o.onSettings({}); return renderPage(); }
    if (b.dataset.menuMove) {
      const m = b.dataset.menuMove as MenuName;
      return set({ [layoutKey(m)]: moveItem(layoutFor(m, s[layoutKey(m)]), Number(b.dataset.i), Number(b.dataset.by)) } as Partial<Settings>);
    }
    if (b.dataset.menuDividerAdd) {
      const m = b.dataset.menuDividerAdd as MenuName;
      return set({ [layoutKey(m)]: [...layoutFor(m, s[layoutKey(m)]), DIVIDER] } as Partial<Settings>);
    }
    if (b.dataset.menuDividerRemove) {
      const m = b.dataset.menuDividerRemove as MenuName;
      return set({ [layoutKey(m)]: layoutFor(m, s[layoutKey(m)]).filter((_, i) => i !== Number(b.dataset.i)) } as Partial<Settings>);
    }
    if (b.dataset.menuReset) {
      const m = b.dataset.menuReset as MenuName;
      return set({ [layoutKey(m)]: [], menuHidden: s.menuHidden.filter((h) => !h.startsWith(`${m}:`)) } as Partial<Settings>);
    }
    switch (b.dataset.adv) {
      case "done": return close();
      case "places-reset": return set({ placeOrder: [] });
      case "reveal": if (settingsPath) await api.reveal(settingsPath).catch((err) => o.toast(asAppError(err).message)); return;
      case "repo": return void api.openUrl(REPO).catch((err) => o.toast(asAppError(err).message));
      case "releases": return void api.openUrl(`${REPO}/releases`).catch((err) => o.toast(asAppError(err).message));
      case "site": return void api.openUrl(MAKER.siteUrl).catch((err) => o.toast(asAppError(err).message));
      case "mail": return void api.openUrl(`mailto:${MAKER.email}?subject=${encodeURIComponent("Files by Moops")}`).catch((err) => o.toast(asAppError(err).message));
      case "forget-views": clearFolderViews(); o.onSettings({}); return o.toast("Every folder uses the default view again");
      case "clear-notes": {
        const ok = await confirmDialog({ title: "Clear all folder notes?", body: `This deletes the notes of ${notesCount} ${notesCount === 1 ? "folder" : "folders"}. It can’t be undone.`, confirm: "Clear notes", danger: true });
        if (!ok) return;
        try {
          await api.notesClear();
          notesCount = 0;
          o.onNotesCleared();
          o.toast("Cleared all folder notes");
        } catch (err) {
          o.toast(asAppError(err).message);
        }
        return renderPage();
      }
      case "export": {
        const path = await api.pickSettingsExport().catch(() => null);
        if (!path) return;
        return void api.exportSettings(st(), path).then(() => o.toast("Exported your settings"), (err) => o.toast(asAppError(err).message));
      }
      case "import": {
        const path = await api.pickSettingsFile().catch(() => null);
        if (!path) return;
        try {
          replaceAll(await api.importSettings(path));
          o.toast("Imported settings");
        } catch (err) {
          o.toast(asAppError(err).message);
        }
        return;
      }
      case "reset": {
        const ok = await confirmDialog({ title: "Reset all settings?", body: "Everything goes back to how Files by Moops came. Your tags and pinned folders are kept.", confirm: "Reset", danger: true });
        if (!ok) return;
        replaceAll({ ...DEFAULT_SETTINGS, tags: s.tags, pins: s.pins, lastFolder: s.lastFolder });
        return o.toast("Settings are back to their defaults");
      }
    }
  });

  function replaceAll(next: Settings) {
    o.store.update(next);
    applyTheme(next.theme, next.appearance);
    o.setPins(next.pins);
    o.onSettings(next);
    renderPage();
  }

  o.page.addEventListener("input", (e) => {
    const t = e.target as HTMLInputElement;
    if (tc.input(t)) return;
    if (t.dataset.setNum) {
      const out = o.page.querySelector(`[data-out="${t.dataset.setNum}"]`);
      if (out) out.textContent = `${t.value}${t.dataset.setNum === "defaultSize" ? "px" : ""}`;
      o.store.update({ [t.dataset.setNum]: Number(t.value) } as Partial<Settings>);
    }
  });
  o.page.addEventListener("change", async (e) => {
    const t = e.target as HTMLInputElement;
    if (t.dataset.setNum) return set({ [t.dataset.setNum]: Number(t.value) } as Partial<Settings>);
    if (t.dataset.setBool) return set({ [t.dataset.setBool]: t.checked } as Partial<Settings>);
    const s = st();
    if (t.dataset.place) {
      const hidden = t.checked ? s.hiddenPlaces.filter((x) => x !== t.dataset.place) : [...s.hiddenPlaces, t.dataset.place];
      return set({ hiddenPlaces: hidden });
    }
    if (t.dataset.menuToggle) {
      const k = `${t.dataset.menuToggle}:${t.dataset.key}`;
      return set({ menuHidden: t.checked ? s.menuHidden.filter((x) => x !== k) : [...s.menuHidden, k] });
    }
    if ("terminal" in t.dataset) return set({ terminal: (t as unknown as HTMLSelectElement).value });
    if ("autostart" in t.dataset) {
      try {
        autostart = await api.autostartSet(t.checked);
      } catch (err) {
        o.toast(asAppError(err).message);
        autostart = await api.autostartGet().catch(() => false);
      }
      renderPage();
    }
  });
  o.page.addEventListener("submit", (e) => {
    e.preventDefault();
    void tc.submit(e.target as HTMLFormElement);
  });
  o.page.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && tc.naming()) { e.stopPropagation(); tc.cancelNaming(); }
    else if (e.key === "Escape" && tc.closePalette()) e.stopPropagation();
  });

  // ---------- open / close ----------
  function loadExtras() {
    if (!terminals) void api.terminalChoices().then((t) => { terminals = t; renderPage(); }, () => { terminals = []; renderPage(); });
    void api.autostartGet().then((v) => { autostart = v; renderPage(); }, () => { autostart = false; renderPage(); });
    if (!version) void api.appVersion().then((v) => { version = v; renderPage(); }, () => {});
    if (!settingsPath) void api.settingsFile().then((p) => { settingsPath = p; renderPage(); }, () => {});
    void api.notesCount().then((n) => { notesCount = n; renderPage(); }, () => { notesCount = 0; renderPage(); });
    void tc.refreshUserThemes();
  }

  function open(id?: SectionId) {
    if (id) section = id;
    query = "";
    opened = true;
    o.nav.hidden = false;
    o.page.hidden = false;
    o.onToggle(true);
    renderNav();
    renderPage();
    loadExtras();
    o.nav.querySelector<HTMLElement>(`[data-section="${section}"]`)?.focus();
  }
  function close() {
    if (!opened) return;
    opened = false;
    o.nav.hidden = true;
    o.page.hidden = true;
    o.onToggle(false);
  }

  return { open, close, isOpen: () => opened };
}

// ---------- shortcut list (matches the keyboard handling in app.ts) ----------
type Combos = Combo | { mac: Combo; other: Combo };
const keyLabel = (c: Combos, os: Os) => shortcutLabel("mac" in c ? (os === "mac" ? c.mac : c.other) : c, os);

const SHORTCUT_GROUPS: { title: string; items: [string, Combos][] }[] = [
  { title: "Files", items: [
    ["Open", { mac: { key: "Down", mod: true }, other: { key: "Enter" } }],
    ["New folder", { key: "N", mod: true, shift: true }],
    ["New file", { key: "N", mod: true, alt: true }],
    ["Rename", { key: "F2" }],
    ["Duplicate", { key: "D", mod: true }],
    ["Copy", { key: "C", mod: true }],
    ["Cut", { key: "X", mod: true }],
    ["Paste", { key: "V", mod: true }],
    ["Copy path", { key: "C", mod: true, alt: true }],
    ["Undo the last action", { key: "Z", mod: true }],
    ["Move to Trash", { mac: { key: "Backspace", mod: true }, other: { key: "Delete" } }],
    ["Delete forever", { mac: { key: "Backspace", mod: true, alt: true }, other: { key: "Delete", shift: true } }],
    ["Select all", { key: "A", mod: true }],
    ["Right-click menu", { key: "F10", shift: true }],
  ] },
  { title: "Getting around", items: [
    ["Back", { key: "[", mod: true }],
    ["Forward", { key: "]", mod: true }],
    ["Up one folder", { key: "Up", mod: true }],
    ["Go to a folder", { key: "L", mod: true }],
    ["Search this folder", { key: "F", mod: true }],
    ["Refresh", { key: "R", mod: true }],
    ["Show in file browser", { key: "R", mod: true, shift: true }],
    ["Open in Terminal", { key: "T", mod: true, alt: true }],
  ] },
  { title: "Tabs", items: [
    ["New tab", { key: "T", mod: true }],
    ["Close tab", { key: "W", mod: true }],
    ["Next tab", { key: "Tab", ctrl: true }],
    ["Previous tab", { key: "Tab", ctrl: true, shift: true }],
  ] },
  { title: "View", items: [
    ["Grid", { key: "1", mod: true }],
    ["List", { key: "2", mod: true }],
    ["Compact", { key: "3", mod: true }],
    ["Bigger icons", { key: "=", mod: true }],
    ["Smaller icons", { key: "-", mod: true }],
    ["Show hidden files", { key: ".", mod: true, shift: true }],
    ["Info panel", { key: "I", mod: true }],
    ["Show or hide the sidebar", { key: "S", mod: true, alt: true }],
    ["Settings", { key: ",", mod: true }],
  ] },
];
