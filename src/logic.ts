// Pure browsing logic: sorting, filtering, selection, paths and formatting. No DOM.
import type { Entry } from "./api";
import type { Os } from "./platform";

export type SortKey = "name" | "date" | "size" | "kind";
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

/** Folders first (unless `foldersFirst` is off), then by key; ties fall back to name. `dir` is 1 (ascending) or -1. */
export function sortEntries(list: readonly Entry[], key: SortKey, dir: 1 | -1 = 1, foldersFirst = true): Entry[] {
  return [...list].sort((a, b) => {
    const da = a.kind === "dir", db = b.kind === "dir";
    if (foldersFirst && da !== db) return da ? -1 : 1;
    const v =
      key === "size" ? a.size - b.size
      : key === "date" ? a.modified - b.modified
      : key === "kind" ? collator.compare(a.kind, b.kind)
      : 0;
    return dir * (v || collator.compare(a.name, b.name));
  });
}

export function filterEntries(list: readonly Entry[], opts: { hidden: boolean; query: string }): Entry[] {
  const q = opts.query.trim().toLocaleLowerCase();
  return list.filter((e) => (opts.hidden || !e.hidden) && (!q || e.name.toLocaleLowerCase().includes(q)));
}

// ---------- selection (keyed by path) ----------
export interface Selection { set: Set<string>; anchor: string | null }
export const emptySelection = (): Selection => ({ set: new Set(), anchor: null });

/** A click on `path` with modifier keys, over the visible `order` of paths. */
export function clickSelect(sel: Selection, order: readonly string[], path: string, mods: { toggle?: boolean; range?: boolean }): Selection {
  if (mods.range && sel.anchor && order.includes(sel.anchor)) {
    const a = order.indexOf(sel.anchor), b = order.indexOf(path);
    return { set: new Set(order.slice(Math.min(a, b), Math.max(a, b) + 1)), anchor: sel.anchor };
  }
  if (mods.toggle) {
    const set = new Set(sel.set);
    if (set.has(path)) set.delete(path); else set.add(path);
    return { set, anchor: path };
  }
  return { set: new Set([path]), anchor: path };
}

export const selectAll = (order: readonly string[]): Selection => ({ set: new Set(order), anchor: order[0] ?? null });

/** Arrow-key move: `step` is ±1 for left/right, ±columns for up/down. Clamps at the ends. */
export function moveSelection(sel: Selection, order: readonly string[], step: number): Selection {
  if (!order.length) return emptySelection();
  const i = sel.anchor ? order.indexOf(sel.anchor) : -1;
  const next = i < 0 ? 0 : Math.max(0, Math.min(order.length - 1, i + step));
  return { set: new Set([order[next]]), anchor: order[next] };
}

/** Keep only selected paths that are still visible. */
export function pruneSelection(sel: Selection, order: readonly string[]): Selection {
  const vis = new Set(order);
  const set = new Set([...sel.set].filter((p) => vis.has(p)));
  return { set, anchor: sel.anchor && vis.has(sel.anchor) ? sel.anchor : null };
}

// ---------- paths ----------
export const sepFor = (os: Os) => (os === "windows" ? "\\" : "/");

export interface Crumb { label: string; path: string }

/** Path bar segments. Paths inside `home` start at a "Home" crumb. */
export function crumbs(path: string, home: string, os: Os): Crumb[] {
  const sep = sepFor(os);
  const out: Crumb[] = [];
  let base: string;
  let rest: string;
  if (path === home || path.startsWith(home + sep)) {
    out.push({ label: "Home", path: home });
    base = home;
    rest = path.slice(home.length);
  } else if (os === "windows") {
    const drive = path.slice(0, 2); // "C:"
    out.push({ label: drive, path: drive + sep });
    base = drive;
    rest = path.slice(2);
  } else {
    out.push({ label: "/", path: "/" });
    base = "";
    rest = path;
  }
  for (const part of rest.split(sep).filter(Boolean)) {
    base = base + sep + part;
    out.push({ label: part, path: base });
  }
  return out;
}

