// App shell: title bar, sidebar, files card, info column. Static content until Phase 2.
import type { Os } from "../platform";
import { binIcon, esc, fileIcon, folderIcon, KINDS, UI } from "./icons";
import { SAMPLE_FILES, SAMPLE_PATH, SAMPLE_PINS, SAMPLE_PLACES } from "./sample";
import { bindWinctl, winctlHtml } from "./winctl";

export type View = "grid" | "list" | "compact";

export interface ShellOptions {
  os: Os;
  tauri: boolean;
  toast: (msg: string) => void;
}

export interface ShellState {
  view: View;
  size: number;
}

const VIEWS: { v: View; label: string }[] = [
  { v: "grid", label: "Grid view" },
  { v: "list", label: "List view" },
  { v: "compact", label: "Compact view" },
];

function titlebarHtml(os: Os): string {
  return `<header class="titlebar" data-tauri-drag-region>
    ${os === "mac" ? `<span class="lights" aria-hidden="true" data-tauri-drag-region><i></i><i></i><i></i></span>` : ""}
    <div class="brand" data-tauri-drag-region><span class="logo" aria-hidden="true">M</span><span class="brand-name" data-tauri-drag-region>MoopsFiles</span></div>
    <label class="search">${UI.search}<input id="q" type="search" placeholder="Search this folder" autocomplete="off" aria-label="Search this folder"></label>
    <button class="btn search-btn" id="search-btn" aria-label="Search">${UI.search}</button>
    <div class="seg" role="group" aria-label="View">${VIEWS.map(
      ({ v, label }) => `<button data-view="${v}" title="${label}" aria-label="${label}">${UI[v]}</button>`,
    ).join("")}</div>
    <label class="sizer"><span>Size</span><input id="sz" type="range" min="40" max="160" step="4" aria-label="Icon size"><output id="szv"></output></label>
    <span data-tauri-drag-region style="flex:0 0 4px"></span>
    <button class="btn info-btn" id="info-btn" aria-expanded="false" aria-controls="info" title="Info panel" aria-label="Info panel">${UI.info}</button>
    <button class="btn" id="theme-btn" title="Theme">${UI.palette}Theme</button>
    ${os === "mac" ? "" : winctlHtml()}
  </header>`;
}

function sidebarHtml(): string {
  const place = (p: (typeof SAMPLE_PLACES)[number], i: number) =>
    `<button class="${i === 1 ? "on" : ""}" title="${esc(p.label)}">${p.trash ? binIcon : folderIcon(p.fill)}<span>${esc(p.label)}</span><em>${p.count}</em></button>`;
  return `<nav class="card side" aria-label="Places">
    <h2>Places</h2>
    <div class="nav">${SAMPLE_PLACES.map(place).join("")}</div>
    <div class="sub">Pinned</div>
    <div class="nav">${SAMPLE_PINS.map((n) => `<button title="${esc(n)}">${folderIcon("var(--acc)")}<span>${esc(n)}</span></button>`).join("")}</div>
  </nav>`;
}

function filesHtml(): string {
  return `<main class="card files-card">
    <div class="bar">
      <button class="btn" disabled aria-label="Back">${UI.back}</button>
      <button class="btn" disabled aria-label="Forward">${UI.fwd}</button>
      <button class="btn" aria-label="Up one folder">${UI.up}</button>
      <nav class="crumbs" aria-label="Path">${SAMPLE_PATH.map((p) => `<button class="crumb">${esc(p)}</button>`).join("<span aria-hidden=\"true\">/</span>")}</nav>
      <button class="btn" style="--b:var(--p4)">+ Folder</button>
    </div>
    <div class="fwrap"><div class="files" id="files" tabindex="0" aria-label="Files"></div></div>
    <footer class="stat"><span>${SAMPLE_FILES.length} items · 1 selected</span><span>Sample files · real folders arrive in Phase 2</span></footer>
  </main>`;
}

