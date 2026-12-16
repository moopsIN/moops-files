// Theme editing controls shared by the quick Theme panel and Settings → Appearance:
// preset tiles, appearance, saving/importing themes, colours and shape. Each host renders the
// HTML pieces where it likes and forwards click/input/submit events here.
import { api, asAppError, type Appearance, type Settings, type Theme } from "../api";
import type { SettingsStore } from "../settings";
import { applyTheme, contrastWarnings, FOLDER_COLOURS, PRESETS, sameTheme } from "../theme";
import { moops, MOOPS_COLOURS } from "./mascot";
import { esc } from "./icons";

export interface ThemeControlsOptions {
  store: SettingsStore;
  toast: (m: string) => void;
  /** Re-render the host after a change. */
  render: () => void;
  /** Settings outside the theme changed (appearance etc). */
  onSettings: (patch: Partial<Settings>) => void;
}

export interface ThemeControls {
  presets: () => string;
  manage: () => string;
  appearance: () => string;
  colours: () => string;
  shape: () => string;
  /** Handle a click on a button inside the host; true when it was one of ours. */
  click: (b: HTMLElement) => Promise<boolean>;
  /** Handle an input event; true when it was one of ours. */
  input: (t: HTMLInputElement) => boolean;
  /** Handle the "save theme" form; true when it was ours. */
  submit: (form: HTMLFormElement) => Promise<boolean>;
  /** Close an open colour palette; true if one was open (Escape). */
  closePalette: () => boolean;
  /** Whether the theme-name field is showing (Escape cancels it). */
  naming: () => boolean;
  cancelNaming: () => void;
  refreshUserThemes: () => Promise<void>;
  /** The data-* key of a focused colour/range control, to refocus after render. */
  focusKey: (el: Element | null) => string | null;
  refocus: (host: HTMLElement, key: string | null) => void;
}

export const chip = (attr: string, value: string, label: string, on: boolean) =>
  `<button type="button" class="chip${on ? " on" : ""}" ${attr}="${value}" aria-pressed="${on}">${label}</button>`;

