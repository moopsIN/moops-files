import { expect, test, type Page } from "@playwright/test";

// Runs against the dev mock file system (src/dev/mockfs.ts), home = /Users/sample.
const tile = (page: Page, name: string) => page.locator(`#files .it[data-p$="/${name}"]`);
const names = (page: Page) => page.locator("#files .it .nm").allTextContents();
const crumbs = (page: Page) => page.locator("#crumbs .crumb").allTextContents();

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(tile(page, "Desktop")).toBeVisible();
});

test("starts at Home with folders first and hidden files hidden", async ({ page }) => {
  expect(await crumbs(page)).toEqual(["Home"]);
  expect(await names(page)).toEqual(["Desktop", "Documents", "Downloads", "Music", "Pictures", "Private", "Projects", "notes.txt"]);
  await expect(page.locator("#st")).toContainText("2 hidden");
  await expect(page.locator("#places button.on")).toHaveText(/Home/);
});

test("double-click opens folders; back, forward and up work", async ({ page }) => {
  await tile(page, "Documents").dblclick();
  await expect(page.locator("#crumbs")).toContainText("Documents");
  await tile(page, "Receipts").dblclick();
  expect(await crumbs(page)).toEqual(["Home", "Documents", "Receipts"]);
  await page.getByRole("button", { name: "Back" }).click();
  expect(await crumbs(page)).toEqual(["Home", "Documents"]);
  await page.getByRole("button", { name: "Forward" }).click();
  expect(await crumbs(page)).toEqual(["Home", "Documents", "Receipts"]);
  await page.getByRole("button", { name: "Up one folder" }).click();
  await page.getByRole("button", { name: "Up one folder" }).click();
  expect(await crumbs(page)).toEqual(["Home"]);
});

test("path bar crumbs and sidebar places navigate", async ({ page }) => {
  await page.locator("#places button", { hasText: "Pictures" }).click();
  await tile(page, "Holidays").dblclick();
  await page.locator("#crumbs .crumb", { hasText: "Pictures" }).click();
  await expect(tile(page, "Holidays")).toBeVisible();
  await page.locator("#drives button", { hasText: "USB" }).click();
  expect(await crumbs(page)).toEqual(["/", "Volumes", "USB"]);
  await expect(page.locator("#storec .pill")).toHaveText("USB");
});

test("type a path (Cmd/Ctrl+L or click the empty path bar); bad paths toast and stay put", async ({ page }) => {
  await page.keyboard.press("ControlOrMeta+l");
  await page.locator("#pathin").fill("~/Projects/MoopsFiles");
  await page.keyboard.press("Enter");
  expect(await crumbs(page)).toEqual(["Home", "Projects", "MoopsFiles"]);
  const box = (await page.locator("#crumbs").boundingBox())!;
  await page.mouse.click(box.x + box.width - 6, box.y + box.height / 2); // empty part of the path bar
  await page.locator("#pathin").fill("~/nope");
  await page.keyboard.press("Enter");
  await expect(page.locator(".toast")).toContainText("Can’t find");
  await page.keyboard.press("Escape");
  expect(await crumbs(page)).toEqual(["Home", "Projects", "MoopsFiles"]);
});

test("a folder without permission shows a friendly error", async ({ page }) => {
  await tile(page, "Private").dblclick();
  await expect(page.locator(".empty")).toContainText("doesn’t have permission");
  expect(await crumbs(page)).toEqual(["Home", "Private"]);
});

