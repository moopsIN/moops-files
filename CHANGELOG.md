# Changelog

## 1.1.0

### New
- **Tabs.** They rise from the top of the files card, and each tab keeps its own folder and history.
  - New tab: ⌘T / Ctrl+T. Close: ⌘W / Ctrl+W. Next and previous: Ctrl+Tab and Ctrl+Shift+Tab.
  - Drag tabs to reorder them.
  - Open a folder in a new tab with a middle-click, ⌘/Ctrl + double-click, or right-click → Open in New Tab.
  - Tabs come back next time; you can turn that off in Settings.
- **New Window** (⌘N / Ctrl+N, or right-click a folder → Open in New Window). Settings stay in sync between windows.
- **Drag and drop.**
  - Drag files out to Finder, Explorer, Linux file managers, the desktop, other apps or another Files by Moops window.
  - Drop files in from anywhere: onto folders, drives, sidebar places, the path bar or a tab.
  - Like Finder and Explorer, a drop on the same drive moves and a drop on another drive copies. Hold ⌥ (macOS) or Ctrl (Windows, Linux) to copy, or ⌘ / Shift to move. Undo works.
- **Thumbnails** for images and videos in Grid and Compact views, drawn as photo cards (videos get a play button). Switch them off in quick settings or in Settings.
- **Cut and paste with other file managers.** Files cut in Explorer, GNOME Files or Dolphin move when pasted here, and the reverse works too. On macOS, ⌥⌘V moves files you copied, as in Finder.

### Changed
- The info column shows how many files and folders a folder or drive holds, instead of a size. Only files show a size.
- The Colours settings are calmer: one chip per row, and folders and pastels open a small palette.

### Removed
- Moops, the animated mascot. Its never-ending animation used about a quarter of a CPU core even when the app was idle. Without it, Files by Moops uses next to no CPU at rest. The name and icon stay.

## 1.0.0

The first release of **Files by Moops**, a friendly, colourful file manager for macOS, Windows and Linux.

### Browsing
- Grid, List and Compact views with an icon-size slider; each folder remembers its own view.
- Sort by name, date, size or kind, ascending or descending.
- Sidebar with places, pinned folders and drives; it collapses to icons, and its groups open and close.
- Clickable path bar (or type a path), back / forward / up, and search in the current folder.
- **Computer / This PC** view: your folders and every drive as cards with usage bars. Removable drives have Eject.
- 23 file kinds with their own icons; badges for shortcuts and read-only files.
- Live updates when files change, and large folders stay smooth.

### Working with files
- Open, Open with…, Open in Terminal.
- Cut, copy and paste, which also work with Finder and Explorer. Duplicate, rename, new folder and new file.
- Move to Trash or Recycle Bin, with Undo. Delete forever, with a confirmation.
- Trash view on Windows and Linux, with Put back. On macOS, the Trash opens in Finder.
- Compress to .zip (and .tar.gz on Linux); extract .zip, .tar(.gz/.bz2/.xz) and .7z.
- Undo with ⌘Z / Ctrl+Z.

### Info column
- Details for the folder or the selection.
- Storage with a usage bar; it folds to one line in short windows.
- **Folder notes**: a short note for each folder (up to 300 characters) that saves as you type.

### Make it yours
- Six pastel themes, light and dark mode, and your own colours, corners and shadow. Save, import and export themes.
- A full Settings page with search: start folder, defaults, single or double click, date and size formats, and hidden files and extensions.
- In Settings you can also change the sidebar places and their order, the right-click menu layout, your preferred terminal, open at login, density and reduced motion.
- Export, import or reset all settings.
- Colour tags and pinned folders.

### Fits the system
- Native window buttons and menu bar on macOS, and its own window buttons on Windows and Linux.
- Each OS's own words for Finder, Explorer and This PC.
- Keyboard shortcuts for everything, listed in Settings → Shortcuts.
- Everything stays on your computer. No accounts, no telemetry.

### Not in 1.0
- Installers are not code-signed yet. The README shows the one-time "open anyway" step.
- No auto-update: get new versions from the GitHub releases page.
- Network shares can't be connected from inside the app yet; shares that are already mounted show up as drives.
