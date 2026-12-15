// Theme & settings popover, opened from the Theme button in the title bar.
import { api, asAppError, type Appearance, type Settings, type Theme } from "../api";
import type { SettingsStore } from "../settings";
import { applyTheme, contrastWarnings, FOLDER_COLOURS, PRESETS, sameTheme } from "../theme";
import { moops, MOOPS_COLOURS } from "./mascot";
import { esc } from "./icons";

export interface ThemePanelOptions {
  button: HTMLElement;
  store: SettingsStore;
  toast: (m: string) => void;
  /** Called after settings change that the file view should react to. */
  onSettings: () => void;
}

let current: { close: () => void } | null = null;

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
  let userThemes: Theme[] = [];
  let naming = false;
  const st = () => o.store.get();

  const place = () => {
    const r = o.button.getBoundingClientRect();
    panel.style.top = `${Math.min(r.bottom + 8, innerHeight - 80)}px`;
    panel.style.right = `${Math.max(10, innerWidth - r.right)}px`;
  };

  function setTheme(t: Theme) {
    const was = st().theme.name;
    o.store.update({ theme: t });
    applyTheme(t, st().appearance);
    if (t.name !== "Custom" && t.name !== was) moops("theme");
    render();
  }
  function edit(patch: Partial<Theme>) {
    setTheme({ ...st().theme, ...patch, name: "Custom" });
  }
  function set(patch: Partial<Settings>) {
    o.store.update(patch);
    if (patch.appearance) applyTheme(st().theme, patch.appearance);
    o.onSettings();
    render();
  }

  const chip = (attr: string, value: string, label: string, on: boolean) =>
    `<button type="button" class="chip${on ? " on" : ""}" ${attr}="${value}" aria-pressed="${on}">${label}</button>`;

  const swatchHtml = (p: Theme, user: boolean, t: Theme) =>
    `<span class="pre-wrap"><button type="button" class="pre" data-theme-name="${esc(p.name)}" data-user="${user}" aria-pressed="${sameTheme(p, t)}" style="background:linear-gradient(135deg,${esc(p.ground)} 0 40%,${esc(p.accent)} 40% 62%,${esc(p.folder)} 62%)"><span>${esc(p.name)}</span></button>${
      user ? `<button type="button" class="pre-x" data-delete-theme="${esc(p.name)}" aria-label="Delete theme ${esc(p.name)}" title="Delete">✕</button>` : ""
    }</span>`;

  /** Presets: theme tiles, appearance, and managing themes. */
  function presetsTab(): string {
    const t = st().theme;
    return `
      <div class="pres">${PRESETS.map((p) => swatchHtml(p, false, t)).join("")}${userThemes.map((p) => swatchHtml(p, true, t)).join("")}</div>
      <div class="crow">Appearance <span class="chips">${(["auto", "light", "dark"] as Appearance[]).map((a) => chip("data-appearance", a, a[0].toUpperCase() + a.slice(1), st().appearance === a)).join("")}</span></div>
      ${naming
        ? `<form class="namerow"><input id="theme-name" maxlength="60" placeholder="Theme name" aria-label="Theme name" value="${t.name === "Custom" ? "" : esc(t.name)}"><button class="btn" type="submit" style="--b:var(--p4)">Save</button></form>`
        : `<div class="acts"><button type="button" class="btn" data-act="save" style="--b:var(--p4)">Save as theme…</button><button type="button" class="btn" data-act="import">Import…</button><button type="button" class="btn" data-act="export">Export…</button><button type="button" class="btn" data-act="reset">Reset</button></div>`}`;
  }

  /** Colours: background, accent, folders (curated), pastels, readability warning. */
  function coloursTab(): string {
    const t = st().theme;
    const warn = contrastWarnings(t);
    return `
      <label class="crow">Background <input type="color" data-color="ground" value="${esc(t.ground)}"></label>
      <label class="crow">Accent <input type="color" data-color="accent" value="${esc(t.accent)}"></label>
      <div class="crow">Folders <span class="fswatches" role="group" aria-label="Folder colour">${FOLDER_COLOURS.map((c) =>
        `<button type="button" class="fsw" data-folder="${c.hex}" style="background:${c.hex}" aria-label="${c.name} folders" title="${c.name}" aria-pressed="${t.folder.toLowerCase() === c.hex}"></button>`).join("")}</span></div>
      <div class="crow">Moops <span class="fswatches" role="group" aria-label="Moops colour">${MOOPS_COLOURS.map((c) =>
        `<button type="button" class="fsw" data-mascot="${c.hex}" style="background:${c.hex}" aria-label="${c.name} Moops" title="${c.name}" aria-pressed="${(t.mascot || "#5f7d3a").toLowerCase() === c.hex}"></button>`).join("")}</span></div>
      <div class="crow">Pastels <span class="pastels">${t.pastels.map((c, i) => `<input type="color" data-pastel="${i}" value="${esc(c)}" aria-label="Pastel ${i + 1}">`).join("")}</span></div>
      <p class="warn" role="status">${warn.length ? `Dark text is hard to read on: ${warn.join(", ")}` : ""}</p>`;
  }

  /** Shape: corners and shadow. */
  function shapeTab(): string {
    const t = st().theme;
    return `
      <label class="crow">Corners <input type="range" data-num="radius" min="0" max="24" step="1" value="${t.radius}"></label>
      <label class="crow">Shadow <input type="range" data-num="shadow" min="0" max="6" step="0.5" value="${t.shadow}"></label>
      <p class="mut">Corners round every card and button; shadow sets the hard offset under them.</p>`;
  }

  function settingsTab(): string {
    const s = st();
    return `
      <div class="srow"><span>Start in</span><span class="chips">${chip("data-start", "home", "Home", s.startFolder === "home")}${chip("data-start", "last", "Last folder", s.startFolder === "last")}${chip("data-start", "custom", "Choose…", s.startFolder === "custom")}</span></div>
      ${s.startFolder === "custom" && s.customFolder ? `<p class="mut path">${esc(s.customFolder)}</p>` : ""}
      <div class="srow"><span>Default view</span><span class="chips">${(["grid", "list", "compact"] as const).map((v) => chip("data-default-view", v, v[0].toUpperCase() + v.slice(1), s.defaultView === v)).join("")}</span></div>
      <label class="srow"><span>Show hidden files</span><input type="checkbox" role="switch" class="switch" data-bool="showHidden" ${s.showHidden ? "checked" : ""}></label>
      <label class="srow"><span>Show Moops</span><input type="checkbox" role="switch" class="switch" data-bool="showMascot" ${s.showMascot ? "checked" : ""}></label>
      <label class="srow"><span>Ask before moving to Trash</span><input type="checkbox" role="switch" class="switch" data-bool="confirmTrash" ${s.confirmTrash ? "checked" : ""}></label>
      <p class="mut">Deleting forever always asks first.</p>`;
  }

  function render() {
    const focused = document.activeElement instanceof HTMLElement && panel.contains(document.activeElement)
      ? document.activeElement.dataset.color ?? document.activeElement.dataset.num ?? document.activeElement.dataset.pastel ?? null
      : null;
    panel.innerHTML = `
      <div class="tabs">
        <div role="tablist" aria-label="Theme and settings">
          ${TABS.map(({ id, label }) => `<button type="button" role="tab" id="tp-tab-${id}" aria-controls="tp-panel" aria-selected="${tab === id}" tabindex="${tab === id ? 0 : -1}" data-tab="${id}">${label}</button>`).join("")}
        </div>
        <button type="button" class="pill x" data-act="close" aria-label="Close">✕</button>
      </div>
      <div role="tabpanel" id="tp-panel" aria-labelledby="tp-tab-${tab}">${({ presets: presetsTab, colours: coloursTab, shape: shapeTab, settings: settingsTab })[tab]()}</div>`;
    if (focused) panel.querySelector<HTMLElement>(`[data-color="${focused}"],[data-num="${focused}"],[data-pastel="${focused}"]`)?.focus();
    if (naming) panel.querySelector<HTMLInputElement>("#theme-name")?.focus();
  }

  async function refreshUserThemes() {
    userThemes = await api.listThemes().catch(() => []);
    render();
  }

  panel.addEventListener("click", async (e) => {
    const t = e.target as HTMLElement;
    const b = t.closest<HTMLElement>("button");
    if (!b) return;
    if (b.dataset.tab) { tab = b.dataset.tab as typeof tab; naming = false; render(); return; }
    if (b.dataset.themeName) {
      const p = (b.dataset.user === "true" ? userThemes : PRESETS).find((x) => x.name === b.dataset.themeName);
      if (p) setTheme({ ...p });
      return;
    }
    if (b.dataset.deleteTheme) {
      await api.deleteTheme(b.dataset.deleteTheme).catch((err) => o.toast(asAppError(err).message));
      await refreshUserThemes();
      return;
    }
    if (b.dataset.appearance) return set({ appearance: b.dataset.appearance as Appearance });
    if (b.dataset.folder) return edit({ folder: b.dataset.folder });
    if (b.dataset.mascot) { edit({ mascot: b.dataset.mascot }); return moops("theme"); }
    if (b.dataset.defaultView) return set({ defaultView: b.dataset.defaultView as Settings["defaultView"] });
    if (b.dataset.start) {
      if (b.dataset.start !== "custom") return set({ startFolder: b.dataset.start as Settings["startFolder"] });
      const p = await api.pickFolder().catch(() => null);
      if (p) set({ startFolder: "custom", customFolder: p });
      return;
    }
    switch (b.dataset.act) {
      case "close": return close();
      case "reset": return setTheme({ ...PRESETS[0] });
      case "save": naming = true; return render();
      case "import": {
        const path = await api.pickThemeFile().catch(() => null);
        if (!path) return;
        try {
          const th = await api.importTheme(path);
          await refreshUserThemes();
          setTheme(th);
          o.toast(`Imported “${th.name}”`);
        } catch (err) {
          o.toast(asAppError(err).message);
        }
        return;
      }
      case "export": {
        const th = st().theme;
        const path = await api.pickExportPath(th.name).catch(() => null);
        if (!path) return;
        await api.exportTheme(th, path).then(() => o.toast(`Exported “${th.name}”`), (err) => o.toast(asAppError(err).message));
        return;
      }
    }
  });

  panel.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = panel.querySelector<HTMLInputElement>("#theme-name")!.value.trim();
    if (!name) return;
    try {
      const th = await api.saveTheme({ ...st().theme, name });
      naming = false;
      o.store.update({ theme: th });
      await refreshUserThemes();
      o.toast(`Saved “${th.name}”`);
    } catch (err) {
      o.toast(asAppError(err).message);
    }
  });

  panel.addEventListener("input", (e) => {
    const t = e.target as HTMLInputElement;
    if (t.dataset.color) edit({ [t.dataset.color]: t.value } as Partial<Theme>);
    else if (t.dataset.pastel) {
      const pastels = [...st().theme.pastels];
      pastels[Number(t.dataset.pastel)] = t.value;
      edit({ pastels });
    } else if (t.dataset.num) edit({ [t.dataset.num]: Number(t.value) } as Partial<Theme>);
  });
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
    naming = false;
    render();
    panel.querySelector<HTMLElement>(`[data-tab="${tab}"]`)?.focus();
  });
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape" && !naming) { e.stopPropagation(); close(); o.button.focus(); }
    if (e.key === "Escape" && naming) { e.stopPropagation(); naming = false; render(); }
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
  void refreshUserThemes();
  panel.querySelector<HTMLElement>('[data-tab="presets"]')?.focus();
}