test("sort, hidden toggle and search", async ({ page }) => {
  await tile(page, "Downloads").dblclick();
  await page.locator("#sort").selectOption("size");
  await expect.poll(() => names(page)).toEqual(["Huge folder", "Many files", "evil.zip", "wallpaper.jpg", "font-pack.zip", "podcast-ep12.mp3", "installer.dmg"]);
  await page.getByRole("button", { name: "List view" }).click();
  await page.locator(".lh button", { hasText: "Size" }).click(); // flip to descending
  expect(await names(page)).toEqual(["Many files", "Huge folder", "installer.dmg", "podcast-ep12.mp3", "font-pack.zip", "wallpaper.jpg", "evil.zip"]);
  await page.locator("#places button", { hasText: "Home" }).click();
  await page.getByRole("button", { name: "Show hidden files" }).click();
  await expect(tile(page, ".zshrc")).toBeVisible();
  await expect(tile(page, "Library")).toBeVisible();
  await page.locator("#q").fill("DOC");
  expect(await names(page)).toEqual(["Documents"]);
  await page.locator("#q").fill("zzz");
  await expect(page.locator(".empty")).toContainText("Nothing matches");
});

test("selection: click, toggle, range, select all, arrows, Enter opens", async ({ page }) => {
  await tile(page, "Desktop").click();
  await expect(page.locator("#selc .ttl")).toHaveText("Desktop");
  await expect(page.locator("#selc")).toContainText("7 files, 1 folder"); // counted lazily; folders show counts, not a size
  await tile(page, "Music").click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator("#selc .ttl")).toHaveText("2 items selected");
  await tile(page, "Documents").click();
  await tile(page, "Pictures").click({ modifiers: ["Shift"] });
  await expect(page.locator("#st")).toContainText("4 selected");
  await page.keyboard.press("ControlOrMeta+a");
  await expect(page.locator("#st")).toContainText("8 selected");
  await page.keyboard.press("Escape");
  await expect(page.locator("#selc h2")).toHaveText(/^This folder/) // (a folded-card summary may follow in short windows);
  await page.locator("#files").focus();
  await page.keyboard.press("ArrowDown"); // first item
  await page.keyboard.press("ArrowRight");
  await expect(page.locator(".it.sel .nm")).toHaveText("Documents");
  await page.keyboard.press("Enter");
  expect(await crumbs(page)).toEqual(["Home", "Documents"]);
});

test("view and size are remembered per folder; new folders use the default view", async ({ page }) => {
  await page.getByRole("button", { name: "List view" }).click();
  await tile(page, "Documents").dblclick();
  await expect(page.locator("#files")).toHaveClass(/\bgrid\b/); // default view from settings
  await page.getByRole("button", { name: "Compact view" }).click();
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page.locator("#files")).toHaveClass(/\blist\b/); // Home kept its own
  await page.getByRole("button", { name: "Forward" }).click();
  await expect(page.locator("#files")).toHaveClass(/\bcompact\b/);
  await page.reload();
  await expect(page.locator("#files")).toHaveClass(/\blist\b/);
});

test("big folders render only what's on screen, and every item is still reachable", async ({ page }) => {
  await page.locator("#places button", { hasText: "Downloads" }).click();
  const t0 = Date.now();
  await tile(page, "Huge folder").dblclick();
  await expect(tile(page, "log-00001.txt")).toBeVisible();
  const openMs = Date.now() - t0;
  expect(openMs, "10,000-file folder opens in under 1.5 s").toBeLessThan(1500);
  await expect(page.locator("#st")).toContainText("10000 items");
  expect(await page.locator("#files .it").count()).toBeLessThan(600); // windowed, not 10,000 nodes
  // Keyboard reaches the far end; End jumps to the last item and brings it into view.
  await page.locator("#files").focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("End");
  await expect(tile(page, "log-10000.txt")).toBeInViewport();
  await expect(tile(page, "log-10000.txt")).toHaveClass(/\bsel\b/);
  // Scrolling to the middle draws the middle.
  await page.locator("#files").evaluate((el) => { el.scrollTop = el.scrollHeight / 2; });
  await expect(page.locator("#files .it").first()).not.toHaveAttribute("data-p", /log-00001/);
  // Select all covers every item, rendered or not.
  await page.keyboard.press("ControlOrMeta+a");
  await expect(page.locator("#st")).toContainText("10000 selected");
  // List view and bigger icons still work when windowed.
  await page.getByRole("button", { name: "List view" }).click();
  await page.locator("#sz").fill("140");
  await page.keyboard.press("Home");
  await expect(tile(page, "log-00001.txt")).toBeInViewport();
});

