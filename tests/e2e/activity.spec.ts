import { expect, test, type Page } from "@playwright/test";

// The Recent actions card sits between Storage and Moops in the info column.
const tile = (page: Page, name: string) => page.locator("#files .it").filter({ has: page.locator(".nm", { hasText: new RegExp(`^${name}$`) }) });
const card = (page: Page) => page.locator("#actc");

async function openFolder(page: Page, name: string) {
  await page.goto("/");
  await expect(page.locator("#files .it").first()).toBeVisible();
  await page.locator("#places button", { hasText: name }).click();
  await expect(page.locator("#crumbs .crumb").last()).toHaveText(name);
}

test("the card starts empty and Storage hugs its content", async ({ page }) => {
  await openFolder(page, "Desktop");
  await expect(card(page).locator("h2")).toHaveText("Recent actions");
  await expect(card(page)).toContainText("Things you do here show up");
  const storage = await page.locator("#storec").boundingBox();
  const act = await card(page).boundingBox();
  // Storage no longer stretches; the new card takes the spare height.
  expect(storage!.height).toBeLessThan(220);
  expect(act!.height).toBeGreaterThan(storage!.height);
});

test("the card has no clipboard section; copying alone adds nothing", async ({ page }) => {
  await openFolder(page, "Desktop");
  await tile(page, "todo.md").click();
  await page.keyboard.press("ControlOrMeta+c");
  await expect(page.locator(".toast")).toContainText("Copied");
  await expect(card(page)).not.toContainText("Clipboard");
  await expect(card(page).getByRole("button", { name: "Paste here" })).toHaveCount(0);
  await expect(card(page).locator(".log li")).toHaveCount(0);
});

test("Undo on a paste removes the copies", async ({ page }) => {
  await openFolder(page, "Desktop");
  await tile(page, "todo.md").click();
  await page.keyboard.press("ControlOrMeta+c");
  await page.locator("#places button", { hasText: "Documents" }).click();
  await expect(page.locator("#crumbs .crumb").last()).toHaveText("Documents");
  await page.keyboard.press("ControlOrMeta+v");
  await expect(tile(page, "todo.md")).toBeVisible();
  await card(page).locator(".log li").first().getByRole("button", { name: "Undo" }).click();
  await expect(tile(page, "todo.md")).toHaveCount(0);
  await expect(card(page).locator(".log li").first()).toHaveClass(/undone/);
});

test("Undo puts a trashed item back", async ({ page }) => {
  await openFolder(page, "Desktop");
  await tile(page, "beats.mp3").click();
  await page.keyboard.press("Delete");
  await expect(tile(page, "beats.mp3")).toHaveCount(0);
  await expect(card(page).locator(".log li").first()).toContainText("beats.mp3");
  await card(page).getByRole("button", { name: "Undo" }).click();
  await expect(tile(page, "beats.mp3")).toBeVisible();
  await expect(card(page).getByRole("button", { name: "Undo" })).toHaveCount(0);
});

test("Cmd/Ctrl+Z undoes the latest rename, then the action before it", async ({ page }) => {
  await openFolder(page, "Desktop");
  await tile(page, "todo.md").click();
  await page.keyboard.press("ControlOrMeta+d");
  await expect(tile(page, "todo copy.md")).toBeVisible();
  await tile(page, "Budget.xlsx").click();
  await page.keyboard.press("F2");
  await page.keyboard.type("Money");
  await page.keyboard.press("Enter");
  await expect(tile(page, "Money.xlsx")).toBeVisible();
  await expect(card(page).locator(".log li")).toHaveCount(2);

  await page.keyboard.press("ControlOrMeta+z");
  await expect(tile(page, "Budget.xlsx")).toBeVisible();
  await expect(tile(page, "Money.xlsx")).toHaveCount(0);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(tile(page, "todo copy.md")).toHaveCount(0);
  await expect(card(page).locator(".log li.undone")).toHaveCount(2);
});
