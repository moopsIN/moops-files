import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createReactionQueue, DURATION, MAX_WAITING, type Reaction } from "./mascot-queue";

describe("Moops reaction queue", () => {
  let shown: (Reaction | null)[];
  let q: ReturnType<typeof createReactionQueue>;

  beforeEach(() => {
    vi.useFakeTimers();
    shown = [];
    q = createReactionQueue({ apply: (r) => shown.push(r) });
  });
  afterEach(() => vi.useRealTimers());

  it("plays reactions one after another, then goes back to idle", () => {
    q.play("copy");
    q.play("paste");
    expect(shown).toEqual(["copy"]);
    vi.advanceTimersByTime(DURATION.copy);
    expect(shown).toEqual(["copy", "paste"]);
    vi.advanceTimersByTime(DURATION.paste);
    expect(shown).toEqual(["copy", "paste", null]);
    expect(q.playing).toBeNull();
  });

  it("merges repeats of the playing or last waiting reaction", () => {
    q.play("trash");
    q.play("trash");
    q.play("copy");
    q.play("copy");
    expect(q.waiting).toEqual(["copy"]);
  });

  it(`keeps at most ${MAX_WAITING} waiting, dropping the oldest`, () => {
    q.play("open"); // playing
    for (const r of ["copy", "cut", "paste", "create", "rename"] as Reaction[]) q.play(r);
    expect(q.waiting).toEqual(["paste", "create", "rename"]);
  });

  it("lets errors jump the queue and keeps them when trimming", () => {
    q.play("open");
    q.play("copy");
    q.play("paste");
    q.play("error");
    expect(q.waiting).toEqual(["error", "copy", "paste"]);
    q.play("create");
    q.play("rename");
    expect(q.waiting[0]).toBe("error");
    expect(q.waiting).toHaveLength(MAX_WAITING);
    vi.advanceTimersByTime(DURATION.open);
    expect(q.playing).toBe("error");
  });

  it("hover and click only play when Moops is idle", () => {
    q.play("hover");
    expect(q.playing).toBe("hover");
    q.play("click"); // ignored: hover playing
    expect(q.waiting).toEqual([]);
    vi.advanceTimersByTime(DURATION.hover);
    q.play("click");
    expect(q.playing).toBe("click");
    q.play("copy"); // real actions still queue behind ambient ones
    expect(q.waiting).toEqual(["copy"]);
  });
});
