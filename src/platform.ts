// Platform helpers shared by the title bar, shortcut map and menus.

export type Os = "mac" | "windows" | "linux";

export function detectOs(ua: string = navigator.userAgent): Os {
  if (/Mac|iPhone|iPad/i.test(ua)) return "mac";
  if (/Windows/i.test(ua)) return "windows";
  return "linux";
}

/** OS to render for. `?os=windows` (or mac/linux) overrides, for previews and tests. */
export function currentOs(search: string = location.search, ua: string = navigator.userAgent): Os {
  const o = new URLSearchParams(search).get("os");
  return o === "mac" || o === "windows" || o === "linux" ? o : detectOs(ua);
}

/** True inside the Tauri desktop window, false in a plain browser. */
export function isTauri(): boolean {
  return "__TAURI_INTERNALS__" in window;
}

/** Label for the primary modifier key, e.g. "⌘" on macOS, "Ctrl+" elsewhere. */
export function modLabel(os: Os): string {
  return os === "mac" ? "⌘" : "Ctrl+";
}
