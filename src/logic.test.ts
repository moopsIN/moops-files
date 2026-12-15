import { describe, expect, it } from "vitest";
import type { Entry, Kind } from "./api";
import {
  clickSelect, crumbs, emptySelection, filterEntries, formatDate, formatSize, moveSelection,
  parentPath, pruneSelection, selectAll, sortEntries,
} from "./logic";

const e = (name: string, kind: Kind = "doc", size = 0, modified = 0, hidden = false): Entry =>
  ({ name, path: `/h/${name}`, kind, size, modified, hidden, isSymlink: false, readonly: false });
const names = (l: Entry[]) => l.map((x) => x.name);

describe("sortEntries", () => {
  const list = [e("b10.txt", "doc", 5, 3), e("Zeta", "dir"), e("b2.txt", "doc", 50, 1), e("alpha", "dir"), e("a.png", "img", 1, 2)];

  it("puts folders first and sorts names naturally, case-insensitively", () => {
    expect(names(sortEntries(list, "name"))).toEqual(["alpha", "Zeta", "a.png", "b2.txt", "b10.txt"]);
  });
  it("sorts by size, date and kind, descending too", () => {
    expect(names(sortEntries(list, "size"))).toEqual(["alpha", "Zeta", "a.png", "b10.txt", "b2.txt"]);
    expect(names(sortEntries(list, "date", -1))).toEqual(["Zeta", "alpha", "b10.txt", "a.png", "b2.txt"]);
    expect(names(sortEntries(list, "kind"))).toEqual(["alpha", "Zeta", "b2.txt", "b10.txt", "a.png"]);
  });
  it("does not mutate its input", () => {
    const copy = [...list];
    sortEntries(list, "size");
    expect(list).toEqual(copy);
  });
});

describe("filterEntries", () => {
  const list = [e(".env", "other", 0, 0, true), e("Report.pdf", "pdf"), e("report-old.pdf", "pdf"), e("Library", "dir", 0, 0, true)];
  it("hides hidden files unless asked", () => {
    expect(names(filterEntries(list, { hidden: false, query: "" }))).toEqual(["Report.pdf", "report-old.pdf"]);
    expect(filterEntries(list, { hidden: true, query: "" })).toHaveLength(4);
  });
  it("searches names case-insensitively", () => {
    expect(names(filterEntries(list, { hidden: false, query: " REPORT " }))).toEqual(["Report.pdf", "report-old.pdf"]);
    expect(filterEntries(list, { hidden: false, query: "zzz" })).toEqual([]);
  });
});

describe("selection", () => {
  const order = ["a", "b", "c", "d", "e"];
  it("plain click selects one", () => {
    const s = clickSelect({ set: new Set(["a", "b"]), anchor: "a" }, order, "c", {});
    expect([...s.set]).toEqual(["c"]);
    expect(s.anchor).toBe("c");
  });
  it("toggle click adds and removes", () => {
    let s = clickSelect(emptySelection(), order, "b", { toggle: true });
    s = clickSelect(s, order, "d", { toggle: true });
    expect([...s.set]).toEqual(["b", "d"]);
    s = clickSelect(s, order, "b", { toggle: true });
    expect([...s.set]).toEqual(["d"]);
  });
  it("shift-click selects a range from the anchor, in either direction", () => {
    const s = clickSelect({ set: new Set(["d"]), anchor: "d" }, order, "b", { range: true });
    expect([...s.set]).toEqual(["b", "c", "d"]);
    expect(s.anchor).toBe("d");
  });
  it("select all, arrow moves and clamping", () => {
    expect(selectAll(order).set.size).toBe(5);
    let s = moveSelection(emptySelection(), order, 1);
    expect(s.anchor).toBe("a");
    s = moveSelection(s, order, 3);
    expect(s.anchor).toBe("d");
    s = moveSelection(s, order, 10);
    expect(s.anchor).toBe("e");
    s = moveSelection(s, order, -99);
    expect(s.anchor).toBe("a");
    expect(moveSelection(s, [], 1).anchor).toBeNull();
  });
  it("prunes paths that are no longer visible", () => {
    const s = pruneSelection({ set: new Set(["a", "z"]), anchor: "z" }, order);
    expect([...s.set]).toEqual(["a"]);
    expect(s.anchor).toBeNull();
  });
});

describe("paths", () => {
  it("builds crumbs from Home on macOS/Linux", () => {
    expect(crumbs("/Users/me/Docs/Tax", "/Users/me", "mac")).toEqual([
      { label: "Home", path: "/Users/me" },
      { label: "Docs", path: "/Users/me/Docs" },
      { label: "Tax", path: "/Users/me/Docs/Tax" },
    ]);
    expect(crumbs("/Users/me", "/Users/me", "mac")).toEqual([{ label: "Home", path: "/Users/me" }]);
  });
  it("builds crumbs from root outside Home, and on Windows drives", () => {
    expect(crumbs("/Volumes/USB/x", "/Users/me", "mac").map((c) => c.path)).toEqual(["/", "/Volumes", "/Volumes/USB", "/Volumes/USB/x"]);
    expect(crumbs("/Users/meow", "/Users/me", "linux")[0].label).toBe("/"); // not fooled by a shared prefix
    expect(crumbs("D:\\Games\\Old", "C:\\Users\\me", "windows")).toEqual([
      { label: "D:", path: "D:\\" },
      { label: "Games", path: "D:\\Games" },
      { label: "Old", path: "D:\\Games\\Old" },
    ]);
  });
  it("finds the parent folder and stops at roots", () => {
    expect(parentPath("/Users/me/Docs", "mac")).toBe("/Users/me");
    expect(parentPath("/Users", "mac")).toBe("/");
    expect(parentPath("/", "mac")).toBeNull();
    expect(parentPath("C:\\Users\\me", "windows")).toBe("C:\\Users");
    expect(parentPath("C:\\Users", "windows")).toBe("C:\\");
    expect(parentPath("C:\\", "windows")).toBeNull();
  });
});

describe("formatting", () => {
  it("formats sizes", () => {
    expect([0, 1023, 2048, 5.5 * 1024 ** 2, 3 * 1024 ** 3, 2 * 1024 ** 4].map(formatSize)).toEqual(
      ["0 B", "1023 B", "2 KB", "5.5 MB", "3.0 GB", "2.0 TB"],
    );
  });
  it("formats dates in local time, with a dash when unknown", () => {
    expect(formatDate(new Date(2026, 11, 8, 23, 59).getTime())).toBe("8 Dec 2026");
    expect(formatDate(0)).toBe("—");
  });
});
