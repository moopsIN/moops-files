// Platform helpers shared by the shortcut map and menus.

export type Os = "mac" | "windows" | "linux";

export function detectOs(ua: string = navigator.userAgent): Os {
  if (/Mac|iPhone|iPad/i.test(ua)) return "mac";
  if (/Windows/i.test(ua)) return "windows";
  return "linux";
}

/** Label for the primary modifier key, e.g. "⌘" on macOS, "Ctrl+" elsewhere. */
export function modLabel(os: Os): string {
  return os === "mac" ? "⌘" : "Ctrl+";
}
