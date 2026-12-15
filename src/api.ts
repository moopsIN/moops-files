// The only place that calls Rust. Types mirror src-tauri/src/{fs_ops,places,error}.rs.
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";

export type Kind =
  | "dir" | "img" | "doc" | "pdf" | "code" | "script" | "zip" | "audio" | "video" | "sheet" | "disk"
  | "slides" | "font" | "model" | "ebook" | "app" | "database" | "key" | "calendar" | "contact" | "email" | "web" | "url"
  | "other";

export interface Entry {
  name: string;
  path: string;
  kind: Kind;
  size: number; // bytes, 0 for folders
  modified: number; // unix ms, 0 if unknown
  hidden: boolean;
  isSymlink: boolean;
  readonly: boolean;
}

export interface Place { id: string; label: string; path: string }
export interface Drive { name: string; path: string; total: number; available: number; removable: boolean; network: boolean }
export interface Places { home: string; places: Place[]; drives: Drive[] }

export type ErrorKind =
  | "notFound" | "permissionDenied" | "notADirectory" | "invalidPath" | "invalidName"
  | "alreadyExists" | "cancelled" | "unsupported" | "io";
export interface AppError { kind: ErrorKind; message: string }

export const api = {
  listDir: (path: string) => invoke<Entry[]>("list_dir", { path }),
  /** Visible files and folders directly inside `path`. */
  countItems: (path: string) => invoke<{ files: number; folders: number }>("count_items", { path }),
  resolveDir: (input: string) => invoke<string>("resolve_dir", { input }),
  places: () => invoke<Places>("get_places"),
  storage: (path: string) => invoke<Drive | null>("storage", { path }),

  // Phase 3: changing files
  createDir: (parent: string, name: string) => invoke<string>("create_dir", { parent, name }),
  createFile: (parent: string, name: string) => invoke<string>("create_file", { parent, name }),
  rename: (path: string, newName: string) => invoke<string>("rename_item", { path, newName }),
  deletePermanently: (targets: string[]) => invoke<void>("delete_permanently", { targets }),
  trash: (targets: string[]) => invoke<Trashed[]>("trash_items", { targets }),
  restore: (items: Trashed[]) => invoke<void>("restore_items", { items }),
  open: (path: string) => invoke<void>("open_path", { path }),
  reveal: (path: string) => invoke<void>("reveal", { path }),
  watch: (path: string) => invoke<void>("watch_dir", { path }),
  transfer: (id: number, targets: string[], dest: string, mode: TransferMode) =>
    invoke<string[]>("transfer", { id, targets, dest, mode }),
  cancelOp: (id: number) => invoke<void>("cancel_op", { id }),
  onProgress: (cb: (p: OpProgress) => void): Promise<UnlistenFn> => listen<OpProgress>("op-progress", (e) => cb(e.payload)),
  onDirChanged: (cb: (path: string) => void): Promise<UnlistenFn> => listen<string>("dir-changed", (e) => cb(e.payload)),

  // Phase 4: system clipboard and menu bar
  /** Put files on the system clipboard; `cut` marks them the way Explorer / GNOME / KDE do. */
  clipboardWriteFiles: (targets: string[], cut = false) => invoke<void>("clipboard_write_files", { targets, cut }),
  /** Files on the system clipboard, and whether another app marked them as cut. */
  clipboardReadFiles: () => invoke<{ paths: string[]; cut: boolean }>("clipboard_read_files"),
  clipboardWriteText: (text: string) => invoke<void>("clipboard_write_text", { text }),
  onMenu: (cb: (id: string) => void): Promise<UnlistenFn> => listen<string>("menu", (e) => cb(e.payload)),

  // Phase 5: settings and themes
  getSettings: () => invoke<{ settings: Settings; recovered: boolean }>("get_settings"),
  saveSettings: (settings: Settings) => invoke<Settings>("save_settings", { settings }),
  listThemes: () => invoke<Theme[]>("list_themes"),
  saveTheme: (theme: Theme) => invoke<Theme>("save_theme", { theme }),
  deleteTheme: (name: string) => invoke<void>("delete_theme", { name }),
  importTheme: (path: string) => invoke<Theme>("import_theme", { path }),
  exportTheme: (theme: Theme, path: string) => invoke<void>("export_theme", { theme, path }),
  pickThemeFile: async () => {
    const p = await openDialog({ title: "Import theme", multiple: false, directory: false, filters: [{ name: "Files by Moops theme", extensions: ["json"] }] });
    return typeof p === "string" ? p : null;
  },
  pickExportPath: (name: string) =>
    saveDialog({ title: "Export theme", defaultPath: `${name}.moopstheme.json`, filters: [{ name: "Files by Moops theme", extensions: ["json"] }] }),
  markReady: () => invoke<void>("mark_ready"),
  /** Opens a terminal in `path`; `preferred` is a terminal id from Settings (or "auto"). Returns its name. */
  openTerminal: (path: string, preferred = "auto") => invoke<string>("open_terminal", { path, preferred }),
  terminalChoices: () => invoke<TerminalChoice[]>("terminal_choices"),
  settingsFile: () => invoke<string>("settings_file"),
  exportSettings: (settings: Settings, path: string) => invoke<void>("export_settings", { settings, path }),
  importSettings: (path: string) => invoke<Settings>("import_settings", { path }),
  pickSettingsFile: async () => {
    const p = await openDialog({ title: "Import settings", multiple: false, directory: false, filters: [{ name: "Files by Moops settings", extensions: ["json"] }] });
    return typeof p === "string" ? p : null;
  },
  pickSettingsExport: () =>
    saveDialog({ title: "Export settings", defaultPath: "Files by Moops settings.json", filters: [{ name: "Files by Moops settings", extensions: ["json"] }] }),
  ejectDrive: (path: string) => invoke<void>("eject_drive", { path }),
  /** Another window (⌘N / Ctrl+N), optionally at `path`. */
  newWindow: (path?: string) => invoke<void>("new_window", { path: path ?? null }),
  /** Start an OS drag of these files (while the mouse button is down). */
  startDrag: (paths: string[]) => invoke<void>("start_drag", { paths }),
  /** Modifier keys held right now (drops: ⌥/Ctrl copy, ⌘/Shift move). */
  modifierKeys: () => invoke<{ alt: boolean; ctrl: boolean; meta: boolean; shift: boolean }>("modifier_keys"),
  /** Files dragged over / dropped on this window, from anywhere (other apps, other windows, this one). */
  onDragDrop: (cb: (e: DragDrop) => void): Promise<UnlistenFn> => {
    const mock = (window as unknown as { __mockDragDrop?: (cb: (e: DragDrop) => void) => Promise<UnlistenFn> }).__mockDragDrop;
    if (mock) return mock(cb);
    return getCurrentWebview().onDragDropEvent((e) => {
      const p = e.payload as { type: DragDrop["type"]; paths?: string[]; position?: { x: number; y: number } };
      cb({ type: p.type, paths: p.paths ?? [], x: (p.position?.x ?? 0) / devicePixelRatio, y: (p.position?.y ?? 0) / devicePixelRatio });
    });
  },
  onSettingsChanged: (cb: (s: Settings) => void): Promise<UnlistenFn> =>
    listen<Settings>("settings-changed", (e) => cb(e.payload)),
  /** A displayable URL for an image/video thumbnail (cached on disk), or null when there's none. */
  thumbnail: async (path: string): Promise<string | null> => {
    const p = await invoke<string | null>("thumbnail", { path });
    return !p ? null : p.startsWith("data:") ? p : convertFileSrc(p);
  },
  /** Folder notes (SQLite, up to 300 characters each). */
  noteGet: (path: string) => invoke<string>("note_get", { path }),
  noteSet: (path: string, text: string) => invoke<void>("note_set", { path, text }),
  notesCount: () => invoke<number>("notes_count"),
  notesClear: () => invoke<void>("notes_clear"),
  appVersion: () => invoke<string>("plugin:app|version"),
  openUrl: (url: string) => invoke<void>("plugin:opener|open_url", { url }),
  autostartGet: () => invoke<boolean>("autostart_get"),
  autostartSet: (on: boolean) => invoke<boolean>("autostart_set", { on }),
  openWithMode: () => invoke<"list" | "picker">("open_with_mode"),
  compress: (id: number, targets: string[], dest: string, format: "zip" | "targz") => invoke<string>("compress", { id, targets, dest, format }),
  extract: (id: number, path: string) => invoke<string>("extract", { id, path }),
  appsFor: (path: string) => invoke<AppChoice[]>("apps_for", { path }),
  openWith: (path: string, app: string) => invoke<void>("open_with", { path, app }),
  pickApp: async () => {
    const p = await openDialog({ title: "Choose an app", defaultPath: "/Applications", multiple: false, directory: false, filters: [{ name: "Apps", extensions: ["app"] }] });
    return typeof p === "string" ? p : null;
  },

  // Trash button: macOS opens Finder ("native"); Windows/Linux list it in the app ("integrated")
  trashMode: () => invoke<"native" | "integrated">("trash_mode"),
  openSystemTrash: () => invoke<void>("open_system_trash"),
  trashList: () => invoke<TrashEntry[]>("trash_list"),
  trashRestore: (ids: string[]) => invoke<void>("trash_restore", { ids }),
  trashPurge: (ids: string[]) => invoke<void>("trash_purge", { ids }),
  trashEmpty: () => invoke<void>("trash_empty"),
  pickFolder: async () => {
    const p = await openDialog({ title: "Choose start folder", directory: true, multiple: false });
    return typeof p === "string" ? p : null;
  },
};

