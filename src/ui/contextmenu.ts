// Themed right-click menu: items, separators and rows of chips (tags, view, sort).

export type MenuEntry =
  | { id: string; label: string; shortcut?: string; disabled?: boolean; danger?: boolean; checked?: boolean }
  | { sep: true }
  | { label: string; chips: { id: string; label?: string; color?: string; on?: boolean; aria: string }[] };

let close: (() => void) | null = null;

export function closeMenu(): void {
  close?.();
}

export function isMenuOpen(): boolean {
  return close !== null;
}

export function openMenu(entries: MenuEntry[], x: number, y: number, onPick: (id: string) => void): HTMLElement {
  closeMenu();
  const menu = document.createElement("div");
  menu.className = "menu";
  menu.setAttribute("role", "menu");

  for (const e of entries) {
    if ("sep" in e) {
      menu.append(Object.assign(document.createElement("hr"), { role: "separator" }));
    } else if ("chips" in e) {
      const row = document.createElement("div");
      row.className = "mrow";
      row.setAttribute("role", "group");
      row.setAttribute("aria-label", e.label);
      const b = document.createElement("b");
      b.textContent = e.label;
      row.append(b);
      for (const c of e.chips) {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = c.color ? "sw" : `chip${c.on ? " on" : ""}`;
        chip.setAttribute("role", "menuitemradio");
        chip.setAttribute("aria-checked", String(!!c.on));
        chip.setAttribute("aria-label", c.aria);
        chip.dataset.id = c.id;
        if (c.color) chip.style.background = c.color;
        else chip.textContent = c.label ?? "";
        row.append(chip);
      }
      menu.append(row);
    } else {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = e.danger ? "danger" : "";
      btn.setAttribute("role", e.checked === undefined ? "menuitem" : "menuitemcheckbox");
      if (e.checked !== undefined) btn.setAttribute("aria-checked", String(e.checked));
      btn.disabled = !!e.disabled;
      btn.dataset.id = e.id;
      const l = document.createElement("span");
      l.textContent = (e.checked ? "✓ " : "") + e.label;
      const k = document.createElement("span");
      k.className = "kk";
      k.textContent = e.shortcut ?? "";
      btn.append(l, k);
      menu.append(btn);
    }
  }

  document.body.append(menu);
  // Keep inside the window: flip left / shift up near the edges. Use the layout size (offset*),
  // not getBoundingClientRect: the opening animation starts scaled down, which under-measured
  // the menu and let it overflow the bottom of the window.
  const margin = 8;
  menu.style.maxHeight = `${innerHeight - margin * 2}px`; // taller than the window: scroll inside
  const w = menu.offsetWidth, h = menu.offsetHeight;
  const left = x + w > innerWidth - margin ? Math.max(margin, x - w) : x;
  const top = y + h > innerHeight - margin ? Math.max(margin, innerHeight - h - margin) : y;
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;
  menu.style.transformOrigin = `${left < x ? "right" : "left"} ${top < y ? "bottom" : "top"}`;

  const prevFocus = document.activeElement as HTMLElement | null;
  const focusables = () => [...menu.querySelectorAll<HTMLButtonElement>("button:not([disabled])")];
  focusables()[0]?.focus({ preventScroll: true });

  const onKey = (e: KeyboardEvent) => {
    const list = focusables();
    const i = list.indexOf(document.activeElement as HTMLButtonElement);
    const step = (d: number) => { e.preventDefault(); list[(i + d + list.length) % list.length]?.focus(); };
    e.stopPropagation();
    if (e.key === "Escape" || e.key === "Tab") { e.preventDefault(); done(true); }
    else if (e.key === "ArrowDown") step(1);
    else if (e.key === "ArrowUp") step(-1);
    else if (e.key === "ArrowRight" && (document.activeElement as Element)?.closest(".mrow")) step(1);
    else if (e.key === "ArrowLeft" && (document.activeElement as Element)?.closest(".mrow")) step(-1);
    else if (e.key === "Home") { e.preventDefault(); list[0]?.focus(); }
    else if (e.key === "End") { e.preventDefault(); list.at(-1)?.focus(); }
  };
  const onDown = (e: Event) => { if (!menu.contains(e.target as Node)) done(false); };
  const onAway = () => done(false);
  // Scrolling elsewhere closes the menu, but scrolling a tall menu itself must not.
  const onScroll = (e: Event) => { if (!menu.contains(e.target as Node)) done(false); };
  menu.addEventListener("click", (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("button[data-id]");
    if (!b || b.disabled) return;
    done(true);
    onPick(b.dataset.id!);
  });
  menu.addEventListener("contextmenu", (e) => e.preventDefault());

  function done(restoreFocus: boolean) {
    document.removeEventListener("keydown", onKey, true);
    document.removeEventListener("mousedown", onDown, true);
    window.removeEventListener("blur", onAway);
    window.removeEventListener("resize", onAway);
    document.removeEventListener("scroll", onScroll, true);
    menu.remove();
    close = null;
    if (restoreFocus) prevFocus?.focus({ preventScroll: true });
  }
  document.addEventListener("keydown", onKey, true);
  document.addEventListener("mousedown", onDown, true);
  window.addEventListener("blur", onAway);
  window.addEventListener("resize", onAway);
  document.addEventListener("scroll", onScroll, true);
  close = () => done(false);
  return menu;
}
