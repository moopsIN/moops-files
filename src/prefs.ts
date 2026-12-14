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
