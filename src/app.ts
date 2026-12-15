// App controller: state, rendering and input for browsing folders.
import { api, asAppError, friendlyError, type AppError, type Drive, type Entry, type Places, type Settings, type TransferMode } from "./api";

/** The Trash, shown as a virtual location on Windows/Linux. */
const TRASH = "trash:";
/** The Computer view (user request 2026-12-15): every mounted drive at once. */
const COMPUTER = "computer:";
import {
  clickSelect, crumbs, displayName, emptySelection, orderByIds, filterEntries, formatDate, formatSize, moveSelection,
  parentPath, pruneSelection, selectAll, sortEntries, type Selection, type SortKey,
} from "./logic";
import type { Os } from "./platform";
import { labelFor } from "./keys";
import { forgetPaths, getFolderView, movePaths, setFolderView, setTag, TAG_COLORS, togglePin, type Tags } from "./prefs";
import type { SettingsStore } from "./settings";
import { closeThemePanel, openThemePanel } from "./ui/themepanel";
import { applyTheme } from "./theme";
import { mountSettingsPage } from "./ui/settingspage";
import { BADGES, binIcon, computerIcon, driveIcon, ejectGlyph, esc, type Emblem, fileIcon, folderIcon, KINDS, UI } from "./ui/icons";
import { confirmDialog } from "./ui/confirm";
import { moops } from "./ui/mascot";
import { closeMenu, isMenuOpen, openMenu, type MenuEntry } from "./ui/contextmenu";
import { arrangeMenu } from "./menuconfig";
import { showProgress, type ProgressCard } from "./ui/progress";
import { createVirtualWindow, type VirtualWindow } from "./ui/virtual";
import { SIDE_GROUPS, type Frame, type SideGroup, type View } from "./ui/shell";
import type { ToastOptions } from "./ui/toast";

const PLACE_EMBLEMS: Record<string, Emblem> = {
  home: "home", desktop: "desktop", documents: "documents", downloads: "downloads", pictures: "pictures", music: "music",
};
const PLACE_FILLS: Record<string, string> = {
  home: "var(--p1)", desktop: "var(--p2)", documents: "var(--p3)", downloads: "var(--p4)", pictures: "var(--p5)", music: "var(--p1)",
};
const VIRTUAL_AT = 1000; // folders bigger than this render only the rows on screen

interface State {
  os: Os;
  places: Places | null;
  path: string;
  entries: Entry[];
  visible: Entry[];
  error: AppError | null;
  sel: Selection;
  view: View;
  size: number;
  sort: SortKey;
  dir: 1 | -1;
  hidden: boolean;
  q: string;
  back: string[];
  fwd: string[];
}

export type Toast = (message: string, opts?: ToastOptions) => void;

