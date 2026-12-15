import { expect, test, type Page } from "@playwright/test";

// The Computer view (This PC on Windows): your folders, then a bento card per mounted drive.
// Mock drives: "Main drive" at / (512 GB, 200 free) and "USB" at /Volumes/USB (64 GB, 40 free, removable).
const card = (page: Page, name: string) => page.locator("#files .pcd").filter({ has: page.locator(".nm", { hasText: new RegExp(`^${name}$`) }) });
const crumb = (page: Page) => page.locator("#crumbs .crumb").last();

async function start(page: Page, os = "") {
  await page.goto(os ? `/?os=${os}` : "/");
  await expect(page.locator("#files .it").first()).toBeVisible();
}
async function openComputer(page: Page) {
  await page.locator("#drives button").first().click();
  await expect(page.locator("#files .pcd").first()).toBeVisible();
}

test("named for each OS, first in the Drives group, with folders and drive groups", async ({ page }) => {
  await start(page);
  await expect(page.locator("#drives button").first()).toHaveText("Computer");
  await openComputer(page);
  await expect(crumb(page)).toHaveText("Computer");
  await expect(page.locator("#drives button").first()).toHaveClass(/\bon\b/);
  await expect(page.locator(".pcsec h3")).toHaveText(["Your folders", "Drives", "Removable drives"]);
  await expect(page.locator(".pcfold .it")).toHaveCount(6);
  await expect(card(page, "Main drive")).toContainText("200.0 GB free of 512.0 GB");
  await expect(card(page, "Main drive").getByRole("meter")).toHaveAttribute("aria-valuenow", "61");
  await expect(page.locator("#st")).toHaveText("2 drives");
  // Nothing to create, sort or show here.
  await expect(page.locator("#newdir")).toBeDisabled();
  await expect(page.locator("#sort")).toBeDisabled();
  await expect(page.locator("#notes")).toBeDisabled();

  await start(page, "windows");
  await expect(page.locator("#drives button").first()).toHaveText("This PC");
  await openComputer(page);
  await expect(crumb(page)).toHaveText("This PC");
});

test("Up from a drive's top folder lands in the Computer view; cards and folders open", async ({ page }) => {
  await start(page);
  await page.locator("#up").click(); // Home → /Users
  await page.locator("#up").click(); // → / (Main drive)
  await page.locator("#up").click(); // → Computer
  await expect(crumb(page)).toHaveText("Computer");
  await expect(page.locator("#up")).toBeDisabled();
  await card(page, "USB").dblclick();
  await expect(crumb(page)).toHaveText("USB");
  await page.locator("#up").click();
  await expect(crumb(page)).toHaveText("Computer");
  await page.locator(".pcfold .it", { hasText: "Downloads" }).dblclick();
  await expect(crumb(page)).toHaveText("Downloads");
});

test("Storage card: all drives at a glance, a row opens a drive; a selected drive shows in full", async ({ page }) => {
  await start(page);
  await openComputer(page);
  const storage = page.locator("#storec");
  await expect(storage.locator(".pill")).toHaveText("2 drives");
  await expect(storage.locator(".big")).toContainText("240.0 GB");
  await expect(storage.locator(".dlist li")).toHaveCount(2);
  await card(page, "USB").click();
  await expect(storage.locator(".pill")).toHaveText("USB");
  await expect(storage.locator(".big")).toContainText("24.0 GB"); // used
  await expect(page.locator("#selc")).toContainText("Removable drive");
  await page.locator("#files").click({ position: { x: 600, y: 440 } }); // empty space clears the selection
  await expect(storage.locator(".pill")).toHaveText("2 drives");
  await storage.locator(".dlist button", { hasText: "Main drive" }).click();
  await expect(crumb(page)).not.toHaveText("Computer");
});

test("removable drives eject from their card or the right-click menu", async ({ page }) => {
  await start(page);
  await openComputer(page);
  await card(page, "Main drive").click({ button: "right" });
  await expect(page.getByRole("menuitem", { name: /Eject/ })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await card(page, "USB").click({ button: "right" });
  await expect(page.getByRole("menuitem", { name: "Eject “USB”" })).toBeVisible();
  await page.keyboard.press("Escape");
  await card(page, "USB").getByRole("button", { name: "Eject USB" }).click();
  await expect(page.locator(".toast").last()).toContainText("Ejected USB");
  await expect(card(page, "USB")).toHaveCount(0);
  await expect(page.locator(".pcsec h3")).toHaveText(["Your folders", "Drives"]);
  expect(await page.evaluate(() => window.__mockfs!.log.ejected)).toEqual(["/Volumes/USB"]);
});

test("a drive plugged in while the view is open shows up by itself", async ({ page }) => {
  await start(page);
  await openComputer(page);
  await page.evaluate(() => window.__mockfs!.plugDrive({ name: "Camera", path: "/Volumes/Camera", total: 32e9, available: 30e9, removable: true, network: false }));
  await expect(card(page, "Camera")).toBeVisible({ timeout: 8000 });
});

test("file actions are off here, and List view shows a row per drive", async ({ page }) => {
  await start(page);
  await openComputer(page);
  await card(page, "Main drive").click();
  for (const key of ["ControlOrMeta+Shift+KeyN", "Delete", "F2", "ControlOrMeta+d", "ControlOrMeta+c"]) await page.keyboard.press(key);
  await expect(page.locator("#files .rename")).toHaveCount(0);
  await expect(page.locator("#notesc .nstat")).toHaveText("");
  await expect(page.locator("#files .pcd")).toHaveCount(2);
  await page.getByRole("button", { name: "List view" }).click();
  await expect(page.locator("#files")).toHaveClass(/\brows\b/);
  await page.keyboard.press("Escape"); // clear the selection, and measure at rest (no hover lift)
  await page.mouse.move(5, 500);
  await expect.poll(async () => {
    const a = (await card(page, "Main drive").getByRole("meter").boundingBox())!;
    const b = (await card(page, "USB").getByRole("meter").boundingBox())!;
    return Math.abs(a.x - b.x);
  }).toBeLessThan(1);
  const a = (await card(page, "Main drive").getByRole("meter").boundingBox())!;
  const b = (await card(page, "USB").getByRole("meter").boundingBox())!;
  expect(Math.abs(a.x - b.x)).toBeLessThan(2); // bars line up
});
