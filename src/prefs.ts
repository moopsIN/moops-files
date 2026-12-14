// Small UI preferences kept in the webview's localStorage.
// Phase 5 moves settings to a JSON file in the app config dir.
import type { View } from "./ui/shell";

export interface FolderView { view: View; size: number }

const KEY = "moops:views";
const MAX = 500; // remember at most this many folders
export const DEFAULT_VIEW: FolderView = { view: "grid", size: 88 };

function read(store: Storage): Record<string, FolderView & { t: number }> {
  try {
    return JSON.parse(store.getItem(KEY) ?? "{}");
  } catch {
    return {};
  }
}

/** The view for `path`: its own if saved, else the last one used anywhere, else the default. */
export function getFolderView(path: string, store: Storage = localStorage): FolderView {
  const all = read(store);
  const own = all[path];
  if (own) return { view: own.view, size: own.size };
  const last = Object.values(all).sort((a, b) => b.t - a.t)[0];
  return last ? { view: last.view, size: last.size } : { ...DEFAULT_VIEW };
}

export function setFolderView(path: string, v: FolderView, store: Storage = localStorage, now = Date.now()): void {
  const all = read(store);
  all[path] = { ...v, t: now };
  const keys = Object.keys(all);
  if (keys.length > MAX) {
    keys.sort((a, b) => all[a].t - all[b].t).slice(0, keys.length - MAX).forEach((k) => delete all[k]);
  }
  try {
    store.setItem(KEY, JSON.stringify(all));
  } catch {
    /* storage full or unavailable: views just won't be remembered */
  }
}

// ---------- colour tags and pinned folders ----------
export const TAG_COLORS = ["#ff5d8f", "#ffb703", "#2ec4a6", "#3a86ff", "#9d7bff"] as const;
const TAGS_KEY = "moops:tags";
const PINS_KEY = "moops:pins";

function readJson<T>(store: Storage, key: string, fallback: T): T {
  try {
    const v = JSON.parse(store.getItem(key) ?? "null");
    return v ?? fallback;
  } catch {
    return fallback;
  }
}
function writeJson(store: Storage, key: string, v: unknown): void {
  try {
    store.setItem(key, JSON.stringify(v));
  } catch {
    /* unavailable: not remembered */
  }
}

export const getTags = (store: Storage = localStorage): Record<string, string> => readJson(store, TAGS_KEY, {});

/** Set or clear (color = null) the tag on each path. */
export function setTag(paths: string[], color: string | null, store: Storage = localStorage): void {
  const tags = getTags(store);
  for (const p of paths) {
    if (color) tags[p] = color;
    else delete tags[p];
  }
  writeJson(store, TAGS_KEY, tags);
}

export const getPins = (store: Storage = localStorage): string[] => readJson(store, PINS_KEY, []);

export function togglePin(path: string, store: Storage = localStorage): boolean {
  const pins = getPins(store);
  const i = pins.indexOf(path);
  if (i >= 0) pins.splice(i, 1);
  else pins.push(path);
  writeJson(store, PINS_KEY, pins);
  return i < 0;
}

/** Keep tags and pins attached when items are renamed or moved (old path -> new path, folders too). */
export function movePaths(moves: [string, string][], store: Storage = localStorage): void {
  const remap = (p: string) => {
    for (const [from, to] of moves) {
      if (p === from) return to;
      for (const sep of ["/", "\\"]) if (p.startsWith(from + sep)) return to + p.slice(from.length);
    }
    return p;
  };
  const tags = getTags(store);
  writeJson(store, TAGS_KEY, Object.fromEntries(Object.entries(tags).map(([k, v]) => [remap(k), v])));
  writeJson(store, PINS_KEY, getPins(store).map(remap));
}

/** Forget tags and pins of deleted items. */
export function forgetPaths(paths: string[], store: Storage = localStorage): void {
  const gone = (p: string) => paths.some((d) => p === d || p.startsWith(d + "/") || p.startsWith(d + "\\"));
  const tags = getTags(store);
  writeJson(store, TAGS_KEY, Object.fromEntries(Object.entries(tags).filter(([k]) => !gone(k))));
  writeJson(store, PINS_KEY, getPins(store).filter((p) => !gone(p)));
}
