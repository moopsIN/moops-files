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
    ${os === "mac" ? `<span class="lights" aria-hidden="true" data-tauri-drag-region><i></i><i></i><i></i></span>` : ""}
    <div class="brand" data-tauri-drag-region><span class="logo" aria-hidden="true">M</span><span class="brand-name" data-tauri-drag-region>MoopsFiles</span></div>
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

const frameHtml = (os: Os) =>
  titlebarHtml(os) +
  `<nav class="card side" id="side" aria-label="Places">
    <h2>Places</h2><div class="nav" id="places"></div><div class="nav" id="trash"></div>
    <div class="sub" id="pins-h" hidden>Pinned</div><div class="nav" id="pins"></div>
    <div class="sub">Drives</div><div class="nav" id="drives"></div>
  </nav>
  <main class="card files-card">
    <div class="bar">
      <button class="btn" id="bk" aria-label="Back" title="Back">${UI.back}</button>
      <button class="btn" id="fw" aria-label="Forward" title="Forward">${UI.fwd}</button>
      <button class="btn" id="up" aria-label="Up one folder" title="Up one folder">${UI.up}</button>
      <nav class="crumbs" id="crumbs" aria-label="Path" title="Click empty space to type a path"></nav>
      <input class="pathin" id="pathin" aria-label="Go to folder" spellcheck="false" autocomplete="off" hidden>
      <select id="sort" aria-label="Sort by"><option value="name">Name</option><option value="date">Modified</option><option value="size">Size</option><option value="kind">Kind</option></select>
      <button class="btn" id="hid" aria-pressed="false" title="Show hidden files" aria-label="Show hidden files">${UI.eye}</button>
      <button class="btn" id="newdir" style="--b:var(--p4)" title="New folder" aria-label="New folder">+ Folder</button>
    </div>
    <div class="fwrap"><div class="files grid" id="files" tabindex="0" aria-label="Files"></div></div>
    <footer class="stat"><span id="st"></span><span id="st2"></span></footer>
  </main>
  <aside class="info" id="info" aria-label="Details">
    <section class="card" id="selc"></section>
    <section class="card" id="storec"></section>
    <section class="card actc" id="actc" aria-label="Clipboard and recent actions"></section>
    <section class="card moops" id="moops" aria-label="Moops"></section>
  </aside>`;

export interface Frame {
  root: HTMLElement;
  $: <T extends HTMLElement = HTMLElement>(sel: string) => T;
  toggleInfo: (force?: boolean) => void;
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
  $("#search-btn").addEventListener("click", () => {
    if (root.classList.toggle("searching")) $<HTMLInputElement>("#q").focus();
  });
  if (os !== "mac") bindWinctl(root);
  return { root, $, toggleInfo };
}