/** Parent folder, or null at a root ("/" or "C:\"). */
export function parentPath(path: string, os: Os): string | null {
  const sep = sepFor(os);
  const p = path.length > 1 && path.endsWith(sep) && !/^[A-Za-z]:\\$/.test(path) ? path.slice(0, -1) : path;
  if (p === "/" || /^[A-Za-z]:\\?$/.test(p)) return null;
  const i = p.lastIndexOf(sep);
  if (i < 0) return null;
  if (os === "windows" && i === 2) return p.slice(0, 3); // "C:\"
  return i === 0 ? "/" : p.slice(0, i);
}

// ---------- formatting ----------
export type SizeUnits = "binary" | "decimal";
/** "1.4 MB". Binary: 1 KB = 1024 B (Windows, Linux tools); decimal: 1 KB = 1000 B (macOS Finder). */
export function formatSize(b: number, units: SizeUnits = "binary"): string {
  const KB = units === "decimal" ? 1000 : 1024, MB = KB * KB, GB = MB * KB, TB = GB * KB;
  if (b < KB) return `${b} B`;
  if (b < MB) return `${Math.round(b / KB)} KB`;
  if (b < GB) return `${(b / MB).toFixed(1)} MB`;
  if (b < TB) return `${(b / GB).toFixed(1)} GB`;
  return `${(b / TB).toFixed(1)} TB`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export type DateStyle = "short" | "long" | "relative" | "iso";
const pad = (n: number) => String(n).padStart(2, "0");
/** In local time; "—" when unknown.
 *  short "8 Dec 2026" · long "8 Dec 2026, 14:05" · iso "2026-12-08" ·
 *  relative "Just now", "5 min ago", "3 h ago", "Yesterday", "4 days ago", then short after a week. */
export function formatDate(ms: number, style: DateStyle = "short", now = Date.now()): string {
  if (!ms) return "—";
  const d = new Date(ms);
  const short = `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  if (style === "long") return `${short}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  if (style === "iso") return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  if (style === "relative") {
    const s = Math.round((now - ms) / 1000);
    if (s >= 0 && s < 60) return "Just now";
    if (s >= 0 && s < 3600) return `${Math.round(s / 60)} min ago`;
    const midnight = new Date(now); midnight.setHours(0, 0, 0, 0);
    if (ms >= midnight.getTime() && ms <= now) return `${Math.round(s / 3600)} h ago`;
    const days = Math.ceil((midnight.getTime() - ms) / 86_400_000);
    if (ms <= now && days === 1) return "Yesterday";
    if (ms <= now && days < 7) return `${days} days ago`;
  }
  return short;
}

/** The name to show: without its extension when extensions are hidden (folders and dotfiles keep theirs). */
export function displayName(name: string, isDir: boolean, showExtensions: boolean): string {
  if (showExtensions || isDir) return name;
  const i = name.lastIndexOf(".");
  return i > 0 ? name.slice(0, i) : name;
}

/** Items in the order of `order` (by id); ones not listed keep their own order after them. */
export function orderByIds<T extends { id: string }>(list: readonly T[], order: readonly string[]): T[] {
  const rank = (x: T, i: number) => { const r = order.indexOf(x.id); return r < 0 ? order.length + i : r; };
  return list.map((x, i) => [x, rank(x, i)] as const).sort((a, b) => a[1] - b[1]).map(([x]) => x);
}

/** Move the item at `i` by `by` (−1 up, +1 down) in a copy of `list`; out-of-range moves change nothing. */
export function moveItem<T>(list: readonly T[], i: number, by: number): T[] {
  const j = i + by;
  const out = [...list];
  if (i < 0 || i >= out.length || j < 0 || j >= out.length) return out;
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}
