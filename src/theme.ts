// Themes: built-in presets, applying a theme, and a readability (contrast) check.
import type { Appearance, Theme } from "./api";

const P = (name: string, ground: string, pastels: string[], accent: string, folder: string, mascot: string): Theme =>
  ({ name, ground, pastels, accent, folder, radius: 14, shadow: 1.5, mascot });

export const PRESETS: Theme[] = [
  P("Sherbet", "#ffe9d9", ["#ffc8dd", "#bde0fe", "#caf0c4", "#fff1a6", "#dcc8ff"], "#ff5d8f", "#ffd166", "#5f7d3a"),
  P("Mint", "#d6f5e6", ["#ffd6e0", "#c4e4ff", "#b5efce", "#fdf3b0", "#d9ccff"], "#2ec4a6", "#8ee3c8", "#2f8379"),
  P("Lilac", "#ebe2ff", ["#ffcfe6", "#cfe0ff", "#d6f5d0", "#fff0b8", "#cdb8ff"], "#9d7bff", "#c9b3ff", "#7f5aa8"),
  P("Lemon", "#fff5c2", ["#ffd1dc", "#c8e7ff", "#d4f5c4", "#ffe48a", "#e2d4ff"], "#ff9f1c", "#ffd23f", "#3f6b45"),
  P("Sky", "#dcefff", ["#ffd3e2", "#b8dcff", "#cdf3d8", "#fff3b5", "#d8d0ff"], "#3a86ff", "#9ecbff", "#4a83c4"),
  P("Peach", "#ffe0cc", ["#ffc4c4", "#cde4ff", "#d9f2c6", "#ffe9a8", "#e6cfff"], "#ff7a45", "#ffb88a", "#b4506f"),
];
export const DEFAULT_THEME = PRESETS[0];

/** Folder colours (curated, decided 2026-12-15): any colour could clash with the black outline,
 *  so folders pick from these. Includes every preset's folder colour. */
export const FOLDER_COLOURS: { name: string; hex: string }[] = [
  { name: "Sunflower", hex: "#ffd166" }, { name: "Peach", hex: "#ffb88a" }, { name: "Coral", hex: "#ff9f9f" },
  { name: "Rose", hex: "#ffadd2" }, { name: "Lilac", hex: "#c9b3ff" }, { name: "Sky", hex: "#9ecbff" },
  { name: "Mint", hex: "#8ee3c8" }, { name: "Lime", hex: "#c5e88a" }, { name: "Lemon", hex: "#ffd23f" },
  { name: "Stone", hex: "#ddd6cc" },
];

/** Put a theme and appearance on the page as CSS variables (see tokens.css). */
export function applyTheme(t: Theme, appearance: Appearance, root: HTMLElement = document.documentElement): void {
  const s = root.style;
  s.setProperty("--g", t.ground);
  t.pastels.forEach((c, i) => s.setProperty(`--p${i + 1}`, c));
  s.setProperty("--acc", t.accent);
  s.setProperty("--fold", t.folder);
  s.setProperty("--r", `${t.radius}px`);
  s.setProperty("--d", `${t.shadow}px`);
  s.setProperty("--moops", t.mascot || "#5f7d3a");
  if (appearance === "auto") root.removeAttribute("data-theme");
  else root.dataset.theme = appearance;
}

// ---------- contrast (WCAG 2) ----------
function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

const INK = "#141414"; // text on the ground and on every pastel / accent fill
export const MIN_CONTRAST = 4.5;

/** Colours that dark text can't be read on comfortably. */
export function contrastWarnings(t: Theme): string[] {
  const checks: [string, string][] = [
    ["Background", t.ground],
    ["Accent", t.accent],
    ...t.pastels.map((c, i): [string, string] => [`Pastel ${i + 1}`, c]),
  ];
  return checks.filter(([, c]) => contrast(c, INK) < MIN_CONTRAST).map(([name]) => name);
}

/** Same look, Moops' colour included (each preset has its own); ignores the name. */
export const sameTheme = (a: Theme, b: Theme) =>
  a.ground === b.ground && a.accent === b.accent && a.folder === b.folder && a.radius === b.radius && a.shadow === b.shadow &&
  (a.mascot || "#5f7d3a").toLowerCase() === (b.mascot || "#5f7d3a").toLowerCase() &&
  a.pastels.every((c, i) => c === b.pastels[i]);
