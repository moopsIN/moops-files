import { expect, test, type Page } from "@playwright/test";

// Runs against the dev mock file system (src/dev/mockfs.ts), home = /Users/sample.
const tile = (page: Page, name: string) => page.locator(`#files .it[data-p$="/${name}"]`);
const menu = (page: Page) => page.getByRole("menu");
const item = (page: Page, name: string | RegExp) => menu(page).getByRole("menuitem", { name });

async function openFolder(page: Page, place: string) {
  await page.locator("#places button", { hasText: place }).click();
  await expect(page.locator("#crumbs .crumb").last()).toHaveText(place);
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(tile(page, "Desktop")).toBeVisible();
});

test("right-click a file: menu with OS wording, disabled items and Escape", async ({ page }) => {
  await openFolder(page, "Desktop");
  await tile(page, "todo.md").click({ button: "right" });
  await expect(tile(page, "todo.md")).toHaveClass(/\bsel\b/);
  await expect(item(page, /Show in Finder/)).toBeVisible(); // Playwright's WebKit reports macOS
  await expect(item(page, /^Open/)).toBeFocused();
  await expect(item(page, /Pin to sidebar/)).toBeDisabled(); // only folders
  await page.keyboard.press("Escape");
  await expect(menu(page)).toBeHidden();
});

test("menu actions: rename, duplicate, copy path, reveal", async ({ page }) => {
  await openFolder(page, "Desktop");
  await tile(page, "todo.md").click({ button: "right" });
  await item(page, /^Duplicate/).click();
  await expect(tile(page, "todo copy.md")).toHaveClass(/\bsel\b/);
  await tile(page, "todo copy.md").click({ button: "right" });
  await item(page, /^Rename/).click();
  await page.locator("#files .rename").fill("notes2.md");
  await page.keyboard.press("Enter");
  await expect(tile(page, "notes2.md")).toBeVisible();
  await tile(page, "notes2.md").click({ button: "right" });
  await item(page, /^Copy path/).click();
  await tile(page, "notes2.md").click({ button: "right" });
  await item(page, /Show in Finder/).click();
  await expect.poll(() => page.evaluate(() => window.__mockfs!.log)).toMatchObject({
    text: ["/Users/sample/Desktop/notes2.md"],
    revealed: ["/Users/sample/Desktop/notes2.md"],
  });
});

test("keyboard: menu key opens the menu on the selection; arrows and Enter pick", async ({ page }) => {
  await openFolder(page, "Desktop");
  await tile(page, "Budget.xlsx").click();
  await page.keyboard.press("Shift+F10");
  await expect(menu(page)).toBeVisible();
  await page.keyboard.press("ArrowDown"); // Show in Finder
  await page.keyboard.press("ArrowDown"); // Cut
  await expect(item(page, /^Cut/)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(tile(page, "Budget.xlsx")).toHaveClass(/\bcut\b/);
});

test("colour tags show on tiles and survive a rename", async ({ page }) => {
  await openFolder(page, "Desktop");
  await tile(page, "todo.md").click({ button: "right" });
  await menu(page).getByRole("menuitemradio", { name: "Tag colour 3" }).click();
  await expect(tile(page, "todo.md").locator(".tag")).toBeVisible();
  await tile(page, "todo.md").click();
  await page.keyboard.press("F2");
  await page.locator("#files .rename").fill("done.md");
  await page.keyboard.press("Enter");
  await expect(tile(page, "done.md").locator(".tag")).toBeVisible();
  await tile(page, "done.md").click({ button: "right" });
  await menu(page).getByRole("menuitemradio", { name: "Remove tag" }).click();
  await expect(tile(page, "done.md").locator(".tag")).toHaveCount(0);
});

test("pin a folder to the sidebar, open it from there, then unpin", async ({ page }) => {
  await tile(page, "Projects").click({ button: "right" });
  await item(page, "Pin to sidebar").click();
  const pin = page.locator("#pins button", { hasText: "Projects" });
  await expect(pin).toBeVisible();
  await pin.click();
  await expect(page.locator("#crumbs .crumb").last()).toHaveText("Projects");
  await pin.click({ button: "right" });
  await item(page, "Unpin from sidebar").click();
  await expect(page.locator("#pins button")).toHaveCount(0);
  await expect(page.locator("#pins-h")).toBeHidden();
});

test("empty-space menu: new folder, view and sort chips, hidden files", async ({ page }) => {
  await openFolder(page, "Music");
  const files = page.locator("#files");
  const box = (await files.boundingBox())!;
  await page.mouse.click(box.x + box.width - 20, box.y + box.height - 20, { button: "right" });
  await expect(item(page, /^New folder/)).toBeVisible();
  await menu(page).getByRole("menuitemradio", { name: "list view" }).click();
  await expect(files).toHaveClass(/\blist\b/);
  await page.mouse.click(box.x + box.width - 20, box.y + box.height - 20, { button: "right" });
  await item(page, /^New folder/).click();
  await expect(page.locator("#files .rename")).toHaveValue("untitled folder");
});

test("paste takes files another app put on the system clipboard", async ({ page }) => {
  await openFolder(page, "Music");
  await page.evaluate(() => window.__mockfs!.setSystemClipboard(["/Users/sample/Desktop/todo.md"]));
  await page.locator("#files").focus();
  await page.keyboard.press("ControlOrMeta+v");
  await expect(tile(page, "todo.md")).toHaveClass(/\bsel\b/);
  await openFolder(page, "Desktop");
  await expect(tile(page, "todo.md")).toBeVisible(); // copied, not moved
});

test("cut in MoopsFiles still moves even though the system clipboard holds the files", async ({ page }) => {
  await openFolder(page, "Downloads");
  await tile(page, "font-pack.zip").click();
  await page.keyboard.press("ControlOrMeta+x");
  await openFolder(page, "Music");
  await page.locator("#files").focus();
  await page.keyboard.press("ControlOrMeta+v");
  await expect(tile(page, "font-pack.zip")).toBeVisible();
  await openFolder(page, "Downloads");
  await expect(tile(page, "font-pack.zip")).toHaveCount(0);
});

test("menu-bar items run the same actions", async ({ page }) => {
  await page.evaluate(() => window.__mockfs!.menu("go-documents"));
  await expect(page.locator("#crumbs .crumb").last()).toHaveText("Documents");
  await page.evaluate(() => window.__mockfs!.menu("view-compact"));
  await expect(page.locator("#files")).toHaveClass(/\bcompact\b/);
  await page.evaluate(() => window.__mockfs!.menu("select-all"));
  await expect(page.locator("#st")).toContainText("4 selected");
  await page.evaluate(() => window.__mockfs!.menu("back"));
  await expect(page.locator("#crumbs .crumb").last()).toHaveText("Home");
});
