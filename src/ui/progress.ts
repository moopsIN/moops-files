// Progress card for long copies and moves. Appears only if an operation takes a while.
import { formatSize } from "../logic";

export interface ProgressCard {
  update: (done: number, total: number, name: string) => void;
  close: () => void;
}

export function showProgress(label: string, onCancel: () => void, delayMs = 300, size: (b: number) => string = formatSize): ProgressCard {
  const el = document.createElement("div");
  el.className = "card progress";
  el.setAttribute("role", "status");
  el.innerHTML = `<div class="pr-top"><b></b><button class="btn" type="button">Cancel</button></div><div class="meter"><i></i></div><small></small>`;
  el.querySelector("b")!.textContent = label;
  const bar = el.querySelector<HTMLElement>(".meter i")!;
  const sub = el.querySelector("small")!;
  el.querySelector("button")!.addEventListener("click", () => {
    sub.textContent = "Cancelling…";
    onCancel();
  });
  const timer = setTimeout(() => document.body.append(el), delayMs);
  return {
    update(done, total, name) {
      const pct = total ? Math.min(100, Math.round((done / total) * 100)) : 0;
      bar.style.width = `${pct}%`;
      sub.textContent = total ? `${size(done)} of ${size(total)}${name ? ` · ${name}` : ""}` : name;
    },
    close() {
      clearTimeout(timer);
      el.remove();
    },
  };
}
