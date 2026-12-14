import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createToaster } from "./toast";

describe("toaster", () => {
  let box: HTMLElement;

  beforeEach(() => {
    vi.useFakeTimers();
    box = document.createElement("div");
    document.body.append(box);
  });
  afterEach(() => {
    vi.useRealTimers();
    box.remove();
  });

  it("shows the message as text, not markup", () => {
    const t = createToaster(box).show("<b>hi</b>");
    expect(t.el.textContent).toBe("<b>hi</b>");
    expect(t.el.querySelector("b")).toBeNull();
  });

  it("keeps at most three toasts, dropping the oldest", () => {
    const toaster = createToaster(box);
    ["a", "b", "c", "d"].forEach((m) => toaster.show(m));
    expect([...box.children].map((c) => c.textContent)).toEqual(["b", "c", "d"]);
  });

  it("dismisses itself after the duration, then leaves the DOM", () => {
    const toaster = createToaster(box, { duration: 1000, exitMs: 100 });
    const t = toaster.show("bye");
    vi.advanceTimersByTime(999);
    expect(t.el.classList.contains("out")).toBe(false);
    vi.advanceTimersByTime(1);
    expect(t.el.classList.contains("out")).toBe(true);
    vi.advanceTimersByTime(100);
    expect(box.children.length).toBe(0);
  });

  it("runs undo once and closes when Undo is clicked", () => {
    const undo = vi.fn();
    const t = createToaster(box).show("Moved to Trash", { undo });
    const button = t.el.querySelector("button")!;
    button.click();
    button.click();
    expect(undo).toHaveBeenCalledTimes(1);
    expect(t.el.classList.contains("out")).toBe(true);
  });

  it("stays longer when it has Undo", () => {
    const toaster = createToaster(box, { duration: 1000, undoDuration: 5000 });
    const t = toaster.show("x", { undo: () => {} });
    vi.advanceTimersByTime(1000);
    expect(t.el.classList.contains("out")).toBe(false);
    vi.advanceTimersByTime(4000);
    expect(t.el.classList.contains("out")).toBe(true);
  });
});
