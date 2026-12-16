// Dev-only fake file system for the browser preview and Playwright. Never bundled in the app:
// main.ts imports it only when running `vite` outside the Tauri window.
import { emit } from "@tauri-apps/api/event";
import { mockIPC } from "@tauri-apps/api/mocks";
import { version as APP_VERSION } from "../../package.json";
import type { AppError, DragDrop, Drive, Entry, Kind, Places, Settings, Theme, Trashed } from "../api";

const HOME = "/Users/sample";
const DAY = 86_400_000;
const T0 = new Date(2026, 11, 8, 10, 0).getTime();
const KB = 1024, MB = KB * 1024;

type Node = { kind: Kind; size?: number; age?: number; children?: Record<string, Node> };
const dir = (children: Record<string, Node> = {}, age = 1): Node => ({ kind: "dir", children, age });
const f = (kind: Kind, size: number, age = 2): Node => ({ kind, size, age });

const many: Record<string, Node> = {};
for (let i = 1; i <= 5000; i++) many[`photo-${String(i).padStart(4, "0")}.jpg`] = f("img", 1.2 * MB + i * 97, i % 300);

const huge: Record<string, Node> = {};
for (let i = 1; i <= 10000; i++) huge[`log-${String(i).padStart(5, "0")}.txt`] = f("doc", 2 * KB + i, i % 400);

const TREE: Node = dir({
  Users: dir({
    sample: dir({
      Desktop: dir({
        Moodboard: dir({ "pastel-ui.png": f("img", 1.4 * MB), "brutal-type.jpg": f("img", 890 * KB), "palette.txt": f("doc", KB) }),
        "screenshot-0412.png": f("img", 2.1 * MB, 0),
        "todo.md": f("doc", 3 * KB, 0),
        "invoice-0931.pdf": f("pdf", 184 * KB, 5),
        "logo-final-v3.svg": f("img", 46 * KB, 7),
        "meeting.mp4": f("video", 148 * MB, 10),
        "Budget.xlsx": f("sheet", 96 * KB, 6),
        "beats.mp3": f("audio", 7.4 * MB, 19),
      }, 0),
      Documents: dir({
        Receipts: dir({ "laptop.pdf": f("pdf", 120 * KB), "desk.pdf": f("pdf", 88 * KB) }),
        "Taxes 2026": dir({}, 60),
        "CV.pdf": f("pdf", 220 * KB, 85),
        "Letter.docx": f("doc", 38 * KB, 27),
      }),
      Downloads: dir({
        "font-pack.zip": f("zip", 24 * MB, 0),
        "installer.dmg": f("disk", 412 * MB, 1),
        "podcast-ep12.mp3": f("audio", 58 * MB, 2),
        "wallpaper.jpg": f("img", 3.2 * MB, 3),
        "Many files": dir(many, 0),
        "evil.zip": f("zip", 2 * KB, 4),
        "Huge folder": dir(huge, 0),
      }, 0),
      Pictures: dir({ Holidays: dir({ "beach-01.jpg": f("img", 3.6 * MB), "hike.mp4": f("video", 210 * MB) }), "cat.jpg": f("img", 2.8 * MB) }),
      Music: dir({ "Lo-fi mix.mp3": f("audio", 96 * MB) }),
      Projects: dir({
        MoopsFiles: dir({ "Cargo.toml": f("code", KB), "README.md": f("doc", 4 * KB) }),
        "ideas.md": f("doc", 6 * KB),
        // One of each kind, for looking at the icon set.
        "Every kind": dir({
          "photo.jpg": f("img", 2 * MB), "song.mp3": f("audio", 5 * MB), "clip.mp4": f("video", 40 * MB), "bundle.zip": f("zip", 9 * MB),
          "main.rs": f("code", 6 * KB), "build.sh": f("script", 1 * KB), "Budget.xlsx": f("sheet", 90 * KB), "CV.pdf": f("pdf", 200 * KB), "installer.dmg": f("disk", 300 * MB),
          "notes.txt": f("doc", 3 * KB), "Pitch.key": f("slides", 12 * MB), "Archivo.ttf": f("font", 300 * KB), "chair.blend": f("model", 8 * MB),
          "novel.epub": f("ebook", 2 * MB), "Tool.exe": f("app", 30 * MB), "cache.sqlite": f("database", 4 * MB), "server.pem": f("key", 2 * KB),
          "trip.ics": f("calendar", 2 * KB), "sam.vcf": f("contact", 1 * KB), "invoice.eml": f("email", 50 * KB), "index.html": f("web", 12 * KB), "Docs.webloc": f("url", 1 * KB),
          "LICENSE": f("other", 1 * KB), Music: dir({}), Code: dir({}),
        }),
      }),
      Private: dir({}, 3), // listing it fails with permissionDenied
      "notes.txt": f("doc", 4 * KB, 2),
      ".zshrc": f("code", 2 * KB, 40),
      Library: dir({}, 90), // hidden (macOS flag)
    }),
  }),
  Volumes: dir({ USB: dir({ "backup.zip": f("zip", 900 * MB) }) }),
});

