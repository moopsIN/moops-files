// SVG icon set (Phase 7, direction B: a distinct shape per kind; sheet: prototype/icons.html).
// Colours come from theme tokens; outlines stay ink-black on pastel fills in both modes.
import type { Kind } from "../api";
export type { Kind };

export const KINDS: Record<Kind, { label: string; fill: string }> = {
  dir: { label: "Folder", fill: "var(--fold)" },
  img: { label: "Image", fill: "var(--p1)" },
  doc: { label: "Document", fill: "var(--p2)" },
  pdf: { label: "PDF", fill: "var(--p1)" },
  code: { label: "Code", fill: "var(--p3)" },
  script: { label: "Script", fill: "var(--p3)" },
  zip: { label: "Archive", fill: "var(--p4)" },
  audio: { label: "Audio", fill: "var(--p5)" },
  video: { label: "Video", fill: "var(--p5)" },
  sheet: { label: "Spreadsheet", fill: "var(--p3)" },
  disk: { label: "Disk image", fill: "var(--p4)" },
  slides: { label: "Presentation", fill: "var(--p1)" },
  font: { label: "Font", fill: "var(--p2)" },
  model: { label: "3D model", fill: "var(--p5)" },
  ebook: { label: "E-book", fill: "var(--p2)" },
  app: { label: "App", fill: "var(--p3)" },
  database: { label: "Database", fill: "var(--p4)" },
  key: { label: "Key or certificate", fill: "var(--p4)" },
  calendar: { label: "Calendar", fill: "var(--p2)" },
  contact: { label: "Contact", fill: "var(--p1)" },
  email: { label: "Email", fill: "var(--p2)" },
  web: { label: "Web page", fill: "var(--p3)" },
  url: { label: "Web link", fill: "var(--p2)" },
  other: { label: "File", fill: "#e9e6e1" },
};

const K = "#141414";
const st = (d: string, w = 2.4, extra = "") =>
  `<g fill="none" stroke="${K}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"${extra}>${d}</g>`;
const ink = (d: string) => `<g fill="${K}">${d}</g>`;
const box = (inner: string) => `<svg viewBox="0 0 48 56" aria-hidden="true">${inner}</svg>`;
const page = (fill: string, w = 2.4) =>
  `<path d="M8 3h22l12 12v36a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3z" fill="${fill}" stroke="${K}" stroke-width="${w}" stroke-linejoin="round"/><path d="M30 3v12h12" fill="#fff" stroke="${K}" stroke-width="${w}" stroke-linejoin="round"/>`;

type Pair = [full: (f: string) => string, small: (f: string) => string];

