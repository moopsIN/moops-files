import { describe, expect, it } from "vitest";
import type { Kind } from "../api";
import { BADGES, driveIcon, fileIcon, folderIcon, KINDS } from "./icons";

const ALL = Object.keys(KINDS) as Kind[];

describe("icon set (direction B)", () => {
  it("has a label and colour for all 23 kinds", () => {
    expect(ALL).toHaveLength(23);
    for (const k of ALL) expect(KINDS[k].label, k).toBeTruthy();
  });

  it("draws an SVG for every kind, full and small", () => {
    for (const k of ALL) {
      expect(fileIcon(k), k).toMatch(/^<svg [^>]*viewBox/);
      expect(fileIcon(k, true), k).toMatch(/^<svg /);
    }
  });

  it("every kind has its own small drawing (bolder, fewer details)", () => {
    for (const k of ALL.filter((k) => k !== "dir")) {
      expect(fileIcon(k, true), k).not.toBe(fileIcon(k));
    }
  });

  it("kinds look different from each other", () => {
    const seen = new Set(ALL.filter((k) => k !== "dir").map((k) => fileIcon(k)));
    expect(seen.size).toBe(ALL.length - 1);
  });

  it("folders carry a lid emblem only when asked, inside the tilting lid", () => {
    expect(folderIcon()).not.toContain("scale(.56)");
    const home = folderIcon("var(--fold)", "home");
    expect(home).toMatch(/<g class="lid">.*scale\(\.56\).*<\/g><\/svg>$/s);
  });

  it("has drive variants and the two v1 badges", () => {
    expect(new Set([driveIcon("main"), driveIcon("usb"), driveIcon("network")]).size).toBe(3);
    expect(Object.keys(BADGES).sort()).toEqual(["link", "locked"]);
  });
});
