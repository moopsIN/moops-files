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

test("each card takes its picture's shape, within a minimum and maximum", async ({ page }) => {
  await pictures(page);
  await page.evaluate(async () => {
    for (const n of ["sunset.jpg", "portrait.png", "trip.mp4"]) await window.__mockfs!.addExternal("/Users/sample/Pictures", n, n.endsWith("mp4") ? "video" : "img", 3e6, 2);
  });
  await page.locator("#places button", { hasText: "Home" }).click();
  await page.locator("#places button", { hasText: "Pictures" }).click();
  const shapes = new Set<string>();
  for (const n of ["cat.jpg", "sunset.jpg", "portrait.png", "trip.mp4"]) {
    const card = tile(page, n).locator(".tmb");
    await expect(card.locator("img")).toBeVisible();
    const c = (await card.boundingBox())!;
    const ic = (await tile(page, n).locator(".ic").boundingBox())!;
    expect(c.width).toBeLessThanOrEqual(ic.width + 1); // never bigger than the icon area
    expect(c.height).toBeLessThanOrEqual(ic.height + 1);
    expect(c.width).toBeGreaterThanOrEqual(ic.width * 0.4); // never a sliver
    expect(c.height).toBeGreaterThanOrEqual(ic.height * 0.4);
    shapes.add((c.width / c.height).toFixed(1));
  }
  expect(shapes.size).toBeGreaterThan(1); // not all the same shape
});
