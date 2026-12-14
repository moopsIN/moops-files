// Toasts: small ink pills at the bottom centre. At most `max` on screen.

export interface ToastOptions {
  /** Shows an Undo button; the toast stays longer. */
  undo?: () => void;
}

export interface ToasterConfig {
  max?: number;
  duration?: number; // ms, plain toast
  undoDuration?: number; // ms, toast with Undo
  exitMs?: number; // exit animation length
}

export interface Toast {
  el: HTMLElement;
  dismiss: () => void;
}

export function createToaster(container: HTMLElement, cfg: ToasterConfig = {}) {
  const { max = 3, duration = 2200, undoDuration = 5000, exitMs = 260 } = cfg;
  container.classList.add("toasts");
  container.setAttribute("aria-live", "polite");

  function show(message: string, opts: ToastOptions = {}): Toast {
    const el = document.createElement("div");
    el.className = "toast";
    el.setAttribute("role", "status");
    const text = document.createElement("span");
    text.textContent = message; // never markup
    el.append(text);

    let gone = false;
    const dismiss = () => {
      if (gone) return;
      gone = true;
      clearTimeout(timer);
      el.classList.add("out");
      setTimeout(() => el.remove(), exitMs);
    };

    if (opts.undo) {
      const undo = opts.undo;
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = "Undo";
      b.addEventListener("click", () => {
        if (gone) return;
        undo();
        dismiss();
      });
      el.append(b);
    }

    container.append(el);
    while (container.children.length > max) container.firstElementChild?.remove();
    const timer = setTimeout(dismiss, opts.undo ? undoDuration : duration);
    return { el, dismiss };
  }

  return { show };
}
