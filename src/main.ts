// App entry. Phase 1 mounts the real shell here.
import "@fontsource-variable/archivo";
import "./styles/tokens.css";

const app = document.querySelector<HTMLDivElement>("#app");
if (app) app.textContent = "MoopsFiles";
