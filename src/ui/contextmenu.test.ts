import { afterEach, describe, expect, it, vi } from "vitest";
import { closeMenu, isMenuOpen, openMenu, type MenuEntry } from "./contextmenu";

const entries: MenuEntry[] = [
  { id: "open", label: "Open", shortcut: "⌘↓" },
  { id: "paste", label: "Paste", disabled: true },
  { sep: true },
  { label: "Tag", chips: [{ id: "tag:#f00", color: "#f00", aria: "Red" }, { id: "tag:none", label: "None", aria: "No tag" }] },
  { id: "trash", label: "Move to Trash", danger: true },
];
const key = (k: string) => document.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
const active = () => (document.activeElement as HTMLElement).dataset.id;

afterEach(() => {
  closeMenu();
  document.body.innerHTML = "";
});

describe("context menu", () => {
  it("renders items as text with shortcuts, separators and disabled items", () => {
    const m = openMenu([{ id: "x", label: "<i>Open</i>", shortcut: "⌘O" }, ...entries], 10, 10, () => {});
    expect(m.querySelector("i")).toBeNull();
    expect(m.querySelector('[data-id="x"]')!.textContent).toBe("<i>Open</i>⌘O");
    expect(m.querySelector<HTMLButtonElement>('[data-id="paste"]')!.disabled).toBe(true);
    expect(m.querySelectorAll("hr")).toHaveLength(1);
  });

  it("focuses the first item and moves with arrows, skipping disabled ones", () => {
    openMenu(entries, 10, 10, () => {});
    expect(active()).toBe("open");
    key("ArrowDown");
    expect(active()).toBe("tag:#f00");
    key("ArrowRight");
    expect(active()).toBe("tag:none");
    key("ArrowDown");
    expect(active()).toBe("trash");
    key("ArrowDown");
    expect(active()).toBe("open"); // wraps
    key("End");
    expect(active()).toBe("trash");
  });

  it("calls back with the picked id and closes", () => {
    const pick = vi.fn();
    const m = openMenu(entries, 10, 10, pick);
    m.querySelector<HTMLButtonElement>('[data-id="tag:#f00"]')!.click();
    expect(pick).toHaveBeenCalledWith("tag:#f00");
    expect(isMenuOpen()).toBe(false);
  });

  it("closes on Escape and on a click outside, without picking", () => {
    const pick = vi.fn();
    openMenu(entries, 10, 10, pick);
    key("Escape");
    expect(isMenuOpen()).toBe(false);
    openMenu(entries, 10, 10, pick);
    document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    expect(isMenuOpen()).toBe(false);
    expect(pick).not.toHaveBeenCalled();
  });

  it("stays open while the menu itself scrolls, closes when the page scrolls", () => {
    const m = openMenu(entries, 10, 10, () => {});
    m.dispatchEvent(new Event("scroll", { bubbles: false }));
    expect(isMenuOpen()).toBe(true);
    document.body.dispatchEvent(new Event("scroll"));
    expect(isMenuOpen()).toBe(false);
  });

  it("only one menu is open at a time", () => {
    openMenu(entries, 10, 10, () => {});
    openMenu(entries, 20, 20, () => {});
    expect(document.querySelectorAll(".menu")).toHaveLength(1);
  });
});
