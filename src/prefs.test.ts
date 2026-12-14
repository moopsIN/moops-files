import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_VIEW, getFolderView, setFolderView } from "./prefs";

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