/** Each kind: a full drawing and a simplified one for small sizes (under ~30 px). */
const SHAPES: Record<Exclude<Kind, "dir">, Pair> = {
  img: [
    (f) => `<rect x="6" y="6" width="36" height="44" rx="3" fill="${f}" stroke="${K}" stroke-width="2.4"/><rect x="11" y="11" width="26" height="24" rx="1.5" fill="#fff" stroke="${K}" stroke-width="2.2"/>` + st('<path d="M13 33l7-8 5 5 4-4 6 7"/>') + ink('<circle cx="30" cy="17" r="2.5"/>'),
    (f) => `<rect x="6" y="6" width="36" height="44" rx="4" fill="${f}" stroke="${K}" stroke-width="3.4"/><rect x="11" y="11" width="26" height="24" fill="#fff" stroke="${K}" stroke-width="3"/>`,
  ],
  audio: [
    (f) => `<circle cx="24" cy="28" r="20" fill="${f}" stroke="${K}" stroke-width="2.4"/>` + st('<circle cx="24" cy="28" r="13"/><circle cx="24" cy="28" r="8.5"/>', 1.6, ' opacity=".45"') + `<circle cx="24" cy="28" r="5" fill="#fff" stroke="${K}" stroke-width="2.4"/>`,
    (f) => `<circle cx="24" cy="28" r="20" fill="${f}" stroke="${K}" stroke-width="3.4"/><circle cx="24" cy="28" r="6" fill="#fff" stroke="${K}" stroke-width="3.2"/>`,
  ],
  video: [
    (f) => `<rect x="5" y="18" width="38" height="30" rx="3" fill="${f}" stroke="${K}" stroke-width="2.4"/><path d="M5 10l36-6 2 9-36 6z" fill="#fff" stroke="${K}" stroke-width="2.4" stroke-linejoin="round"/>` + st('<path d="M13 8.5l4 8M23 7l4 8M33 5.5l4 8"/>') + ink('<path d="M20 26l10 7-10 7z"/>'),
    (f) => `<rect x="5" y="16" width="38" height="32" rx="4" fill="${f}" stroke="${K}" stroke-width="3.4"/>` + ink('<path d="M19 24l13 8-13 8z"/>'),
  ],
  zip: [
    (f) => `<path d="M6 16l18-9 18 9v26l-18 9-18-9z" fill="${f}" stroke="${K}" stroke-width="2.4" stroke-linejoin="round"/>` + st('<path d="M6 16l18 9 18-9M24 25v26M15 11.5l18 9"/>'),
    (f) => `<path d="M6 16l18-9 18 9v26l-18 9-18-9z" fill="${f}" stroke="${K}" stroke-width="3.4" stroke-linejoin="round"/>` + st('<path d="M6 16l18 9 18-9M24 25v26"/>', 3.2),
  ],
  // Code: curly braces on a page with a folded corner (user's call, 2026-12-15)
  code: [
    (f) => page(f) + `<g transform="translate(12.7 18.4) scale(.45)"><path d="M19 6c-6 0-7 3-7 8v6c0 4-2 6-6 8 4 2 6 4 6 8v6c0 5 1 8 7 8v-6c-2 0-2-1-2-3v-6c0-4-1.5-6.5-4-7 2.5-.5 4-3 4-7v-6c0-2 0-3 2-3z" fill="#fff" stroke="${K}" stroke-width="3.6" stroke-linejoin="round"/><path d="M29 6c6 0 7 3 7 8v6c0 4 2 6 6 8-4 2-6 4-6 8v6c0 5-1 8-7 8v-6c2 0 2-1 2-3v-6c0-4 1.5-6.5 4-7-2.5-.5-4-3-4-7v-6c0-2 0-3-2-3z" fill="#fff" stroke="${K}" stroke-width="3.6" stroke-linejoin="round"/></g>`,
    (f) => page(f, 3.4) + `<g transform="translate(12.7 18.4) scale(.45)"><path d="M19 6c-6 0-7 3-7 8v6c0 4-2 6-6 8 4 2 6 4 6 8v6c0 5 1 8 7 8v-6c-2 0-2-1-2-3v-6c0-4-1.5-6.5-4-7 2.5-.5 4-3 4-7v-6c0-2 0-3 2-3z" fill="#fff" stroke="${K}" stroke-width="5.2" stroke-linejoin="round"/><path d="M29 6c6 0 7 3 7 8v6c0 4 2 6 6 8-4 2-6 4-6 8v6c0 5-1 8-7 8v-6c2 0 2-1 2-3v-6c0-4 1.5-6.5 4-7-2.5-.5-4-3-4-7v-6c0-2 0-3-2-3z" fill="#fff" stroke="${K}" stroke-width="5.2" stroke-linejoin="round"/></g>`,
  ],
  script: [
    (f) => `<rect x="4" y="9" width="40" height="36" rx="4" fill="${f}" stroke="${K}" stroke-width="2.4"/>` + st('<path d="M4 17h40"/><path d="M12 26l6 5-6 5M22 37h12"/>') + ink('<circle cx="9" cy="13" r="1.4"/><circle cx="13.5" cy="13" r="1.4"/>'),
    (f) => `<rect x="4" y="9" width="40" height="36" rx="5" fill="${f}" stroke="${K}" stroke-width="3.4"/>` + st('<path d="M12 22l8 6-8 6M24 36h12"/>', 3.6),
  ],
  sheet: [
    (f) => `<rect x="6" y="6" width="36" height="44" rx="3" fill="${f}" stroke="${K}" stroke-width="2.4"/>` + st('<path d="M6 17h36M6 28h36M6 39h36M18 6v44M30 6v44"/>'),
    (f) => `<rect x="6" y="6" width="36" height="44" rx="4" fill="${f}" stroke="${K}" stroke-width="3.4"/>` + st('<path d="M6 21h36M6 35h36M24 6v44"/>', 3.2),
  ],
  pdf: [
    (f) => page(f) + `<path d="M30 40l5 12-5-3-5 3z" fill="var(--acc)" stroke="${K}" stroke-width="2" stroke-linejoin="round"/>` + st('<path d="M12 22h18M12 28h18M12 34h12"/>'),
    (f) => page(f, 3.4) + `<path d="M28 36l6 15-6-4-6 4z" fill="var(--acc)" stroke="${K}" stroke-width="3" stroke-linejoin="round"/>`,
  ],
  disk: [
    (f) => `<rect x="5" y="14" width="38" height="28" rx="5" fill="${f}" stroke="${K}" stroke-width="2.4"/>` + st('<path d="M5 33h38"/>') + ink('<circle cx="36" cy="37.5" r="2"/>'),
    (f) => `<rect x="5" y="14" width="38" height="28" rx="6" fill="${f}" stroke="${K}" stroke-width="3.4"/>` + ink('<circle cx="35" cy="34" r="3.5"/>'),
  ],
  doc: [
    (f) => page(f) + st('<path d="M12 24h20M12 31h20M12 38h20M12 45h12"/>'),
    (f) => page(f, 3.4) + st('<path d="M12 28h20M12 38h14"/>', 3.4),
  ],
  slides: [
    (f) => `<rect x="5" y="6" width="38" height="28" rx="3" fill="${f}" stroke="${K}" stroke-width="2.4"/>` + st('<path d="M16 34l-5 16M32 34l5 16M24 34v8"/>') + ink('<rect x="12" y="20" width="5" height="8"/><rect x="21.5" y="15" width="5" height="13"/><rect x="31" y="11" width="5" height="17"/>'),
    (f) => `<rect x="5" y="6" width="38" height="28" rx="4" fill="${f}" stroke="${K}" stroke-width="3.4"/>` + st('<path d="M16 34l-5 16M32 34l5 16"/>', 3.4),
  ],
  font: [
    (f) => `<rect x="6" y="8" width="36" height="38" rx="7" fill="${f}" stroke="${K}" stroke-width="2.4"/><rect x="11" y="12" width="26" height="27" rx="4" fill="#fff" stroke="${K}" stroke-width="2"/>` + st('<path d="M17 34l7-17 7 17M19.5 28.5h9"/>'),
    (f) => `<rect x="6" y="8" width="36" height="38" rx="8" fill="${f}" stroke="${K}" stroke-width="3.4"/>` + st('<path d="M16 37l8-20 8 20M19 30h10"/>', 3.6),
  ],
  model: [
    (f) => `<path d="M24 5l18 10v22L24 47 6 37V15z" fill="${f}" stroke="${K}" stroke-width="2.4" stroke-linejoin="round"/><path d="M24 25L6 15v22l18 10z" fill="#fff" opacity=".45"/>` + st('<path d="M6 15l18 10 18-10M24 25v22"/>'),
    (f) => `<path d="M24 5l18 10v22L24 47 6 37V15z" fill="${f}" stroke="${K}" stroke-width="3.4" stroke-linejoin="round"/>` + st('<path d="M6 15l18 10 18-10M24 25v22"/>', 3.2),
  ],
  ebook: [
    (f) => `<path d="M10 6h28a2 2 0 0 1 2 2v34H12a4 4 0 0 0 0 8h28" fill="${f}" stroke="${K}" stroke-width="2.4" stroke-linejoin="round"/>` + st('<path d="M8 46V10a4 4 0 0 1 4-4M18 16h14M18 22h10"/>'),
    (f) => `<path d="M10 6h28a2 2 0 0 1 2 2v34H12a4 4 0 0 0 0 8h28" fill="${f}" stroke="${K}" stroke-width="3.4" stroke-linejoin="round"/>` + st('<path d="M8 46V10a4 4 0 0 1 4-4"/>', 3.4),
  ],
  app: [
    (f) => `<rect x="6" y="6" width="36" height="36" rx="11" fill="${f}" stroke="${K}" stroke-width="2.4"/>` + st('<circle cx="24" cy="24" r="5"/><path d="M24 13v3.5M24 31.5V35M13 24h3.5M31.5 24H35M16.2 16.2l2.5 2.5M29.3 29.3l2.5 2.5M16.2 31.8l2.5-2.5M29.3 18.7l2.5-2.5"/>'),
    (f) => `<rect x="6" y="6" width="36" height="36" rx="12" fill="${f}" stroke="${K}" stroke-width="3.4"/>` + st('<circle cx="24" cy="24" r="6.5"/>', 3.4),
  ],
  database: [
    (f) => `<path d="M8 12v28c0 3.3 7.2 6 16 6s16-2.7 16-6V12" fill="${f}" stroke="${K}" stroke-width="2.4"/><ellipse cx="24" cy="12" rx="16" ry="6" fill="#fff" stroke="${K}" stroke-width="2.4"/>` + st('<path d="M8 21c0 3.3 7.2 6 16 6s16-2.7 16-6M8 30.5c0 3.3 7.2 6 16 6s16-2.7 16-6"/>'),
    (f) => `<path d="M8 12v28c0 3.3 7.2 6 16 6s16-2.7 16-6V12" fill="${f}" stroke="${K}" stroke-width="3.4"/><ellipse cx="24" cy="12" rx="16" ry="6" fill="#fff" stroke="${K}" stroke-width="3.4"/>`,
  ],
  key: [
    (f) => `<circle cx="15" cy="20" r="11" fill="${f}" stroke="${K}" stroke-width="2.4"/><path d="M23 27l18 18M34 38l4-4M38 42l3-3" fill="none" stroke="${K}" stroke-width="5" stroke-linecap="round"/><path d="M23 27l18 18" fill="none" stroke="${f}" stroke-width="2" stroke-linecap="round"/>` + ink('<circle cx="12" cy="17" r="2.8"/>'),
    (f) => `<circle cx="15" cy="20" r="11" fill="${f}" stroke="${K}" stroke-width="3.4"/><path d="M23 27l18 18M35 39l4-4" fill="none" stroke="${K}" stroke-width="6" stroke-linecap="round"/>`,
  ],
  calendar: [
    (f) => `<rect x="6" y="9" width="36" height="37" rx="4" fill="#fff" stroke="${K}" stroke-width="2.4"/><path d="M6 13a4 4 0 0 1 4-4h28a4 4 0 0 1 4 4v8H6z" fill="${f}" stroke="${K}" stroke-width="2.4"/>` + st('<path d="M15 5v8M33 5v8"/>') + ink('<rect x="12" y="27" width="5" height="5"/><rect x="21.5" y="27" width="5" height="5"/><rect x="31" y="27" width="5" height="5"/><rect x="12" y="36" width="5" height="5"/>'),
    (f) => `<rect x="6" y="9" width="36" height="37" rx="5" fill="#fff" stroke="${K}" stroke-width="3.4"/><path d="M6 14a5 5 0 0 1 5-5h26a5 5 0 0 1 5 5v8H6z" fill="${f}" stroke="${K}" stroke-width="3.4"/>`,
  ],
  contact: [
    (f) => `<rect x="4" y="10" width="40" height="30" rx="4" fill="${f}" stroke="${K}" stroke-width="2.4"/>` + st('<circle cx="16" cy="22" r="4.5"/><path d="M9 34c1-4 3.5-6 7-6s6 2 7 6M28 20h10M28 27h10"/>'),
    (f) => `<rect x="4" y="10" width="40" height="30" rx="5" fill="${f}" stroke="${K}" stroke-width="3.4"/>` + st('<circle cx="16" cy="22" r="5"/><path d="M28 22h10"/>', 3.3),
  ],
  email: [
    (f) => `<rect x="4" y="11" width="40" height="30" rx="4" fill="${f}" stroke="${K}" stroke-width="2.4"/><path d="M5 13l19 15 19-15" fill="#fff" stroke="${K}" stroke-width="2.4" stroke-linejoin="round"/>`,
    (f) => `<rect x="4" y="11" width="40" height="30" rx="5" fill="${f}" stroke="${K}" stroke-width="3.4"/>` + st('<path d="M5 13l19 15 19-15"/>', 3.4),
  ],
  // Web page (HTML): </> on a page with a folded corner
  web: [
    (f) => page(f) + st('<path d="M18 29l-6.5 7.5L18 44M30 29l6.5 7.5L30 44M26.5 26.5l-5 20"/>', 2.8),
    (f) => page(f, 3.4) + st('<path d="M18 29l-6.5 7.5L18 44M30 29l6.5 7.5L30 44"/>', 3.8),
  ],
  // Web link (.webloc, .url): globe
  url: [
    (f) => `<circle cx="24" cy="26" r="19" fill="${f}" stroke="${K}" stroke-width="2.4"/>` + st('<path d="M5 26h38M24 7c-6 6-6 32 0 38M24 7c6 6 6 32 0 38M9 16h30M9 36h30"/>'),
    (f) => `<circle cx="24" cy="26" r="19" fill="${f}" stroke="${K}" stroke-width="3.4"/>` + st('<path d="M5 26h38M24 7c-7 6-7 32 0 38M24 7c7 6 7 32 0 38"/>', 3),
  ],
  other: [(f) => page(f), (f) => page(f, 3.4)],
};

