import { expect, test, type Page } from "@playwright/test";

// Tabs (Phase 9): folder tabs on the files card. Each keeps its own folder and history.
const tabs = (page: Page) => page.locator("#ftabs .ftab");
const active = (page: Page) => page.locator("#ftabs .ftab.on .ftl");
const crumb = (page: Page) => page.locator("#crumbs .crumb").last();
const tile = (page: Page, name: string) => page.locator(`#files .it[data-p$="/${name}"]`);
const settings = (page: Page) => page.evaluate(() => window.__mockfs!.settings());

async function start(page: Page) {
  await page.goto("/");
  await expect(page.locator("#files .it").first()).toBeVisible();
}

test("one tab to start; + and Cmd/Ctrl+T open tabs at the current folder; each tab keeps its folder", async ({ page }) => {
  await start(page);
  await expect(tabs(page)).toHaveCount(1);
  await expect(active(page)).toHaveText("Home");
  await page.locator("#ftabs .ftab-new").click();
  await expect(tabs(page)).toHaveCount(2);
  await page.locator("#places button", { hasText: "Documents" }).click();
  await expect(active(page)).toHaveText("Documents");
  await page.keyboard.press("ControlOrMeta+t");
  await expect(tabs(page)).toHaveCount(3);
  await expect(active(page)).toHaveText("Documents");
  await tabs(page).first().click();
  await expect(crumb(page)).toHaveText("Home");
  await tabs(page).nth(1).click();
  await expect(crumb(page)).toHaveText("Documents");
});

test("back and forward belong to each tab", async ({ page }) => {
  await start(page);
  await tile(page, "Music").dblclick();
  await page.keyboard.press("ControlOrMeta+t");
  await expect(page.locator("#bk")).toBeDisabled(); // the new tab has no history
  await tabs(page).first().click();
  await page.locator("#bk").click();
  await expect(crumb(page)).toHaveText("Home");
});

test("middle-click, Cmd/Ctrl+double-click and the menu open folders in new tabs", async ({ page }) => {
  await start(page);
  await tile(page, "Pictures").click({ button: "middle" });
  await expect(tabs(page)).toHaveCount(2);
  await expect(active(page)).toHaveText("Pictures");
  await tabs(page).first().click();
  await tile(page, "Music").dblclick({ modifiers: ["ControlOrMeta"] });
  await expect(active(page)).toHaveText("Music");
  await tabs(page).first().click();
  await tile(page, "Documents").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Open in New Tab" }).click();
  await expect(active(page)).toHaveText("Documents");
  await page.locator("#places button", { hasText: "Desktop" }).click({ button: "middle" });
  await expect(active(page)).toHaveText("Desktop");
  await expect(tabs(page)).toHaveCount(5);
});

test("close with ×, middle-click or Cmd/Ctrl+W; Ctrl+Tab cycles; the last tab stays", async ({ page }) => {
  await start(page);
  await page.keyboard.press("ControlOrMeta+t");
  await page.locator("#places button", { hasText: "Music" }).click();
  await page.keyboard.press("ControlOrMeta+t");
  await page.locator("#places button", { hasText: "Pictures" }).click();
  await expect(tabs(page)).toHaveCount(3);
  await page.keyboard.press("Control+Tab");
  await expect(active(page)).toHaveText("Home");
  await page.keyboard.press("Control+Shift+Tab");
  await expect(active(page)).toHaveText("Pictures");
  await page.keyboard.press("ControlOrMeta+w");
  await expect(tabs(page)).toHaveCount(2);
  await tabs(page).nth(1).locator(".ftx").click();
  await expect(tabs(page)).toHaveCount(1);
  await expect(page.locator("#ftabs .ftx")).toHaveCount(0); // nothing to close
  await page.keyboard.press("ControlOrMeta+w");
  await expect(tabs(page)).toHaveCount(1);
  // Keyboard: focus a tab and press Delete.
  await page.keyboard.press("ControlOrMeta+t");
  await page.locator("#ftabs .ftab.on [role=tab]").focus();
  await page.keyboard.press("Delete");
  await expect(tabs(page)).toHaveCount(1);
});

test("drag a tab along the row to reorder", async ({ page }) => {
  await start(page);
  await page.keyboard.press("ControlOrMeta+t");
  await page.locator("#places button", { hasText: "Music" }).click();
  const music = tabs(page).nth(1);
  const home = (await tabs(page).first().boundingBox())!;
  const m = (await music.boundingBox())!;
  await page.mouse.move(m.x + m.width / 2, m.y + m.height / 2);
  await page.mouse.down();
  await page.mouse.move(home.x + 10, m.y + m.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(page.locator("#ftabs .ftl")).toHaveText(["Music", "Home"]);
  await expect(active(page)).toHaveText("Music");
  await expect.poll(async () => (await settings(page)).openTabs).toEqual(["/Users/sample/Music", "/Users/sample"]);
});

test("tabs reopen next time, unless switched off in Settings", async ({ page }) => {
  await start(page);
  await page.keyboard.press("ControlOrMeta+t");
  await page.locator("#places button", { hasText: "Music" }).click();
  await expect.poll(async () => (await settings(page)).openTabs).toEqual(["/Users/sample", "/Users/sample/Music"]);
  const keep = () => page.evaluate(() => localStorage.setItem("mock:settings", JSON.stringify(window.__mockfs!.settings())));
  await keep();
  await page.reload();
  await expect(page.locator("#ftabs .ftl")).toHaveText(["Home", "Music"]);
  await expect(active(page)).toHaveText("Music");
  await expect(crumb(page)).toHaveText("Music");
  // Off: one tab at the start folder.
  await page.keyboard.press("ControlOrMeta+Comma");
  await page.locator("#setpage .sr").filter({ hasText: "Reopen tabs next time" }).getByRole("switch").uncheck();
  await expect.poll(async () => (await settings(page)).reopenTabs).toBe(false);
  await keep();
  await page.reload();
  await expect(tabs(page)).toHaveCount(1);
  await expect(active(page)).toHaveText("Home");
});
