import { defineConfig, devices } from "@playwright/test";

// UI tests run against the Vite dev server in WebKit, the engine behind
// the macOS (WKWebView) and Linux (WebKitGTK) app windows.
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: "http://localhost:1420",
    viewport: { width: 1280, height: 820 },
  },
  projects: [{ name: "webkit", use: { ...devices["Desktop Safari"], viewport: { width: 1280, height: 820 } } }],
  webServer: {
    command: "npm run dev",
    url: "http://localhost:1420",
    reuseExistingServer: true,
  },
});
