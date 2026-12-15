import { expect, test, type Page } from "@playwright/test";

// Cut and paste with other file managers (Phase 9). The mock's system clipboard stands in for the OS.
const HOME = "/Users/sample";
const tile = (page: Page, name: string) => page.locator(`#files .it[data-p$="/${name}"]`);
const listOf = (page: Page, dir: string) =>
  page.evaluate(async (dir) => (await window.__TAURI_INTERNALS__.invoke("list_dir", { path: dir }) as { name: string }[]).map((e) => e.name), dir);

async function at(page: Page, place: string) {
  await page.goto("/");
  await expect(page.locator("#files .it").first()).toBeVisible();
  await page.locator("#places button", { hasText: place }).click();
  await expect(page.locator("#crumbs .crumb").last()).toHaveText(place);
}

test("files cut in Explorer / GNOME Files move when pasted here", async ({ page }) => {
  await at(page, "Music");
  await page.evaluate((h) => window.__mockfs!.setSystemClipboard([`${h}/Desktop/todo.md`], true), HOME);
  await page.keyboard.press("ControlOrMeta+v");
  await expect(tile(page, "todo.md")).toBeVisible();
  expect(await listOf(page, `${HOME}/Desktop`)).not.toContain("todo.md");
  await expect(page.locator(".toast").last()).toContainText("Moved");
});

test("files copied in another app are copied when pasted here", async ({ page }) => {
  await at(page, "Music");
  await page.evaluate((h) => window.__mockfs!.setSystemClipboard([`${h}/Desktop/todo.md`], false), HOME);
  await page.keyboard.press("ControlOrMeta+v");
  await expect(tile(page, "todo.md")).toBeVisible();
  expect(await listOf(page, `${HOME}/Desktop`)).toContain("todo.md");
});

test("cutting here marks the clipboard as cut for other file managers", async ({ page }) => {
  await at(page, "Desktop");
  await tile(page, "todo.md").click();
  await page.keyboard.press("ControlOrMeta+x");
  await expect.poll(() => page.evaluate(() => window.__TAURI_INTERNALS__.invoke("clipboard_read_files"))).toEqual({ paths: [`${HOME}/Desktop/todo.md`], cut: true });
  await page.keyboard.press("ControlOrMeta+c");
  await expect.poll(() => page.evaluate(() => window.__TAURI_INTERNALS__.invoke("clipboard_read_files"))).toEqual({ paths: [`${HOME}/Desktop/todo.md`], cut: false });
});

test("macOS: ⌥⌘V moves files copied elsewhere, like Finder", async ({ page }) => {
  await at(page, "Music");
  test.skip(!(await page.evaluate(() => navigator.platform.startsWith("Mac"))), "macOS shortcut");
  await page.evaluate((h) => window.__mockfs!.setSystemClipboard([`${h}/Desktop/beats.mp3`], false), HOME);
  await page.keyboard.press("Alt+Meta+KeyV");
  await expect(tile(page, "beats.mp3")).toBeVisible();
  expect(await listOf(page, `${HOME}/Desktop`)).not.toContain("beats.mp3");
});
