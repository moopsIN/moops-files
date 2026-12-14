import { beforeEach, describe, expect, it } from "vitest";
import {
  DEFAULT_VIEW, forgetPaths, getFolderView, getPins, getTags, movePaths, setFolderView, setTag, togglePin,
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

  it("new folders inherit the most recently used view", () => {
    setFolderView("/a", { view: "list", size: 60 }, localStorage, 5);
    setFolderView("/b", { view: "compact", size: 120 }, localStorage, 1);
    expect(getFolderView("/new")).toEqual({ view: "list", size: 60 });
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
  beforeEach(() => localStorage.clear());

  it("sets and clears colour tags", () => {
    setTag(["/a", "/b"], "#ff5d8f");
    expect(getTags()).toEqual({ "/a": "#ff5d8f", "/b": "#ff5d8f" });
    setTag(["/a"], null);
    expect(getTags()).toEqual({ "/b": "#ff5d8f" });
  });

  it("pins and unpins folders", () => {
    expect(togglePin("/x")).toBe(true);
    expect(togglePin("/y")).toBe(true);
    expect(getPins()).toEqual(["/x", "/y"]);
    expect(togglePin("/x")).toBe(false);
    expect(getPins()).toEqual(["/y"]);
  });

  it("follows renames and moves, including things inside moved folders", () => {
    setTag(["/a/f.txt", "/a/sub/g.txt", "/ab"], "#2ec4a6");
    togglePin("/a/sub");
    movePaths([["/a", "/z"]]);
    expect(Object.keys(getTags()).sort()).toEqual(["/ab", "/z/f.txt", "/z/sub/g.txt"]);
    expect(getPins()).toEqual(["/z/sub"]);
  });

  it("forgets deleted items", () => {
    setTag(["/a", "/a/b", "/c"], "#3a86ff");
    togglePin("/a/b");
    forgetPaths(["/a"]);
    expect(getTags()).toEqual({ "/c": "#3a86ff" });
    expect(getPins()).toEqual([]);
  });
});
