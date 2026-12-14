// Dev-only fake file system for the browser preview and Playwright. Never bundled in the app:
// main.ts imports it only when running `vite` outside the Tauri window.
import { mockIPC } from "@tauri-apps/api/mocks";
import type { AppError, Drive, Entry, Kind, Places } from "../api";

const HOME = "/Users/sample";
const DAY = 86_400_000;
const T0 = new Date(2026, 11, 8, 10, 0).getTime();
const KB = 1024, MB = KB * 1024;

type Node = { kind: Kind; size?: number; age?: number; children?: Record<string, Node> };
const dir = (children: Record<string, Node> = {}, age = 1): Node => ({ kind: "dir", children, age });
const f = (kind: Kind, size: number, age = 2): Node => ({ kind, size, age });

const many: Record<string, Node> = {};
for (let i = 1; i <= 5000; i++) many[`photo-${String(i).padStart(4, "0")}.jpg`] = f("img", 1.2 * MB + i * 97, i % 300);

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
      }, 0),
      Pictures: dir({ Holidays: dir({ "beach-01.jpg": f("img", 3.6 * MB), "hike.mp4": f("video", 210 * MB) }), "cat.jpg": f("img", 2.8 * MB) }),
      Music: dir({ "Lo-fi mix.mp3": f("audio", 96 * MB) }),
      Projects: dir({ MoopsFiles: dir({ "Cargo.toml": f("code", KB), "README.md": f("doc", 4 * KB) }), "ideas.md": f("doc", 6 * KB) }),
      Private: dir({}, 3), // listing it fails with permissionDenied
      "notes.txt": f("doc", 4 * KB, 2),
      ".zshrc": f("code", 2 * KB, 40),
      Library: dir({}, 90), // hidden (macOS flag)
    }),
  }),
  Volumes: dir({ USB: dir({ "backup.zip": f("zip", 900 * MB) }) }),
});

const HIDDEN = new Set([`${HOME}/Library`]);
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
      hidden: name.startsWith(".") || HIDDEN.has(p), isSymlink: false,
    };
  });
}

const drives: Drive[] = [
  { name: "Main drive", path: "/", total: 512 * 1024 * MB, available: 200 * 1024 * MB, removable: false },
  { name: "USB", path: "/Volumes/USB", total: 64 * 1024 * MB, available: 40 * 1024 * MB, removable: true },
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
          drives,
        } satisfies Places;
      case "list_dir":
        return listDir(a.path);
      case "count_items":
        return listDir(a.path).filter((e) => !e.hidden).length;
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
      case "storage":
        return [...drives].sort((x, y) => y.path.length - x.path.length).find((d) => a.path.startsWith(d.path)) ?? null;
      default:
        throw err("io", `mock: unknown command ${cmd}`);
    }
  });
}
