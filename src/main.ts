import "@fontsource-variable/archivo";
import "./styles/tokens.css";
import "./styles/app.css";
import { currentOs, isTauri } from "./platform";
import { mountShell } from "./ui/shell";
import { createToaster } from "./ui/toast";

const root = document.querySelector<HTMLDivElement>("#app")!;
const toasts = document.querySelector<HTMLDivElement>("#toasts")!;
const toaster = createToaster(toasts);

mountShell(
  root,
  { os: currentOs(), tauri: isTauri(), toast: (m) => toaster.show(m) },
  { view: "grid", size: 88 },
);