function infoHtml(): string {
  const sel = SAMPLE_FILES.find((f) => f.name === "screenshot-0412.png")!;
  return `<aside class="info" id="info" aria-label="Details">
    <section class="card">
      <h2>Selection</h2>
      <div class="prev"><span class="ic">${fileIcon(sel.kind)}</span></div>
      <div class="ttl">${esc(sel.name)}</div>
      <dl>
        <div><dt>Kind</dt><dd>${KINDS[sel.kind].label}</dd></div>
        <div><dt>Size</dt><dd>${esc(sel.size)}</dd></div>
        <div><dt>Modified</dt><dd>${esc(sel.modified)}</dd></div>
      </dl>
    </section>
    <section class="card">
      <h2>Storage <span class="pill">Main drive</span></h2>
      <div class="big">312 GB<small>of 512 GB used · 200 GB free</small></div>
      <div class="meter"><i style="width:19%;background:var(--p1)"></i><i style="width:17%;background:var(--p5)"></i><i style="width:14%;background:var(--p4)"></i><i style="width:7%;background:var(--p3)"></i><i style="width:4%;background:var(--acc)"></i></div>
      <p class="note">Sample figures</p>
    </section>
  </aside>`;
}

function filesItemsHtml(view: View): string {
  const head = view === "list" ? `<div class="lh"><span>Name</span><span class="k">Kind</span><span class="sz">Size</span><span class="dt">Modified</span></div>` : "";
  return head + SAMPLE_FILES.map(
    (f, i) => `<div class="it${f.name === "screenshot-0412.png" ? " sel" : ""}" style="--i:${i}" data-n="${esc(f.name)}">
      <span class="hd"><span class="ic">${fileIcon(f.kind)}</span><span class="nm">${esc(f.name)}</span></span>
      <span class="k">${KINDS[f.kind].label}</span><span class="sz">${esc(f.size)}</span><span class="dt">${esc(f.modified)}</span>
    </div>`,
  ).join("");
}

export function mountShell(root: HTMLElement, opts: ShellOptions, state: ShellState): void {
  root.className = `app${opts.tauri ? " tauri" : ""}`;
  root.dataset.os = opts.os;
  root.innerHTML = titlebarHtml(opts.os) + sidebarHtml() + filesHtml() + infoHtml();

  const $ = <T extends Element>(s: string) => root.querySelector<T>(s)!;
  const files = $<HTMLElement>("#files");
  const sz = $<HTMLInputElement>("#sz");
  const szv = $<HTMLOutputElement>("#szv");

  const setView = (v: View, animate = true) => {
    state.view = v;
    files.className = `files ${v}${animate ? " enter" : ""}`;
    files.innerHTML = filesItemsHtml(v);
    root.querySelectorAll<HTMLElement>("[data-view]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.view === v)));
    if (animate) setTimeout(() => files.classList.remove("enter"), 900);
  };
  const setSize = (n: number) => {
    state.size = Math.max(40, Math.min(160, n));
    document.documentElement.style.setProperty("--sz", `${state.size}px`);
    sz.value = String(state.size);
    szv.textContent = `${state.size}px`;
  };

  root.addEventListener("click", (e) => {
    const t = e.target as Element;
    const view = t.closest<HTMLElement>("[data-view]");
    if (view) setView(view.dataset.view as View);
    if (t.closest("#info-btn")) toggleInfo();
    if (t.closest("#search-btn")) {
      root.classList.toggle("searching");
      if (root.classList.contains("searching")) $<HTMLInputElement>("#q").focus();
    }
    if (t.closest("#theme-btn")) opts.toast("Theme panel arrives in Phase 5");
  });
  sz.addEventListener("input", () => setSize(Number(sz.value)));

  const infoBtn = $<HTMLElement>("#info-btn");
  const toggleInfo = (force?: boolean) => {
    const open = root.classList.toggle("info-open", force);
    infoBtn.setAttribute("aria-expanded", String(open));
  };
  document.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "i") {
      e.preventDefault();
      toggleInfo();
    } else if (e.key === "Escape") {
      toggleInfo(false);
      root.classList.remove("searching");
    }
  });

  if (opts.os !== "mac") bindWinctl(root);
  setSize(state.size);
  setView(state.view);
}