/** Icon for a file kind. `small` uses the simplified drawing (for icons under ~30 px). */
export function fileIcon(kind: Kind, small = false): string {
  if (kind === "dir") return folderIcon();
  const [full, simple] = SHAPES[kind] ?? SHAPES.other;
  return box((small ? simple : full)(KINDS[kind]?.fill ?? KINDS.other.fill));
}

// ---------- folders ----------
export type Emblem =
  | "home" | "desktop" | "documents" | "downloads" | "pictures" | "music" | "videos" | "code" | "pinned" | "cloud" | "locked";

/** Symbols for special folders, drawn on a 48 box and placed on the folder's lid. */
const EMBLEMS: Record<Emblem, string> = {
  home: '<path d="M8 24l16-14 16 14M13 20v20h22V20M21 40V30h6v10"/>',
  desktop: '<rect x="7" y="10" width="34" height="22" rx="2"/><path d="M18 40h12M24 32v8"/>',
  documents: '<path d="M13 8h15l8 8v26H13z M28 8v8h8M18 26h13M18 32h13"/>',
  downloads: '<path d="M24 8v24M14 23l10 10 10-10M11 40h26"/>',
  pictures: '<path d="M8 38l11-13 8 8 6-6 8 11z"/><circle cx="31" cy="14" r="4"/>',
  music: '<path d="M28 8v24M28 8l10 4"/><circle cx="22" cy="34" r="6"/>',
  videos: '<rect x="7" y="11" width="34" height="26" rx="4"/><path d="M21 18l9 6-9 6z"/>',
  code: '<path d="M17 13l-9 11 9 11M31 13l9 11-9 11M27 10l-6 28"/>',
  pinned: '<path d="M24 7l5 11 12 1-9 8 3 12-11-6-11 6 3-12-9-8 12-1z"/>',
  cloud: '<path d="M14 36h21a8 8 0 0 0 0-16 11 11 0 0 0-21-2 9 9 0 0 0 0 18z"/>',
  locked: '<rect x="12" y="21" width="24" height="18" rx="3"/><path d="M17 21v-5a7 7 0 0 1 14 0v5"/>',
};