const HIDDEN = new Set([`${HOME}/Library`]);
const LINKS = new Set([`${HOME}/Desktop/Moodboard`]);
const READONLY = new Set([`${HOME}/Documents/CV.pdf`]);
const DENIED = new Set([`${HOME}/Private`]);

function find(path: string): Node | undefined {
  let n: Node | undefined = TREE;
  for (const part of path.split("/").filter(Boolean)) n = n?.children?.[part];
  return n;
}

function err(kind: AppError["kind"], message: string): AppError {
  return { kind, message };
}

function listDir(path: string): Entry[] {
  if (DENIED.has(path)) throw err("permissionDenied", "Permission denied (os error 13)");
  const n = find(path);
  if (!n) throw err("notFound", "No such file or directory (os error 2)");
  if (n.kind !== "dir") throw err("notADirectory", `${path} is not a folder`);
  return Object.entries(n.children ?? {}).map(([name, c]) => {
    const p = path === "/" ? `/${name}` : `${path}/${name}`;
    return {
      name, path: p, kind: c.kind, size: c.size ?? 0, modified: T0 - (c.age ?? 1) * DAY,
      hidden: name.startsWith(".") || HIDDEN.has(p), isSymlink: LINKS.has(p), readonly: READONLY.has(p),
    };
  });
}

// ---------- mutations (mirror src-tauri/src/ops.rs naming rules) ----------
const parentOf = (p: string) => p.slice(0, p.lastIndexOf("/")) || "/";
const nameOf = (p: string) => p.slice(p.lastIndexOf("/") + 1);
const join = (dir: string, name: string) => (dir === "/" ? `/${name}` : `${dir}/${name}`);
function dirNode(path: string): Node {
  const n = find(path);
  if (!n) throw err("notFound", "No such file or directory (os error 2)");
  if (n.kind !== "dir") throw err("notADirectory", `${path} is not a folder`);
  return n;
}
function splitExt(name: string, isDir: boolean): [string, string] {
  const i = name.lastIndexOf(".");
  return i > 0 && !isDir ? [name.slice(0, i), name.slice(i)] : [name, ""];
}
function freeName(dir: Node, name: string, isDir: boolean, style: "copy" | "number"): string {
  const kids = dir.children!;
  if (!kids[name]) return name;
  const [base, ext] = splitExt(name, isDir);
  for (let k = style === "copy" ? 1 : 2; ; k++) {
    const c = style === "copy" ? (k === 1 ? `${base} copy${ext}` : `${base} copy ${k}${ext}`) : `${base} ${k}${ext}`;
    if (!kids[c]) return c;
  }
}
function validName(name: string): string {
  const n = name.trim();
  if (!n || n === "." || n === "..") throw err("invalidName", "Names can’t be empty");
  const bad = [...n].find((c) => '/\\:*?"<>|'.includes(c));
  if (bad) throw err("invalidName", `Names can’t contain “${bad}”`);
  return n;
}
const clone = (n: Node): Node => ({ ...n, children: n.children && Object.fromEntries(Object.entries(n.children).map(([k, v]) => [k, clone(v)])) });
const trashStore = new Map<string, Node>([
  ["/Users/sample/Documents/old-draft.docx", { kind: "doc", size: 28 * KB, age: 3 }],
  ["/Users/sample/Pictures/blurry.jpg", { kind: "img", size: 1.8 * MB, age: 1 }],
]);
const log: { opened: string[]; revealed: string[]; text: string[]; exported: string[]; saves: number; systemTrash: number; terminal: string[]; openWith: [string, string][]; ejected: string[]; windows: string[]; dragged: string[][] } =
  { opened: [], revealed: [], text: [], exported: [], saves: 0, systemTrash: 0, terminal: [], openWith: [], ejected: [], windows: [], dragged: [] };
