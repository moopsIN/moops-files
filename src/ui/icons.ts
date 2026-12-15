// SVG icons (ported from the prototype). Colours come from theme tokens.

import type { Kind } from "../api";
export type { Kind };

export const KINDS: Record<Kind, { label: string; fill: string }> = {
  dir: { label: "Folder", fill: "var(--fold)" },
  img: { label: "Image", fill: "var(--p1)" },
  doc: { label: "Document", fill: "var(--p2)" },
  pdf: { label: "PDF", fill: "var(--p1)" },
  code: { label: "Code", fill: "var(--p3)" },
  zip: { label: "Archive", fill: "var(--p4)" },
  audio: { label: "Audio", fill: "var(--p5)" },
  video: { label: "Video", fill: "var(--p5)" },
  sheet: { label: "Spreadsheet", fill: "var(--p3)" },
  disk: { label: "Disk image", fill: "var(--p4)" },
  other: { label: "File", fill: "#e9e6e1" },
};

const K = "#141414"; // icon outlines stay ink-black on pastel fills in both modes

export function folderIcon(fill = "var(--fold)"): string {
  return `<svg viewBox="0 0 64 52" aria-hidden="true"><path d="M3 9a4 4 0 0 1 4-4h15l6 6h29a4 4 0 0 1 4 4v29a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4z" style="fill:${fill};fill:color-mix(in oklab,${fill},#000 22%)" stroke="${K}" stroke-width="2.6" stroke-linejoin="round"/><path class="lid" d="M3 19a3 3 0 0 1 3-3h52a3 3 0 0 1 3 3v25a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4z" style="fill:${fill}" stroke="${K}" stroke-width="2.6" stroke-linejoin="round"/></svg>`;
}

export function fileIcon(kind: Kind): string {
  if (kind === "dir") return folderIcon();
  return `<svg viewBox="0 0 52 64" aria-hidden="true"><path d="M6 3h27l15 15v41a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" style="fill:${KINDS[kind].fill}" stroke="${K}" stroke-width="2.4" stroke-linejoin="round"/><path d="M33 3v15h15" fill="#fff" stroke="${K}" stroke-width="2.4" stroke-linejoin="round"/><path d="M13 36h26M13 45h18" stroke="${K}" stroke-width="2.6" stroke-linecap="round" opacity=".35"/></svg>`;
}

export const driveIcon = `<svg viewBox="0 0 64 52" aria-hidden="true"><rect x="4" y="12" width="56" height="30" rx="6" style="fill:var(--p4)" stroke="${K}" stroke-width="3.5"/><path d="M4 30h56" stroke="${K}" stroke-width="3"/><circle cx="50" cy="36" r="2.6" fill="${K}"/></svg>`;

export const binIcon = `<svg viewBox="0 0 64 52" aria-hidden="true"><path d="M14 14h36l-4 34H18z" style="fill:var(--p2)" stroke="${K}" stroke-width="4" stroke-linejoin="round"/><path d="M9 14h46M25 14V7h14v7M27 22v18M37 22v18" fill="none" stroke="${K}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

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
  eye: ui('<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>', ' stroke-width="2.2"'),
};

/** Escape text for HTML. Use for every value that isn't a fixed string. */
export function esc(s: unknown): string {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
