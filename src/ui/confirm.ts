// Themed confirm dialog. Resolves true on confirm, false on cancel / Escape / backdrop.

export interface ConfirmOptions {
  title: string;
  body: string;
  confirm: string;
  danger?: boolean;
}

export function confirmDialog(opts: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    const back = document.createElement("div");
    back.className = "modal-back";
    const box = document.createElement("div");
    box.className = "card modal";
    box.setAttribute("role", "alertdialog");
    box.setAttribute("aria-modal", "true");
    box.setAttribute("aria-labelledby", "modal-title");
    box.setAttribute("aria-describedby", "modal-body");
    const h = document.createElement("h3");
    h.id = "modal-title";
    h.textContent = opts.title;
    const p = document.createElement("p");
    p.id = "modal-body";
    p.textContent = opts.body;
    const row = document.createElement("div");
    row.className = "modal-acts";
    const no = document.createElement("button");
    no.className = "btn";
    no.textContent = "Cancel";
    const yes = document.createElement("button");
    yes.className = `btn${opts.danger ? " danger" : ""}`;
    yes.textContent = opts.confirm;
    row.append(no, yes);
    box.append(h, p, row);
    back.append(box);

    const prevFocus = document.activeElement as HTMLElement | null;
    const done = (v: boolean) => {
      document.removeEventListener("keydown", onKey, true);
      back.remove();
      prevFocus?.focus({ preventScroll: true });
      resolve(v);
    };
    const onKey = (e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === "Escape") { e.preventDefault(); done(false); }
      if (e.key === "Tab") { e.preventDefault(); (document.activeElement === no ? yes : no).focus(); }
    };
    no.addEventListener("click", () => done(false));
    yes.addEventListener("click", () => done(true));
    back.addEventListener("mousedown", (e) => { if (e.target === back) done(false); });
    document.addEventListener("keydown", onKey, true);
    document.body.append(back);
    // Destructive actions default to Cancel, so Enter never deletes by accident.
    (opts.danger ? no : yes).focus();
  });
}
