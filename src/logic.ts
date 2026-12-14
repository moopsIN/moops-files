// Pure browsing logic: sorting, filtering, selection, paths and formatting. No DOM.
import type { Entry } from "./api";
import type { Os } from "./platform";

export type SortKey = "name" | "date" | "size" | "kind";
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

/** Folders first, then by key; ties fall back to name. `dir` is 1 (ascending) or -1. */
export function sortEntries(list: readonly Entry[], key: SortKey, dir: 1 | -1 = 1): Entry[] {
  return [...list].sort((a, b) => {
    const da = a.kind === "dir", db = b.kind === "dir";
    if (da !== db) return da ? -1 : 1;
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
const KB = 1024, MB = KB * 1024, GB = MB * 1024, TB = GB * 1024;
export function formatSize(b: number): string {
  if (b < KB) return `${b} B`;
  if (b < MB) return `${Math.round(b / KB)} KB`;
  if (b < GB) return `${(b / MB).toFixed(1)} MB`;
  if (b < TB) return `${(b / GB).toFixed(1)} GB`;
  return `${(b / TB).toFixed(1)} TB`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "8 Dec 2026" in local time; "—" when unknown. */
export function formatDate(ms: number): string {
  if (!ms) return "—";
  const d = new Date(ms);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}
