import "@fontsource-variable/archivo";
import "./styles/tokens.css";
import "./styles/app.css";
import "./styles/moops.css";
import { api } from "./api";
import { startApp } from "./app";
import { currentOs, isTauri } from "./platform";
import { takeLegacyTagsAndPins } from "./prefs";
import { createSettingsStore, DEFAULT_SETTINGS } from "./settings";
import { applyTheme } from "./theme";
import { mountMascot } from "./ui/mascot";
import { mountFrame } from "./ui/shell";
import { createToaster } from "./ui/toast";

async function boot() {
  const tauri = isTauri(); // decide before any IPC mock is installed
  if (!tauri && import.meta.env.DEV) {
    const { installMockFs } = await import("./dev/mockfs");
    installMockFs();
  }
  const os = currentOs();
  const toaster = createToaster(document.querySelector<HTMLDivElement>("#toasts")!);

  const loaded = await api.getSettings().catch(() => ({ settings: DEFAULT_SETTINGS, recovered: false }));
  const store = createSettingsStore(loaded.settings);
  const legacy = takeLegacyTagsAndPins(); // Phase 4 kept these in localStorage
  if (legacy) {
    store.update({
      tags: { ...legacy.tags, ...store.get().tags },
      pins: [...new Set([...store.get().pins, ...legacy.pins])],
    });
  }
  applyTheme(store.get().theme, store.get().appearance);

  const frame = mountFrame(document.querySelector<HTMLDivElement>("#app")!, os, tauri);
  startApp(frame, os, (m, o) => toaster.show(m, o), store);
  mountMascot(document.querySelector<HTMLElement>("#moops")!);
  document.documentElement.classList.toggle("no-moops", !store.get().showMascot);
  if (loaded.recovered) toaster.show("Your settings file was damaged, so defaults are back. The old file is saved as settings.json.bak");
  addEventListener("beforeunload", () => void store.flush());
}

void boot();