// Settings start as the app defaults; tests can preload them through localStorage "mock:settings".
const MOCK_DEFAULTS: Settings = {
  version: 1, appearance: "auto", defaultView: "grid", defaultSize: 88, startFolder: "home", customFolder: null, lastFolder: null,
  showHidden: false, confirmTrash: false, sidebarCollapsed: false, closedGroups: [],
  defaultSort: "name", sortDescending: false, foldersFirst: true, openOn: "double", dateFormat: "short", sizeUnits: "binary",
  showExtensions: true, watchFolders: true, hiddenPlaces: [], placeOrder: [], showDrives: true,
  motion: "system", density: "comfortable", menuFile: [], menuFolder: [], menuHidden: [], terminal: "auto", thumbnails: true, reopenTabs: true, openTabs: [], activeTab: 0, 
  tags: {}, pins: [],
  theme: { name: "Sherbet", ground: "#ffe9d9", pastels: ["#ffc8dd", "#bde0fe", "#caf0c4", "#fff1a6", "#dcc8ff"], accent: "#ff5d8f", folder: "#ffd166", radius: 14, shadow: 1.5 },
};
// Like the Rust side, older or partial settings get defaults for anything missing.
let mockSettings: Settings = { ...MOCK_DEFAULTS, ...JSON.parse(localStorage.getItem("mock:settings") ?? "{}") };
const userThemes = new Map<string, Theme>();
let autostart = false;
// Drag and drop: the app registers here; tests drop files with __mockfs.drop(…).
const dropHandlers: ((e: DragDrop) => void)[] = [];
let mods = { alt: false, ctrl: false, meta: false, shift: false };
(window as unknown as { __mockDragDrop: unknown }).__mockDragDrop = (cb: (e: DragDrop) => void) => {
  dropHandlers.push(cb);
  return Promise.resolve(() => {});
};
// Folder notes, like the SQLite table on the Rust side (path → text).
const notes = new Map<string, string>();
function moveNotes(from: string, to: string) {
  for (const [k, v] of [...notes]) {
    if (k === from || k.startsWith(`${from}/`)) { notes.delete(k); notes.set(to + k.slice(from.length), v); }
  }
}
const importable: Record<string, Theme> = {
  "/Users/sample/Downloads/night.moopstheme.json": {
    name: "Night Market", ground: "#ffd6a5", pastels: ["#ffadad", "#a0c4ff", "#caffbf", "#fdffb6", "#bdb2ff"],
    accent: "#ff6392", folder: "#ffc857", radius: 6, shadow: 3,
  },
};
const nextDialog: (string | null)[] = [];
const slowPaths = new Set<string>();
let sysClipboard: string[] = [];
let sysCut = false; // another file manager marked the clipboard as "cut"