export function folderIcon(fill = "var(--fold)", emblem?: Emblem): string {
  const mark = emblem
    ? `<g transform="translate(18.5 18) scale(.56)" fill="none" stroke="${K}" stroke-width="4.4" stroke-linecap="round" stroke-linejoin="round">${EMBLEMS[emblem]}</g>`
    : "";
  return `<svg viewBox="0 0 64 52" aria-hidden="true"><path d="M3 9a4 4 0 0 1 4-4h15l6 6h29a4 4 0 0 1 4 4v29a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4z" style="fill:${fill};fill:color-mix(in oklab,${fill},#000 22%)" stroke="${K}" stroke-width="2.6" stroke-linejoin="round"/><g class="lid"><path d="M3 19a3 3 0 0 1 3-3h52a3 3 0 0 1 3 3v25a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4z" style="fill:${fill}" stroke="${K}" stroke-width="2.6" stroke-linejoin="round"/>${mark}</g></svg>`;
}

// ---------- drives, trash, badges ----------
export type DriveKind = "main" | "usb" | "network";
export function driveIcon(kind: DriveKind = "main"): string {
  if (kind === "usb") {
    return `<svg viewBox="0 0 64 52" aria-hidden="true"><rect x="8" y="14" width="38" height="26" rx="5" fill="var(--p4)" stroke="${K}" stroke-width="2.8"/><rect x="46" y="20" width="12" height="14" rx="2" fill="#fff" stroke="${K}" stroke-width="2.6"/><path d="M50.5 25v3M54 25v3" stroke="${K}" stroke-width="2.2" stroke-linecap="round"/></svg>`;
  }
  const net = kind === "network"
    ? st('<circle cx="16" cy="22" r="6"/><path d="M10 22h12M16 16c-2.5 2.5-2.5 9.5 0 12M16 16c2.5 2.5 2.5 9.5 0 12"/>', 2)
    : "";
  return `<svg viewBox="0 0 64 52" aria-hidden="true"><rect x="4" y="12" width="56" height="30" rx="6" fill="var(--p4)" stroke="${K}" stroke-width="2.8"/><path d="M4 30h56" stroke="${K}" stroke-width="2.6"/><circle cx="50" cy="36" r="2.8" fill="${K}"/>${net}</svg>`;
}

