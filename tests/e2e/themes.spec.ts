import { expect, test, type Page } from "@playwright/test";

// Runs against the dev mock (src/dev/mockfs.ts): settings live in memory; "mock:settings" preloads them.
const panel = (page: Page) => page.getByRole("dialog", { name: "Theme and settings" });
const cssVar = (page: Page, name: string) =>
  page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name);

async function openPanel(page: Page) {
  await page.locator("#theme-btn").click();
  await expect(panel(page)).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#files .it").first()).toBeVisible();
});

test("presets recolour the app and are saved", async ({ page }) => {
  await openPanel(page);
  await panel(page).getByRole("button", { name: "Mint" }).click();
  expect(await cssVar(page, "--acc")).toBe("#2ec4a6");
  await expect(panel(page).getByRole("button", { name: "Mint" })).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => page.evaluate(() => window.__mockfs!.settings().theme.name)).toBe("Mint");
});

test("custom colours, corners and shadow apply live; dark colours get a readability warning", async ({ page }) => {
  await openPanel(page);
  await panel(page).locator('[data-color="accent"]').fill("#3a1f5d");
  expect(await cssVar(page, "--acc")).toBe("#3a1f5d");
  await expect(panel(page).locator(".warn")).toHaveText("Dark text is hard to read on: Accent");
  await panel(page).locator('[data-num="radius"]').fill("4");
  expect(await cssVar(page, "--r")).toBe("4px");
  await panel(page).locator('[data-num="shadow"]').fill("3");
  expect(await cssVar(page, "--d")).toBe("3px");
  await panel(page).getByRole("button", { name: "Reset" }).click();
  expect(await cssVar(page, "--acc")).toBe("#ff5d8f");
  await expect(panel(page).locator(".warn")).toBeHidden();
});

test("appearance switch forces light or dark", async ({ page }) => {
  await openPanel(page);
  await panel(page).getByRole("button", { name: "Dark", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  const card = await page.locator(".files-card").evaluate((e) => getComputedStyle(e).backgroundColor);
  expect(card).toBe("rgb(36, 34, 44)");
  await panel(page).getByRole("button", { name: "Auto", exact: true }).click();
  await expect(page.locator("html")).not.toHaveAttribute("data-theme", /.+/);
});

test("save as theme, then delete it", async ({ page }) => {
  await openPanel(page);
  await panel(page).locator('[data-color="ground"]').fill("#e0f7fa");
  await panel(page).getByRole("button", { name: "Save as theme…" }).click();
  await panel(page).getByLabel("Theme name").fill("Seaside");
  await panel(page).getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator(".toast")).toContainText("Saved “Seaside”");
  await expect(panel(page).getByRole("button", { name: "Seaside", exact: true })).toHaveAttribute("aria-pressed", "true");
  await panel(page).getByRole("button", { name: "Seaside", exact: true }).hover();
  await panel(page).getByRole("button", { name: "Delete theme Seaside" }).click();
  await expect(panel(page).getByRole("button", { name: "Seaside", exact: true })).toHaveCount(0);
});

test("import a shared theme file, and export the current one", async ({ page }) => {
  await openPanel(page);
  await page.evaluate(() => window.__mockfs!.queueDialog("/Users/sample/Downloads/night.moopstheme.json"));
  await panel(page).getByRole("button", { name: "Import…" }).click();
  await expect(page.locator(".toast")).toContainText("Imported “Night Market”");
  expect(await cssVar(page, "--acc")).toBe("#ff6392");
  await page.evaluate(() => window.__mockfs!.queueDialog("/Users/sample/Desktop/Night Market.moopstheme.json"));
  await panel(page).getByRole("button", { name: "Export…" }).click();
  await expect.poll(() => page.evaluate(() => window.__mockfs!.log.exported)).toEqual(["/Users/sample/Desktop/Night Market.moopstheme.json"]);
  // A file that isn't a theme explains itself.
  await page.evaluate(() => window.__mockfs!.queueDialog("/Users/sample/notes.txt"));
  await panel(page).getByRole("button", { name: "Import…" }).click();
  await expect(page.locator(".toast").last()).toContainText("Not a MoopsFiles theme");
});

test("settings tab: hidden files, default view and ask-before-trash", async ({ page }) => {
  await openPanel(page);
  await panel(page).getByRole("tab", { name: "Settings" }).click();
  await panel(page).getByRole("switch", { name: "Show hidden files" }).check();
  await expect(page.locator('#files .it[data-p$="/.zshrc"]')).toBeVisible();
  await panel(page).getByRole("button", { name: "List", exact: true }).click();
  await panel(page).getByRole("switch", { name: "Ask before moving to Trash" }).check();
  await page.keyboard.press("Escape");
  await expect(panel(page)).toBeHidden();
  await page.locator("#places button", { hasText: "Music" }).click();
  await expect(page.locator("#files")).toHaveClass(/\blist\b/);
  await page.locator('#files .it[data-p$="/Lo-fi mix.mp3"]').click();
  await page.keyboard.press("Delete");
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText("Move “Lo-fi mix.mp3” to Trash?");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(page.locator('#files .it[data-p$="/Lo-fi mix.mp3"]')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__mockfs!.settings())).toMatchObject({ showHidden: true, defaultView: "list", confirmTrash: true });
});

