import { expect, test, type Page } from "@playwright/test";

// Thumbnails (Phase 9): images and videos show a framed preview in Grid and Compact views.
const tile = (page: Page, name: string) => page.locator(`#files .it[data-p$="/${name}"]`);

async function pictures(page: Page) {
  await page.goto("/");
  await expect(page.locator("#files .it").first()).toBeVisible();
  await page.evaluate(async () => {
    await window.__mockfs!.addExternal("/Users/sample/Pictures", "trip.mp4", "video", 50e6, 3);
    await window.__mockfs!.addExternal("/Users/sample/Pictures", "broken.jpg", "img", 1000, 3);
  });
  await page.locator("#places button", { hasText: "Pictures" }).click();
  await expect(tile(page, "cat.jpg")).toBeVisible();
}

test("images and videos get framed previews; videos get a play badge; others keep icons", async ({ page }) => {
  await pictures(page);
  await expect(tile(page, "cat.jpg").locator(".tmb img")).toBeVisible();
  await expect(tile(page, "trip.mp4").locator(".tmb .play")).toBeVisible();
  await expect(tile(page, "Holidays").locator(".tmb")).toHaveCount(0); // folders keep their icon
  await expect(tile(page, "broken.jpg").locator(".tmb")).toHaveCount(0); // no preview → the icon stays
  await expect(tile(page, "broken.jpg").locator(".ic svg")).toBeVisible();
});

test("List view keeps icons; Compact shows previews too", async ({ page }) => {
  await pictures(page);
  await page.getByRole("button", { name: "List view" }).click();
  await expect(tile(page, "cat.jpg").locator(".tmb")).toHaveCount(0);
  await page.getByRole("button", { name: "Compact view" }).click();
  await expect(tile(page, "cat.jpg").locator(".tmb img")).toBeVisible();
});

test("the switch in quick settings turns previews off and on", async ({ page }) => {
  await pictures(page);
  await expect(tile(page, "cat.jpg").locator(".tmb")).toHaveCount(1);
  await page.locator("#theme-btn").click();
  const panel = page.getByRole("dialog", { name: "Theme and settings" });
  await panel.getByRole("tab", { name: "Settings" }).click();
  await panel.getByRole("switch", { name: "Show thumbnails" }).uncheck();
  await expect(tile(page, "cat.jpg").locator(".tmb")).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.__mockfs!.settings().thumbnails)).toBe(false);
  await panel.getByRole("switch", { name: "Show thumbnails" }).check();
  await expect(tile(page, "cat.jpg").locator(".tmb img")).toBeVisible();
});
