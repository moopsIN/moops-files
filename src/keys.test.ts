import { describe, expect, it } from "vitest";
import { labelFor, revealLabel, shortcutLabel } from "./keys";

describe("shortcut labels", () => {
  it("uses Apple symbols and order on macOS", () => {
    expect(shortcutLabel({ key: "N", mod: true, shift: true, alt: true }, "mac")).toBe("⌥⇧⌘N");
    expect(labelFor("trash", "mac")).toBe("⌘⌫");
    expect(labelFor("delete-forever", "mac")).toBe("⌥⌘⌫");
    expect(labelFor("open", "mac")).toBe("⌘↓");
  });

  it("uses Ctrl/Alt/Shift words on Windows and Linux", () => {
    expect(shortcutLabel({ key: "N", mod: true, shift: true, alt: true }, "windows")).toBe("Ctrl+Alt+Shift+N");
    expect(labelFor("trash", "windows")).toBe("Del");
    expect(labelFor("delete-forever", "linux")).toBe("Shift+Del");
    expect(labelFor("copy", "linux")).toBe("Ctrl+C");
    expect(labelFor("refresh", "windows")).toBe("F5");
  });

  it("returns nothing for actions without a shortcut", () => {
    expect(labelFor("pin", "mac")).toBe("");
  });

  it("names the OS file manager", () => {
    expect(revealLabel("mac")).toBe("Show in Finder");
    expect(revealLabel("windows")).toBe("Show in Explorer");
    expect(revealLabel("linux")).toBe("Show in Files");
  });
});
