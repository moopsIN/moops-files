// Shortcut labels for menus, per OS. The keyboard handling itself lives in app.ts.
import type { Os } from "./platform";

/** `mod` is ⌘ on macOS and Ctrl elsewhere; `ctrl` is the Control key on every system. */
export interface Combo { key: string; mod?: boolean; ctrl?: boolean; shift?: boolean; alt?: boolean }

const MAC_KEYS: Record<string, string> = { Backspace: "⌫", Delete: "⌦", Enter: "↩", Down: "↓", Up: "↑", Left: "←", Right: "→" };
const PC_KEYS: Record<string, string> = { Backspace: "Backspace", Delete: "Del", Down: "Down", Up: "Up" };

/** "⌥⇧⌘N" on macOS, "Ctrl+Alt+Shift+N" elsewhere (Apple's and Microsoft's own orders). */
export function shortcutLabel(c: Combo, os: Os): string {
  if (os === "mac") {
    return `${c.ctrl ? "⌃" : ""}${c.alt ? "⌥" : ""}${c.shift ? "⇧" : ""}${c.mod ? "⌘" : ""}${MAC_KEYS[c.key] ?? c.key}`;
  }
  return [(c.mod || c.ctrl) && "Ctrl", c.alt && "Alt", c.shift && "Shift", PC_KEYS[c.key] ?? c.key].filter(Boolean).join("+");
}

/** Shortcuts shown in the right-click menu. Ids match the menu bar ids in src-tauri/src/menu.rs. */
export const SHORTCUTS: Record<string, Combo | { mac: Combo; other: Combo }> = {
  open: { mac: { key: "Down", mod: true }, other: { key: "Enter" } },
  "new-folder": { key: "N", mod: true, shift: true },
  "new-file": { key: "N", mod: true, alt: true },
  cut: { key: "X", mod: true },
  copy: { key: "C", mod: true },
  paste: { key: "V", mod: true },
  duplicate: { key: "D", mod: true },
  rename: { key: "F2" },
  "copy-path": { key: "C", mod: true, alt: true },
  reveal: { key: "R", mod: true, shift: true },
  terminal: { key: "T", mod: true, alt: true },
  trash: { mac: { key: "Backspace", mod: true }, other: { key: "Delete" } },
  "delete-forever": { mac: { key: "Backspace", mod: true, alt: true }, other: { key: "Delete", shift: true } },
  hidden: { key: ".", mod: true, shift: true },
  refresh: { mac: { key: "R", mod: true }, other: { key: "F5" } },
};

export function labelFor(id: string, os: Os): string {
  const s = SHORTCUTS[id];
  if (!s) return "";
  const combo = "mac" in s ? (os === "mac" ? s.mac : s.other) : s;
  return shortcutLabel(combo, os);
}

export function revealLabel(os: Os): string {
  return os === "mac" ? "Show in Finder" : os === "windows" ? "Show in Explorer" : "Show in Files";
}