test("slow folders show an Opening… status until they load", async ({ page }) => {
  await page.evaluate(() => window.__mockfs!.slow("/Users/sample/Pictures"));
  await page.locator("#places button", { hasText: "Pictures" }).click();
  await expect(page.locator(".loading")).toHaveText("Opening Pictures…");
  await expect(tile(page, "Holidays")).toBeVisible();
  await expect(page.locator(".loading")).toHaveCount(0);
});

test("if the open folder is deleted elsewhere, MoopsFiles goes up a level", async ({ page }) => {
  await tile(page, "Documents").dblclick();
  await tile(page, "Receipts").dblclick();
  await page.evaluate(() => window.__mockfs!.removeExternal("/Users/sample/Documents/Receipts"));
  await expect(page.locator("#crumbs .crumb").last()).toHaveText("Documents");
  await expect(page.locator(".toast")).toContainText("“Receipts” was moved or deleted");
});

test("an unreadable folder offers a way home", async ({ page }) => {
  await tile(page, "Private").dblclick();
  await page.locator(".empty").getByRole("button", { name: "Go to Home" }).click();
  expect(await crumbs(page)).toEqual(["Home"]);
});

test("icons: special folders get emblems, links and read-only files get badges", async ({ page }) => {
  // Home → Downloads has the downloads emblem in its lid (an arrow path), plain folders don't.
  const lid = (name: string) => tile(page, name).locator(".lid g");
  await expect(lid("Downloads")).toHaveCount(1);
  await expect(lid("Private")).toHaveCount(0);
  await tile(page, "Desktop").dblclick();
  await expect(tile(page, "Moodboard").locator(".badge")).toHaveAttribute("title", "Shortcut");
  await page.locator("#places button", { hasText: "Documents" }).click();
  await expect(tile(page, "CV.pdf").locator(".badge")).toHaveAttribute("title", "Read-only");
  // Below ~30 px (list view with small icons) the simplified drawings are used.
  const gridSvg = await tile(page, "CV.pdf").locator(".ic > svg").innerHTML();
  await page.locator("#sz").fill("60"); // list icons = 60 × 0.4 = 24 px
  await page.getByRole("button", { name: "List view" }).click();
  const listSvg = await tile(page, "CV.pdf").locator(".ic > svg").innerHTML();
  expect(listSvg).not.toBe(gridSvg);
});

test("the order button flips ascending/descending for every sort, and changing the sort keeps it", async ({ page }) => {
  await tile(page, "Downloads").dblclick();
  const dir = page.locator("#sortdir");
  await expect(dir).toHaveAttribute("aria-label", "Sort order: A to Z");
  await dir.click();
  await expect(dir).toHaveAttribute("aria-label", "Sort order: Z to A");
  await expect.poll(async () => (await names(page)).slice(0, 2)).toEqual(["Many files", "Huge folder"]);
  // Switching the sort keeps the direction; the wording follows the sort.
  await page.locator("#sort").selectOption("size");
  await expect(dir).toHaveAttribute("aria-label", "Sort order: Largest first");
  await expect.poll(() => names(page)).toEqual(["Many files", "Huge folder", "installer.dmg", "podcast-ep12.mp3", "font-pack.zip", "wallpaper.jpg", "evil.zip"]);
  await page.locator("#sort").selectOption("date");
  await expect(dir).toHaveAttribute("aria-label", "Sort order: Newest first");
  await dir.click();
  await expect(dir).toHaveAttribute("aria-label", "Sort order: Oldest first");
  await page.locator("#sort").selectOption("kind");
  await expect(dir).toHaveAttribute("aria-label", "Sort order: A to Z");
});
