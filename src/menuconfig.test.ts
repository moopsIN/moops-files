import { describe, expect, it } from "vitest";
import { arrangeMenu, DEFAULT_LAYOUT, layoutFor, MENU_ITEMS } from "./menuconfig";
import type { MenuEntry } from "./ui/contextmenu";

const item = (id: string): MenuEntry[] => [{ id, label: id }];
const ids = (l: MenuEntry[]) => l.map((e) => ("sep" in e ? "-" : "id" in e ? e.id : "chips"));
const built = (keys: string[]) => new Map(keys.map((k) => [k, item(k)]));

describe("menu layouts", () => {
  it("every default key is a known item, and every item is in the default", () => {
    for (const m of ["file", "folder"] as const) {
      const keys = MENU_ITEMS[m].map((i) => i.key);
      expect(DEFAULT_LAYOUT[m].filter((k) => k !== "-").sort()).toEqual([...keys].sort());
    }
  });

  it("uses the default when nothing is saved", () => {
    expect(layoutFor("folder", [])).toEqual(DEFAULT_LAYOUT.folder);
  });

  it("drops unknown or repeated keys and puts missing items back near their default place", () => {
    expect(layoutFor("folder", ["refresh", "bogus", "refresh", "-", "new-folder"])).toEqual([
      "refresh", "reveal-folder", "terminal", "pin", "copy-path", "-", "new-folder", "new-file", "paste", "hidden",
    ]);
  });

  it("follows the order, skips hidden items and ones not built, and tidies dividers", () => {
    const items = built(["new-folder", "new-file", "paste", "hidden", "refresh", "terminal"]);
    const layout = ["-", "paste", "-", "-", "hidden", "new-folder", "new-file", "-", "refresh", "terminal", "-"];
    expect(ids(arrangeMenu("folder", items, layout, ["folder:hidden", "folder:refresh"]))).toEqual([
      "paste", "-", "new-folder", "new-file", "-", "terminal",
    ]);
  });

  it("never hides the fixed item of a menu", () => {
    const items = built(["trash", "copy"]);
    expect(ids(arrangeMenu("file", items, [], ["file:trash", "file:copy"]))).toEqual(["trash"]);
  });
});
