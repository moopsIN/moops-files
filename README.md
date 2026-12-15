# MoopsFiles

A friendly, colourful file manager for macOS, Windows and Linux. From v1.0 it will appear in your apps as **Files by Moops**.

Its style is half neo-brutalist and half minimal: pastel bento cards, crisp outlines, small hard shadows and quick little animations. It does the everyday jobs (browse, open, copy, move, rename, trash, compress) without the clutter, and it looks the same on every system. Moops, the mascot in the corner, reacts to what you do.

![MoopsFiles showing the Home folder, with the sidebar, the files and the info column](screenshots/01-home.png)

> **Status:** v0.7.0, feature-complete for 1.0. Packaging and installers for each OS are next (Phase 8). Until then, run it from source (see [Run it](#run-it)).

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="screenshots/02-pictures-dark.png" alt="Pictures folder in dark mode, with colour tags and a folder note"><br><sub><b>Dark mode.</b> Colour tags, and a note saved for this folder.</sub></td>
    <td width="50%"><img src="screenshots/03-documents-list-menu.png" alt="Documents in List view with the right-click menu open"><br><sub><b>List view</b> and the right-click menu, in the Mint theme.</sub></td>
  </tr>
  <tr>
    <td><img src="screenshots/04-theme-panel.png" alt="The quick theme panel with six presets"><br><sub><b>Themes.</b> Six presets, your own colours, corners and shadow.</sub></td>
    <td><img src="screenshots/05-computer.png" alt="The Computer view with folders and drive cards"><br><sub><b>Computer view.</b> Every drive at a glance, with usage bars.</sub></td>
  </tr>
  <tr>
    <td><img src="screenshots/06-this-pc-windows.png" alt="This PC on Windows with a drive selected"><br><sub><b>This PC on Windows,</b> with native window buttons and Eject for removable drives.</sub></td>
    <td><img src="screenshots/07-settings-appearance.png" alt="Settings page, Appearance section"><br><sub><b>Settings,</b> inside the main window, with search.</sub></td>
  </tr>
  <tr>
    <td><img src="screenshots/08-settings-menus-dark.png" alt="Settings page, right-click menu editor in dark mode"><br><sub><b>Make the right-click menu yours:</b> show, hide and reorder items.</sub></td>
    <td><img src="screenshots/09-compact-window.png" alt="A small window with the icon-rail sidebar and folded info cards"><br><sub><b>Small windows</b> get an icon-rail sidebar and folded info cards.</sub></td>
  </tr>
</table>

## Features

- **Views:** Grid, List and Compact, with an icon size slider. Each folder remembers its own view. Sort by name, date, size or kind, ascending or descending.
- **File operations:**
  - Open, Open with…, cut, copy and paste (works with Finder and Explorer too), duplicate, rename, new folder and new file.
  - Move to Trash or delete forever, with Undo (⌘Z / Ctrl+Z).
  - Long copies and moves show progress and can be cancelled.
- **Archives:** compress to .zip (and .tar.gz on Linux); extract .zip, .tar(.gz/.bz2/.xz) and .7z.
- **Getting around:**
  - A sidebar with places, pinned folders and drives, which collapses to icons; its groups open and close.
  - A clickable path bar, search in the current folder, back, forward and up.
  - A **Computer / This PC** view of every drive, with Eject for removable drives.
- **Info column:** details for the folder or selection, storage with a usage bar, and **Folder notes**: a short note per folder that saves as you type.
- **Themes:** six pastel presets, light and dark mode, your own colours, corners and shadow. Themes can be saved, shared and imported.
- **Settings page:**
  - Start folder, defaults, single or double click, date and size formats, hidden files and file extensions.
  - Sidebar places and their order, the right-click menu layout, your preferred terminal, open at login, density and reduced motion.
  - Export, import or reset everything.
- **Fits the system:**
  - Native window buttons on macOS, and its own buttons on Windows and Linux.
  - The macOS menu bar, Open in Terminal, and the Trash or Recycle Bin.
  - Each OS's own words: Finder, Explorer, This PC.
- **Moops:** a small mascot that blinks, dozes, and reacts to copying, deleting and errors. You can recolour or hide it.
- **Private:** everything stays on your computer. No accounts, no telemetry.

## Keyboard shortcuts

| Action | macOS | Windows / Linux |
|---|---|---|
| Copy / Cut / Paste | ⌘C / ⌘X / ⌘V | Ctrl+C / Ctrl+X / Ctrl+V |
| Duplicate | ⌘D | Ctrl+D |
| Undo | ⌘Z | Ctrl+Z |
| New folder / New file | ⇧⌘N / ⌥⌘N | Ctrl+Shift+N / Ctrl+Alt+N |
| Rename | F2 | F2 |
| Move to Trash | ⌘⌫ | Delete |
| Delete forever | ⌥⌘⌫ | Shift+Delete |
| Open | ⌘↓ | Enter |
| Back / Forward / Up | ⌘[ / ⌘] / ⌘↑ | Ctrl+[ / Ctrl+] / Ctrl+Up |
| Go to folder / Search | ⌘L / ⌘F | Ctrl+L / Ctrl+F |
| Grid / List / Compact | ⌘1 / ⌘2 / ⌘3 | Ctrl+1 / Ctrl+2 / Ctrl+3 |
| Bigger / smaller icons | ⌘+ / ⌘− | Ctrl++ / Ctrl+− |
| Show hidden files | ⇧⌘. | Ctrl+Shift+. |
| Open in Terminal | ⌥⌘T | Ctrl+Alt+T |
| Sidebar / Info panel | ⌥⌘S / ⌘I | Ctrl+Alt+S / Ctrl+I |
| Settings | ⌘, | Ctrl+, |

The full list is in Settings → Shortcuts.

## Run it

Ready-made installers arrive with v1.0. For now, run it from source. You'll need [Rust](https://rustup.rs), Node.js and the [Tauri prerequisites](https://tauri.app/start/prerequisites/):

```sh
npm install
npm run tauri dev
```

## Built with

- **[Tauri v2](https://tauri.app):** a small native app (about 10 MB) that uses the operating system's own webview.
- **Rust:**
  - File operations and the Trash or Recycle Bin.
  - Archives (`zip`, `tar`, `sevenz-rust2`).
  - The system clipboard, and folder notes in SQLite.
- **TypeScript + CSS:** the interface. Themes are CSS variables. There's no UI framework.

## Project layout

```
src/              # interface (TypeScript + CSS)
src-tauri/        # Rust: files, archives, clipboard, settings, notes, window and menus
tests/e2e/        # Playwright UI tests (WebKit)
screenshots/      # the images above
prototype/        # the original design prototype
```

## Development

| Command | What it does |
|---|---|
| `npm run tauri dev` | Run the desktop app with live reload |
| `npm run check` | Rust lint and tests, typecheck, unit tests and UI tests |
| `npm run tauri build` | Build the app and an installer for your OS |

See [CONTRIBUTING.md](CONTRIBUTING.md) for commit and testing rules.
