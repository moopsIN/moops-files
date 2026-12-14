import { expect, test, type Page } from "@playwright/test";

// Runs against the dev mock file system (src/dev/mockfs.ts), home = /Users/sample.
const tile = (page: Page, name: string) => page.locator(`#files .it[data-p$="/${name}"]`);
const names = (page: Page) => page.locator("#files .it .nm").allTextContents();

async function openFolder(page: Page, place: string) {
  await page.locator("#places button", { hasText: place }).click();
  await expect(page.locator("#crumbs .crumb").last()).toHaveText(place);
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(tile(page, "Desktop")).toBeVisible();
});

test("+ Folder creates “untitled folder” and starts renaming it", async ({ page }) => {
  await openFolder(page, "Documents");
  await page.getByRole("button", { name: "New folder" }).click();
  const input = page.locator("#files .rename");
  await expect(input).toBeFocused();
  await expect(input).toHaveValue("untitled folder");
  await input.fill("Invoices");
  await input.press("Enter");
  await expect(tile(page, "Invoices")).toHaveClass(/\bsel\b/);
  // A second new folder gets a free name.
  await page.keyboard.press("ControlOrMeta+Shift+n");
  await expect(page.locator("#files .rename")).toHaveValue("untitled folder");
  await page.keyboard.press("Escape");
  await expect(tile(page, "untitled folder")).toBeVisible();
});

test("F2 renames in place; clashes and bad names explain themselves", async ({ page }) => {
  await openFolder(page, "Desktop");
  await tile(page, "todo.md").click();
  await page.keyboard.press("F2");
  const input = page.locator("#files .rename");
  // The extension is not selected, so typing replaces just the name.
  await page.keyboard.type("tasks");
  await page.keyboard.press("Enter");
  await expect(tile(page, "tasks.md")).toBeVisible();
  await tile(page, "tasks.md").click();
  await page.keyboard.press("F2");
  await input.fill("Budget.xlsx");
  await input.press("Enter");
  await expect(page.locator(".toast")).toContainText("already exists");
  await expect(tile(page, "tasks.md")).toBeVisible();
  await tile(page, "tasks.md").click();
  await page.keyboard.press("F2");
  await page.locator("#files .rename").fill("a/b");
  await page.keyboard.press("Enter");
  await expect(page.locator(".toast").last()).toContainText("can’t contain");
});

test("copy and paste into another folder, then paste again makes a copy name", async ({ page }) => {
  await openFolder(page, "Desktop");
  await tile(page, "todo.md").click();
  await page.keyboard.press("ControlOrMeta+c");
  await expect(page.locator("#st2")).toHaveText("Copied: todo.md");
  await openFolder(page, "Documents");
  await page.locator("#files").focus();
  await page.keyboard.press("ControlOrMeta+v");
  await expect(tile(page, "todo.md")).toHaveClass(/\bsel\b/);
  await page.keyboard.press("ControlOrMeta+v");
  await expect(tile(page, "todo copy.md")).toBeVisible();
  await openFolder(page, "Desktop");
  await expect(tile(page, "todo.md")).toBeVisible(); // original still there
});

test("cut dims the items and paste moves them", async ({ page }) => {
  await openFolder(page, "Downloads");
  await tile(page, "wallpaper.jpg").click();
  await page.keyboard.press("ControlOrMeta+x");
  await expect(tile(page, "wallpaper.jpg")).toHaveClass(/\bcut\b/);
  await openFolder(page, "Pictures");
  await page.locator("#files").focus();
  await page.keyboard.press("ControlOrMeta+v");
  await expect(tile(page, "wallpaper.jpg")).toBeVisible();
  await expect(page.locator("#st2")).toHaveText(""); // clipboard cleared after a move
  await openFolder(page, "Downloads");
  await expect(tile(page, "wallpaper.jpg")).toHaveCount(0);
});

test("a folder can’t be pasted inside itself", async ({ page }) => {
  await tile(page, "Projects").click();
  await page.keyboard.press("ControlOrMeta+x");
  await tile(page, "Projects").dblclick();
  await page.locator("#files").focus();
  await page.keyboard.press("ControlOrMeta+v");
  await expect(page.locator(".toast").last()).toContainText("can’t go inside itself");
});

test("duplicate makes a copy next to the original", async ({ page }) => {
  await openFolder(page, "Music");
  await tile(page, "Lo-fi mix.mp3").click();
  await page.keyboard.press("ControlOrMeta+d");
  await expect(tile(page, "Lo-fi mix copy.mp3")).toHaveClass(/\bsel\b/);
});

test("Delete moves to Trash and Undo brings it back", async ({ page }) => {
  await openFolder(page, "Desktop");
  await tile(page, "invoice-0931.pdf").click();
  await page.keyboard.press("Delete");
  await expect(tile(page, "invoice-0931.pdf")).toHaveCount(0);
  const toast = page.locator(".toast", { hasText: "to Trash" });
  await expect(toast).toBeVisible();
  await toast.getByRole("button", { name: "Undo" }).click();
  await expect(tile(page, "invoice-0931.pdf")).toHaveClass(/\bsel\b/);
});

test("delete forever asks first; Cancel keeps the file", async ({ page }) => {
  await openFolder(page, "Desktop");
  await tile(page, "beats.mp3").click();
  await page.keyboard.press("Shift+Delete");
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText("Delete “beats.mp3” forever?");
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Enter"); // Enter on the focused Cancel does not delete
  await expect(dialog).toBeHidden();
  await expect(tile(page, "beats.mp3")).toBeVisible();
  await tile(page, "beats.mp3").click();
  await page.keyboard.press("Shift+Delete");
  await page.getByRole("button", { name: "Delete forever" }).click();
  await expect(tile(page, "beats.mp3")).toHaveCount(0);
});

test("double-click and Enter open files with the default app", async ({ page }) => {
  await openFolder(page, "Desktop");
  await tile(page, "todo.md").dblclick();
  await tile(page, "Budget.xlsx").click();
  await page.keyboard.press("Enter");
  await expect.poll(() => page.evaluate(() => window.__mockfs!.log.opened)).toEqual([
    "/Users/sample/Desktop/todo.md",
    "/Users/sample/Desktop/Budget.xlsx",
  ]);
  // Reveal (Cmd/Ctrl+Shift+R) is the browser's hard-reload shortcut, so it is tested
  // through the context menu in Phase 4 instead.
});

test("the folder refreshes when another app adds a file, keeping the selection", async ({ page }) => {
  await openFolder(page, "Music");
  await tile(page, "Lo-fi mix.mp3").click();
  await page.evaluate(() => window.__mockfs!.addExternal("/Users/sample/Music", "new-song.txt"));
  await expect(tile(page, "new-song.txt")).toBeVisible();
  await expect(tile(page, "Lo-fi mix.mp3")).toHaveClass(/\bsel\b/);
  expect(await names(page)).toEqual(["Lo-fi mix.mp3", "new-song.txt"]);
});
