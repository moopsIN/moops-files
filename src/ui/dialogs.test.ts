import { afterEach, describe, expect, it, vi } from "vitest";
import { confirmDialog } from "./confirm";
import { showProgress } from "./progress";

afterEach(() => {
  document.body.innerHTML = "";
  vi.useRealTimers();
});

const buttons = () => [...document.querySelectorAll<HTMLButtonElement>(".modal button")];

describe("confirmDialog", () => {
  it("resolves true on confirm and removes itself", async () => {
    const p = confirmDialog({ title: "Delete?", body: "Gone forever", confirm: "Delete" });
    buttons()[1].click();
    await expect(p).resolves.toBe(true);
    expect(document.querySelector(".modal")).toBeNull();
  });

  it("resolves false on Escape", async () => {
    const p = confirmDialog({ title: "Delete?", body: "x", confirm: "Delete" });
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await expect(p).resolves.toBe(false);
  });

  it("focuses Cancel for destructive actions and shows text, not markup", () => {
    void confirmDialog({ title: "<b>x</b>", body: "y", confirm: "Delete", danger: true });
    expect(document.activeElement?.textContent).toBe("Cancel");
    expect(document.querySelector("#modal-title")!.textContent).toBe("<b>x</b>");
    expect(document.querySelector("#modal-title b")).toBeNull();
  });
});

describe("showProgress", () => {
  it("only appears after the delay and reports progress", () => {
    vi.useFakeTimers();
    const cancel = vi.fn();
    const card = showProgress("Copying 2 items", cancel, 300);
    expect(document.querySelector(".progress")).toBeNull();
    vi.advanceTimersByTime(300);
    card.update(1024, 4096, "a.bin");
    expect(document.querySelector<HTMLElement>(".progress .meter i")!.style.width).toBe("25%");
    expect(document.querySelector(".progress small")!.textContent).toBe("1 KB of 4 KB · a.bin");
    document.querySelector<HTMLButtonElement>(".progress button")!.click();
    expect(cancel).toHaveBeenCalledOnce();
    card.close();
    expect(document.querySelector(".progress")).toBeNull();
  });

  it("never appears for quick operations", () => {
    vi.useFakeTimers();
    showProgress("Copying", () => {}, 300).close();
    vi.advanceTimersByTime(1000);
    expect(document.querySelector(".progress")).toBeNull();
  });
});
