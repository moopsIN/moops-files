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

/** The view for `path`: its own if saved, else `fallback` (the default view from settings). */
export function getFolderView(path: string, fallback: FolderView = DEFAULT_VIEW, store: Storage = localStorage): FolderView {
  const own = read(store)[path];
  return own ? { view: own.view, size: own.size } : { ...fallback };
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

/** Settings → Advanced: forget every folder's own view, so all use the default again. */
export function clearFolderViews(store: Storage = localStorage): void {
  try {
    store.removeItem(KEY);
  } catch {
    /* nothing to clear */
  }
}

// ---------- colour tags and pinned folders ----------
// Pure helpers over plain data; the data itself lives in the settings file (settings.ts).
export const TAG_COLORS = ["#ff5d8f", "#ffb703", "#2ec4a6", "#3a86ff", "#9d7bff"] as const;

export type Tags = Record<string, string>;

/** Set or clear (color = null) the tag on each path. */
export function setTag(tags: Tags, paths: string[], color: string | null): Tags {
  const out = { ...tags };
  for (const p of paths) {
    if (color) out[p] = color;
    else delete out[p];
  }
  return out;
}

/** Add or remove a pin. Returns the new list and whether it was added. */
export function togglePin(pins: string[], path: string): [string[], boolean] {
  return pins.includes(path) ? [pins.filter((p) => p !== path), false] : [[...pins, path], true];
}

/** Keep tags and pins attached when items are renamed or moved (old -> new, folders too). */
export function movePaths(data: { tags: Tags; pins: string[] }, moves: [string, string][]): { tags: Tags; pins: string[] } {
  const remap = (p: string) => {
    for (const [from, to] of moves) {
      if (p === from) return to;
      for (const sep of ["/", "\\"]) if (p.startsWith(from + sep)) return to + p.slice(from.length);
    }
    return p;
  };
  return {
    tags: Object.fromEntries(Object.entries(data.tags).map(([k, v]) => [remap(k), v])),
    pins: data.pins.map(remap),
  };
}

/** Drop tags and pins of deleted items. */
export function forgetPaths(data: { tags: Tags; pins: string[] }, paths: string[]): { tags: Tags; pins: string[] } {
  const gone = (p: string) => paths.some((d) => p === d || p.startsWith(d + "/") || p.startsWith(d + "\\"));
  return {
    tags: Object.fromEntries(Object.entries(data.tags).filter(([k]) => !gone(k))),
    pins: data.pins.filter((p) => !gone(p)),
  };
}

/** Tags and pins saved by Phase 4 builds (localStorage), to move into the settings file once. */
export function takeLegacyTagsAndPins(store: Storage = localStorage): { tags: Tags; pins: string[] } | null {
  try {
    const tags = JSON.parse(store.getItem("moops:tags") ?? "null");
    const pins = JSON.parse(store.getItem("moops:pins") ?? "null");
    if (!tags && !pins) return null;
    store.removeItem("moops:tags");
    store.removeItem("moops:pins");
    return { tags: tags ?? {}, pins: pins ?? [] };
  } catch {
    return null;
  }
}
