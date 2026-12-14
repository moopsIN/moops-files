import "@fontsource-variable/archivo";
import "./styles/tokens.css";
import "./styles/app.css";
import { startApp } from "./app";
import { currentOs, isTauri } from "./platform";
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
  const frame = mountFrame(document.querySelector<HTMLDivElement>("#app")!, os, tauri);
  startApp(frame, os, (m, o) => toaster.show(m, o));
}

void boot();
