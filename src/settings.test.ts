import { afterEach, describe, expect, it, vi } from "vitest";
import { createSettingsStore, DEFAULT_SETTINGS } from "./settings";

afterEach(() => vi.useRealTimers());

describe("settings store", () => {
  it("applies changes at once and saves once after a quiet moment", async () => {
    vi.useFakeTimers();
    const save = vi.fn().mockResolvedValue(undefined);
    const s = createSettingsStore(DEFAULT_SETTINGS, save, 400);
    s.update({ showHidden: true });
    s.update({ appearance: "dark" });
    expect(s.get()).toMatchObject({ showHidden: true, appearance: "dark" });
    expect(save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(400);
    expect(save).toHaveBeenCalledOnce();
    expect(save.mock.calls[0][0]).toMatchObject({ showHidden: true, appearance: "dark" });
  });

  it("keeps working when saving fails", async () => {
    const s = createSettingsStore(DEFAULT_SETTINGS, () => Promise.reject(new Error("disk full")));
    s.update({ confirmTrash: true });
    await expect(s.flush()).resolves.toBeUndefined();
    expect(s.get().confirmTrash).toBe(true);
  });
});
