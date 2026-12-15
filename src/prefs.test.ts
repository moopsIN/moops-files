import { beforeEach, describe, expect, it } from "vitest";
import {
  DEFAULT_VIEW, forgetPaths, getFolderView, movePaths, setFolderView, setTag, takeLegacyTagsAndPins, togglePin,
} from "./prefs";

describe("per-folder views", () => {
  beforeEach(() => localStorage.clear());

  it("starts with the default", () => {
    expect(getFolderView("/a")).toEqual(DEFAULT_VIEW);
  });

  it("remembers each folder's own view and size", () => {
    setFolderView("/a", { view: "list", size: 60 }, localStorage, 1);
    setFolderView("/b", { view: "compact", size: 120 }, localStorage, 2);
    expect(getFolderView("/a")).toEqual({ view: "list", size: 60 });
    expect(getFolderView("/b")).toEqual({ view: "compact", size: 120 });
  });

  it("new folders use the default view from settings", () => {
    setFolderView("/a", { view: "list", size: 60 });
    expect(getFolderView("/new", { view: "compact", size: 100 })).toEqual({ view: "compact", size: 100 });
  });

  it("survives corrupt storage", () => {
    localStorage.setItem("moops:views", "{not json");
    expect(getFolderView("/a")).toEqual(DEFAULT_VIEW);
    setFolderView("/a", { view: "list", size: 60 });
    expect(getFolderView("/a").view).toBe("list");
  });

  it("forgets the oldest folders past 500", () => {
    for (let i = 0; i < 505; i++) setFolderView(`/f${i}`, { view: "list", size: 60 }, localStorage, i);
    const saved = JSON.parse(localStorage.getItem("moops:views")!);
    expect(Object.keys(saved)).toHaveLength(500);
    expect(saved["/f0"]).toBeUndefined();
    expect(saved["/f504"]).toBeDefined();
  });
});


describe("tags and pins", () => {
  it("sets and clears colour tags without mutating", () => {
    const t0 = {};
    const t1 = setTag(t0, ["/a", "/b"], "#ff5d8f");
    expect(t1).toEqual({ "/a": "#ff5d8f", "/b": "#ff5d8f" });
    expect(t0).toEqual({});
    expect(setTag(t1, ["/a"], null)).toEqual({ "/b": "#ff5d8f" });
  });

  it("pins and unpins folders", () => {
    let [pins, added] = togglePin([], "/x");
    expect(added).toBe(true);
    [pins] = togglePin(pins, "/y");
    expect(pins).toEqual(["/x", "/y"]);
    [pins, added] = togglePin(pins, "/x");
    expect([pins, added]).toEqual([["/y"], false]);
  });

  it("follows renames and moves, including things inside moved folders", () => {
    const out = movePaths({ tags: { "/a/f.txt": "#2ec4a6", "/a/sub/g.txt": "#2ec4a6", "/ab": "#2ec4a6" }, pins: ["/a/sub"] }, [["/a", "/z"]]);
    expect(Object.keys(out.tags).sort()).toEqual(["/ab", "/z/f.txt", "/z/sub/g.txt"]);
    expect(out.pins).toEqual(["/z/sub"]);
  });

  it("forgets deleted items", () => {
    const out = forgetPaths({ tags: { "/a": "#3a86ff", "/a/b": "#3a86ff", "/c": "#3a86ff" }, pins: ["/a/b"] }, ["/a"]);
    expect(out).toEqual({ tags: { "/c": "#3a86ff" }, pins: [] });
  });

  it("moves Phase 4 localStorage tags and pins out exactly once", () => {
    localStorage.setItem("moops:tags", JSON.stringify({ "/a": "#ff5d8f" }));
    localStorage.setItem("moops:pins", JSON.stringify(["/p"]));
    expect(takeLegacyTagsAndPins()).toEqual({ tags: { "/a": "#ff5d8f" }, pins: ["/p"] });
    expect(takeLegacyTagsAndPins()).toBeNull();
  });
});
