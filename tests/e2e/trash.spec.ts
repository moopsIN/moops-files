import { expect, test, type Page } from "@playwright/test";

// Dev mock: macOS by default ("native" Trash = Finder); ?os=windows or ?os=linux gives the in-app view.
// The mock Trash starts with old-draft.docx (from Documents) and blurry.jpg (from Pictures).
const tile = (page: Page, name: string) => page.locator("#files .it").filter({ has: page.locator(".nm", { hasText: new RegExp(`^${name}$`) }) });
const trashBtn = (page: Page) => page.locator("#trash button");

async function start(page: Page, os?: string) {
  await page.goto(os ? `/?os=${os}` : "/");
  await expect(page.locator("#files .it").first()).toBeVisible();
}

test("macOS: the Trash button opens the Trash in Finder and stays put", async ({ page }) => {
  await start(page);
  await trashBtn(page).click();
  await expect(page.locator(".toast")).toContainText("Opened the Trash in Finder");
  expect(await page.evaluate(() => window.__mockfs!.log.systemTrash)).toBe(1);
  await expect(page.locator("#crumbs .crumb").last()).toHaveText("Home");
});

for (const os of ["windows", "linux"]) {
  test(`${os}: the Trash opens inside MoopsFiles with where each item came from`, async ({ page }) => {
    await start(page, os);
    await trashBtn(page).click();
    await expect(page.locator("#crumbs .crumb")).toHaveText(["Trash"]);
    await expect(trashBtn(page)).toHaveClass(/\bon\b/);
    await expect(page.locator("#st")).toContainText("2 items in Trash");
    await expect(page.getByRole("button", { name: "New folder" })).toBeDisabled();
    await tile(page, "old-draft.docx").click();
    await expect(page.locator("#selc")).toContainText("/Users/sample/Documents/old-draft.docx");
  });
}

test("put back returns an item to its original folder", async ({ page }) => {
  await start(page, "windows");
  await trashBtn(page).click();
  await tile(page, "old-draft.docx").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Put back" }).click();
  await expect(page.locator(".toast")).toContainText("Put back");
  await expect(tile(page, "old-draft.docx")).toHaveCount(0);
  await page.locator("#places button", { hasText: "Documents" }).click();
  await expect(tile(page, "old-draft.docx")).toBeVisible();
});

test("Delete in the Trash deletes forever, after asking", async ({ page }) => {
  await start(page, "windows");
  await trashBtn(page).click();
  await tile(page, "blurry.jpg").click();
  await page.keyboard.press("Delete");
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText("Delete “blurry.jpg” forever?");
  await dialog.getByRole("button", { name: "Delete forever" }).click();
  await expect(tile(page, "blurry.jpg")).toHaveCount(0);
  await expect(page.locator("#st")).toContainText("1 item in Trash");
});

test("Empty Trash clears it after confirming; copy, rename and new folder are off in the Trash", async ({ page }) => {
  await start(page, "linux");
  await trashBtn(page).click();
  await tile(page, "blurry.jpg").click();
  await page.keyboard.press("ControlOrMeta+c");
  await expect(page.locator("#st2")).toHaveText("");
  await page.keyboard.press("F2");
  await expect(page.locator("#files .rename")).toHaveCount(0);
  const box = (await page.locator("#files").boundingBox())!;
  await page.mouse.click(box.x + box.width - 20, box.y + box.height - 20, { button: "right" });
  await page.getByRole("menuitem", { name: "Empty Trash…" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Empty Trash" }).click();
  await expect(page.locator(".empty")).toContainText("Trash is empty");
});

test("things moved to Trash in MoopsFiles show up in the Trash view", async ({ page }) => {
  await start(page, "windows");
  await page.locator("#places button", { hasText: "Music" }).click();
  await tile(page, "Lo-fi mix.mp3").click();
  await page.keyboard.press("Delete");
  await expect(tile(page, "Lo-fi mix.mp3")).toHaveCount(0);
  await trashBtn(page).click();
  await expect(tile(page, "Lo-fi mix.mp3")).toBeVisible();
});