export type TransferMode = "copy" | "move";
export interface Trashed { original: string; inTrash: string | null }
export interface OpProgress { id: number; done: number; total: number; name: string }

export function asAppError(e: unknown): AppError {
  if (e && typeof e === "object" && "kind" in e && "message" in e) return e as AppError;
  return { kind: "io", message: String(e) };
}

/** Plain-language message for the UI. */
export function friendlyError(e: AppError): string {
  switch (e.kind) {
    case "permissionDenied": return "Files by Moops doesn’t have permission to open this folder.";
    case "notFound": return "This folder no longer exists.";
    case "notADirectory": return "That’s a file, not a folder.";
    case "cancelled": return "Cancelled.";
    default: return e.message;
  }
}

export interface Theme {
  name: string;
  ground: string;
  pastels: string[]; // exactly 5
  accent: string;
  folder: string;
  radius: number; // 0–24
  shadow: number; // 0–6
  mascot: string; // Moops' colour
}

export type Appearance = "auto" | "light" | "dark";

export interface Settings {
  version: number;
  appearance: Appearance;
  theme: Theme;
  defaultView: "grid" | "list" | "compact";
  defaultSize: number;
  startFolder: "home" | "last" | "custom";
  customFolder: string | null;
  lastFolder: string | null;
  showHidden: boolean;
  confirmTrash: boolean;
  showMascot: boolean;
  sidebarCollapsed: boolean;
  closedGroups: ("places" | "pins" | "drives")[];
  defaultSort: "name" | "date" | "size" | "kind";
  sortDescending: boolean;
  foldersFirst: boolean;
  openOn: "double" | "single";
  dateFormat: "short" | "long" | "relative" | "iso";
  sizeUnits: "binary" | "decimal";
  showExtensions: boolean;
  watchFolders: boolean;
  hiddenPlaces: string[];
  placeOrder: string[];
  showDrives: boolean;
  motion: "system" | "reduce";
  density: "comfortable" | "compact";
  menuFile: string[];
  menuFolder: string[];
  menuHidden: string[];
  terminal: string;
  thumbnails: boolean;
  reopenTabs: boolean;
  openTabs: string[];
  activeTab: number;
  tags: Record<string, string>;
  pins: string[];
}

export interface TerminalChoice { id: string; label: string }

/** A drag over the window: positions are in CSS pixels. */
export interface DragDrop { type: "enter" | "over" | "drop" | "leave"; paths: string[]; x: number; y: number }

export interface TrashEntry {
  id: string;
  name: string;
  original: string;
  kind: Kind;
  size: number;
  deleted: number; // unix ms
}

export interface AppChoice { name: string; id: string; isDefault: boolean }
