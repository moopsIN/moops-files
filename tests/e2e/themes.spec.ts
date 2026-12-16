import { expect, test, type Page } from "@playwright/test";

// Runs against the dev mock (src/dev/mockfs.ts): settings live in memory; "mock:settings" preloads them.
const panel = (page: Page) => page.getByRole("dialog", { name: "Theme and settings" });
const cssVar = (page: Page, name: string) =>
  page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name);

async function openPanel(page: Page, tab?: "Presets" | "Colours" | "Shape" | "Settings") {
  await page.locator("#theme-btn").click();
  await expect(panel(page)).toBeVisible();
  if (tab) await panel(page).getByRole("tab", { name: tab }).click();
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#files .it").first()).toBeVisible();
});

test("presets recolour the app and are saved", async ({ page }) => {
  await openPanel(page);
  await panel(page).getByRole("button", { name: "Mint", exact: true }).click();
  expect(await cssVar(page, "--acc")).toBe("#2ec4a6");
  await expect(panel(page).getByRole("button", { name: "Mint", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => page.evaluate(() => window.__mockfs!.settings().theme.name)).toBe("Mint");
});

test("custom colours, corners and shadow apply live; dark colours get a readability warning", async ({ page }) => {
  await openPanel(page, "Colours");
  await panel(page).locator('[data-color="accent"]').fill("#3a1f5d");
  expect(await cssVar(page, "--acc")).toBe("#3a1f5d");
  await expect(panel(page).locator(".warn")).toHaveText("Dark text is hard to read on: Accent");
  await panel(page).getByRole("tab", { name: "Shape" }).click();
  await panel(page).locator('[data-num="radius"]').fill("4");
  expect(await cssVar(page, "--r")).toBe("4px");
  await panel(page).locator('[data-num="shadow"]').fill("3");
  expect(await cssVar(page, "--d")).toBe("3px");
  await panel(page).getByRole("tab", { name: "Presets" }).click();
  await panel(page).getByRole("button", { name: "Reset" }).click();
  expect(await cssVar(page, "--acc")).toBe("#ff5d8f");
  await panel(page).getByRole("tab", { name: "Colours" }).click();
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
  await openPanel(page, "Colours");
  await panel(page).locator('[data-color="ground"]').fill("#e0f7fa");
  await panel(page).getByRole("tab", { name: "Presets" }).click();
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
  await expect(page.locator(".toast").last()).toContainText("Not a Files by Moops theme");
});

test("settings tab: hidden files, default view and ask-before-trash", async ({ page }) => {
  await openPanel(page, "Settings");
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

test("folder colour comes from curated swatches, not a free picker", async ({ page }) => {
  await openPanel(page, "Colours");
  await expect(panel(page).locator('[data-color="folder"]')).toHaveCount(0);
  // One calm chip per row; it opens the palette, and picking closes it again.
  await expect(panel(page).getByRole("group", { name: "Folder colour" })).toHaveCount(0);
  await expect(panel(page).getByRole("button", { name: "Folder colour: Sunflower" })).toHaveAttribute("aria-expanded", "false");
  await panel(page).getByRole("button", { name: "Folder colour: Sunflower" }).click();
  const swatches = panel(page).getByRole("group", { name: "Folder colour" }).getByRole("button");
  await expect(swatches).toHaveCount(10);
  await expect(panel(page).getByRole("button", { name: "Sunflower folders" })).toHaveAttribute("aria-pressed", "true");
  await panel(page).getByRole("button", { name: "Lilac folders" }).click();
  expect(await cssVar(page, "--fold")).toBe("#c9b3ff");
  await expect(panel(page).getByRole("group", { name: "Folder colour" })).toHaveCount(0);
  await expect(panel(page).getByRole("button", { name: "Folder colour: Lilac" })).toBeVisible();
  // Escape closes an open palette before it closes the panel.
  await panel(page).getByRole("button", { name: "Folder colour: Lilac" }).click();
  await page.keyboard.press("Escape");
  await expect(panel(page).getByRole("group", { name: "Folder colour" })).toHaveCount(0);
  await expect(panel(page)).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__mockfs!.settings().theme.folder)).toBe("#c9b3ff");
});

test("four tabs, arrow keys move between them", async ({ page }) => {
  await openPanel(page);
  await expect(panel(page).getByRole("tab")).toHaveText(["Presets", "Colours", "Shape", "Settings"]);
  await expect(panel(page).getByRole("tab", { name: "Presets" })).toHaveAttribute("aria-selected", "true");
  await panel(page).getByRole("tab", { name: "Presets" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(panel(page).getByRole("tab", { name: "Colours" })).toBeFocused();
  await expect(panel(page).locator('[data-color="accent"]')).toBeVisible();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await expect(panel(page).getByRole("tab", { name: "Settings" })).toHaveAttribute("aria-selected", "true");
});
