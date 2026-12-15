import { expect, test, type Page } from "@playwright/test";

// Folder notes: the card under Storage keeps a short note per folder, saved as you type.
// (The dev mock stands in for the SQLite store; the Rust tests cover the database itself.)
const tile = (page: Page, name: string) => page.locator("#files .it").filter({ has: page.locator(".nm", { hasText: new RegExp(`^${name}$`) }) });
const box = (page: Page) => page.locator("#notes");
const stored = (page: Page) => page.evaluate(() => window.__mockfs!.notes());

async function start(page: Page) {
  await page.goto("/");
  await expect(page.locator("#files .it").first()).toBeVisible();
}
async function openFolder(page: Page, name: string) {
  await page.locator("#side .nav button", { hasText: name }).first().click();
  await expect(page.locator("#crumbs .crumb").last()).toHaveText(name);
}

test("a note saves by itself and comes back when you return to the folder", async ({ page }) => {
  await start(page);
  await openFolder(page, "Desktop");
  await expect(box(page)).toBeEnabled();
  await expect(box(page)).toHaveAccessibleName("Notes for Desktop");
  await box(page).fill("Invoices go in the 2026 folder");
  await expect(page.locator("#notesc .nstat")).toHaveText("Saved");
  await expect(page.locator("#notesc .ncount")).toHaveText("30 / 300");
  expect(await stored(page)).toEqual({ "/Users/sample/Desktop": "Invoices go in the 2026 folder" });

  await openFolder(page, "Documents");
  await expect(box(page)).toHaveValue("");
  await expect(page.locator("#notesc .nwhere")).toHaveText("Documents");
  await openFolder(page, "Desktop");
  await expect(box(page)).toHaveValue("Invoices go in the 2026 folder");
});

test("leaving the folder straight away still saves; emptying a note removes it", async ({ page }) => {
  await start(page);
  await openFolder(page, "Music");
  await box(page).fill("mix tape ideas");
  await openFolder(page, "Desktop"); // before the pause-save fires
  await expect.poll(() => stored(page)).toEqual({ "/Users/sample/Music": "mix tape ideas" });
  await openFolder(page, "Music");
  await box(page).fill("");
  await box(page).blur();
  await expect.poll(() => stored(page)).toEqual({});
});

test("notes stop at 300 characters and warn near the limit", async ({ page }) => {
  await start(page);
  await box(page).fill("x".repeat(280));
  await expect(page.locator("#notesc .ncount")).toHaveClass(/near/);
  await box(page).pressSequentially("y".repeat(40));
  await expect(box(page)).toHaveValue("x".repeat(280) + "y".repeat(20));
  await expect(page.locator("#notesc .ncount")).toHaveText("300 / 300");
});

test("a note follows its folder when renamed, and typing in it doesn't trigger file shortcuts", async ({ page }) => {
  await start(page);
  await page.locator("#files .it").filter({ hasText: "Projects" }).first().dblclick();
  await expect(page.locator("#crumbs .crumb").last()).toHaveText("Projects");
  await box(page).fill("client work");
  await box(page).press("ControlOrMeta+a"); // selects the text, not the files
  await box(page).blur();
  await expect.poll(() => stored(page)).toEqual({ "/Users/sample/Projects": "client work" });
  await page.locator("#up").click();
  await tile(page, "Projects").click();
  await page.keyboard.press("F2");
  await page.locator("#files .rename").fill("Clients");
  await page.keyboard.press("Enter");
  await expect.poll(() => stored(page)).toEqual({ "/Users/sample/Clients": "client work" });
});

test("the Trash has no notes", async ({ page }) => {
  await page.goto("/?os=windows");
  await expect(page.locator("#files .it").first()).toBeVisible();
  await page.locator("#trash button").click();
  await expect(box(page)).toBeDisabled();
  await expect(box(page)).toHaveAttribute("placeholder", /aren’t kept for the Trash/);
});

test("Settings → Advanced clears all notes after asking", async ({ page }) => {
  await start(page);
  await box(page).fill("home note");
  await expect(page.locator("#notesc .nstat")).toHaveText("Saved");
  await page.keyboard.press("ControlOrMeta+Comma"); // from the notes box too
  await page.locator("#setnav").getByRole("tab", { name: "Advanced" }).click();
  const row = page.locator("#setpage .sr").filter({ hasText: "Clear all folder notes" });
  await expect(row).toContainText("1 folder has a note");
  await row.getByRole("button", { name: "Clear…" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Clear notes" }).click();
  await expect(row).toContainText("No folder has a note yet");
  await page.locator("#setpage").getByRole("button", { name: "Done" }).click();
  await expect(box(page)).toHaveValue("");
  expect(await stored(page)).toEqual({});
});

// Undo lives on the keyboard now that the Recent actions list is gone.
test("Cmd/Ctrl+Z undoes the latest action, then the one before", async ({ page }) => {
  await start(page);
  await openFolder(page, "Desktop");
  await tile(page, "todo.md").click();
  await page.keyboard.press("ControlOrMeta+d");
  await expect(tile(page, "todo copy.md")).toBeVisible();
  await tile(page, "Budget.xlsx").click();
  await page.keyboard.press("F2");
  await page.keyboard.type("Money");
  await page.keyboard.press("Enter");
  await expect(tile(page, "Money.xlsx")).toBeVisible();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(tile(page, "Budget.xlsx")).toBeVisible();
  await expect(page.locator(".toast").last()).toContainText("Undid");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(tile(page, "todo copy.md")).toHaveCount(0);
});

test("Cmd/Ctrl+Z puts a trashed item back", async ({ page }) => {
  await start(page);
  await openFolder(page, "Desktop");
  await tile(page, "beats.mp3").click();
  await page.keyboard.press("Delete");
  await expect(tile(page, "beats.mp3")).toHaveCount(0);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(tile(page, "beats.mp3")).toBeVisible();
});
