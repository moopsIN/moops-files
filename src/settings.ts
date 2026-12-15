// The settings store: loaded once from Rust, changed in memory, saved shortly after each change.
import { api, type Settings } from "./api";
import { DEFAULT_THEME } from "./theme";

export const DEFAULT_SETTINGS: Settings = {
  version: 1, appearance: "auto", theme: DEFAULT_THEME, defaultView: "grid", defaultSize: 88,
  startFolder: "home", customFolder: null, lastFolder: null, showHidden: false, confirmTrash: false, showMascot: true, sidebarCollapsed: false, closedGroups: [],
  defaultSort: "name", sortDescending: false, foldersFirst: true, openOn: "double", dateFormat: "short", sizeUnits: "binary",
  showExtensions: true, watchFolders: true, hiddenPlaces: [], placeOrder: [], showDrives: true,
  motion: "system", density: "comfortable", menuFile: [], menuFolder: [], menuHidden: [], terminal: "auto", thumbnails: true, reopenTabs: true, openTabs: [], activeTab: 0, 
  tags: {}, pins: [],
};

export interface SettingsStore {
  get: () => Settings;
  update: (patch: Partial<Settings>) => void;
  flush: () => Promise<void>;
  /** Take settings saved by another window, without saving them again. */
  adopt: (next: Settings) => void;
}

export function createSettingsStore(initial: Settings, save: (s: Settings) => Promise<unknown> = api.saveSettings, delayMs = 400): SettingsStore {
  let current = initial;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const flush = async () => {
    clearTimeout(timer);
    timer = undefined;
    await save(current).catch(() => {}); // a failed save keeps the in-memory settings; the next change retries
  };
  return {
    get: () => current,
    update(patch) {
      current = { ...current, ...patch };
      clearTimeout(timer);
      timer = setTimeout(() => void flush(), delayMs);
    },
    flush,
    adopt(next) {
      current = { ...next, openTabs: current.openTabs, activeTab: current.activeTab }; // tabs stay per window
    },
  };
}
