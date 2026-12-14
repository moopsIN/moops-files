// Window buttons for Windows and Linux (macOS uses its native traffic lights).
import { getCurrentWindow } from "@tauri-apps/api/window";
import { isTauri } from "../platform";
import { UI } from "./icons";

export function winctlHtml(): string {
  return `<div class="winctl" role="group" aria-label="Window">
    <button class="btn" data-win="min" title="Minimise" aria-label="Minimise">${UI.min}</button>
    <button class="btn" data-win="max" title="Maximise" aria-label="Maximise">${UI.max}</button>
    <button class="btn close" data-win="close" title="Close" aria-label="Close">${UI.close}</button>
  </div>`;
}

export function bindWinctl(root: HTMLElement): void {
  root.addEventListener("click", async (e) => {
    const b = (e.target as Element).closest<HTMLElement>("[data-win]");
    if (!b || !isTauri()) return; // in a browser preview the buttons do nothing
    const w = getCurrentWindow();
    if (b.dataset.win === "min") await w.minimize();
    else if (b.dataset.win === "max") await w.toggleMaximize();
    else if (b.dataset.win === "close") await w.close();
  });
}
