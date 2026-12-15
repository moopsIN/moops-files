import { describe, expect, it } from "vitest";
import { applyTheme, contrast, contrastWarnings, DEFAULT_THEME, PRESETS, sameTheme } from "./theme";

describe("contrast", () => {
  it("matches known WCAG ratios", () => {
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 1);
    expect(contrast("#ffffff", "#ffffff")).toBeCloseTo(1, 5);
    expect(contrast("#777777", "#ffffff")).toBeCloseTo(4.48, 1);
  });

  it("every preset is readable with dark text", () => {
    for (const t of PRESETS) expect(contrastWarnings(t), t.name).toEqual([]);
  });

  it("flags dark custom colours", () => {
    const dark = { ...DEFAULT_THEME, accent: "#3a1f5d", pastels: ["#202020", ...DEFAULT_THEME.pastels.slice(1)] };
    expect(contrastWarnings(dark)).toEqual(["Accent", "Pastel 1"]);
  });
});

describe("applyTheme", () => {
  it("sets CSS variables and the appearance attribute", () => {
    const root = document.createElement("html");
    applyTheme({ ...DEFAULT_THEME, radius: 4, shadow: 3 }, "dark", root);
    expect(root.style.getPropertyValue("--acc")).toBe("#ff5d8f");
    expect(root.style.getPropertyValue("--p5")).toBe("#dcc8ff");
    expect(root.style.getPropertyValue("--r")).toBe("4px");
    expect(root.style.getPropertyValue("--d")).toBe("3px");
    expect(root.dataset.theme).toBe("dark");
    applyTheme(DEFAULT_THEME, "auto", root);
    expect(root.hasAttribute("data-theme")).toBe(false);
  });

  it("compares themes by their colours and shape, not name", () => {
    expect(sameTheme({ ...DEFAULT_THEME, name: "Other" }, DEFAULT_THEME)).toBe(true);
    expect(sameTheme({ ...DEFAULT_THEME, radius: 2 }, DEFAULT_THEME)).toBe(false);
    expect(sameTheme({ ...DEFAULT_THEME, mascot: "#7f5aa8" }, DEFAULT_THEME)).toBe(false);
  });

  it("gives every preset its own Moops colour from the Moops swatches", () => {
    const swatches = MOOPS_COLOURS.map((c) => c.hex);
    const picks = PRESETS.map((p) => p.mascot);
    expect(new Set(picks).size).toBe(PRESETS.length);
    for (const m of picks) expect(swatches).toContain(m);
    expect(DEFAULT_THEME.mascot).toBe("#5f7d3a"); // matches the Rust default
  });
});

import { FOLDER_COLOURS } from "./theme";
import { MOOPS_COLOURS } from "./ui/mascot";

describe("folder colours", () => {
  it("include every preset's folder colour", () => {
    const hexes = FOLDER_COLOURS.map((c) => c.hex);
    for (const p of PRESETS) expect(hexes, p.name).toContain(p.folder);
  });
  it("are all light enough for the black outline and emblems", () => {
    for (const c of FOLDER_COLOURS) expect(contrast(c.hex, "#141414"), c.name).toBeGreaterThan(7);
  });
});