export function createThemeControls(o: ThemeControlsOptions): ThemeControls {
  let userThemes: Theme[] = [];
  let naming = false;
  // Colours (2026-12-16): one chip per row; folders, Moops and pastels open a small palette.
  let palette: "folder" | "mascot" | "pastels" | null = null;
  const CHEV = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m7 10 5 5 5-5"/></svg>';
  const st = () => o.store.get();

  function setTheme(t: Theme) {
    const was = st().theme.name;
    o.store.update({ theme: t });
    applyTheme(t, st().appearance);
    if (t.name !== "Custom" && t.name !== was) moops("theme");
    o.render();
  }
  const edit = (patch: Partial<Theme>) => setTheme({ ...st().theme, ...patch, name: "Custom" });

  const swatchHtml = (p: Theme, user: boolean, t: Theme) =>
    `<span class="pre-wrap"><button type="button" class="pre" data-theme-name="${esc(p.name)}" data-user="${user}" aria-pressed="${sameTheme(p, t)}" style="background:linear-gradient(135deg,${esc(p.ground)} 0 40%,${esc(p.accent)} 40% 62%,${esc(p.folder)} 62%)"><span>${esc(p.name)}</span></button>${
      user ? `<button type="button" class="pre-x" data-delete-theme="${esc(p.name)}" aria-label="Delete theme ${esc(p.name)}" title="Delete">✕</button>` : ""
    }</span>`;

  const presets = () => {
    const t = st().theme;
    return `<div class="pres">${PRESETS.map((p) => swatchHtml(p, false, t)).join("")}${userThemes.map((p) => swatchHtml(p, true, t)).join("")}</div>`;
  };
  const appearance = () =>
    `<span class="chips">${(["auto", "light", "dark"] as Appearance[]).map((a) => chip("data-appearance", a, a[0].toUpperCase() + a.slice(1), st().appearance === a)).join("")}</span>`;
  const manage = () => {
    const t = st().theme;
    return naming
      ? `<form class="namerow"><input id="theme-name" maxlength="60" placeholder="Theme name" aria-label="Theme name" value="${t.name === "Custom" ? "" : esc(t.name)}"><button class="btn" type="submit" style="--b:var(--p4)">Save</button></form>`
      : `<div class="acts"><button type="button" class="btn" data-act="save" style="--b:var(--p4)">Save as theme…</button><button type="button" class="btn" data-act="import">Import…</button><button type="button" class="btn" data-act="export">Export…</button><button type="button" class="btn" data-act="reset">Reset</button></div>`;
  };

  const colours = () => {
    const t = st().theme;
    const warn = contrastWarnings(t);
    const mascot = (t.mascot || "#5f7d3a").toLowerCase();
    const nameIn = (list: { name: string; hex: string }[], hex: string) => list.find((c) => c.hex === hex.toLowerCase())?.name ?? "Custom";
    // Background / accent: the chip itself opens the system colour picker.
    const pick = (key: "ground" | "accent", label: string) =>
      `<span class="cchip cpick"><i style="background:${esc(t[key])}"></i><span>${esc(t[key].toUpperCase())}</span><input type="color" data-color="${key}" value="${esc(t[key])}" aria-label="${label} colour"></span>`;
    const chip = (key: NonNullable<typeof palette>, label: string, swatch: string, name: string) =>
      `<button type="button" class="cchip" data-pal="${key}" aria-expanded="${palette === key}" aria-label="${label}: ${esc(name)}"><i style="background:${swatch}"></i><span>${esc(name)}</span>${CHEV}</button>`;
    const stripes = `linear-gradient(90deg,${t.pastels.map((c, i) => `${esc(c)} ${i * 20}% ${(i + 1) * 20}%`).join(",")})`;
    return `
      <div class="crow">Background ${pick("ground", "Background")}</div>
      <div class="crow">Accent ${pick("accent", "Accent")}</div>
      <div class="crow">Folders ${chip("folder", "Folder colour", esc(t.folder), nameIn(FOLDER_COLOURS, t.folder))}</div>
      ${palette === "folder" ? `<div class="cpal"><span class="fswatches" role="group" aria-label="Folder colour">${FOLDER_COLOURS.map((c) =>
        `<button type="button" class="fsw" data-folder="${c.hex}" style="background:${c.hex}" aria-label="${c.name} folders" title="${c.name}" aria-pressed="${t.folder.toLowerCase() === c.hex}"></button>`).join("")}</span></div>` : ""}
      <div class="crow">Moops ${chip("mascot", "Moops colour", mascot, nameIn(MOOPS_COLOURS, mascot))}</div>
      ${palette === "mascot" ? `<div class="cpal"><span class="fswatches" role="group" aria-label="Moops colour">${MOOPS_COLOURS.map((c) =>
        `<button type="button" class="fsw" data-mascot="${c.hex}" style="background:${c.hex}" aria-label="${c.name} Moops" title="${c.name}" aria-pressed="${mascot === c.hex}"></button>`).join("")}</span></div>` : ""}
      <div class="crow">Pastels ${chip("pastels", "Pastels", stripes, "5 colours")}</div>
      ${palette === "pastels" ? `<div class="cpal"><span class="pastels">${t.pastels.map((c, i) => `<input type="color" data-pastel="${i}" value="${esc(c)}" aria-label="Pastel ${i + 1}">`).join("")}</span></div>` : ""}
      <p class="warn" role="status">${warn.length ? `Dark text is hard to read on: ${warn.join(", ")}` : ""}</p>`;
  };

  const shape = () => {
    const t = st().theme;
    return `
      <label class="crow">Corners <input type="range" data-num="radius" min="0" max="24" step="1" value="${t.radius}"></label>
      <label class="crow">Shadow <input type="range" data-num="shadow" min="0" max="6" step="0.5" value="${t.shadow}"></label>`;
  };

  async function refreshUserThemes() {
    userThemes = await api.listThemes().catch(() => []);
    o.render();
  }

  async function click(b: HTMLElement): Promise<boolean> {
    if (b.dataset.themeName) {
      const p = (b.dataset.user === "true" ? userThemes : PRESETS).find((x) => x.name === b.dataset.themeName);
      if (p) setTheme({ ...p });
      return true;
    }
    if (b.dataset.deleteTheme) {
      await api.deleteTheme(b.dataset.deleteTheme).catch((err) => o.toast(asAppError(err).message));
      await refreshUserThemes();
      return true;
    }
    if (b.dataset.appearance) {
      const appearance = b.dataset.appearance as Appearance;
      o.store.update({ appearance });
      applyTheme(st().theme, appearance);
      o.onSettings({ appearance });
      o.render();
      return true;
    }
    if (b.dataset.pal) {
      const key = b.dataset.pal as NonNullable<typeof palette>;
      palette = palette === key ? null : key;
      o.render();
      return true;
    }
    if (b.dataset.folder) { palette = null; edit({ folder: b.dataset.folder }); return true; }
    if (b.dataset.mascot) { palette = null; edit({ mascot: b.dataset.mascot }); moops("theme"); return true; }
    switch (b.dataset.act) {
      case "reset": setTheme({ ...PRESETS[0] }); return true;
      case "save": naming = true; o.render(); return true;
      case "import": {
        const path = await api.pickThemeFile().catch(() => null);
        if (!path) return true;
        try {
          const th = await api.importTheme(path);
          await refreshUserThemes();
          setTheme(th);
          o.toast(`Imported “${th.name}”`);
        } catch (err) {
          o.toast(asAppError(err).message);
        }
        return true;
      }
      case "export": {
        const th = st().theme;
        const path = await api.pickExportPath(th.name).catch(() => null);
        if (!path) return true;
        await api.exportTheme(th, path).then(() => o.toast(`Exported “${th.name}”`), (err) => o.toast(asAppError(err).message));
        return true;
      }
    }
    return false;
  }

  function input(t: HTMLInputElement): boolean {
    if (t.dataset.color) edit({ [t.dataset.color]: t.value } as Partial<Theme>);
    else if (t.dataset.pastel) {
      const pastels = [...st().theme.pastels];
      pastels[Number(t.dataset.pastel)] = t.value;
      edit({ pastels });
    } else if (t.dataset.num) edit({ [t.dataset.num]: Number(t.value) } as Partial<Theme>);
    else return false;
    return true;
  }

  async function submit(form: HTMLFormElement): Promise<boolean> {
    const field = form.querySelector<HTMLInputElement>("#theme-name");
    if (!field) return false;
    const name = field.value.trim();
    if (!name) return true;
    try {
      const th = await api.saveTheme({ ...st().theme, name });
      naming = false;
      o.store.update({ theme: th });
      await refreshUserThemes();
      o.toast(`Saved “${th.name}”`);
    } catch (err) {
      o.toast(asAppError(err).message);
    }
    return true;
  }

  const focusKey = (el: Element | null) =>
    el instanceof HTMLElement ? el.dataset.color ?? el.dataset.num ?? el.dataset.pastel ?? null : null;
  const refocus = (host: HTMLElement, key: string | null) => {
    if (key) host.querySelector<HTMLElement>(`[data-color="${key}"],[data-num="${key}"],[data-pastel="${key}"]`)?.focus();
    if (naming) host.querySelector<HTMLInputElement>("#theme-name")?.focus();
  };

  return {
    presets, manage, appearance, colours, shape, click, input, submit,
    naming: () => naming,
    closePalette: () => { if (!palette) return false; palette = null; o.render(); return true; },
    cancelNaming: () => { naming = false; o.render(); },
    refreshUserThemes, focusKey, refocus,
  };
}