function create(parent: string, name: string, kind: Kind): string {
  const dir = dirNode(parent);
  const n = freeName(dir, validName(name), kind === "dir", "number");
  dir.children![n] = kind === "dir" ? dir_({}) : { kind, size: 0, age: 0 };
  return join(parent, n);
}
const dir_ = (c: Record<string, Node>): Node => ({ kind: "dir", children: c, age: 0 });

function renameItem(path: string, newName: string): string {
  const name = validName(newName);
  const parent = dirNode(parentOf(path));
  const node = parent.children![nameOf(path)];
  if (!node) throw err("notFound", "No such file or directory (os error 2)");
  if (parent.children![name] && name.toLowerCase() !== nameOf(path).toLowerCase()) throw err("alreadyExists", `“${name}” already exists here`);
  delete parent.children![nameOf(path)];
  parent.children![name] = node;
  return join(parentOf(path), name);
}

function transfer(targets: string[], dest: string, mode: "copy" | "move"): string[] {
  const d = dirNode(dest);
  for (const t of targets) {
    if (find(t)?.kind === "dir" && (dest === t || dest.startsWith(t + "/")) && !(mode === "move" && parentOf(t) === dest)) {
      throw err("invalidPath", "A folder can’t go inside itself");
    }
  }
  return targets.map((t) => {
    const src = dirNode(parentOf(t));
    const node = src.children![nameOf(t)];
    if (!node) throw err("notFound", "No such file or directory (os error 2)");
    if (mode === "move" && parentOf(t) === dest) return t;
    const n = freeName(d, nameOf(t), node.kind === "dir", "copy");
    d.children![n] = mode === "copy" ? { ...clone(node), age: 0 } : node;
    if (mode === "move") delete src.children![nameOf(t)];
    return join(dest, n);
  });
}

function trashItems(targets: string[]): Trashed[] {
  return targets.map((t) => {
    const parent = dirNode(parentOf(t));
    const node = parent.children![nameOf(t)];
    if (!node) throw err("notFound", "No such file or directory (os error 2)");
    delete parent.children![nameOf(t)];
    trashStore.set(t, node);
    return { original: t, inTrash: `/.Trash/${nameOf(t)}` };
  });
}

function restoreItems(items: Trashed[]): void {
  for (const it of items) {
    const parent = dirNode(parentOf(it.original));
    if (parent.children![nameOf(it.original)]) throw err("alreadyExists", `Something new is already at ${it.original}`);
    const node = trashStore.get(it.original);
    if (!node) throw err("notFound", `Can’t find ${it.original} in the Trash`);
    parent.children![nameOf(it.original)] = node;
    trashStore.delete(it.original);
  }
}

function deleteForever(targets: string[]): void {
  for (const t of targets) {
    const parent = dirNode(parentOf(t));
    if (!parent.children![nameOf(t)]) throw err("notFound", "No such file or directory (os error 2)");
    delete parent.children![nameOf(t)];
  }
}

/** Test hooks: simulate another app changing a folder, and read what was opened. */
declare global {
  interface Window {
    __mockfs?: {
      addExternal: (dir: string, name: string, kind?: Kind, size?: number, age?: number) => Promise<void>;
      log: typeof log;
      menu: (id: string) => Promise<void>;
      setSystemClipboard: (paths: string[], cut?: boolean) => void;
      queueDialog: (...results: (string | null)[]) => void;
      slow: (path: string) => void;
      removeExternal: (path: string) => Promise<void>;
      settings: () => Settings;
      notes: () => Record<string, string>;
      plugDrive: (d: Drive) => void;
      drop: (e: DragDrop) => void;
      setModifiers: (m: Partial<{ alt: boolean; ctrl: boolean; meta: boolean; shift: boolean }>) => void;
    };
  }
}

const drives: Drive[] = [
  { name: "Main drive", path: "/", total: 512 * 1024 * MB, available: 200 * 1024 * MB, removable: false, network: false },
  { name: "USB", path: "/Volumes/USB", total: 64 * 1024 * MB, available: 40 * 1024 * MB, removable: true, network: false },
];

