// Moops reaction queue: reactions play one after another, never on top of each other.
// Rules (decided 2026-12-15):
//  - a reaction equal to the one playing or the last one waiting is merged (dropped);
//  - at most MAX_WAITING wait; when more arrive the oldest waiting one is dropped;
//  - "error" jumps the queue (plays next);
//  - hover / click reactions only play when nothing is playing or waiting.

export type Reaction =
  | "hover" | "click" | "copy" | "cut" | "paste" | "create" | "rename" | "trash" | "undo"
  | "purge" | "compress" | "extract" | "open" | "cheer" | "error" | "theme" | "wake";

/** How long each reaction takes, in ms. Kept short so Moops never lags behind the user. */
export const DURATION: Record<Reaction, number> = {
  hover: 700, click: 650, copy: 750, cut: 650, paste: 650, create: 800, rename: 900, trash: 900,
  undo: 800, purge: 750, compress: 650, extract: 700, open: 500, cheer: 900, error: 900, theme: 900, wake: 700,
};

export const MAX_WAITING = 3;
const AMBIENT: Reaction[] = ["hover", "click"];

export interface QueueOptions {
  /** Show a reaction (or null for back to idle). */
  apply: (r: Reaction | null) => void;
  setTimer?: (fn: () => void, ms: number) => unknown;
}

export function createReactionQueue(o: QueueOptions) {
  const setTimer = o.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  let playing: Reaction | null = null;
  const waiting: Reaction[] = [];

  function next() {
    const r = waiting.shift() ?? null;
    playing = r;
    o.apply(r);
    if (r) setTimer(next, DURATION[r]);
  }

  return {
    play(r: Reaction) {
      if (AMBIENT.includes(r) && (playing || waiting.length)) return;
      if (r === playing || r === waiting.at(-1)) return; // merge repeats
      if (r === "error") waiting.unshift(r);
      else waiting.push(r);
      while (waiting.length > MAX_WAITING) waiting.splice(waiting[0] === "error" ? 1 : 0, 1);
      if (!playing) next();
    },
    get playing() { return playing; },
    get waiting(): readonly Reaction[] { return waiting; },
  };
}
