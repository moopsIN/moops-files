// Glass background. The OS blur already sits behind the window (macOS / Windows, see
// src-tauri/src/glass.rs); turning glass on just makes the page background see-through.
import { api } from "./api";

let supported: Promise<boolean> | null = null;
export const glassSupported = () => (supported ??= api.glassSupported().catch(() => false));

/** Turn glass on or off. Returns whether it is on afterwards (always off where unsupported). */
export async function applyGlass(on: boolean, root: HTMLElement = document.documentElement): Promise<boolean> {
  const ok = on && (await glassSupported());
  root.classList.toggle("glass", ok);
  return ok;
}