/** Computer view ("This PC" / "Computer"): a little monitor on a stand. */
export const computerIcon = `<svg viewBox="0 0 64 52" aria-hidden="true"><rect x="6" y="5" width="52" height="34" rx="5" fill="var(--p3)" stroke="${K}" stroke-width="2.8"/><path d="M6 31h52" stroke="${K}" stroke-width="2.4"/><path d="M26 39l-3 8h18l-3-8" fill="#fff" stroke="${K}" stroke-width="2.6" stroke-linejoin="round"/><path d="M19 47h26" stroke="${K}" stroke-width="2.8" stroke-linecap="round"/></svg>`;

/** Eject (removable drives). */
export const ejectGlyph = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5l7 8H5z" fill="currentColor"/><path d="M5 18h14"/></svg>`;

export const binIcon = `<svg viewBox="0 0 64 52" aria-hidden="true"><path d="M14 14h36l-4 34H18z" style="fill:var(--p2)" stroke="${K}" stroke-width="4" stroke-linejoin="round"/><path d="M9 14h46M25 14V7h14v7M27 22v18M37 22v18" fill="none" stroke="${K}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

/** v1 status badges (decided 2026-12-15): link and locked. */
export const BADGES = {
  link: `<svg viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="9" r="8" fill="#fff" stroke="${K}" stroke-width="2"/>${st('<path d="M5.5 12c0-3.5 2.5-5.5 6-5.5M9.5 4.2l2.6 2.3-2.6 2.3"/>', 1.9)}</svg>`,
  locked: `<svg viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="9" r="8" fill="#fff" stroke="${K}" stroke-width="2"/>${st('<rect x="5.2" y="8.2" width="7.6" height="5.6" rx="1"/><path d="M6.8 8.2V6.6a2.2 2.2 0 0 1 4.4 0v1.6"/>', 1.7)}</svg>`,
};

const ui = (d: string, extra = "") =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${extra}>${d}</svg>`;

