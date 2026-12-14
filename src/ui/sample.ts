// Static sample content for the Phase 1 shell. Phase 2 replaces this with real folders.
import type { Kind } from "./icons";

export interface SampleEntry {
  name: string;
  kind: Kind;
  size: string;
  modified: string;
}

export const SAMPLE_PATH = ["Home", "Desktop"];

export const SAMPLE_FILES: SampleEntry[] = [
  { name: "Moodboard", kind: "dir", size: "3 items", modified: "5 Dec 2026" },
  { name: "Projects", kind: "dir", size: "4 items", modified: "8 Dec 2026" },
  { name: "beats.mp3", kind: "audio", size: "7.4 MB", modified: "19 Nov 2026" },
  { name: "Budget.xlsx", kind: "sheet", size: "96 KB", modified: "2 Dec 2026" },
  { name: "invoice-0931.pdf", kind: "pdf", size: "184 KB", modified: "3 Dec 2026" },
  { name: "logo-final-v3.svg", kind: "img", size: "46 KB", modified: "1 Dec 2026" },
  { name: "meeting.mp4", kind: "video", size: "148 MB", modified: "28 Nov 2026" },
  { name: "screenshot-0412.png", kind: "img", size: "2.1 MB", modified: "8 Dec 2026" },
  { name: "todo.md", kind: "doc", size: "3 KB", modified: "8 Dec 2026" },
  { name: "font-pack.zip", kind: "zip", size: "24 MB", modified: "8 Dec 2026" },
];

export const SAMPLE_PLACES: { label: string; fill: string; count: number; trash?: boolean }[] = [
  { label: "Home", fill: "var(--p1)", count: 8 },
  { label: "Desktop", fill: "var(--p2)", count: 10 },
  { label: "Documents", fill: "var(--p3)", count: 4 },
  { label: "Downloads", fill: "var(--p4)", count: 6 },
  { label: "Pictures", fill: "var(--p5)", count: 5 },
  { label: "Music", fill: "var(--p1)", count: 3 },
  { label: "Trash", fill: "var(--p2)", count: 1, trash: true },
];

export const SAMPLE_PINS = ["MoopsFiles", "Holidays"];