export function startApp(frame: Frame, os: Os, toast: Toast, store: SettingsStore): void {
  const { $, root } = frame;
  const files = $("#files");
  const S: State = {
    os, places: null, path: "", entries: [], visible: [], error: null, sel: emptySelection(),
    view: "grid", size: 88, sort: "name", dir: 1, hidden: false, q: "", back: [], fwd: [],
  };
  const byPath = new Map<string, Entry>();
  let renderToken = 0;
  let infoToken = 0;
  let storagePath = "";
  let navToken = 0;
  type ClipMode = "copy" | "cut";
  let clip: { mode: ClipMode; paths: string[] } | null = null;
  const fresh = new Set<string>(); // paths to animate in on the next render
  let renaming = false;
  let virt: VirtualWindow | null = null;
  let trashMode: "native" | "integrated" = "integrated";
  void api.trashMode().then((m) => { trashMode = m; }, () => {});
  const trashOrigin = new Map<string, string>(); // trash item id -> original path
  let openWithMode: "list" | "picker" = "list";
  void api.openWithMode().then((m) => { openWithMode = m; }, () => {});
  let menuAt = { x: 0, y: 0 }; // where the last right-click menu opened, for follow-up menus
  const inTrash = () => S.path === TRASH;
  const inComputer = () => S.path === COMPUTER;
  /** Views that aren't a real folder: nothing can be created, pasted, renamed or deleted there. */
  const special = () => inTrash() || inComputer();
  /** "This PC" on Windows, "Computer" on macOS and Linux (their own names). */
  const computerName = os === "windows" ? "This PC" : "Computer";
  const drivesByPath = new Map<string, Drive>(); // Computer view: drive cards by mount path
  const driveKind = (d: Drive): "usb" | "network" | "main" => (d.removable ? "usb" : d.network ? "network" : "main");
  const isDriveRoot = (p: string) => !!S.places?.drives.some((d) => d.path === p);
  /** Sizes and dates in the units and style chosen in Settings. */
  const fmtSize = (b: number) => formatSize(b, store.get().sizeUnits);
  const fmtDate = (ms: number) => formatDate(ms, store.get().dateFormat);

  /** List a folder, or the Trash (as Entries keyed by trash id). */
  async function listPath(path: string): Promise<Entry[]> {
    if (path === COMPUTER) return listComputer();
    if (path !== TRASH) return api.listDir(path);
    const items = await api.trashList();
    trashOrigin.clear();
    return items.map((t) => {
      trashOrigin.set(t.id, t.original);
      return { name: t.name, path: t.id, kind: t.kind, size: t.size, modified: t.deleted, hidden: false, isSymlink: false, readonly: false };
    });
  }
  /** Your folders, then drives (fixed first, removable after), as entries the file view can show and select. */
  async function listComputer(): Promise<Entry[]> {
    const p = await api.places();
    S.places = p;
    drivesByPath.clear();
    const asEntry = (name: string, path: string): Entry => ({ name, path, kind: "dir", size: 0, modified: 0, hidden: false, isSymlink: false, readonly: false });
    const drives = [...p.drives].sort((a, b) => Number(a.removable) - Number(b.removable));
    drives.forEach((d) => drivesByPath.set(d.path, d));
    return [...p.places.map((pl) => asEntry(pl.label, pl.path)), ...drives.map((d) => asEntry(d.name, d.path))];
  }
  /** Up from a drive's top folder (C:\, /, /Volumes/USB) goes to the Computer view. */
  const parentOf = (p: string) => (p === TRASH || p === COMPUTER ? null : isDriveRoot(p) ? COMPUTER : parentPath(p, S.os) ?? COMPUTER);
  let tags: Tags = store.get().tags;
  let pins: string[] = store.get().pins;
  /** Update tags/pins in memory and in the settings file. */
  const setTP = (d: { tags: Tags; pins: string[] }) => { tags = d.tags; pins = d.pins; store.update(d); };

  // ---------- tabs (Phase 9): each tab keeps its folder and its back/forward history ----------
  interface Tab { id: number; path: string; back: string[]; fwd: string[] }
  let tabs: Tab[] = [];
  let activeTab = 0;
  let tabSeq = 0;
  const tabStrip = $("#ftabs");
  const tabLabel = (p: string) =>
    p === TRASH ? "Trash" : p === COMPUTER ? computerName : crumbs(p, S.places?.home ?? "", S.os).at(-1)?.label ?? p;
  const tabIcon = (p: string) => (p === TRASH ? binIcon : p === COMPUTER ? computerIcon : folderIcon("var(--fold)"));
  const TAB_X = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17"/></svg>';
  const TAB_PLUS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
  let freshTab = -1; // id of a tab to animate in

  function renderTabs() {
    // The tab list holds only tabs; × is a mouse shortcut (keyboard: ⌘W / Ctrl+W or Delete), "+" sits outside.
    tabStrip.innerHTML = `<div class="ftlist" role="tablist" aria-label="Tabs">${tabs.map((t, i) => {
      const on = i === activeTab;
      const name = tabLabel(t.path);
      return `<div class="ftab${on ? " on" : ""}${t.id === freshTab ? " enter" : ""}" data-tab="${t.id}" title="${esc(t.path === TRASH || t.path === COMPUTER ? name : t.path)}" style="--tabc:var(--p${(i % 5) + 1})">`
        + `<div class="ftt" role="tab" id="tab-${t.id}" aria-selected="${on}" aria-controls="filescard" tabindex="${on ? 0 : -1}"><span class="fti">${tabIcon(t.path)}</span><span class="ftl">${esc(name)}</span></div>`
        + (tabs.length > 1 ? `<button type="button" class="ftx" data-close-tab="${t.id}" tabindex="-1" aria-hidden="true" title="Close tab">${TAB_X}</button>` : "")
        + `</div>`;
    }).join("")}</div><button type="button" class="ftab-new" data-new-tab aria-label="New tab" title="New tab">${TAB_PLUS}</button>`;
    freshTab = -1;
    $("#filescard").setAttribute("aria-labelledby", `tab-${tabs[activeTab]?.id}`);
  }
  /** Remember the open tabs for next time (Settings → General → Reopen tabs); the main window only. */
  let secondWindow = false;
  const saveTabs = () => { if (!secondWindow) store.update({ openTabs: tabs.map((t) => t.path), activeTab }); };
  /** Put the visible state back into the active tab before leaving it. */
  function stashTab() {
    const t = tabs[activeTab];
    if (t) { t.path = S.path; t.back = S.back; t.fwd = S.fwd; }
  }
  async function showTab(i: number) {
    const t = tabs[i];
    activeTab = i;
    S.back = t.back;
    S.fwd = t.fwd;
    renderTabs();
    if (!(await navigate(t.path, "none"))) {
      toast(`“${tabLabel(t.path)}” is gone, so this tab opened Home`);
      await navigate(S.places?.home ?? "/", "none");
    }
    saveTabs();
  }
  function switchTab(i: number) {
    if (i === activeTab || !tabs[i]) return;
    stashTab();
    void showTab(i);
  }
  function newTab(path = S.path) {
    stashTab();
    const t: Tab = { id: ++tabSeq, path, back: [], fwd: [] };
    tabs.splice(activeTab + 1, 0, t);
    freshTab = t.id;
    void showTab(activeTab + 1);
    moops("open");
  }
  function closeTab(i = activeTab) {
    if (tabs.length < 2 || !tabs[i]) return;
    stashTab();
    tabs.splice(i, 1);
    if (i === activeTab) void showTab(Math.min(i, tabs.length - 1));
    else { if (i < activeTab) activeTab--; renderTabs(); saveTabs(); }
  }
  const cycleTab = (by: number) => switchTab((activeTab + by + tabs.length) % tabs.length);

  tabStrip.addEventListener("click", (e) => {
    const t = e.target as Element;
    const x = t.closest<HTMLElement>("[data-close-tab]");
    if (x) return closeTab(tabs.findIndex((tb) => tb.id === Number(x.dataset.closeTab)));
    if (t.closest("[data-new-tab]")) return newTab();
    const tab = t.closest<HTMLElement>("[data-tab]");
    if (tab && !tabDragged) switchTab(tabs.findIndex((tb) => tb.id === Number(tab.dataset.tab)));
  });
  tabStrip.addEventListener("auxclick", (e) => { // middle-click closes a tab
    const tab = (e.target as Element).closest<HTMLElement>("[data-tab]");
    if (e.button === 1 && tab) { e.preventDefault(); closeTab(tabs.findIndex((tb) => tb.id === Number(tab.dataset.tab))); }
  });
  tabStrip.addEventListener("keydown", (e) => {
    if (!(e.target as Element).closest("[role=tab]")) return;
    const refocus = () => requestAnimationFrame(() => tabStrip.querySelector<HTMLElement>(".ftab.on [role=tab]")?.focus());
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      cycleTab(e.key === "ArrowRight" ? 1 : -1);
      refocus();
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      e.stopPropagation();
      closeTab();
      refocus();
    }
  });
  // Drag a tab along the row to reorder (pointer-based, inside the strip).
  let tabDragged = false;
  tabStrip.addEventListener("pointerdown", (e) => {
    const el = (e.target as Element).closest<HTMLElement>(".ftab");
    if (!el || e.button !== 0 || (e.target as Element).closest(".ftx")) return;
    const startX = e.clientX;
    tabDragged = false;
    const move = (ev: PointerEvent) => {
      if (!tabDragged && Math.abs(ev.clientX - startX) < 6) return;
      if (!tabDragged) { tabDragged = true; el.classList.add("dragging"); el.setPointerCapture(e.pointerId); }
      const list = el.parentElement!;
      const others = [...list.querySelectorAll<HTMLElement>(".ftab")].filter((x) => x !== el);
      const before = others.find((x) => { const r = x.getBoundingClientRect(); return ev.clientX < r.left + r.width / 2; });
      list.insertBefore(el, before ?? null);
    };
    const up = () => {
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
      el.classList.remove("dragging");
      if (!tabDragged) return;
      const activeId = tabs[activeTab].id;
      const order = [...tabStrip.querySelectorAll<HTMLElement>(".ftab")].map((x) => Number(x.dataset.tab));
      tabs = order.map((id) => tabs.find((t) => t.id === id)!);
      activeTab = tabs.findIndex((t) => t.id === activeId);
      renderTabs();
      saveTabs();
      setTimeout(() => { tabDragged = false; }, 0);
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
  });

  // ---------- navigation ----------
  /** Open a folder. Returns false if it doesn't exist (nothing changes). */
  async function navigate(path: string, how: "push" | "back" | "fwd" | "none" = "push"): Promise<boolean> {
    const token = ++navToken;
    let entries: Entry[] = [];
    let error: AppError | null = null;
    // Slow folders (network, USB, huge): show that something is happening after a beat.
    const slow = setTimeout(() => showLoading(path), 250);
    try {
      entries = await listPath(path);
    } catch (e) {
      error = asAppError(e);
      if (error.kind === "notFound" || error.kind === "notADirectory" || error.kind === "invalidPath") {
        clearTimeout(slow);
        if (token === navToken) hideLoading();
        if (how !== "none") toast(friendlyError(error));
        return false;
      }
    }
    clearTimeout(slow);
    if (token === navToken) hideLoading();
    if (token !== navToken) return true; // a newer navigation won
    if (S.path && S.path !== path) {
      if (how === "push") { S.back.push(S.path); S.fwd = []; }
      else if (how === "back") S.fwd.push(S.path);
      else if (how === "fwd") S.back.push(S.path);
    }
    S.path = path;
    if (tabs[activeTab]) { tabs[activeTab].path = path; renderTabs(); saveTabs(); }
    S.entries = entries;
    S.error = error;
    S.sel = emptySelection();
    S.q = "";
    $<HTMLInputElement>("#q").value = "";
    root.classList.remove("searching");
    const st = store.get();
    const fv = getFolderView(path, { view: st.defaultView, size: st.defaultSize });
    S.view = fv.view;
    applySize(fv.size);
    refresh(true);
    files.focus({ preventScroll: true });
    updateStorage();
    loadNote();
    if (path !== TRASH && path !== COMPUTER) {
      if (store.get().watchFolders) void api.watch(path).catch(() => {}); // live updates are a bonus; browsing works without them
      store.update({ lastFolder: path });
    }
    if (how !== "none") moops("open");
    return true;
  }

  /** Re-list the current folder, keeping the selection, or selecting `select` if given. */
  async function reload(select?: string[]) {
    try {
      S.entries = await listPath(S.path);
      S.error = null;
    } catch (e) {
      const err = asAppError(e);
      if (err.kind === "notFound") return void goToNearestExisting(S.path);
      S.error = err;
      S.entries = [];
    }
    if (select?.length) {
      S.sel = { set: new Set(select), anchor: select[0] };
      select.forEach((p) => fresh.add(p));
    }
    refresh(false);
  }

  /** The open folder was moved or deleted elsewhere: climb to the closest folder that still exists. */
  async function goToNearestExisting(gone: string) {
    const name = crumbs(gone, S.places?.home ?? "", S.os).at(-1)?.label ?? gone;
    for (let p = parentPath(gone, S.os); p; p = parentPath(p, S.os)) {
      if (await navigate(p, "none")) {
        toast(`“${name}” was moved or deleted, so Files by Moops went up a level`);
        return;
      }
    }
    if (S.places) await navigate(S.places.home, "none");
  }

  function showLoading(path: string) {
    const name = crumbs(path, S.places?.home ?? "", S.os).at(-1)?.label ?? path;
    let el = root.querySelector<HTMLElement>(".loading");
    if (!el) {
      el = document.createElement("div");
      el.className = "loading";
      el.setAttribute("role", "status");
      files.parentElement!.append(el);
    }
    el.textContent = `Opening ${name}…`;
  }
  const hideLoading = () => root.querySelector(".loading")?.remove();

  const goBack = () => { const p = S.back.pop(); if (p) void navigate(p, "back"); };
  const goFwd = () => { const p = S.fwd.pop(); if (p) void navigate(p, "fwd"); };
  const goUp = () => { const p = parentOf(S.path); if (p) void navigate(p); };

  function open(e: Entry) {
    if (inTrash()) return void toast("Put it back to open it");
    if (inComputer() && drivesByPath.has(e.path)) return void navigate(e.path);
    if (e.kind === "dir") void navigate(e.path);
    else api.open(e.path).catch((err) => toast(asAppError(err).message));
  }

  // ---------- derived + render ----------
  function refresh(enter: boolean) {
    const shown = filterEntries(S.entries, { hidden: S.hidden, query: S.q });
    S.visible = inComputer() ? shown : sortEntries(shown, S.sort, S.dir, store.get().foldersFirst);
    byPath.clear();
    S.visible.forEach((e) => byPath.set(e.path, e));
    S.sel = pruneSelection(S.sel, S.visible.map((e) => e.path));
    renderSidebar();
    renderBar();
    renderFiles(enter);
    renderSelection();
  }

  function renderSidebar() {
    const p = S.places;
    if (!p) return;
    const st = store.get();
    $("#places").innerHTML = orderByIds(p.places, st.placeOrder).filter((pl) => !st.hiddenPlaces.includes(pl.id)).map((pl) =>
      `<button data-go="${esc(pl.path)}" class="${S.path === pl.path ? "on" : ""}" title="${esc(pl.path)}">${folderIcon(PLACE_FILLS[pl.id] ?? "var(--p2)", PLACE_EMBLEMS[pl.id])}<span>${esc(pl.label)}</span></button>`,
    ).join("");
    const pinHtml = pins.map((pp) =>
      `<button data-go="${esc(pp)}" data-pin="${esc(pp)}" class="${S.path === pp ? "on" : ""}" title="${esc(pp)}">${folderIcon("var(--acc)")}<span>${esc(baseName(pp))}</span></button>`,
    ).join("");
    $("#pins").innerHTML = pinHtml;
    $("#grp-pins").hidden = !pins.length;
    $("#trash").hidden = st.hiddenPlaces.includes("trash");
    $("#grp-drives").hidden = !st.showDrives;
    $("#trash").innerHTML = `<button data-trash class="${inTrash() ? "on" : ""}" title="Trash">${binIcon}<span>Trash</span></button>`;
    $("#drives").innerHTML = `<button data-go="${COMPUTER}" class="${inComputer() ? "on" : ""}" title="${computerName}">${computerIcon}<span>${computerName}</span></button>` + p.drives.map((d) =>
      `<button data-go="${esc(d.path)}" class="${S.path === d.path ? "on" : ""}" title="${esc(d.path)}">${driveIcon(d.removable ? "usb" : d.network ? "network" : "main")}<span>${esc(d.name)}</span><em>${esc(fmtSize(d.available))}</em></button>`,
    ).join("");
    $("#side .grp:not(.closed) .nav button.on")?.scrollIntoView({ block: "nearest" });
  }

  // ---------- sidebar: collapse to a rail, open/close groups (kept in settings) ----------
  function toggleSidebar() { store.update({ sidebarCollapsed: frame.toggleSide() }); }
  function toggleGroup(id: SideGroup) {
    const closed = new Set(store.get().closedGroups);
    const open = closed.has(id);
    if (open) closed.delete(id); else closed.add(id);
    frame.setGroup(id, open);
    store.update({ closedGroups: SIDE_GROUPS.filter((g) => closed.has(g)) });
  }
  {
    const st = store.get();
    frame.toggleSide(st.sidebarCollapsed);
    for (const g of SIDE_GROUPS) frame.setGroup(g, !st.closedGroups.includes(g));
  }
  $("#side-btn").addEventListener("click", toggleSidebar);
  $("#side").addEventListener("click", (e) => {
    const h = (e.target as Element).closest<HTMLElement>(".grph");
    if (h) toggleGroup(h.closest<HTMLElement>(".grp")!.dataset.grp as SideGroup);
  });

  function renderBar() {
    const home = S.places?.home ?? "";
    $("#crumbs").innerHTML = (inTrash() ? [{ label: "Trash", path: TRASH }] : inComputer() ? [{ label: computerName, path: COMPUTER }] : crumbs(S.path, home, S.os))
      .map((c) => `<button class="crumb" data-go="${esc(c.path)}">${esc(c.label)}</button>`)
      .join('<span aria-hidden="true">/</span>');
    $<HTMLButtonElement>("#bk").disabled = !S.back.length;
    $<HTMLButtonElement>("#fw").disabled = !S.fwd.length;
    $<HTMLButtonElement>("#up").disabled = !parentOf(S.path);
    $<HTMLButtonElement>("#newdir").disabled = special();
    $<HTMLSelectElement>("#sort").disabled = inComputer();
    // Direction button: what each order means for the chosen sort (user request 2026-12-15).
    const ORDER: Record<SortKey, [string, string]> = {
      name: ["A to Z", "Z to A"], date: ["Oldest first", "Newest first"], size: ["Smallest first", "Largest first"], kind: ["A to Z", "Z to A"],
    };
    const dirBtn = $<HTMLButtonElement>("#sortdir");
    const asc = S.dir > 0;
    const words = ORDER[S.sort][asc ? 0 : 1];
    dirBtn.innerHTML = asc ? UI.asc : UI.desc;
    dirBtn.setAttribute("aria-label", `Sort order: ${words}`);
    dirBtn.title = `${words} — click for ${ORDER[S.sort][asc ? 1 : 0]}`;
    dirBtn.dataset.dir = asc ? "asc" : "desc";
    dirBtn.disabled = inComputer();
    $<HTMLButtonElement>("#hid").disabled = inComputer();
    $<HTMLSelectElement>("#sort").value = S.sort;
    $("#hid").setAttribute("aria-pressed", String(S.hidden));
    root.querySelectorAll<HTMLElement>("[data-view]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.view === S.view)));
  }

  /** Icon size in px for the current view, to pick the simplified drawings when small. */
  const iconPx = () => (S.view === "grid" ? S.size : S.view === "list" ? S.size * 0.4 : S.size * 0.34);

  /** Special folders get a symbol on the lid. */
  function emblemFor(e: Entry): Emblem | undefined {
    if (e.kind !== "dir") return undefined;
    const place = S.places?.places.find((p) => p.path === e.path)?.id;
    if (place && place in PLACE_EMBLEMS) return PLACE_EMBLEMS[place];
    if (pins.includes(e.path)) return "pinned";
    if (e.readonly) return "locked";
    const n = e.name.toLowerCase();
    if (n === "movies" || n === "videos") return "videos";
    if (["projects", "developer", "code", "src", "repos", "git"].includes(n)) return "code";
    if (["icloud drive", "onedrive", "dropbox", "google drive"].includes(n) || e.path.includes("com~apple~CloudDocs")) return "cloud";
    return undefined;
  }

  const iconFor = (e: Entry) => (e.kind === "dir" ? folderIcon("var(--fold)", emblemFor(e)) : fileIcon(e.kind, iconPx() < 30));
  const badgesFor = (e: Entry) =>
    (e.isSymlink ? `<i class="badge" title="Shortcut">${BADGES.link}</i>` : "") +
    (e.readonly && e.kind !== "dir" ? `<i class="badge b2" title="Read-only">${BADGES.locked}</i>` : "");

  // ---------- drag and drop (Phase 9) ----------
  // Out: pressing on items and moving starts a real OS drag, so files can land anywhere —
  // Finder/Explorer, the desktop, other apps, another Files by Moops window, or this one.
  let pressed: { x: number; y: number; path: string } | null = null;
  files.addEventListener("pointerdown", (e) => {
    const it = (e.target as Element).closest<HTMLElement>(".it");
    // Not from the Trash or the Computer view (dragging a whole drive somewhere would copy all of it).
    pressed = e.button === 0 && it && !renaming && !special() && !(e.target as Element).closest("input, [data-eject]")
      ? { x: e.clientX, y: e.clientY, path: it.dataset.p! }
      : null;
  });
  files.addEventListener("pointerup", () => { pressed = null; });
  files.addEventListener("pointermove", (e) => {
    if (!pressed || !(e.buttons & 1) || Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) < 6) return;
    const { path } = pressed;
    pressed = null;
    if (!S.sel.set.has(path)) { S.sel = { set: new Set([path]), anchor: path }; syncSelection(); }
    void api.startDrag(selected()).catch(() => {});
  });

  // In: where would a drop land? A folder tile, a drive card, a sidebar place, a path crumb, a tab,
  // or the open folder itself.
  let dropEl: Element | null = null;
  function dropTargetAt(x: number, y: number): { path: string; el: Element } | null {
    if (settings.isOpen()) return null;
    const hit = document.elementFromPoint(x, y);
    if (!hit) return null;
    const tab = hit.closest<HTMLElement>("#ftabs .ftab");
    if (tab) {
      const t = tabs.find((tb) => tb.id === Number(tab.dataset.tab));
      return t && t.path !== TRASH && t.path !== COMPUTER ? { path: t.path, el: tab } : null;
    }
    const go = hit.closest<HTMLElement>("#side [data-go], #crumbs [data-go]");
    if (go) return go.dataset.go === COMPUTER ? null : { path: go.dataset.go!, el: go };
    const it = hit.closest<HTMLElement>("#files .it");
    const entry = it && byPath.get(it.dataset.p!);
    if (it && entry && entry.kind === "dir" && !inTrash()) return { path: entry.path, el: it };
    if (hit.closest(".files-card") && !special() && !S.error) return { path: S.path, el: files };
    return null;
  }
  function showDropTarget(el: Element | null) {
    if (dropEl === el) return;
    dropEl?.classList.remove("droptarget");
    dropEl = el;
    el?.classList.add("droptarget");
  }
  void api.onDragDrop((d) => {
    if (d.type === "leave") return showDropTarget(null);
    const target = dropTargetAt(d.x, d.y);
    if (d.type !== "drop") return showDropTarget(target?.el ?? null);
    showDropTarget(null);
    if (target && d.paths.length) void dropInto(d.paths, target.path);
  }).catch(() => {});

  const sameDrive = async (a: string, b: string) => {
    const [x, y] = await Promise.all([api.storage(a).catch(() => null), api.storage(b).catch(() => null)]);
    return !!x && !!y && x.path === y.path;
  };
  /** Drop rule (like Finder/Explorer): same drive moves, another drive copies.
   *  ⌥ (macOS) / Ctrl (Windows, Linux) forces a copy; ⌘ (macOS) / Shift (Windows, Linux) forces a move. */
  async function dropMode(paths: string[], dest: string): Promise<TransferMode> {
    const m = await api.modifierKeys().catch(() => ({ alt: false, ctrl: false, meta: false, shift: false }));
    if (S.os === "mac" ? m.alt : m.ctrl) return "copy";
    if (S.os === "mac" ? m.meta : m.shift) return "move";
    return (await sameDrive(paths[0], dest)) ? "move" : "copy";
  }
  async function dropInto(all: string[], dest: string) {
    const sep = S.os === "windows" ? "\\" : "/";
    if (all.some((p) => dest === p || dest.startsWith(p.endsWith(sep) ? p : p + sep))) {
      return void toast("A folder can’t go inside itself");
    }
    const paths = all.filter((p) => parentPath(p, S.os) !== dest); // already there: nothing to do
    if (!paths.length) return;
    const mode = await dropMode(paths, dest);
    const out = await runTransfer(paths, dest, mode);
    if (!out) return;
    const where = dest === S.path ? "here" : `to “${tabLabel(dest)}”`;
    if (mode === "move") {
      setTP(movePaths({ tags, pins }, paths.map((p, i) => [p, out[i]] as [string, string])));
      const back = out.map((p, i) => [p, parentPath(paths[i], S.os) ?? S.path] as const);
      record(`Moved ${label(out)}`, async () => { for (const [p, dir] of back) await api.transfer(++opId, [p], dir, "move"); });
    } else {
      record(`Copied ${label(out)}`, () => api.trash(out).then(() => {}));
    }
    await reload(dest === S.path ? out : undefined);
    toast(`${mode === "move" ? "Moved" : "Copied"} ${label(out)} ${where}`);
    moops(mode === "move" ? "paste" : "copy");
  }

  // Settings changed in another window: take them (tabs stay per window), without saving again.
  void api.onSettingsChanged((next) => {
    store.adopt(next);
    tags = next.tags;
    pins = next.pins;
    applyTheme(next.theme, next.appearance);
    applySettings(next);
  }).catch(() => {});

  // ---------- thumbnails (Phase 9): previews for images and videos, fetched as they scroll into view ----------
  const thumbUrls = new Map<string, string | null>(); // "path|size|modified" → URL, or null when there's none
  const thumbKey = (e: Entry) => `${e.path}|${e.size}|${e.modified}`;
  const wantsThumb = (e: Entry) =>
    store.get().thumbnails && S.view !== "list" && (e.kind === "img" || e.kind === "video") && !special();
  const thumbHtml = (url: string, video: boolean) =>
    `<span class="tmb${video ? " vid" : ""}"><img src="${esc(url)}" alt="" draggable="false" decoding="async">${video ? '<i class="play" aria-hidden="true"></i>' : ""}</span>`;
  const thumbQueue: Entry[] = [];
  const thumbAsked = new Set<string>();
  let thumbBusy = 0;
  const thumbIO = new IntersectionObserver((seen) => {
    for (const it of seen) {
      if (!it.isIntersecting) continue;
      thumbIO.unobserve(it.target);
      const e = byPath.get((it.target as HTMLElement).dataset.p!);
      if (e) askThumb(e);
    }
  }, { root: files, rootMargin: "240px" });
  function askThumb(e: Entry) {
    const k = thumbKey(e);
    if (thumbUrls.has(k) || thumbAsked.has(k)) return;
    thumbAsked.add(k);
    thumbQueue.push(e);
    pumpThumbs();
  }
  function pumpThumbs() {
    while (thumbBusy < 3 && thumbQueue.length) {
      const e = thumbQueue.shift()!;
      thumbBusy++;
      api.thumbnail(e.path).catch(() => null).then((url) => {
        thumbUrls.set(thumbKey(e), url);
        thumbAsked.delete(thumbKey(e));
        if (url) placeThumb(e, url);
      }).finally(() => { thumbBusy--; pumpThumbs(); });
    }
  }
  function placeThumb(e: Entry, url: string) {
    const el = files.querySelector<HTMLElement>(`.it[data-p="${CSS.escape(e.path)}"]`);
    const ic = el?.querySelector(".ic");
    if (!el || !ic || !wantsThumb(e)) return;
    ic.innerHTML = thumbHtml(url, e.kind === "video") + badgesFor(e);
    el.classList.replace("tq", "th");
  }
  /** Watch the newly drawn items that still show an icon instead of their preview. */
  const observeThumbs = () => files.querySelectorAll<HTMLElement>(".it.tq").forEach((el) => thumbIO.observe(el));

  const itemHtml = (e: Entry, i: number) => {
    const thumb = wantsThumb(e) ? thumbUrls.get(thumbKey(e)) : null;
    const queued = wantsThumb(e) && thumb === undefined;
    return `<div class="it${S.sel.set.has(e.path) ? " sel" : ""}${e.hidden ? " hid" : ""}${clip?.mode === "cut" && clip.paths.includes(e.path) ? " cut" : ""}${fresh.has(e.path) ? " fresh" : ""}${thumb ? " th" : queued ? " tq" : ""}" data-p="${esc(e.path)}" style="--i:${Math.min(i, 30)}">` +
    `<span class="hd"><span class="ic">${thumb ? thumbHtml(thumb, e.kind === "video") : iconFor(e)}${badgesFor(e)}</span><span class="nm">${esc(displayName(e.name, e.kind === "dir", store.get().showExtensions))}</span></span>` +
    `<span class="k">${KINDS[e.kind].label}</span><span class="sz">${e.kind === "dir" ? "—" : fmtSize(e.size)}</span><span class="dt">${fmtDate(e.modified)}</span>${tags[e.path] ? `<i class="tag" style="background:${esc(tags[e.path])}"></i>` : ""}</div>`;
  };

  function renderFiles(enter: boolean) {
    const token = ++renderToken;
    const list = S.visible;
    const big = list.length > VIRTUAL_AT;
    virt?.destroy();
    virt = null;
    thumbIO.disconnect();
    files.className = `files ${S.view}${enter && !big ? " enter" : ""}${big ? " virtual" : ""}`;
    if (enter && !big) setTimeout(() => token === renderToken && files.classList.remove("enter"), 900);
    if (enter) files.scrollTop = 0;

    if (inComputer() && !S.error) {
      files.className = `files computer${S.view === "grid" ? "" : " rows"}${enter ? " enter" : ""}`;
      files.innerHTML = list.length ? computerHtml(list) : emptyHtml(`Nothing matches “${esc(S.q)}”`, "Try another word.");
      renderStatus();
      return;
    }
    if (S.error) {
      files.innerHTML = emptyHtml("Can’t open this folder", friendlyError(S.error));
      files.querySelector(".empty")!.insertAdjacentHTML("beforeend", `<button class="btn" data-go="${esc(S.places?.home ?? "/")}">Go to Home</button>`);
    } else if (!list.length) {
      files.innerHTML = S.q
        ? emptyHtml(`Nothing matches “${esc(S.q)}”`, "Try another word.")
        : inTrash()
          ? emptyHtml("Trash is empty", "Things you delete land here until you empty it.")
          : emptyHtml("This folder is empty", S.entries.length ? "Only hidden files here. Press the eye to show them." : "");
    } else {
      const cls = (k: SortKey) => (S.sort === k ? ` on${S.dir < 0 ? " desc" : ""}` : "");
      const head = S.view === "list"
        ? `<div class="lh"><button data-sort="name" class="${cls("name")}">Name</button><button data-sort="kind" class="k${cls("kind")}">Kind</button><button data-sort="size" class="sz${cls("size")}">Size</button><button data-sort="date" class="dt${cls("date")}">Modified</button></div>`
        : "";
      if (big) {
        virt = createVirtualWindow(files, {
          count: list.length,
          head,
          render: (from, to) => { requestAnimationFrame(observeThumbs); return list.slice(from, to).map((e, i) => itemHtml(e, from + i)).join(""); },
        });
      } else {
        files.innerHTML = head + list.map(itemHtml).join("");
        observeThumbs();
      }
      fresh.clear();
    }
    renderStatus();
  }

  /** Computer view: a row of your folders, then a bento card per drive (rows with bars in List view). */
  function computerHtml(list: Entry[]): string {
    const folders = list.filter((e) => !drivesByPath.has(e.path));
    const drives = list.filter((e) => drivesByPath.has(e.path));
    const card = (e: Entry, i: number) => {
      const d = drivesByPath.get(e.path)!;
      const used = d.total - d.available;
      const pct = d.total ? Math.round((used / d.total) * 100) : 0;
      const kind = driveKind(d);
      const sub = d.path === "/" ? "" : d.path;
      return `<div class="it pcd k-${kind}${S.sel.set.has(e.path) ? " sel" : ""}" data-p="${esc(e.path)}" style="--i:${Math.min(i, 30)}">
        <span class="pci">${driveIcon(kind)}</span>
        <span class="pct"><span class="nm">${esc(d.name)}</span>${sub ? `<span class="pcp">${esc(sub)}</span>` : ""}</span>
        ${d.removable ? `<button type="button" class="pce" data-eject="${esc(d.path)}" aria-label="Eject ${esc(d.name)}" title="Eject">${ejectGlyph}</button>` : ""}
        <span class="meter" role="meter" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="${esc(d.name)} used space"><i style="width:${pct}%;background:${pct > 90 ? "var(--acc)" : "var(--p5)"}"></i></span>
        <span class="pcf"><b>${esc(fmtSize(d.available))} free</b> of ${esc(fmtSize(d.total))}</span>
      </div>`;
    };
    const fixed = drives.filter((e) => !drivesByPath.get(e.path)!.removable);
    const removable = drives.filter((e) => drivesByPath.get(e.path)!.removable);
    const section = (title: string, body: string, cls: string) => `<section class="pcsec ${cls}" aria-label="${title}"><h3>${title}</h3>${body}</section>`;
    let i = 0;
    return (folders.length ? section("Your folders", `<div class="pcfold">${folders.map((e) => itemHtml(e, i++)).join("")}</div>`, "s-folders") : "")
      + (fixed.length ? section("Drives", `<div class="pcgrid">${fixed.map((e) => card(e, i++)).join("")}</div>`, "s-drives") : "")
      + (removable.length ? section("Removable drives", `<div class="pcgrid">${removable.map((e) => card(e, i++)).join("")}</div>`, "s-removable") : "");
  }

  async function ejectDrive(path: string) {
    const d = drivesByPath.get(path);
    if (!d?.removable) return;
    try {
      await api.ejectDrive(path);
      toast(`Ejected ${d.name}. It’s safe to unplug.`);
      moops("open");
    } catch (err) {
      fail(err);
    }
    if (inComputer()) await reload(); else if (S.path.startsWith(path)) await navigate(COMPUTER);
  }

  // Plugged-in or unplugged drives show up while the Computer view is open.
  setInterval(async () => {
    if (!inComputer() || document.hidden) return;
    const p = await api.places().catch(() => null);
    if (p && JSON.stringify(p.drives.map((d) => [d.path, d.available])) !== JSON.stringify(S.places?.drives.map((d) => [d.path, d.available]))) await reload();
  }, 4000);

  const emptyHtml = (title: string, sub: string) =>
    `<div class="empty"><span class="ic">${folderIcon()}</span><b>${title}</b><span class="mut">${esc(sub)}</span></div>`;

  function renderStatus() {
    const hiddenCount = S.hidden ? 0 : S.entries.filter((e) => e.hidden).length;
    const n = S.visible.length;
    $("#st").textContent =
      (inComputer() ? `${drivesByPath.size} ${drivesByPath.size === 1 ? "drive" : "drives"}` : `${n} ${n === 1 ? "item" : "items"}${inTrash() ? " in Trash" : ""}`) +
      (S.sel.set.size ? ` · ${S.sel.set.size} selected` : "") +
      (hiddenCount ? ` · ${hiddenCount} hidden` : "");
    $("#st2").textContent = S.q
      ? `Matches for “${S.q}”`
      : clip
        ? `${clip.mode === "cut" ? "Cut" : "Copied"}: ${clip.paths.length === 1 ? baseName(clip.paths[0]) : `${clip.paths.length} items`}`
        : "";
  }

  function syncSelection() {
    files.querySelectorAll<HTMLElement>(".it").forEach((el) => el.classList.toggle("sel", S.sel.set.has(el.dataset.p!)));
    renderStatus();
    renderSelection();
  }

  /** "3 files, 2 folders" (Phase 9: folders and drives show counts, only files show a size). */
  const countText = (files: number, folders: number) =>
    !files && !folders ? "Empty" : [files && `${files} ${files === 1 ? "file" : "files"}`, folders && `${folders} ${folders === 1 ? "folder" : "folders"}`].filter(Boolean).join(", ");
  /** Fill the "Contents" row of the info card once the counts arrive. */
  function fillContents(c: HTMLElement, path: string, token: number) {
    api.countItems(path).then(
      (n) => { if (token === infoToken) c.querySelector("[data-contents]")!.textContent = countText(n.files, n.folders); },
      () => { if (token === infoToken) c.querySelector("[data-contents]")!.textContent = "—"; },
    );
  }

  function renderSelection() {
    const c = $("#selc");
    const token = ++infoToken;
    const sel = [...S.sel.set].map((p) => byPath.get(p)).filter((e): e is Entry => !!e);
    const row = (k: string, v: string) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`;
    const contents = `<div><dt>Contents</dt><dd data-contents>…</dd></div>`;
    if (inComputer() && !(sel.length === 1 && !drivesByPath.has(sel[0].path))) {
      const d = sel.length === 1 ? drivesByPath.get(sel[0].path) : undefined;
      if (d) {
        c.innerHTML = `<h2>Drive</h2><div class="ttl">${esc(d.name)}</div>
          <dl>${row("Kind", d.removable ? "Removable drive" : d.network ? "Network drive" : "Local drive")}${contents}${row("Free", fmtSize(d.available))}${row("Capacity", fmtSize(d.total))}${row("Where", d.path)}</dl>`;
        foldable(c, d.name);
        fillContents(c, d.path, token);
      } else {
        const all = [...drivesByPath.values()];
        c.innerHTML = `<h2>Overview</h2><div class="ttl">${computerName}</div>
          <dl>${row("Drives", String(all.length))}${row("Free", fmtSize(all.reduce((a, d) => a + d.available, 0)))}${row("Capacity", fmtSize(all.reduce((a, d) => a + d.total, 0)))}</dl>`;
        foldable(c, `${all.length} ${all.length === 1 ? "drive" : "drives"}`);
      }
      void updateStorage();
      return;
    }
    if (inTrash() && sel.length === 1) {
      const e = sel[0];
      c.innerHTML = `<h2>In the Trash</h2><div class="ttl">${esc(e.name)}</div>
        <dl>${row("Kind", KINDS[e.kind].label)}${row("Size", e.kind === "dir" ? "—" : fmtSize(e.size))}${row("Deleted", fmtDate(e.modified))}${row("From", trashOrigin.get(e.path) ?? "—")}</dl>`;
      foldable(c, e.name);
    } else if (sel.length === 1) {
      const e = sel[0];
      c.innerHTML = `<h2>Selection</h2><div class="ttl">${esc(e.name)}</div>
        <dl>${row("Kind", KINDS[e.kind].label + (e.isSymlink ? " (link)" : "") + (e.readonly ? " · read-only" : ""))}${e.kind === "dir" ? contents : row("Size", fmtSize(e.size))}${row("Modified", fmtDate(e.modified))}</dl>`;
      foldable(c, e.name);
      if (e.kind === "dir") fillContents(c, e.path, token);
    } else if (sel.length > 1) {
      const files = sel.filter((e) => e.kind !== "dir");
      const folders = sel.length - files.length;
      // Sizes only for files: a folder's size isn't known without walking it.
      c.innerHTML = `<h2>Selection</h2><div class="ttl">${sel.length} items selected</div>
        <dl>${row("Selected", countText(files.length, folders))}${files.length ? row(folders ? "Files size" : "Size", fmtSize(files.reduce((a, e) => a + e.size, 0))) : ""}</dl>`;
      foldable(c, `${sel.length} items`);
    } else if (inTrash()) {
      c.innerHTML = `<h2>Trash</h2><div class="ttl">Trash</div>
        <dl>${row("Items", String(S.visible.length))}${row("Files size", fmtSize(S.visible.reduce((a, e) => a + e.size, 0)))}</dl>`;
      foldable(c, `${S.visible.length} ${S.visible.length === 1 ? "item" : "items"}`);
    } else {
      const name = crumbs(S.path, S.places?.home ?? "", S.os).at(-1)?.label ?? S.path;
      const files = S.visible.filter((e) => e.kind !== "dir").length;
      c.innerHTML = `<h2>This folder</h2><div class="ttl">${esc(name)}</div>
        <dl>${row("Contents", countText(files, S.visible.length - files))}${row("Where", S.path)}</dl>`;
      foldable(c, name);
    }
  }

  // ---------- short windows: This folder / Storage fold to one line (user request 2026-12-15) ----------
  const shortWindow = matchMedia("(max-height: 800px)");
  const unfolded = new Set<string>(); // cards the user opened (this session)
  /** Add a one-line summary and a fold toggle to a freshly rendered info card. */
  function foldable(c: HTMLElement, summary: string) {
    const h = c.querySelector("h2");
    if (!h) return;
    const title = h.firstChild?.textContent?.trim() ?? "";
    const sum = Object.assign(document.createElement("span"), { className: "csum", textContent: summary });
    h.append(sum);
    h.insertAdjacentHTML("beforeend", `<button type="button" class="ctog" aria-controls="${c.id}" aria-label="${esc(title)} details">${UI.chev}</button>`);
    applyFold(c);
  }
  function applyFold(c: HTMLElement) {
    const short = shortWindow.matches;
    const folded = short && !unfolded.has(c.id);
    c.classList.toggle("foldable", short);
    c.classList.toggle("folded", folded);
    c.querySelector(".ctog")?.setAttribute("aria-expanded", String(!folded));
  }
  $("#info").addEventListener("click", (e) => {
    const h = (e.target as Element).closest(".foldable > h2");
    const c = h?.parentElement;
    if (!c) return;
    if (unfolded.has(c.id)) unfolded.delete(c.id); else unfolded.add(c.id);
    applyFold(c);
  });
  shortWindow.addEventListener("change", () => [$("#selc"), $("#storec")].forEach(applyFold));

  async function updateStorage() {
    if (inTrash()) return; // keep showing the last drive
    const c = $("#storec");
    let target = S.path;
    if (inComputer()) {
      const one = S.sel.set.size === 1 ? [...S.sel.set][0] : "";
      if (!drivesByPath.has(one)) { storagePath = ""; return renderAllDrives(c); }
      target = one;
    }
    const d = await api.storage(target).catch(() => null);
    if (!d) { c.innerHTML = `<h2>Storage</h2><p class="mut">No drive information.</p>`; storagePath = ""; foldable(c, "—"); return; }
    if (d.path === storagePath) return;
    storagePath = d.path;
    const used = d.total - d.available;
    const pct = d.total ? Math.round((used / d.total) * 100) : 0;
    c.innerHTML = `<h2>Storage <span class="pill">${esc(d.name)}</span></h2>
      <div class="big">${esc(fmtSize(used))}<small>of ${esc(fmtSize(d.total))} used · ${esc(fmtSize(d.available))} free</small></div>
      <div class="urow"><div class="meter" role="meter" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="Used space"><i style="width:${pct}%;background:${pct > 90 ? "var(--acc)" : "var(--p5)"}"></i></div>
      <p class="note">${pct}% full</p></div>`;
    foldable(c, `${fmtSize(d.available)} free`); // folded: this line plus the usage bar
  }

  /** Computer view, nothing selected: every drive at a glance; a row opens that drive. */
  function renderAllDrives(c: HTMLElement) {
    const all = [...drivesByPath.values()];
    const total = all.reduce((a, d) => a + d.total, 0), free = all.reduce((a, d) => a + d.available, 0);
    const pct = total ? Math.round(((total - free) / total) * 100) : 0;
    const bar = (p: number, label: string) => `<span class="meter" role="meter" aria-valuenow="${p}" aria-valuemin="0" aria-valuemax="100" aria-label="${esc(label)}"><i style="width:${p}%;background:${p > 90 ? "var(--acc)" : "var(--p5)"}"></i></span>`;
    c.innerHTML = `<h2>Storage <span class="pill">${all.length} ${all.length === 1 ? "drive" : "drives"}</span></h2>
      <div class="big">${esc(fmtSize(free))}<small>free of ${esc(fmtSize(total))} on all drives</small></div>
      <div class="urow">${bar(pct, "Used space on all drives")}<p class="note">${pct}% full</p></div>
      <ul class="dlist">${all.map((d) => {
        const p = d.total ? Math.round(((d.total - d.available) / d.total) * 100) : 0;
        return `<li><button type="button" data-go="${esc(d.path)}" title="Open ${esc(d.name)}"><span class="dn">${esc(d.name)}</span><span class="df">${esc(fmtSize(d.available))} free</span>${bar(p, `${d.name} used space`)}</button></li>`;
      }).join("")}</ul>`;
    foldable(c, `${fmtSize(free)} free`);
  }

  // ---------- view + size ----------
  function applySize(n: number) {
    S.size = Math.max(40, Math.min(160, n));
    document.documentElement.style.setProperty("--sz", `${S.size}px`);
    $<HTMLInputElement>("#sz").value = String(S.size);
    $("#szv").textContent = `${S.size}px`;
    virt?.refresh();
  }
  const saveView = () => setFolderView(S.path, { view: S.view, size: S.size });
  function setView(v: View) { S.view = v; saveView(); renderBar(); renderFiles(true); }
  function setSize(n: number) { applySize(n); saveView(); }

  // ---------- path editing ----------
  const pathin = $<HTMLInputElement>("#pathin");
  function editPath() {
    $("#crumbs").hidden = true;
    pathin.hidden = false;
    pathin.value = S.path;
    pathin.focus();
    pathin.select();
  }
  function endEditPath() { pathin.hidden = true; $("#crumbs").hidden = false; }
  pathin.addEventListener("keydown", async (e) => {
    e.stopPropagation();
    if (e.key === "Escape") { endEditPath(); files.focus(); }
    if (e.key === "Enter") {
      try {
        const p = await api.resolveDir(pathin.value);
        endEditPath();
        await navigate(p);
      } catch (err) {
        toast(asAppError(err).message);
      }
    }
  });
  pathin.addEventListener("blur", endEditPath);

  // ---------- events ----------
  root.addEventListener("click", (e) => {
    const t = e.target as Element;
    const go = t.closest<HTMLElement>("[data-go]");
    if (go) { void navigate(go.dataset.go!); return; }
    if (t.closest("[data-trash]")) { void openTrash(); return; }
    const view = t.closest<HTMLElement>("[data-view]");
    if (view) setView(view.dataset.view as View);
    const sortBtn = t.closest<HTMLElement>("[data-sort]");
    if (sortBtn) {
      const k = sortBtn.dataset.sort as SortKey;
      S.dir = S.sort === k ? (-S.dir as 1 | -1) : 1;
      S.sort = k;
      refresh(false);
    }
    if (t.closest("#bk")) goBack();
    if (t.closest("#fw")) goFwd();
    if (t.closest("#up")) goUp();
    if (t.closest("#hid")) toggleHidden();
    if (t.closest("#newdir")) void newItem("dir");
    if (t.closest("#theme-btn")) openThemePanel({ button: $("#theme-btn"), store, toast, onSettings: applySettings, onAllSettings: () => settings.open() });
  });
  // Clicking the empty part of the path bar switches it to a text field; crumbs still navigate.
  $("#crumbs").addEventListener("click", (e) => { if (e.target === e.currentTarget) editPath(); });

  files.addEventListener("click", (e) => {
    const ej = (e.target as Element).closest<HTMLElement>("[data-eject]");
    if (ej) { e.stopPropagation(); return void ejectDrive(ej.dataset.eject!); }
    const el = (e.target as Element).closest<HTMLElement>(".it");
    if (!el) {
      if (!(e.target as Element).closest(".lh")) { S.sel = emptySelection(); syncSelection(); }
      return;
    }
    S.sel = clickSelect(S.sel, S.visible.map((x) => x.path), el.dataset.p!, { toggle: e.metaKey || e.ctrlKey, range: e.shiftKey });
    syncSelection();
    // Settings → General → "Open items with a single click".
    const plain = !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey);
    const entry = byPath.get(el.dataset.p!);
    if (plain && entry && store.get().openOn === "single") open(entry);
  });
  // Middle-click (or ⌘/Ctrl + double-click) opens a folder in a new tab; also on the sidebar and path bar.
  root.addEventListener("mousedown", (e) => { if (e.button === 1) e.preventDefault(); }); // no autoscroll
  root.addEventListener("auxclick", (e) => {
    if (e.button !== 1) return;
    const t = e.target as Element;
    const go = t.closest<HTMLElement>("[data-go]");
    const it = t.closest<HTMLElement>("#files .it");
    const entry = it && byPath.get(it.dataset.p!);
    if (go && !t.closest("#ftabs")) { e.preventDefault(); newTab(go.dataset.go!); }
    else if (entry && entry.kind === "dir" && !inTrash()) { e.preventDefault(); newTab(entry.path); }
  });
  files.addEventListener("dblclick", (e) => {
    if (store.get().openOn === "single" || (e.target as Element).closest("[data-eject]")) return;
    const el = (e.target as Element).closest<HTMLElement>(".it");
    const entry = el && byPath.get(el.dataset.p!);
    if (entry && entry.kind === "dir" && !inTrash() && (e.metaKey || e.ctrlKey)) return void newTab(entry.path);
    if (entry) open(entry);
  });

  $<HTMLInputElement>("#q").addEventListener("input", (e) => {
    S.q = (e.target as HTMLInputElement).value;
    refresh(false);
  });
  $<HTMLInputElement>("#q").addEventListener("keydown", (e) => {
    if (e.key === "Escape") { (e.target as HTMLInputElement).value = ""; S.q = ""; refresh(false); files.focus(); }
    if (e.key === "Enter" || e.key === "ArrowDown") { e.preventDefault(); files.focus(); if (!S.sel.set.size) move(0); }
  });
  $<HTMLInputElement>("#sz").addEventListener("input", (e) => setSize(Number((e.target as HTMLInputElement).value)));
  $<HTMLSelectElement>("#sort").addEventListener("change", (e) => {
    S.sort = (e.target as HTMLSelectElement).value as SortKey; // keeps the current direction
    refresh(false);
  });
  $("#sortdir").addEventListener("click", () => { S.dir = -S.dir as 1 | -1; refresh(false); });

  function toggleHidden() { S.hidden = !S.hidden; store.update({ showHidden: S.hidden }); refresh(false); }

  /** Settings changed in the panel that affect what's on screen right now. */
  /** Settings changed (quick panel or Settings page): bring the screen in line. `patch` says what changed. */
  function applySettings(patch: Partial<Settings> = {}) {
    const st = store.get();
    S.hidden = st.showHidden;
    if ("defaultSort" in patch || "sortDescending" in patch) { S.sort = st.defaultSort; S.dir = st.sortDescending ? -1 : 1; }
    if ("watchFolders" in patch && st.watchFolders && S.path !== TRASH && S.path) void api.watch(S.path).catch(() => {});
    const html = document.documentElement.classList;
    html.toggle("no-moops", !st.showMascot);
    html.toggle("motion-reduce", st.motion === "reduce");
    html.toggle("dense", st.density === "compact");
    frame.toggleSide(st.sidebarCollapsed);
    if (S.path) { refresh(false); storagePath = ""; void updateStorage(); } // redraw Storage too (units may have changed)
  }

  function columns(): number {
    if (virt) return virt.cols();
    if (S.view === "list") return 1;
    return getComputedStyle(files).gridTemplateColumns.split(" ").length || 1;
  }
  function move(step: number) {
    const order = S.visible.map((e) => e.path);
    S.sel = moveSelection(S.sel, order, step);
    if (virt && S.sel.anchor) virt.revealIndex(order.indexOf(S.sel.anchor));
    syncSelection();
    const el = files.querySelector<HTMLElement>(`.it[data-p="${CSS.escape(S.sel.anchor ?? "")}"]`);
    el?.scrollIntoView({ block: "nearest" });
  }

  document.addEventListener("keydown", (e) => {
    const typing = (e.target as Element).matches("input, select, textarea");
    const mod = e.metaKey || e.ctrlKey;
    const k = e.key.toLowerCase();
    const run = (f: () => void) => { e.preventDefault(); f(); };
    if (mod && k === ",") return run(toggleSettings);
    if (!settings.isOpen()) {
      if (mod && !e.altKey && !e.shiftKey && k === "t") return run(() => newTab());
      if (mod && !e.altKey && !e.shiftKey && k === "n") return run(() => void api.newWindow(special() ? undefined : S.path).catch(fail));
      if (mod && !e.altKey && !e.shiftKey && k === "w") return run(() => closeTab());
      if (e.ctrlKey && k === "tab") return run(() => cycleTab(e.shiftKey ? -1 : 1));
      if (e.metaKey && e.shiftKey && (e.code === "BracketRight" || e.code === "BracketLeft")) return run(() => cycleTab(e.code === "BracketRight" ? 1 : -1));
    }
    if (settings.isOpen()) {
      // File shortcuts are off while Settings is open; Escape (outside a dialog) goes back.
      if (e.key === "Escape" && !document.querySelector(".modal-back")) run(() => settings.close());
      if (mod && e.altKey && e.code === "KeyS") run(() => {});
      return;
    }
    if (mod && k === "i") return run(() => frame.toggleInfo());
    if (mod && e.altKey && e.code === "KeyS") return run(toggleSidebar);
    if (mod && k === "l") return run(editPath);
    if (mod && k === "f") return run(() => { root.classList.add("searching"); $<HTMLInputElement>("#q").focus(); });
    if (mod && k === "r") return run(() => void reload());
    if (e.key === "Escape") { frame.toggleInfo(false); root.classList.remove("searching"); }
    if (typing) return;
    if (mod && e.shiftKey && k === "n") return run(() => void newItem("dir"));
    if (mod && e.altKey && (k === "n" || e.code === "KeyN")) return run(() => void newItem("doc"));
    if (mod && e.shiftKey && k === "r") return run(() => void revealSel());
    if ((mod && e.altKey && k === "backspace") || (e.shiftKey && k === "delete")) return run(() => void deleteForever());
    if ((mod && k === "backspace") || (!mod && k === "delete")) return run(() => void trashSel());
    if (k === "f2") return run(startRename);
    if (mod && e.altKey && e.code === "KeyC") return run(() => void copyPaths());
    if (mod && !e.shiftKey && k === "z") return run(undoLatest);
    if (mod && e.altKey && e.code === "KeyT") return run(() => void openTerminal());
    if (e.key === "ContextMenu" || (e.shiftKey && k === "f10")) return run(menuFromKeyboard);
    if (mod && k === "c") return run(() => setClip("copy"));
    if (mod && k === "x") return run(() => setClip("cut"));
    if (S.os === "mac" && e.metaKey && e.altKey && e.code === "KeyV") return run(() => void paste(true));
    if (mod && k === "v") return run(() => void paste());
    if (mod && k === "d") return run(() => void duplicate());
    if (mod) {
      if (k === "a") return run(() => { S.sel = selectAll(S.visible.map((x) => x.path)); syncSelection(); });
      if (k === "[" ) return run(goBack);
      if (k === "]") return run(goFwd);
      if (k === "arrowup") return run(goUp);
      if (k === "arrowdown") return run(() => { const s = byPath.get(S.sel.anchor ?? ""); if (s) open(s); });
      if (e.shiftKey && (k === "." || k === ">")) return run(toggleHidden);
      if (k === "1") return run(() => setView("grid"));
      if (k === "2") return run(() => setView("list"));
      if (k === "3") return run(() => setView("compact"));
      if (k === "=" || k === "+") return run(() => setSize(S.size + 8));
      if (k === "-") return run(() => setSize(S.size - 8));
      return;
    }
    if ((e.target as Element).closest("button") && (k === "enter" || k === " ")) return;
    if (k === "enter") return run(() => { const s = byPath.get(S.sel.anchor ?? ""); if (s) open(s); });
    if (k === "backspace" || (e.altKey && k === "arrowleft")) return run(goBack);
    if (k === "arrowright") return run(() => move(1));
    if (k === "arrowleft") return run(() => move(-1));
    if (k === "arrowdown") return run(() => move(S.sel.anchor ? columns() : 0));
    if (k === "arrowup") return run(() => move(-columns()));
    if (k === "home") return run(() => move(-S.visible.length));
    if (k === "end") return run(() => move(S.visible.length));
    if (k === "escape") { S.sel = emptySelection(); syncSelection(); }
  });

  // ---------- file operations ----------
  const selected = () => S.visible.filter((e) => S.sel.set.has(e.path)).map((e) => e.path);
  const baseName = (p: string) => p.slice(Math.max(p.lastIndexOf("/"), p.lastIndexOf("\\")) + 1);
  const label = (paths: string[]) => (paths.length === 1 ? `“${baseName(paths[0])}”` : `${paths.length} items`);
  const fail = (e: unknown) => { toast(friendlyError(asAppError(e))); moops("error"); };

  function setClip(mode: ClipMode) {
    if (special()) return;
    const paths = selected();
    if (!paths.length) return;
    clip = { mode, paths };
    void api.clipboardWriteFiles(paths, mode === "cut").catch(() => {}); // other apps can paste (and see a cut) too
    refresh(false);
    toast(`${mode === "cut" ? "Cut" : "Copied"} ${label(paths)}`);
    moops(mode === "cut" ? "cut" : "copy");
    const st2 = $("#st2");
    st2.classList.remove("bump");
    void st2.offsetWidth; // restart the nudge animation
    st2.classList.add("bump");
  }

  // Operation ids are per window; start each window somewhere random so two windows never clash.
  let opId = Math.floor(Math.random() * 2 ** 20) * 1000;
  const progressCards = new Map<number, ProgressCard>();
  void api.onProgress((p) => progressCards.get(p.id)?.update(p.done, p.total, p.name)).catch(() => {});

  /** Run a long job (copy, move, compress, extract) with a progress card and Cancel. */
  async function runOp<T>(verb: string, what: string, job: (id: number) => Promise<T>): Promise<T | null> {
    const id = ++opId;
    progressCards.set(id, showProgress(`${verb} ${what}`, () => void api.cancelOp(id), undefined, fmtSize));
    try {
      const started = Date.now();
      const out = await job(id);
      if (Date.now() - started > 1500) moops("cheer"); // a long job finished
      return out;
    } catch (e) {
      const err = asAppError(e);
      toast(err.kind === "cancelled" ? `${verb} cancelled` : friendlyError(err));
      if (err.kind !== "cancelled") moops("error");
      return null;
    } finally {
      progressCards.get(id)?.close();
      progressCards.delete(id);
    }
  }
  const runTransfer = (paths: string[], dest: string, mode: TransferMode) =>
    runOp(mode === "copy" ? "Copying" : "Moving", label(paths), (id) => api.transfer(id, paths, dest, mode));

  // ---------- archives (built-in; decided 2026-12-15) ----------
  const ARCHIVE = /\.(zip|tar|tgz|txz|tbz2?|7z|tar\.(gz|xz|bz2))$/i;
  const isArchive = (name: string) => ARCHIVE.test(name);

  async function compressSel(format: "zip" | "targz") {
    const paths = selected();
    if (!paths.length || S.error || special()) return;
    const out = await runOp("Compressing", label(paths), (id) => api.compress(id, paths, S.path, format));
    if (!out) return;
    await reload([out]);
    toast(`Created “${baseName(out)}”`);
    moops("compress");
    record(`Compressed ${label(paths)}`, () => api.trash([out]).then(() => {}));
  }

  async function extractSel() {
    const archives = S.visible.filter((e) => S.sel.set.has(e.path) && e.kind !== "dir" && isArchive(e.name));
    if (!archives.length || special()) return;
    const made: string[] = [];
    for (const a of archives) {
      const out = await runOp("Extracting", `“${a.name}”`, (id) => api.extract(id, a.path));
      if (out) made.push(out);
    }
    if (!made.length) return;
    await reload(made);
    toast(made.length === 1 ? `Extracted to “${baseName(made[0])}”` : `Extracted ${made.length} archives`);
    moops("extract");
    record(`Extracted ${label(archives.map((a) => a.path))}`, () => api.trash(made).then(() => {}));
  }

  /** What to paste: files another app copied win; our own cut/copy decides copy vs move. */
  async function clipboardSource(): Promise<{ mode: ClipMode; paths: string[] } | null> {
    const sys = await api.clipboardReadFiles().catch(() => ({ paths: [] as string[], cut: false }));
    const same = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
    // Cut in Explorer / GNOME Files / Dolphin → paste here moves (Phase 9).
    if (sys.paths.length && !(clip && same(sys.paths, clip.paths))) return { mode: sys.cut ? "cut" : "copy", paths: sys.paths };
    return clip;
  }

  /** Paste; `forceMove` is macOS's ⌥⌘V ("Move Item Here", as in Finder). */
  async function paste(forceMove = false) {
    if (S.error || special()) return;
    const src = await clipboardSource();
    if (!src) return void toast("Nothing to paste");
    const paths = src.paths;
    const mode: ClipMode = forceMove ? "cut" : src.mode;
    const out = await runTransfer(paths, S.path, mode === "cut" ? "move" : "copy");
    if (!out) return;
    if (mode === "cut") {
      setTP(movePaths({ tags, pins }, paths.map((p, i) => [p, out[i]] as [string, string])));
      clip = null;
      void api.clipboardWriteText("").catch(() => {}); // the old paths are gone, as Explorer does after a cut
    }
    await reload(out);
    toast(`${mode === "cut" ? "Moved" : "Pasted"} ${label(out)}`);
    moops("paste");
    if (mode === "cut") {
      // Undo a move: put each item back in the folder it came from.
      const back = out.map((p, i) => [p, parentPath(paths[i], S.os) ?? S.path] as const);
      record(`Moved ${label(out)}`, async () => {
        for (const [p, dir] of back) await api.transfer(++opId, [p], dir, "move");
      });
    } else {
      record(`Pasted ${label(out)}`, () => api.trash(out).then(() => {}));
    }
  }

  async function copyPaths() {
    const paths = selected();
    const text = (paths.length ? paths : [S.path]).join("\n");
    await api.clipboardWriteText(text).then(() => toast(paths.length > 1 ? "Copied paths" : "Copied path"), fail);
  }

  function tagSel(color: string | null) {
    const paths = selected();
    if (!paths.length) return;
    setTP({ tags: setTag(tags, paths, color), pins });
    refresh(false);
  }

  function pinPath(path: string) {
    const [next, added] = togglePin(pins, path);
    setTP({ tags, pins: next });
    renderSidebar();
    toast(added ? `Pinned “${baseName(path)}”` : `Unpinned “${baseName(path)}”`);
  }

  async function duplicate() {
    if (special()) return;
    const paths = selected();
    if (!paths.length) return;
    const out = await runTransfer(paths, S.path, "copy");
    if (out) {
      await reload(out);
      moops("create");
      record(`Duplicated ${label(paths)}`, () => api.trash(out).then(() => {}));
    }
  }

  async function newItem(kind: "dir" | "doc") {
    if (special()) return;
    if (S.error) return;
    try {
      const p = kind === "dir" ? await api.createDir(S.path, "untitled folder") : await api.createFile(S.path, "untitled.txt");
      S.q = "";
      $<HTMLInputElement>("#q").value = "";
      await reload([p]);
      moops("create");
      record(`Created “${baseName(p)}”`, () => api.trash([p]).then(() => {}));
      startRename();
    } catch (e) {
      fail(e);
    }
  }

  function startRename() {
    if (special()) return;
    const path = S.sel.anchor && S.sel.set.size === 1 ? S.sel.anchor : null;
    const entry = path ? byPath.get(path) : null;
    const nm = path ? files.querySelector<HTMLElement>(`.it[data-p="${CSS.escape(path)}"] .nm`) : null;
    if (!entry || !nm) return;
    renaming = true;
    const input = document.createElement("input");
    input.className = "rename";
    input.value = entry.name;
    input.setAttribute("aria-label", "New name");
    input.spellcheck = false;
    nm.replaceChildren(input);
    input.focus();
    const dot = entry.name.lastIndexOf(".");
    input.setSelectionRange(0, entry.kind !== "dir" && dot > 0 ? dot : entry.name.length);
    let done = false;
    const finish = async (commit: boolean) => {
      if (done) return;
      done = true;
      renaming = false;
      const name = input.value.trim();
      if (commit && name && name !== entry.name) {
        try {
          const np = await api.rename(entry.path, name);
          if (clip) clip.paths = clip.paths.map((p) => (p === entry.path ? np : p));
          setTP(movePaths({ tags, pins }, [[entry.path, np]]));
          moops("rename");
          const oldName = entry.name;
          record(`Renamed “${oldName}” to “${baseName(np)}”`, () => api.rename(np, oldName).then(() => {}));
          await reload([np]);
        } catch (e) {
          fail(e);
          await reload([entry.path]);
        }
      } else {
        nm.textContent = entry.name;
      }
      files.focus({ preventScroll: true });
    };
    input.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Enter") void finish(true);
      if (e.key === "Escape") void finish(false);
    });
    input.addEventListener("blur", () => void finish(true));
    ["click", "dblclick", "mousedown"].forEach((t) => input.addEventListener(t, (e) => e.stopPropagation()));
  }

  async function trashSel() {
    if (inComputer()) return;
    if (inTrash()) return purgeSel(); // already in the Trash: delete forever
    const paths = selected();
    if (!paths.length) return;
    if (store.get().confirmTrash) {
      const ok = await confirmDialog({ title: `Move ${label(paths)} to Trash?`, body: "You can undo this or restore it from the Trash.", confirm: "Move to Trash" });
      if (!ok) return;
    }
    paths.forEach((p) => files.querySelector(`.it[data-p="${CSS.escape(p)}"]`)?.classList.add("bye"));
    try {
      const items = await api.trash(paths);
      await reload();
      moops("trash");
      record(`Moved ${label(paths)} to Trash`, () => api.restore(items));
      toast(`Moved ${label(paths)} to Trash`, {
        undo: () => {
          api.restore(items).then(() => { moops("undo"); return reload(items.map((i) => i.original)); }, fail);
        },
      });
    } catch (e) {
      fail(e);
      await reload();
    }
  }

  async function deleteForever() {
    if (inComputer()) return;
    if (inTrash()) return purgeSel();
    const paths = selected();
    if (!paths.length) return;
    const ok = await confirmDialog({
      title: `Delete ${label(paths)} forever?`,
      body: "This can’t be undone. The items won’t go to the Trash.",
      confirm: "Delete forever",
      danger: true,
    });
    if (!ok) return;
    try {
      await api.deletePermanently(paths);
      setTP(forgetPaths({ tags, pins }, paths));
      moops("purge");
      record(`Deleted ${label(paths)} forever`);
      toast(`Deleted ${label(paths)}`);
    } catch (e) {
      fail(e);
    }
    await reload();
  }

  async function revealSel() {
    const p = selected()[0] ?? S.path;
    await api.reveal(p).catch(fail);
  }

  // Another app changed the open folder: refresh in place, keeping the selection.
  void api.onDirChanged((p) => { if (p === S.path && !renaming && store.get().watchFolders) void reload(); }).catch(() => {});

  // ---------- Open with… ----------
  async function openWithMenu() {
    const path = selected()[0];
    if (!path) return;
    if (openWithMode === "picker") return void api.openWith(path, "").catch(fail); // Windows: system picker
    const apps = await api.appsFor(path).catch(() => []);
    const entries: MenuEntry[] = apps.length
      ? apps.map((a) => ({ id: `open-with-app:${a.id}`, label: a.isDefault ? `${a.name} (default)` : a.name }))
      : [{ id: "none", label: "No apps found for this file", disabled: true }];
    if (S.os === "mac") entries.push({ sep: true }, { id: "open-with-other", label: "Choose another app…" });
    openMenu(entries, menuAt.x, menuAt.y, runAction);
  }
  async function openWithApp(app: string) {
    const path = selected()[0];
    if (path && app) await api.openWith(path, app).catch(fail);
  }
  async function openWithOther() {
    const app = await api.pickApp().catch(() => null);
    if (app) await openWithApp(app);
  }

  /** Terminal at the selected folder (or the selected file's folder), else the open folder. */
  async function openTerminal() {
    if (inTrash()) return;
    const target = selected()[0] ?? (inComputer() ? "" : S.path);
    if (!target) return void toast("Pick a drive or folder first");
    await api.openTerminal(target, store.get().terminal).then((app) => toast(`Opened ${app === "open" ? "Terminal" : app.replace(/\.exe$/, "")} here`), fail);
  }

  // ---------- undo (⌘Z / Ctrl+Z) ----------
  interface LogEntry { id: number; text: string; undo?: () => Promise<void>; undone?: boolean }
  const activity: LogEntry[] = [];
  let logId = 0;
  const MAX_UNDO = 20;

  /** Remember an action; `undo` makes it undoable with ⌘Z / Ctrl+Z (this session only). */
  function record(text: string, undo?: () => Promise<void>) {
    activity.unshift({ id: ++logId, text, undo });
    activity.length = Math.min(activity.length, MAX_UNDO);
  }

  async function undoEntry(id: number) {
    const e = activity.find((x) => x.id === id);
    if (!e?.undo || e.undone) return;
    try {
      await e.undo();
      e.undone = true;
      moops("undo");
      toast(`Undid: ${e.text}`);
    } catch (err) {
      fail(err);
    }
    await reload();
  }
  const undoLatest = () => { const e = activity.find((x) => x.undo && !x.undone); if (e) void undoEntry(e.id); };

  // ---------- folder notes (user request 2026-12-15; SQLite on the Rust side) ----------
  const NOTE_MAX = 300;
  const noteBox = $<HTMLTextAreaElement>("#notes");
  const noteStat = $("#notesc .nstat");
  const noteCount = $("#notesc .ncount");
  const noteWhere = $("#notesc .nwhere");
  let notePath = "";
  let noteSaved = "";
  let noteTimer: ReturnType<typeof setTimeout> | undefined;

  const noteStatus = (t: string) => { noteStat.textContent = t; };
  function noteCounter() {
    const n = noteBox.value.length;
    noteCount.textContent = `${n} / ${NOTE_MAX}`;
    noteCount.classList.toggle("near", n >= NOTE_MAX - 30);
  }
  /** Save the note now if it changed (on pause, blur and before leaving the folder). */
  async function flushNote() {
    clearTimeout(noteTimer);
    noteTimer = undefined;
    const path = notePath, text = noteBox.value;
    if (!path || text === noteSaved) return;
    noteSaved = text;
    try {
      await api.noteSet(path, text);
      if (path === notePath) noteStatus("Saved");
    } catch (err) {
      if (path === notePath) { noteSaved = ""; noteStatus("Not saved"); }
      fail(err);
    }
  }
  /** Show the note for the folder now on screen. */
  function loadNote() {
    const path = special() ? "" : S.path;
    if (path === notePath) return;
    void flushNote();
    notePath = path;
    noteSaved = "";
    noteBox.value = "";
    noteStatus("");
    noteCounter();
    const where = path ? (path === S.places?.home ? "Home" : baseName(path) || path) : "";
    noteWhere.textContent = where;
    noteBox.disabled = true;
    noteBox.placeholder = path ? "Jot something about this folder…" : inComputer() ? "Open a folder to keep notes for it." : "Notes aren’t kept for the Trash.";
    noteBox.setAttribute("aria-label", path ? `Notes for ${where}` : "Notes");
    if (!path) return;
    api.noteGet(path).then(
      (t) => {
        if (notePath !== path) return;
        noteBox.value = noteSaved = t;
        noteBox.disabled = false;
        noteCounter();
      },
      (err) => {
        if (notePath !== path) return;
        noteBox.placeholder = asAppError(err).message;
      },
    );
  }
  noteBox.addEventListener("input", () => {
    noteCounter();
    noteStatus("Saving…");
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => void flushNote(), 600);
  });
  noteBox.addEventListener("blur", () => void flushNote());
  noteBox.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); files.focus(); } });
  addEventListener("beforeunload", () => void flushNote());
  addEventListener("blur", () => void flushNote()); // switching apps or closing the window

  // ---------- full Settings page ----------
  const settings = mountSettingsPage({
    nav: $("#setnav"), page: $("#setpage"), store, os: S.os, toast,
    onSettings: applySettings,
    places: () => S.places,
    pins: () => pins,
    setPins: (p) => { setTP({ tags, pins: p }); renderSidebar(); },
    onNotesCleared: () => { clearTimeout(noteTimer); noteBox.value = noteSaved = ""; noteCounter(); noteStatus(""); },
    onToggle: (open) => {
      void flushNote();
      closeMenu();
      closeThemePanel();
      frame.toggleInfo(false);
      root.classList.remove("searching");
      root.classList.toggle("in-settings", open);
      if (!open) files.focus({ preventScroll: true });
    },
  });
  function toggleSettings() { if (settings.isOpen()) settings.close(); else settings.open(); }


  // ---------- Trash ----------
  /** macOS: Finder shows the Trash (it's privacy-protected). Windows/Linux: our own Trash view. */
  async function openTrash() {
    if (trashMode === "native") {
      await api.openSystemTrash().then(() => toast("Opened the Trash in Finder"), fail);
    } else {
      await navigate(TRASH);
    }
  }

  async function putBack() {
    const ids = selected();
    if (!ids.length) return;
    const originals = ids.map((id) => trashOrigin.get(id)).filter((p): p is string => !!p);
    try {
      await api.trashRestore(ids);
      toast(`Put back ${label(originals.length ? originals : ids)}`);
    } catch (e) {
      fail(e);
    }
    await reload();
  }

  async function purgeSel() {
    const ids = selected();
    if (!ids.length) return;
    const names = ids.map((id) => byPath.get(id)?.name ?? id);
    const ok = await confirmDialog({
      title: names.length === 1 ? `Delete “${names[0]}” forever?` : `Delete ${names.length} items forever?`,
      body: "This can’t be undone.",
      confirm: "Delete forever",
      danger: true,
    });
    if (!ok) return;
    await api.trashPurge(ids).then(() => moops("purge")).then(() => toast(`Deleted ${names.length === 1 ? `“${names[0]}”` : `${names.length} items`}`), fail);
    await reload();
  }

  async function emptyTrash() {
    const n = S.entries.length;
    if (!n) return;
    const ok = await confirmDialog({
      title: "Empty the Trash?",
      body: `${n} ${n === 1 ? "item" : "items"} will be deleted forever. This can’t be undone.`,
      confirm: "Empty Trash",
      danger: true,
    });
    if (!ok) return;
    await api.trashEmpty().then(() => { moops("purge"); toast("Trash emptied"); }, fail);
    await reload();
  }

  // ---------- actions (menu bar, right-click menu) ----------
  const placePath = (id: string) => S.places?.places.find((p) => p.id === id)?.path;
  function runAction(id: string) {
    const i = id.indexOf(":");
    const name = i < 0 ? id : id.slice(0, i);
    const arg = i < 0 ? "" : id.slice(i + 1); // may itself contain ":" (paths, colours)
    const go = (p?: string) => { if (p) void navigate(p); };
    const actions: Record<string, () => void> = {
      "open-trash": () => void openTrash(),
      "new-tab": () => newTab(),
      "open-window": () => { const s = byPath.get(S.sel.anchor ?? ""); if (s?.kind === "dir") void api.newWindow(s.path).catch(fail); },
      "close-tab": () => closeTab(),
      "next-tab": () => cycleTab(1),
      "prev-tab": () => cycleTab(-1),
      "open-tab": () => { const s = byPath.get(S.sel.anchor ?? ""); if (s?.kind === "dir") newTab(s.path); },
      "put-back": () => void putBack(),
      purge: () => void purgeSel(),
      "empty-trash": () => void emptyTrash(),
      eject: () => { const p = selected()[0]; if (p) void ejectDrive(p); },
      open: () => { const s = byPath.get(S.sel.anchor ?? ""); if (s) open(s); },
      reveal: () => void revealSel(), // ⌘⇧R / Ctrl+Shift+R; no longer in the menus (user request 2026-12-15)
      terminal: () => void openTerminal(),
      "open-with": () => void openWithMenu(),
      compress: () => void compressSel(arg === "targz" ? "targz" : "zip"),
      extract: () => void extractSel(),
      "open-with-app": () => void openWithApp(arg),
      "open-with-other": () => void openWithOther(),
      "new-folder": () => void newItem("dir"),
      "new-file": () => void newItem("doc"),
      rename: startRename,
      duplicate: () => void duplicate(),
      "copy-path": () => void copyPaths(),
      trash: () => void trashSel(),
      "delete-forever": () => void deleteForever(),
      cut: () => setClip("cut"),
      copy: () => setClip("copy"),
      paste: () => void paste(),
      "select-all": () => {
        const a = document.activeElement;
        if (a instanceof HTMLInputElement) a.select();
        else { S.sel = selectAll(S.visible.map((x) => x.path)); syncSelection(); }
      },
      find: () => { root.classList.add("searching"); $<HTMLInputElement>("#q").focus(); },
      view: () => setView(arg as View),
      "view-grid": () => setView("grid"),
      "view-list": () => setView("list"),
      "view-compact": () => setView("compact"),
      sort: () => { S.dir = S.sort === arg ? (-S.dir as 1 | -1) : 1; S.sort = arg as SortKey; refresh(false); },
      bigger: () => setSize(S.size + 8),
      smaller: () => setSize(S.size - 8),
      hidden: toggleHidden,
      info: () => frame.toggleInfo(),
      settings: () => settings.open(),
      sidebar: toggleSidebar,
      refresh: () => void reload(),
      back: goBack,
      forward: goFwd,
      up: goUp,
      "go-home": () => go(S.places?.home),
      "go-desktop": () => go(placePath("desktop")),
      "go-documents": () => go(placePath("documents")),
      "go-downloads": () => go(placePath("downloads")),
      "go-to": editPath,
      tag: () => tagSel(arg === "none" ? null : arg),
      pin: () => { const s = selected(); pinPath(s.length === 1 ? s[0] : S.path); },
      unpin: () => pinPath(arg),
      "open-pin": () => go(arg),
    };
    actions[name]?.();
  }
  void api.onMenu((id) => {
    if (renaming) return;
    if (settings.isOpen() && id !== "settings") settings.close(); // menu-bar actions act on the files
    runAction(id);
  }).catch(() => {});

  // Menu-bar Cut / Copy / Paste clicks reach the page as clipboard events.
  const notTyping = (e: Event) => !(e.target as Element).closest?.("input, textarea");
  document.addEventListener("copy", (e) => { if (notTyping(e) && selected().length) { e.preventDefault(); setClip("copy"); } });
  document.addEventListener("cut", (e) => { if (notTyping(e) && selected().length) { e.preventDefault(); setClip("cut"); } });
  document.addEventListener("paste", (e) => { if (notTyping(e)) { e.preventDefault(); void paste(); } });

  const sc = (id: string) => labelFor(id, S.os);
  function computerItemMenu(): MenuEntry[] {
    const path = selected()[0] ?? "";
    const d = drivesByPath.get(path);
    return [
      { id: "open", label: "Open", shortcut: sc("open") },
      { id: "terminal", label: "Open in Terminal", shortcut: sc("terminal") },
      { id: "copy-path", label: "Copy path", shortcut: sc("copy-path") },
      ...(d?.removable ? [{ sep: true } as const, { id: "eject", label: `Eject “${d.name}”` }] : []),
    ];
  }
  function trashItemMenu(): MenuEntry[] {
    return [
      { id: "put-back", label: "Put back" },
      { id: "purge", label: "Delete forever…", shortcut: sc("trash"), danger: true },
      { sep: true },
      { id: "empty-trash", label: "Empty Trash…", danger: true, disabled: !S.entries.length },
    ];
  }
  function trashMenu(): MenuEntry[] {
    return [
      { id: "empty-trash", label: "Empty Trash…", danger: true, disabled: !S.entries.length },
      { id: "refresh", label: "Refresh", shortcut: sc("refresh") },
    ];
  }

  function fileMenu(): MenuEntry[] {
    if (inTrash()) return trashItemMenu();
    if (inComputer()) return computerItemMenu();
    const sel = S.visible.filter((x) => S.sel.set.has(x.path));
    const one = sel.length === 1;
    const folder = one && sel[0].kind === "dir";
    const tagged = sel.length > 0 && sel.every((x) => tags[x.path]);
    // Keyed items; Settings → Right-click menu decides their order and which ones show.
    const items = new Map<string, MenuEntry[]>([
      ["open", [{ id: "open", label: "Open", shortcut: sc("open"), disabled: !one }]],
      ["open-tab", folder ? [{ id: "open-tab", label: "Open in New Tab" }, { id: "open-window", label: "Open in New Window" }] : []],
      ["open-with", [{ id: "open-with", label: "Open with…", disabled: !one || (sel[0]?.kind === "dir" && openWithMode === "list") }]],
      ["terminal", [{ id: "terminal", label: "Open in Terminal", shortcut: sc("terminal") }]],
      ["cut", [{ id: "cut", label: "Cut", shortcut: sc("cut") }]],
      ["copy", [{ id: "copy", label: "Copy", shortcut: sc("copy") }]],
      ["paste", [{ id: "paste", label: "Paste", shortcut: sc("paste") }]],
      ["duplicate", [{ id: "duplicate", label: "Duplicate", shortcut: sc("duplicate") }]],
      // Create zip everywhere; tar.gz too on Linux (decided 2026-12-15).
      ["compress", S.os === "linux"
        ? [{ id: "compress:zip", label: "Compress to .zip" }, { id: "compress:targz", label: "Compress to .tar.gz" }]
        : [{ id: "compress:zip", label: sel.length > 1 ? `Compress ${sel.length} items` : "Compress" }]],
      ["extract", sel.some((x) => x.kind !== "dir" && isArchive(x.name)) ? [{ id: "extract", label: "Extract here" }] : []],
      ["rename", [{ id: "rename", label: "Rename", shortcut: sc("rename"), disabled: !one }]],
      ["tag", [{
        label: "Tag",
        chips: [
          ...TAG_COLORS.map((c, i) => ({ id: `tag:${c}`, color: c, aria: `Tag colour ${i + 1}`, on: sel.every((x) => tags[x.path] === c) })),
          ...(tagged ? [{ id: "tag:none", label: "None", aria: "Remove tag" }] : []),
        ],
      }]],
      ["pin", [{ id: "pin", label: folder && pins.includes(sel[0].path) ? "Unpin from sidebar" : "Pin to sidebar", disabled: !folder }]],
      ["copy-path", [{ id: "copy-path", label: sel.length > 1 ? "Copy paths" : "Copy path", shortcut: sc("copy-path") }]],
      ["trash", [{ id: "trash", label: "Move to Trash", shortcut: sc("trash"), danger: true }]],
      ["delete-forever", [{ id: "delete-forever", label: "Delete forever…", shortcut: sc("delete-forever"), danger: true }]],
    ]);
    const st = store.get();
    return arrangeMenu("file", items, st.menuFile, st.menuHidden);
  }
  function folderMenu(): MenuEntry[] {
    if (inTrash()) return trashMenu();
    if (inComputer()) return [{ id: "refresh", label: "Refresh", shortcut: sc("refresh") }];
    const items = new Map<string, MenuEntry[]>([
      ["new-folder", [{ id: "new-folder", label: "New folder", shortcut: sc("new-folder"), disabled: !!S.error }]],
      ["new-file", [{ id: "new-file", label: "New file", shortcut: sc("new-file"), disabled: !!S.error }]],
      ["paste", [{ id: "paste", label: "Paste", shortcut: sc("paste"), disabled: !!S.error }]],
      ["hidden", [{ id: "hidden", label: "Show hidden files", shortcut: sc("hidden"), checked: S.hidden }]],
      ["refresh", [{ id: "refresh", label: "Refresh", shortcut: sc("refresh") }]],
      ["terminal", [{ id: "terminal", label: "Open in Terminal", shortcut: sc("terminal") }]],
      ["pin", [{ id: "pin", label: pins.includes(S.path) ? "Unpin this folder" : "Pin this folder" }]],
      ["copy-path", [{ id: "copy-path", label: "Copy path" }]],
    ]);
    const st = store.get();
    return arrangeMenu("folder", items, st.menuFolder, st.menuHidden);
  }

  files.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    if (renaming) return;
    const el = (e.target as Element).closest<HTMLElement>(".it");
    if (el) {
      if (!S.sel.set.has(el.dataset.p!)) { S.sel = { set: new Set([el.dataset.p!]), anchor: el.dataset.p! }; syncSelection(); }
      menuAt = { x: e.clientX, y: e.clientY };
      openMenu(fileMenu(), e.clientX, e.clientY, runAction);
    } else {
      S.sel = emptySelection();
      syncSelection();
      openMenu(folderMenu(), e.clientX, e.clientY, runAction);
    }
  });
  $("#pins").addEventListener("contextmenu", (e) => {
    const b = (e.target as Element).closest<HTMLElement>("[data-pin]");
    if (!b) return;
    e.preventDefault();
    const p = b.dataset.pin!;
    openMenu([
      { id: `open-pin:${p}`, label: "Open" },
      { id: `unpin:${p}`, label: "Unpin from sidebar" },
    ], e.clientX, e.clientY, runAction);
  });
  // No browser menu anywhere else (text fields keep theirs for spelling and paste).
  document.addEventListener("contextmenu", (e) => { if (!(e.target as Element).closest("input, textarea")) e.preventDefault(); });

  function menuFromKeyboard() {
    if (isMenuOpen()) return closeMenu();
    const el = S.sel.anchor ? files.querySelector<HTMLElement>(`.it[data-p="${CSS.escape(S.sel.anchor)}"]`) : null;
    const r = (el ?? files).getBoundingClientRect();
    menuAt = { x: r.left + 24, y: r.top + 24 };
    openMenu(el ? fileMenu() : folderMenu(), menuAt.x, menuAt.y, runAction);
  }

  // ---------- start ----------
  applySettings();
  S.sort = store.get().defaultSort;
  S.dir = store.get().sortDescending ? -1 : 1;
  api.places().then(
    async (p) => {
      S.places = p;
      const st = store.get();
      const first = st.startFolder === "last" ? st.lastFolder : st.startFolder === "custom" ? st.customFolder : null;
      const ready = () => requestAnimationFrame(() => void api.markReady().catch(() => {}));
      // A second window (⌘N) opens one tab at the folder it was given and never touches saved tabs.
      const q = new URLSearchParams(location.search);
      if (q.has("w")) {
        secondWindow = true;
        tabs = [{ id: ++tabSeq, path: q.get("path") || p.home, back: [], fwd: [] }];
        renderTabs();
        if (!(await navigate(tabs[0].path, "none"))) await navigate(p.home, "none");
        return ready();
      }
      // Reopen last time's tabs (Settings → General → Reopen tabs), else one tab at the start folder.
      const saved = st.reopenTabs ? st.openTabs : [];
      if (saved.length) {
        tabs = saved.map((path) => ({ id: ++tabSeq, path, back: [], fwd: [] }));
        activeTab = Math.min(st.activeTab, tabs.length - 1);
        renderTabs();
        if (await navigate(tabs[activeTab].path, "none")) return ready();
        toast("A tab's folder is gone, so it opened Home");
        await navigate(p.home, "none");
        return ready();
      }
      tabs = [{ id: ++tabSeq, path: first ?? p.home, back: [], fwd: [] }];
      renderTabs();
      if (first && (await navigate(first, "none"))) return ready();
      if (first) toast("Your start folder is gone, so Files by Moops opened Home");
      await navigate(p.home, "none");
      ready();
    },
    (e) => toast(`Couldn’t read your places: ${asAppError(e).message}`),
  );
}
