import { expect, test, type Page } from "@playwright/test";

// Info column (Phase 9): folders and drives show how many files and folders they hold; only files show a size.
const tile = (page: Page, name: string) => page.locator(`#files .it[data-p$="/${name}"]`);
const dd = (page: Page, label: string) => page.locator("#selc dl > div").filter({ has: page.locator("dt", { hasText: new RegExp(`^${label}$`) }) }).locator("dd");

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#files .it").first()).toBeVisible();
});

test("the open folder shows its counts, not a size", async ({ page }) => {
  await expect(page.locator("#selc h2")).toHaveText(/^This folder/);
  await expect(dd(page, "Contents")).toHaveText("1 file, 7 folders"); // Home: notes.txt + 7 folders (hidden ones excluded)
  await expect(page.locator("#selc")).not.toContainText("Files size");
});

test("a selected folder shows what's inside; a selected file shows its size", async ({ page }) => {
  await tile(page, "Documents").click();
  await expect(dd(page, "Contents")).toHaveText("2 files, 2 folders");
  await expect(page.locator("#selc dt", { hasText: /^Size$/ })).toHaveCount(0);
  await tile(page, "notes.txt").click();
  await expect(dd(page, "Size")).toHaveText(/KB|B$/);
  await expect(page.locator("#selc dt", { hasText: /^Contents$/ })).toHaveCount(0);
});

test("mixed selections count files and folders; sizes only cover the files", async ({ page }) => {
  await tile(page, "Documents").click();
  await tile(page, "notes.txt").click({ modifiers: ["ControlOrMeta"] });
  await expect(dd(page, "Selected")).toHaveText("1 file, 1 folder");
  await expect(dd(page, "Files size")).toBeVisible();
  await tile(page, "notes.txt").click({ modifiers: ["ControlOrMeta"] });
  await tile(page, "Music").click({ modifiers: ["ControlOrMeta"] });
  await expect(dd(page, "Selected")).toHaveText("2 folders");
  await expect(page.locator("#selc dt", { hasText: /size/i })).toHaveCount(0);
});

test("a drive in the Computer view shows its contents and capacity", async ({ page }) => {
  await page.locator("#drives button").first().click();
  await page.locator("#files .pcd").last().click(); // USB
  await expect(dd(page, "Contents")).toHaveText(/files?|folders?|Empty/);
  await expect(dd(page, "Capacity")).toHaveText("64.0 GB");
});
