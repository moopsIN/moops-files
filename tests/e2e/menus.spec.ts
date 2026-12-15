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
  await expect(item(page, /^Open(?! in| with)/)).toBeFocused();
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
  await page.keyboard.press("ArrowDown"); // Open with…
  await page.keyboard.press("ArrowDown"); // Show in Finder
  await page.keyboard.press("ArrowDown"); // Open in Terminal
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
  await expect(page.locator("#grp-pins")).toBeHidden();
});

test("empty-space menu: new folder and hidden files; view and sort stay in the toolbar", async ({ page }) => {
  await openFolder(page, "Music");
  const files = page.locator("#files");
  const box = (await files.boundingBox())!;
  await page.mouse.click(box.x + box.width - 20, box.y + box.height - 20, { button: "right" });
  await expect(item(page, /^New folder/)).toBeVisible();
  await expect(menu(page).getByRole("group")).toHaveCount(0); // no View / Sort chip rows
  await menu(page).getByRole("menuitemcheckbox", { name: /Show hidden files/ }).click();
  await expect(page.locator("#hid")).toHaveAttribute("aria-pressed", "true");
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

test("menus near the window edges stay fully inside the window", async ({ page }) => {
  // Regression: the menu measured itself mid-animation (scaled down) and overflowed the bottom.
  const vp = page.viewportSize()!;
  for (const [x, y] of [[vp.width - 40, vp.height - 12], [vp.width - 40, 90], [300, vp.height - 30]]) {
    await page.mouse.click(x, y, { button: "right" });
    const m = page.getByRole("menu");
    if (!(await m.isVisible())) continue; // clicked somewhere without a menu
    await page.waitForTimeout(250); // let the opening animation finish
    const box = (await m.boundingBox())!;
    expect(box.y, `top at ${x},${y}`).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height, `bottom at ${x},${y}`).toBeLessThanOrEqual(vp.height);
    expect(box.x + box.width, `right at ${x},${y}`).toBeLessThanOrEqual(vp.width);
    await page.keyboard.press("Escape");
  }
});

test("a file menu opened at the very bottom shows its last item", async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 520 });
  await page.reload();
  await expect(page.locator("#files .it").first()).toBeVisible();
  const t = page.locator('#files .it[data-p$="/notes.txt"]');
  // Measure only once the folder's entry animation has finished and the tile is in view.
  await t.scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  const b = (await t.boundingBox())!;
  await t.click({ button: "right", position: { x: 10, y: b.height - 4 } });
  await page.waitForTimeout(250);
  // The menu stays inside the window; when it's taller than the window it scrolls, and its
  // last item can still be reached.
  const box = (await page.getByRole("menu").boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(520);
  await page.getByRole("menu").evaluate((m) => { m.scrollTop = m.scrollHeight; });
  await expect(page.getByRole("menuitem", { name: /Delete forever/ })).toBeInViewport({ ratio: 1 });
});

test("Open in Terminal: on a folder, a file (its folder) and empty space", async ({ page }) => {
  await tile(page, "Projects").click({ button: "right" });
  await item(page, /Open in Terminal/).click();
  await expect(page.locator(".toast").last()).toContainText("Opened Terminal here");
  await openFolder(page, "Desktop");
  await tile(page, "todo.md").click();
  await page.keyboard.press("ControlOrMeta+Alt+t");
  const files = page.locator("#files");
  const box = (await files.boundingBox())!;
  await page.mouse.click(box.x + box.width - 20, box.y + box.height - 20, { button: "right" });
  await item(page, /Open in Terminal/).click();
  await expect.poll(() => page.evaluate(() => window.__mockfs!.log.terminal)).toEqual([
    "/Users/sample/Projects",
    "/Users/sample/Desktop/todo.md", // Rust opens the file's folder
    "/Users/sample/Desktop",
  ]);
});

test("Open with… lists the apps (default first) and opens with the one picked", async ({ page }) => {
  await openFolder(page, "Desktop");
  await tile(page, "todo.md").click({ button: "right" });
  await item(page, "Open with…").click();
  await expect(item(page, "TextEdit (default)")).toBeVisible();
  await expect(item(page, "Choose another app…")).toBeVisible();
  await item(page, "Visual Studio Code").click();
  await expect.poll(() => page.evaluate(() => window.__mockfs!.log.openWith)).toEqual([
    ["/Users/sample/Desktop/todo.md", "/Applications/Visual Studio Code.app"],
  ]);
});

test("Open with… says so when no app is found", async ({ page }) => {
  await openFolder(page, "Desktop");
  await tile(page, "meeting.mp4").click({ button: "right" });
  await item(page, "Open with…").click();
  await expect(item(page, "No apps found for this file")).toBeDisabled();
});

test("Windows: Open with… opens the system picker", async ({ page }) => {
  // (The mock uses Mac-style paths, so the path bar looks odd under ?os=windows; wait on the file instead.)
  await page.goto("/?os=windows");
  await page.locator("#places button", { hasText: "Desktop" }).click();
  await tile(page, "todo.md").click({ button: "right" });
  await item(page, "Open with…").click();
  await expect.poll(() => page.evaluate(() => window.__mockfs!.log.openWith)).toEqual([["/Users/sample/Desktop/todo.md", ""]]);
});
