// App frame: title bar, sidebar, files card and info column containers, plus the
// window-level behaviour (info popover, collapsed search, window buttons).
// Content is filled in by app.ts.
import type { Os } from "../platform";
import { UI } from "./icons";
import { bindWinctl, winctlHtml } from "./winctl";

export type View = "grid" | "list" | "compact";

export const VIEWS: { v: View; label: string }[] = [
  { v: "grid", label: "Grid view" },
  { v: "list", label: "List view" },
  { v: "compact", label: "Compact view" },
];

function titlebarHtml(os: Os): string {
  return `<header class="titlebar" data-tauri-drag-region>
    <div class="tb-lead" data-tauri-drag-region>
      ${os === "mac" ? `<span class="lights" aria-hidden="true" data-tauri-drag-region><i></i><i></i><i></i></span>` : ""}
      <span class="wordmark" data-tauri-drag-region>moops</span>
      <button class="btn side-btn" id="side-btn" aria-expanded="true" aria-controls="side" title="Hide sidebar" aria-label="Sidebar">${UI.sidebar}</button>
    </div>
    <label class="search">${UI.search}<input id="q" type="search" placeholder="Search this folder" autocomplete="off" spellcheck="false" aria-label="Search this folder"></label>
    <button class="btn search-btn" id="search-btn" aria-label="Search">${UI.search}</button>
    <div class="seg" role="group" aria-label="View">${VIEWS.map(
      ({ v, label }) => `<button data-view="${v}" title="${label}" aria-label="${label}">${UI[v]}</button>`,
    ).join("")}</div>
    <label class="sizer"><span>Size</span><input id="sz" type="range" min="40" max="160" step="4" aria-label="Icon size"><output id="szv"></output></label>
    <span data-tauri-drag-region style="flex:0 0 4px"></span>
    <button class="btn info-btn" id="info-btn" aria-expanded="false" aria-controls="info" title="Info panel" aria-label="Info panel">${UI.info}</button>
    <button class="btn" id="theme-btn" title="Theme and settings" aria-haspopup="dialog" aria-expanded="false">${UI.palette}Theme</button>
    ${os === "mac" ? "" : winctlHtml()}
  </header>`;
}

/** Sidebar groups, in order. Each header opens and closes its group. */
export const SIDE_GROUPS = ["places", "pins", "drives"] as const;
export type SideGroup = (typeof SIDE_GROUPS)[number];

const group = (id: SideGroup, label: string, body: string) =>
  `<section class="grp" id="grp-${id}" data-grp="${id}">
    <button type="button" class="grph" aria-expanded="true" aria-controls="grpb-${id}"><span>${label}</span>${UI.chev}</button>
    <div class="grpb" id="grpb-${id}" role="group" aria-label="${label}"><div class="grpi">${body}</div></div>
  </section>`;

const frameHtml = (os: Os) =>
  titlebarHtml(os) +
  `<nav class="card side" id="side" aria-label="Sidebar">
    ${group("places", "Places", `<div class="nav" id="places"></div><div class="nav" id="trash"></div>`)}
    ${group("pins", "Pinned", `<div class="nav" id="pins"></div>`)}
    ${group("drives", "Drives", `<div class="nav" id="drives"></div>`)}
  </nav>
  <div class="filesw">
    <div class="ftabs" id="ftabs"></div>
  <main class="card files-card" id="filescard" role="tabpanel">
    <div class="bar">
      <button class="btn" id="bk" aria-label="Back" title="Back">${UI.back}</button>
      <button class="btn" id="fw" aria-label="Forward" title="Forward">${UI.fwd}</button>
      <button class="btn" id="up" aria-label="Up one folder" title="Up one folder">${UI.up}</button>
      <nav class="crumbs" id="crumbs" aria-label="Path" title="Click empty space to type a path"></nav>
      <input class="pathin" id="pathin" aria-label="Go to folder" spellcheck="false" autocomplete="off" hidden>
      <select id="sort" aria-label="Sort by"><option value="name">Name</option><option value="date">Modified</option><option value="size">Size</option><option value="kind">Kind</option></select>
      <button class="btn" id="sortdir" aria-label="Sort order" title="Sort order"></button>
      <button class="btn" id="hid" aria-pressed="false" title="Show hidden files" aria-label="Show hidden files">${UI.eye}</button>
      <button class="btn" id="newdir" style="--b:var(--p4)" title="New folder" aria-label="New folder">+<span class="btn-lbl"> Folder</span></button>
    </div>
    <div class="fwrap"><div class="files grid" id="files" tabindex="0" aria-label="Files"></div></div>
    <footer class="stat"><span id="st"></span><span id="st2"></span></footer>
  </main>
  </div>
  <nav class="card setnav" id="setnav" aria-label="Settings" hidden></nav>
  <main class="card setpage" id="setpage" hidden></main>
  <aside class="info" id="info" aria-label="Details">
    <section class="card" id="selc"></section>
    <section class="card" id="storec"></section>
    <section class="card notes" id="notesc" aria-labelledby="notes-h">
      <h2 id="notes-h">Folder notes</h2>
      <textarea id="notes" class="paper" maxlength="300" spellcheck="true" rows="4" placeholder="Jot something about this folder…" aria-label="Notes" disabled></textarea>
      <div class="nfoot"><span><span class="nwhere"></span><span class="nstat" role="status"></span></span><span class="ncount">0 / 300</span></div>
    </section>
    <section class="card moops" id="moops" aria-label="Moops"></section>
  </aside>`;

export interface Frame {
  root: HTMLElement;
  $: <T extends HTMLElement = HTMLElement>(sel: string) => T;
  toggleInfo: (force?: boolean) => void;
  /** Collapse the sidebar to an icon rail (true) or open it (false); no argument flips it. Returns the new state. */
  toggleSide: (collapse?: boolean) => boolean;
  /** Open or close one sidebar group. */
  setGroup: (id: SideGroup, open: boolean) => void;
}

export function mountFrame(root: HTMLElement, os: Os, tauri: boolean): Frame {
  root.className = `app${tauri ? " tauri" : ""}`;
  root.dataset.os = os;
  root.innerHTML = frameHtml(os);
  const $ = <T extends HTMLElement = HTMLElement>(s: string) => root.querySelector<T>(s)!;

  const infoBtn = $("#info-btn");
  const toggleInfo = (force?: boolean) => {
    const open = root.classList.toggle("info-open", force);
    infoBtn.setAttribute("aria-expanded", String(open));
  };
  infoBtn.addEventListener("click", () => toggleInfo());
  const sideBtn = $("#side-btn");
  const toggleSide = (collapse?: boolean) => {
    const min = root.classList.toggle("side-min", collapse);
    sideBtn.setAttribute("aria-expanded", String(!min));
    sideBtn.title = min ? "Show sidebar" : "Hide sidebar";
    return min;
  };
  const setGroup = (id: SideGroup, open: boolean) => {
    const g = $(`#grp-${id}`);
    g.classList.toggle("closed", !open);
    g.querySelector(".grph")!.setAttribute("aria-expanded", String(open));
  };
  $("#search-btn").addEventListener("click", () => {
    if (root.classList.toggle("searching")) $<HTMLInputElement>("#q").focus();
  });
  if (os !== "mac") bindWinctl(root);
  return { root, $, toggleInfo, toggleSide, setGroup };
}
