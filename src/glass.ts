// Glass background: ask the OS to blur behind the window, and make the page background see-through.
import { api } from "./api";

/** Turn glass on or off. Returns whether it is on afterwards (false if the OS refused). */
export async function applyGlass(on: boolean, root: HTMLElement = document.documentElement): Promise<boolean> {
  try {
    await api.setGlass(on);
  } catch {
    on = false; // unsupported or failed: keep the solid background
  }
  root.classList.toggle("glass", on);
  return on;
}