test("starts in the last folder when asked to", async ({ page }) => {
  await page.evaluate(() => localStorage.setItem("mock:settings", JSON.stringify({
    ...window.__mockfs!.settings(), startFolder: "last", lastFolder: "/Users/sample/Projects",
  })));
  await page.reload();
  await expect(page.locator("#crumbs .crumb").last()).toHaveText("Projects");
  await page.evaluate(() => localStorage.setItem("mock:settings", JSON.stringify({
    ...window.__mockfs!.settings(), startFolder: "last", lastFolder: "/Users/sample/Gone",
  })));
  await page.reload();
  await expect(page.locator("#crumbs .crumb").last()).toHaveText("Home");
  await expect(page.locator(".toast")).toContainText("start folder is gone");
});

test("tags and pins are kept in the settings file", async ({ page }) => {
  await page.locator('#files .it[data-p$="/Projects"]').click({ button: "right" });
  await page.getByRole("menu").getByRole("menuitem", { name: "Pin to sidebar" }).click();
  await expect.poll(() => page.evaluate(() => window.__mockfs!.settings().pins)).toEqual(["/Users/sample/Projects"]);
});

test("glass background is off by default and toggles from the Theme tab", async ({ page }) => {
  await expect(page.locator("html")).not.toHaveClass(/\bglass\b/);
  await openPanel(page);
  const toggle = panel(page).getByRole("switch", { name: "Glass background" });
  await expect(toggle).not.toBeChecked();
  await toggle.check();
  await expect(page.locator("html")).toHaveClass(/\bglass\b/);
  const bg = await page.locator(".app").evaluate((e) => getComputedStyle(e).backgroundColor);
  expect(bg).toMatch(/rgba?\(.*,\s*0?\.\d+\)|color\(/); // see-through, not solid
  await expect.poll(() => page.evaluate(() => window.__mockfs!.settings().glass)).toBe(true);
  await toggle.uncheck();
  await expect(page.locator("html")).not.toHaveClass(/\bglass\b/);
  await expect.poll(() => page.evaluate(() => window.__mockfs!.settings().glass)).toBe(false);
});

test("glass background is disabled on Linux", async ({ page }) => {
  await page.goto("/?os=linux");
  await expect(page.locator("#files .it").first()).toBeVisible();
  await openPanel(page);
  await expect(panel(page).getByRole("switch", { name: /Glass background/ })).toBeDisabled();
  await expect(panel(page)).toContainText("not available on Linux");
});

test("glass stays on after toggling and survives a reload", async ({ page }) => {
  // Regression: glass appeared only for a moment after toggling, then dropped back to solid.
  await openPanel(page);
  await panel(page).getByRole("switch", { name: "Glass background" }).check();
  await page.waitForTimeout(800); // longer than any transition or debounced save
  await expect(page.locator("html")).toHaveClass(/\bglass\b/);
  const solid = await page.locator(".app").evaluate((e) => getComputedStyle(e).backgroundColor);
  expect(solid).not.toBe("rgb(255, 233, 217)"); // not the opaque Sherbet ground
  expect(await page.locator("body").evaluate((e) => getComputedStyle(e).backgroundColor)).toBe("rgba(0, 0, 0, 0)");
  await page.evaluate(() => localStorage.setItem("mock:settings", JSON.stringify(window.__mockfs!.settings())));
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/\bglass\b/);
});
