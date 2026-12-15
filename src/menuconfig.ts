// Right-click menu layouts the user can change in Settings: which items show, and in what order.
// Pure data and functions; app.ts builds the entries, this decides their order.
import type { MenuEntry } from "./ui/contextmenu";

export type MenuName = "file" | "folder";
export const DIVIDER = "-";

/** Every item a menu can hold, by stable key, with the label Settings shows for it. */
export const MENU_ITEMS: Record<MenuName, { key: string; label: string; fixed?: boolean }[]> = {
  file: [
    { key: "open", label: "Open" },
    { key: "open-with", label: "Open with…" },
    { key: "reveal", label: "Show in file browser" },
    { key: "terminal", label: "Open in Terminal" },
    { key: "cut", label: "Cut" },
    { key: "copy", label: "Copy" },
    { key: "paste", label: "Paste" },
    { key: "duplicate", label: "Duplicate" },
    { key: "compress", label: "Compress" },
    { key: "extract", label: "Extract here (archives only)" },
    { key: "rename", label: "Rename" },
    { key: "tag", label: "Tag colours" },
    { key: "pin", label: "Pin to sidebar" },
    { key: "copy-path", label: "Copy path" },
    { key: "trash", label: "Move to Trash", fixed: true },
    { key: "delete-forever", label: "Delete forever…" },
  ],
  folder: [
    { key: "new-folder", label: "New folder", fixed: true },
    { key: "new-file", label: "New file" },
    { key: "paste", label: "Paste" },
    { key: "hidden", label: "Show hidden files" },
    { key: "refresh", label: "Refresh" },
    { key: "reveal-folder", label: "Show in file browser" },
    { key: "terminal", label: "Open in Terminal" },
    { key: "pin", label: "Pin this folder" },
    { key: "copy-path", label: "Copy path" },
  ],
};

/** The built-in layouts ("-" is a divider). */
export const DEFAULT_LAYOUT: Record<MenuName, string[]> = {
  file: ["open", "open-with", "reveal", "terminal", "-", "cut", "copy", "paste", "duplicate", "compress", "extract", "rename", "-", "tag", "pin", "copy-path", "-", "trash", "delete-forever"],
  folder: ["new-folder", "new-file", "paste", "-", "hidden", "-", "refresh", "reveal-folder", "terminal", "pin", "copy-path"],
};

/** The saved layout made whole: unknown keys dropped, items added since are put back where the default has them. */
export function layoutFor(menu: MenuName, saved: readonly string[]): string[] {
  if (!saved.length) return [...DEFAULT_LAYOUT[menu]];
  const known = new Set(MENU_ITEMS[menu].map((i) => i.key));
  const out = saved.filter((k, i) => k === DIVIDER || (known.has(k) && saved.indexOf(k) === i));
  for (const k of DEFAULT_LAYOUT[menu]) {
    if (k === DIVIDER || out.includes(k)) continue;
    const before = DEFAULT_LAYOUT[menu].slice(0, DEFAULT_LAYOUT[menu].indexOf(k)).reverse().find((p) => p !== DIVIDER && out.includes(p));
    out.splice(before ? out.indexOf(before) + 1 : 0, 0, k);
  }
  return out;
}

/** Can this item be hidden? (Each menu keeps one way to act: Trash / New folder.) */
export const canHide = (menu: MenuName, key: string) => !MENU_ITEMS[menu].find((i) => i.key === key)?.fixed;

/**
 * Lay out `items` (built by the app, keyed) in the user's order, leaving out hidden ones and any the
 * app didn't build this time (e.g. Extract for non-archives). Dividers never lead, trail or double up.
 */
export function arrangeMenu(menu: MenuName, items: Map<string, MenuEntry[]>, layout: readonly string[], hidden: readonly string[]): MenuEntry[] {
  const out: MenuEntry[] = [];
  for (const k of layoutFor(menu, layout)) {
    if (k === DIVIDER) {
      if (out.length && !("sep" in out[out.length - 1])) out.push({ sep: true });
      continue;
    }
    if (hidden.includes(`${menu}:${k}`) && canHide(menu, k)) continue;
    out.push(...(items.get(k) ?? []));
  }
  while (out.length && "sep" in out[out.length - 1]) out.pop();
  return out;
}
