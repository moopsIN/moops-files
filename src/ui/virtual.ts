// Windowed rendering for big folders: only the rows on screen (plus a buffer) are in the DOM.
// Works for the grid, compact and list views; rows get one fixed height measured from real tiles.

export interface VirtualWindow {
  cols: () => number;
  /** Scroll just enough to show item `i`, then draw. */
  revealIndex: (i: number) => void;
  /** Re-measure (after icon size or window size changes) and redraw. */
  refresh: () => void;
  destroy: () => void;
}

const BUFFER_ROWS = 4;
const SAMPLE = 60; // items rendered to measure tile size and columns

export function createVirtualWindow(
  container: HTMLElement,
  opts: { count: number; head?: string; render: (from: number, to: number) => string },
): VirtualWindow {
  container.innerHTML = `${opts.head ?? ""}<div class="vspace"><div class="vwin"></div></div>`;
  const space = container.querySelector<HTMLElement>(".vspace")!;
  const win = container.querySelector<HTMLElement>(".vwin")!;
  let cols = 1, rowH = 1, step = 1, rows = 0;
  let drawn = "";
  let frame = 0;

  function measure() {
    win.style.gridAutoRows = "";
    win.style.transform = "";
    win.innerHTML = opts.render(0, Math.min(opts.count, SAMPLE));
    const cs = getComputedStyle(win);
    cols = cs.display === "grid" ? Math.max(1, cs.gridTemplateColumns.split(" ").filter(Boolean).length) : 1;
    const tiles = [...win.querySelectorAll<HTMLElement>(".it")];
    rowH = Math.max(1, ...tiles.map((t) => t.offsetHeight));
    const gap = parseFloat(cs.rowGap) || 0;
    step = rowH + gap;
    if (cs.display === "grid") win.style.gridAutoRows = `${rowH}px`;
    rows = Math.ceil(opts.count / cols);
    space.style.height = `${Math.max(0, rows * step - gap)}px`;
    drawn = "";
  }

  function draw() {
    frame = 0;
    const top = container.scrollTop - space.offsetTop;
    const first = Math.max(0, Math.floor(top / step) - BUFFER_ROWS);
    const last = Math.min(rows, Math.ceil((top + container.clientHeight) / step) + BUFFER_ROWS);
    const key = `${first}:${last}`;
    if (key === drawn) return;
    drawn = key;
    win.style.transform = `translateY(${first * step}px)`;
    win.innerHTML = opts.render(first * cols, Math.min(opts.count, last * cols));
  }

  const onScroll = () => { if (!frame) frame = requestAnimationFrame(draw); };
  container.addEventListener("scroll", onScroll, { passive: true });
  let lastWidth = container.clientWidth;
  const ro = new ResizeObserver(() => {
    if (container.clientWidth !== lastWidth) { lastWidth = container.clientWidth; measure(); }
    draw();
  });
  ro.observe(container);

  measure();
  draw();

  return {
    cols: () => cols,
    revealIndex(i) {
      const y = space.offsetTop + Math.floor(i / cols) * step;
      if (y < container.scrollTop) container.scrollTop = y;
      else if (y + rowH > container.scrollTop + container.clientHeight) container.scrollTop = y + rowH - container.clientHeight;
      drawn = "";
      draw();
    },
    refresh() { measure(); draw(); },
    destroy() {
      container.removeEventListener("scroll", onScroll);
      ro.disconnect();
      if (frame) cancelAnimationFrame(frame);
    },
  };
}
