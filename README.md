# MoopsFiles

A file manager for macOS, Windows and Linux that keeps things simple and lets you change its colours.

MoopsFiles looks the same on every platform. Its style is half neo-brutalist and half minimal: pastel bento cards, crisp outlines, small hard shadows and small, quick animations. It covers the everyday jobs (browse, open, cut, copy, paste, rename, trash) without the clutter.

> **Status:** early design stage. This repo contains an interactive HTML prototype. Work on the desktop app (Rust + Tauri) has not started yet.

## Try the prototype

Open [`prototype/index.html`](prototype/index.html) in any modern browser. It needs no build step or installation. It uses sample files only and never touches your real file system.

Things to try:

- Double-click folders to open them, and use the back, forward and up buttons or the path bar to move around.
- Switch between **Grid**, **List** and **Compact** views, and resize icons with the slider.
- Right-click a file for **Cut / Copy / Paste / Duplicate / Rename / Tag / Pin / Move to Trash**.
- Right-click empty space for **New folder / New file / View / Sort / Show hidden files**.
- Open the **Theme** panel (palette button, top right) to pick a preset or set your own colours, corners and shadow depth.

### Keyboard shortcuts

| Action | macOS | Windows / Linux |
|---|---|---|
| Copy / Cut / Paste | ⌘C / ⌘X / ⌘V | Ctrl+C / Ctrl+X / Ctrl+V |
| Select all | ⌘A | Ctrl+A |
| Duplicate | ⌘D | Ctrl+D |
| New folder | ⌘⇧N | Ctrl+Shift+N |
| Rename | F2 | F2 |
| Move to Trash | ⌘⌫ | Delete |
| Open | Enter | Enter |
| Back | Backspace | Backspace |
| Grid / List / Compact | ⌘1 / ⌘2 / ⌘3 | Ctrl+1 / Ctrl+2 / Ctrl+3 |
| Bigger / smaller icons | ⌘+ / ⌘− | Ctrl++ / Ctrl+− |
| Show hidden files | ⌘⇧. | Ctrl+Shift+. |

## Planned features (v1)

- **Same look everywhere:** a custom title bar, bundled icons and font, and native window buttons on macOS.
- **Views:** Grid, List and Compact, with adjustable sizes, sorting, and a view remembered for each folder.
- **Themes:** pastel presets, plus a custom editor for colours, corners and shadow depth. Themes are saved as shareable `.json` files.
- **File operations:** open with the default app, cut/copy/paste that works with Finder and Explorer, rename, new folder or file, and move to the system Trash or Recycle Bin.
- **Navigation:** sidebar places, pinned folders, a clickable path bar, back/forward/up, and search within the current folder.
- **Menus:** themed right-click menus and a native menu bar with the standard shortcuts.
- **Adaptive layout:** the side panels collapse as the window gets narrower, and only the file list scrolls.

Later: tabs, drag and drop, previews and thumbnails, undo history, and zip/unzip.

## Planned tech stack

- **[Tauri v2](https://tauri.app):** a small native app (~10 MB) that uses the operating system's own webview.
- **Rust:** file operations, the system clipboard (`clipboard-rs`), and the Trash or Recycle Bin (`trash`).
- **HTML/CSS/JS:** the UI. Themes are CSS variables.

## Project layout

```
prototype/
  index.html    # single-file interactive design prototype
```

The Tauri app (`src-tauri/` and `src/`) will be added once development starts.