export const UI = {
  back: ui('<path d="M15 5l-7 7 7 7"/>'),
  fwd: ui('<path d="M9 5l7 7-7 7"/>'),
  up: ui('<path d="M5 15l7-7 7 7"/>'),
  search: ui('<circle cx="10" cy="10" r="7"/><path d="m21 21-5.5-5.5"/>'),
  grid: ui('<rect x="3" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5"/>'),
  list: ui('<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="3.5" cy="6" r="1.2"/><circle cx="3.5" cy="12" r="1.2"/><circle cx="3.5" cy="18" r="1.2"/>'),
  compact: ui('<rect x="2.5" y="4" width="4" height="4" rx="1"/><rect x="2.5" y="16" width="4" height="4" rx="1"/><path d="M9.5 6h3M9.5 18h3"/><rect x="14" y="4" width="4" height="4" rx="1"/><rect x="14" y="16" width="4" height="4" rx="1"/><path d="M20.5 6h1M20.5 18h1"/>'),
  info: ui('<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>'),
  palette: ui('<path d="M12 3a9 9 0 1 0 0 18c1.4 0 2-1 2-2 0-1.5-1.5-1.8-1.5-3.2 0-1 .8-1.8 1.8-1.8H17a4 4 0 0 0 4-4c0-3.9-4-7-9-7z"/><circle cx="7.5" cy="11" r="1.2" fill="currentColor"/><circle cx="10" cy="7" r="1.2" fill="currentColor"/><circle cx="15" cy="7" r="1.2" fill="currentColor"/>', ' stroke-width="2.2"'),
  min: ui('<path d="M6 12h12"/>'),
  max: ui('<rect x="6" y="6" width="12" height="12" rx="1.5"/>'),
  close: ui('<path d="M7 7l10 10M17 7 7 17"/>'),
  sidebar: ui('<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M9.5 4v16M5.5 8.5h1.5M5.5 12h1.5"/>'),
  chev: ui('<path d="m7 10 5 5 5-5"/>', ' class="chev"'),
  /** Sort order: small-to-big bars with an arrow up (ascending) or down (descending). */
  asc: ui('<path d="M7 20V5M3 9l4-4 4 4"/><path d="M14 8h3M14 13h5M14 18h7"/>', ' stroke-width="2.3"'),
  desc: ui('<path d="M7 4v15M3 15l4 4 4-4"/><path d="M14 6h7M14 11h5M14 16h3"/>', ' stroke-width="2.3"'),
  eye: ui('<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>', ' stroke-width="2.2"'),
};

/** Escape text for HTML. Use for every value that isn't a fixed string. */
export function esc(s: unknown): string {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