export function installMockFs(): void {
  mockIPC((cmd, args) => {
    const a = (args ?? {}) as Record<string, string>;
    switch (cmd) {
      case "get_places":
        return {
          home: HOME,
          places: [
            { id: "home", label: "Home", path: HOME },
            ...["Desktop", "Documents", "Downloads", "Pictures", "Music"].map((l) => ({ id: l.toLowerCase(), label: l, path: `${HOME}/${l}` })),
          ],
          drives: drives.map((d) => ({ ...d })),
        } satisfies Places;
      case "list_dir":
        if (slowPaths.has(a.path)) return new Promise((r) => setTimeout(() => r(listDir(a.path)), 900));
        return listDir(a.path);
      case "count_items":
        return { files: listDir(a.path).filter((e) => !e.hidden && e.kind !== "dir").length, folders: listDir(a.path).filter((e) => !e.hidden && e.kind === "dir").length };
      case "resolve_dir": {
        const s = a.input.trim();
        const p = s === "~" ? HOME : s.startsWith("~/") ? `${HOME}/${s.slice(2)}` : s;
        if (!p.startsWith("/")) throw err("invalidPath", `“${s}” isn’t a full path`);
        const clean = p.length > 1 ? p.replace(/\/+$/, "") : p;
        const n = find(clean);
        if (!n) throw err("notFound", `Can’t find “${s}”`);
        if (n.kind !== "dir") throw err("notADirectory", `“${s}” is a file, not a folder`);
        return clean;
      }
      case "create_dir":
        return create(a.parent, a.name, "dir");
      case "create_file":
        return create(a.parent, a.name, "doc");
      case "rename_item": {
        const np = renameItem(a.path, a.newName);
        moveNotes(a.path, np);
        return np;
      }
      case "transfer": {
        const targets = (args as { targets: string[] }).targets;
        const out = transfer(targets, a.dest, a.mode as "copy" | "move");
        if (a.mode === "move") targets.forEach((t, i) => moveNotes(t, out[i]));
        return out;
      }
      case "trash_items":
        return trashItems((args as { targets: string[] }).targets);
      case "restore_items":
        return restoreItems((args as { items: Trashed[] }).items);
      case "delete_permanently": {
        const targets = (args as { targets: string[] }).targets;
        deleteForever(targets);
        for (const k of [...notes.keys()]) if (targets.some((t) => k === t || k.startsWith(`${t}/`))) notes.delete(k);
        return null;
      }
      case "thumbnail": {
        // A small made-up "photo" for images and videos (the real app makes them in Rust).
        const name = nameOf(a.path).toLowerCase();
        if (!/\.(jpe?g|png|gif|webp|bmp|tiff?|heic|svg|psd|mp4|mov|m4v|mkv|webm|avi)$/.test(name)) return null;
        if (name.includes("broken")) return null;
        let h = 0;
        for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 360;
        // Varied shapes (landscape, portrait, square, wide, tall) like real photos.
        const [w, hh] = ([[160, 120], [120, 160], [140, 140], [192, 108], [108, 192], [210, 90]] as const)[h % 6];
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 120" width="${w * 2}" height="${hh * 2}" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="hsl(${h} 70% 72%)"/><stop offset="1" stop-color="hsl(${(h + 40) % 360} 60% 52%)"/></linearGradient></defs><rect width="160" height="120" fill="url(#g)"/><circle cx="118" cy="34" r="14" fill="hsl(${(h + 180) % 360} 90% 85%)"/><path d="M0 120 L48 62 L78 92 L104 70 L160 120 Z" fill="hsl(${(h + 90) % 360} 35% 32%)"/></svg>`;
        return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
      }
      case "new_window":
        log.windows.push((args as { path: string | null }).path ?? "");
        return null;
      case "start_drag":
        log.dragged.push((args as { paths: string[] }).paths);
        return null;
      case "modifier_keys":
        return { ...mods };
      case "eject_drive": {
        const i = drives.findIndex((d) => d.path === a.path);
        if (i < 0 || !drives[i].removable) throw err("io", "Couldn’t eject that drive. Make sure nothing on it is open, then try again.");
        drives.splice(i, 1);
        log.ejected.push(a.path);
        return null;
      }
      case "note_get":
        return notes.get(a.path) ?? "";
      case "note_set": {
        const text = (args as { text: string }).text;
        if ([...text].length > 300) throw err("invalidName", "Notes can be up to 300 characters");
        if (text.trim()) notes.set(a.path, text); else notes.delete(a.path);
        return null;
      }
      case "notes_count":
        return notes.size;
      case "notes_clear":
        notes.clear();
        return null;
      case "open_path":
        log.opened.push(a.path);
        return null;
      case "reveal":
        log.revealed.push(a.path);
        return null;
      case "clipboard_write_files":
        sysClipboard = [...(args as { targets: string[] }).targets];
        sysCut = !!(args as { cut?: boolean }).cut;
        return null;
      case "clipboard_read_files":
        return { paths: sysClipboard, cut: sysCut };
      case "clipboard_write_text":
        log.text.push(a.text);
        sysClipboard = [];
        return null;
      case "get_settings":
        return { settings: mockSettings, recovered: false };
      case "save_settings":
        mockSettings = (args as { settings: Settings }).settings;
        log.saves++;
        return mockSettings;
      case "list_themes":
        return [...userThemes.values()];
      case "save_theme": {
        const t = (args as { theme: Theme }).theme;
        userThemes.set(t.name, t);
        return t;
      }
      case "delete_theme":
        userThemes.delete(a.name);
        return null;
      case "import_theme": {
        const t = importable[a.path];
        if (!t) throw err("invalidName", "Not a Files by Moops theme: the file isn’t valid JSON");
        userThemes.set(t.name, t);
        return t;
      }
      case "export_theme":
        log.exported.push(a.path);
        return null;
      case "plugin:dialog|open":
      case "plugin:dialog|save":
        return nextDialog.shift() ?? null;
      case "trash_mode":
        return new URLSearchParams(location.search).get("os") === "mac" || !new URLSearchParams(location.search).get("os") ? "native" : "integrated";
      case "open_system_trash":
        log.systemTrash++;
        return null;
      case "trash_list":
        return [...trashStore.entries()].map(([orig, node]) => ({
          id: `trash-id:${orig}`, name: nameOf(orig), original: orig, kind: node.kind, size: node.size ?? 0, deleted: T0,
        }));
      case "trash_restore":
        restoreItems((args as { ids: string[] }).ids.map((id) => ({ original: id.replace(/^trash-id:/, ""), inTrash: null })));
        return null;
      case "trash_purge":
        for (const id of (args as { ids: string[] }).ids) trashStore.delete(id.replace(/^trash-id:/, ""));
        return null;
      case "trash_empty":
        trashStore.clear();
        return null;
      case "compress": {
        const targets = (args as { targets: string[] }).targets;
        const d = dirNode(a.dest);
        const ext = a.format === "targz" ? ".tar.gz" : ".zip";
        const stem = targets.length === 1 ? nameOf(targets[0]) : "Archive";
        let n = `${stem}${ext}`;
        for (let k = 2; d.children![n]; k++) n = `${stem} ${k}${ext}`;
        d.children![n] = { kind: "zip", size: 1024 * 64, age: 0 };
        return join(a.dest, n);
      }
      case "extract": {
        if (a.path.endsWith("evil.zip")) throw err("invalidPath", "This archive tries to put files outside its folder, so it wasn’t extracted");
        const parent = parentOf(a.path);
        const base = nameOf(a.path).replace(/\.(tar\.(gz|xz|bz2)|tgz|txz|tbz2?|tar|zip|7z)$/i, "") || "Archive";
        const d = dirNode(parent);
        const n = freeName(d, base, true, "number");
        d.children![n] = dir_({ "inside.txt": { kind: "doc", size: 100, age: 0 } });
        return join(parent, n);
      }
      case "open_with_mode":
        return new URLSearchParams(location.search).get("os") === "windows" ? "picker" : "list";
      case "apps_for":
        return a.path.endsWith(".md") || a.path.endsWith(".txt")
          ? [{ name: "TextEdit", id: "/System/Applications/TextEdit.app", isDefault: true }, { name: "Visual Studio Code", id: "/Applications/Visual Studio Code.app", isDefault: false }]
          : [];
      case "open_with":
        log.openWith.push([a.path, a.app]);
        return null;
      case "open_terminal": {
        log.terminal.push(a.path);
        const win = new URLSearchParams(location.search).get("os") === "windows";
        const pref = (args as { preferred?: string }).preferred;
        const names: Record<string, string> = { iterm: "iTerm", warp: "Warp", cmd: "Command Prompt", pwsh: "PowerShell 7" };
        return (pref && names[pref]) || (win ? "Windows Terminal" : "Terminal");
      }
      case "terminal_choices":
        return new URLSearchParams(location.search).get("os") === "windows"
          ? [{ id: "wt", label: "Windows Terminal" }, { id: "pwsh", label: "PowerShell 7" }, { id: "cmd", label: "Command Prompt" }]
          : [{ id: "terminal", label: "Terminal" }, { id: "iterm", label: "iTerm" }, { id: "warp", label: "Warp" }];
      case "settings_file":
        return "/Users/sample/Library/Application Support/app.moopsfiles/settings.json";
      case "export_settings":
        log.exported.push(a.path);
        return null;
      case "import_settings": {
        const text = localStorage.getItem(`mock:file:${a.path}`);
        const parsed = text ? JSON.parse(text) : null;
        if (!parsed || typeof parsed.version !== "number") throw err("invalidName", "Not a Files by Moops settings file");
        mockSettings = { ...MOCK_DEFAULTS, ...parsed };
        return mockSettings;
      }
      case "plugin:app|version":
        return APP_VERSION;
      case "plugin:opener|open_url":
        log.opened.push((args as { url: string }).url);
        return null;
      case "autostart_get":
        return autostart;
      case "autostart_set":
        autostart = (args as { on: boolean }).on;
        return autostart;
      case "mark_ready":
      case "watch_dir":
      case "cancel_op":
        return null;
      case "storage":
        return [...drives].sort((x, y) => y.path.length - x.path.length).find((d) => a.path.startsWith(d.path)) ?? null;
      default:
        throw err("io", `mock: unknown command ${cmd}`);
    }
  }, { shouldMockEvents: true });
  window.__mockfs = {
    log,
    addExternal: async (dir, name, kind = "doc", size = 1024, age = 0) => {
      dirNode(dir).children![name] = kind === "dir" ? { kind, size: 0, age, children: {} } : { kind, size, age };
      await emit("dir-changed", dir);
    },
    menu: (id) => emit("menu", id),
    setSystemClipboard: (paths, cut = false) => { sysClipboard = paths; sysCut = cut; },
    queueDialog: (...results) => { nextDialog.push(...results); },
    slow: (path) => { slowPaths.add(path); },
    removeExternal: async (path) => {
      delete dirNode(parentOf(path)).children![nameOf(path)];
      await emit("dir-changed", path);
    },
    settings: () => mockSettings,
    notes: () => Object.fromEntries(notes),
    plugDrive: (d: Drive) => { drives.push(d); },
    drop: (e: DragDrop) => { for (const h of dropHandlers) h(e); },
    setModifiers: (m: Partial<typeof mods>) => { mods = { alt: false, ctrl: false, meta: false, shift: false, ...m }; },
  };
}
