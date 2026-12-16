// Theme & settings popover (quick settings), opened from the Theme button in the title bar.
// The theme controls are shared with Settings → Appearance (themecontrols.ts); "All settings…"
// opens the full Settings page.
import { api, type Settings } from "../api";
import type { SettingsStore } from "../settings";
import { chip, createThemeControls } from "./themecontrols";
import { esc } from "./icons";

export interface ThemePanelOptions {
  button: HTMLElement;
  store: SettingsStore;
  toast: (m: string) => void;
  /** Called after settings change that the file view should react to. */
  onSettings: (patch: Partial<Settings>) => void;
  /** Open the full Settings page. */
  onAllSettings: () => void;
}

let current: { close: () => void } | null = null;

/** Close the quick panel if it's open. */
export function closeThemePanel(): void {
  current?.close();
}

export function openThemePanel(o: ThemePanelOptions): void {
  if (current) return current.close(); // the button toggles
  const panel = document.createElement("section");
  panel.className = "card pop themepanel";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "Theme and settings");
  document.body.append(panel);
  o.button.setAttribute("aria-expanded", "true");

  // Four short tabs (user decision 2026-12-15) instead of one long panel.
  type Tab = "presets" | "colours" | "shape" | "settings";
  const TABS: { id: Tab; label: string }[] = [
    { id: "presets", label: "Presets" }, { id: "colours", label: "Colours" }, { id: "shape", label: "Shape" }, { id: "settings", label: "Settings" },
  ];
  let tab: Tab = "presets";
  const st = () => o.store.get();
  const tc = createThemeControls({ store: o.store, toast: o.toast, render: () => render(), onSettings: o.onSettings });

  const place = () => {
    const r = o.button.getBoundingClientRect();
    panel.style.top = `${Math.min(r.bottom + 8, innerHeight - 80)}px`;
    panel.style.right = `${Math.max(10, innerWidth - r.right)}px`;
  };

  function set(patch: Partial<Settings>) {
    o.store.update(patch);
    o.onSettings(patch);
    render();
  }

  const presetsTab = () => `${tc.presets()}<div class="crow">Appearance ${tc.appearance()}</div>${tc.manage()}`;
  const coloursTab = () => tc.colours();
  const shapeTab = () => `${tc.shape()}<p class="mut">Corners round every card and button; shadow sets the hard offset under them.</p>`;

  function settingsTab(): string {
    const s = st();
    return `
      <div class="srow"><span>Start in</span><span class="chips">${chip("data-start", "home", "Home", s.startFolder === "home")}${chip("data-start", "last", "Last folder", s.startFolder === "last")}${chip("data-start", "custom", "Choose…", s.startFolder === "custom")}</span></div>
      ${s.startFolder === "custom" && s.customFolder ? `<p class="mut path">${esc(s.customFolder)}</p>` : ""}
      <div class="srow"><span>Default view</span><span class="chips">${(["grid", "list", "compact"] as const).map((v) => chip("data-default-view", v, v[0].toUpperCase() + v.slice(1), s.defaultView === v)).join("")}</span></div>
      <label class="srow"><span>Show hidden files</span><input type="checkbox" role="switch" class="switch" data-bool="showHidden" ${s.showHidden ? "checked" : ""}></label>
      <label class="srow"><span>Show thumbnails</span><input type="checkbox" role="switch" class="switch" data-bool="thumbnails" ${s.thumbnails ? "checked" : ""}></label>
      <label class="srow"><span>Show Moops</span><input type="checkbox" role="switch" class="switch" data-bool="showMascot" ${s.showMascot ? "checked" : ""}></label>
      <label class="srow"><span>Ask before moving to Trash</span><input type="checkbox" role="switch" class="switch" data-bool="confirmTrash" ${s.confirmTrash ? "checked" : ""}></label>
      <p class="mut">Deleting forever always asks first.</p>`;
  }

  function render() {
    const focused = panel.contains(document.activeElement) ? tc.focusKey(document.activeElement) : null;
    panel.innerHTML = `
      <div class="tabs">
        <div role="tablist" aria-label="Theme and settings">
          ${TABS.map(({ id, label }) => `<button type="button" role="tab" id="tp-tab-${id}" aria-controls="tp-panel" aria-selected="${tab === id}" tabindex="${tab === id ? 0 : -1}" data-tab="${id}">${label}</button>`).join("")}
        </div>
        <button type="button" class="pill x" data-act="close" aria-label="Close">✕</button>
      </div>
      <div role="tabpanel" id="tp-panel" aria-labelledby="tp-tab-${tab}">${({ presets: presetsTab, colours: coloursTab, shape: shapeTab, settings: settingsTab })[tab]()}</div>
      <div class="tp-foot"><button type="button" class="linkbtn" data-act="all-settings">All settings…</button></div>`;
    tc.refocus(panel, focused);
  }

  panel.addEventListener("click", async (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("button");
    if (!b) return;
    if (b.dataset.tab) { tab = b.dataset.tab as Tab; if (tc.naming()) tc.cancelNaming(); else render(); return; }
    if (await tc.click(b)) return;
    if (b.dataset.defaultView) return set({ defaultView: b.dataset.defaultView as Settings["defaultView"] });
    if (b.dataset.start) {
      if (b.dataset.start !== "custom") return set({ startFolder: b.dataset.start as Settings["startFolder"] });
      const p = await api.pickFolder().catch(() => null);
      if (p) set({ startFolder: "custom", customFolder: p });
      return;
    }
    if (b.dataset.act === "close") return close();
    if (b.dataset.act === "all-settings") { close(); o.onAllSettings(); }
  });

  panel.addEventListener("submit", (e) => {
    e.preventDefault();
    void tc.submit(e.target as HTMLFormElement);
  });
  panel.addEventListener("input", (e) => { tc.input(e.target as HTMLInputElement); });
  panel.addEventListener("change", (e) => {
    const t = e.target as HTMLInputElement;
    if (t.dataset.bool) set({ [t.dataset.bool]: t.checked } as Partial<Settings>);
  });

  const onDown = (e: MouseEvent) => {
    if (!panel.contains(e.target as Node) && !o.button.contains(e.target as Node) && !(e.target as Element).closest?.(".modal-back")) close();
  };
  panel.addEventListener("keydown", (e) => {
    const t = e.target as HTMLElement;
    if (t.getAttribute("role") !== "tab" || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
    e.preventDefault();
    const i = TABS.findIndex((x) => x.id === tab);
    tab = TABS[(i + (e.key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length].id;
    if (tc.naming()) tc.cancelNaming(); else render();
    panel.querySelector<HTMLElement>(`[data-tab="${tab}"]`)?.focus();
  });
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "Escape") return;
    e.stopPropagation();
    if (tc.naming()) return tc.cancelNaming();
    if (tc.closePalette()) return;
    close();
    o.button.focus();
  };
  function close() {
    document.removeEventListener("mousedown", onDown, true);
    document.removeEventListener("keydown", onKey, true);
    removeEventListener("resize", place);
    panel.remove();
    o.button.setAttribute("aria-expanded", "false");
    current = null;
  }
  document.addEventListener("mousedown", onDown, true);
  document.addEventListener("keydown", onKey, true);
  addEventListener("resize", place);
  current = { close };
  place();
  render();
  void tc.refreshUserThemes();
  panel.querySelector<HTMLElement>('[data-tab="presets"]')?.focus();
}
