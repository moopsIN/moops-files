import { expect, test, type Locator, type Page } from "@playwright/test";

// Drag and drop + windows (Phase 9). Real OS drags can't run in the browser, so:
// - dragging out is checked by the app asking the OS to start a drag with the right files;
// - drops are simulated with the mock's drop hook (the same event Tauri sends for drops from
//   Finder/Explorer, the desktop, another window, or this one).
const HOME = "/Users/sample";
const tile = (page: Page, name: string) => page.locator(`#files .it[data-p$="/${name}"]`);
const log = (page: Page) => page.evaluate(() => window.__mockfs!.log);
const centre = async (l: Locator) => { const b = (await l.boundingBox())!; return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };

async function start(page: Page) {
  await page.goto("/");
  await expect(page.locator("#files .it").first()).toBeVisible();
}
/** Simulate files dragged over and dropped on a spot in the window. */
async function drop(page: Page, paths: string[], at: { x: number; y: number }) {
  await page.evaluate(({ paths, at }) => {
    window.__mockfs!.drop({ type: "enter", paths, ...at });
    window.__mockfs!.drop({ type: "over", paths, ...at });
    window.__mockfs!.drop({ type: "drop", paths, ...at });
  }, { paths, at });
}
async function listOf(page: Page, dir: string) {
  return page.evaluate(async (dir) => (await window.__TAURI_INTERNALS__.invoke("list_dir", { path: dir }) as { name: string }[]).map((e) => e.name), dir);
}

test("pressing on files and moving starts an OS drag of the selection", async ({ page }) => {
  await start(page);
  await page.locator("#places button", { hasText: "Desktop" }).click();
  await tile(page, "todo.md").click();
  await tile(page, "beats.mp3").click({ modifiers: ["ControlOrMeta"] });
  const from = await centre(tile(page, "todo.md"));
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 30, from.y + 20, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => (await log(page)).dragged.at(-1)?.sort()).toEqual([`${HOME}/Desktop/beats.mp3`, `${HOME}/Desktop/todo.md`]);
  // A press on an unselected item drags just that item.
  const other = await centre(tile(page, "Budget.xlsx"));
  await page.mouse.move(other.x, other.y);
  await page.mouse.down();
  await page.mouse.move(other.x + 30, other.y, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => (await log(page)).dragged.at(-1)).toEqual([`${HOME}/Desktop/Budget.xlsx`]);
});

test("a drop on a folder tile moves the files there (same drive), with Undo", async ({ page }) => {
  await start(page);
  await drop(page, [`${HOME}/Desktop/todo.md`], await centre(tile(page, "Documents")));
  await expect(page.locator(".toast").last()).toContainText("Moved “todo.md” to “Documents”");
  expect(await listOf(page, `${HOME}/Documents`)).toContain("todo.md");
  expect(await listOf(page, `${HOME}/Desktop`)).not.toContain("todo.md");
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => listOf(page, `${HOME}/Desktop`)).toContain("todo.md");
});

test("a drop on empty space lands in the open folder; holding ⌥/Ctrl copies instead", async ({ page }) => {
  await start(page);
  await page.locator("#places button", { hasText: "Music" }).click();
  // ⌥ on macOS, Ctrl elsewhere; hold both, since Playwright's WebKit reports macOS on every system.
  await page.evaluate(() => window.__mockfs!.setModifiers({ alt: true, ctrl: true }));
  const files = (await page.locator("#files").boundingBox())!;
  await drop(page, [`${HOME}/Desktop/todo.md`], { x: files.x + files.width - 40, y: files.y + files.height - 40 });
  await expect(page.locator(".toast").last()).toContainText("Copied");
  await expect(tile(page, "todo.md")).toBeVisible();
  expect(await listOf(page, `${HOME}/Desktop`)).toContain("todo.md"); // original stays
});

test("drops onto another drive copy; drops onto sidebar places and tabs work too", async ({ page }) => {
  await start(page);
  await drop(page, [`${HOME}/Desktop/todo.md`], await centre(page.locator("#drives button", { hasText: "USB" })));
  await expect(page.locator(".toast").last()).toContainText("Copied “todo.md”");
  expect(await listOf(page, "/Volumes/USB")).toContain("todo.md");
  expect(await listOf(page, `${HOME}/Desktop`)).toContain("todo.md");
  await drop(page, [`${HOME}/Desktop/beats.mp3`], await centre(page.locator("#places button", { hasText: "Music" })));
  expect(await listOf(page, `${HOME}/Music`)).toContain("beats.mp3");
  await page.keyboard.press("ControlOrMeta+t");
  await page.locator("#places button", { hasText: "Pictures" }).click();
  await drop(page, [`${HOME}/Desktop/Budget.xlsx`], await centre(page.locator("#ftabs .ftab").first()));
  expect(await listOf(page, HOME)).toContain("Budget.xlsx");
});

test("a folder can't be dropped into itself; hovering highlights the target", async ({ page }) => {
  await start(page);
  await drop(page, [`${HOME}/Documents`], await centre(tile(page, "Documents")));
  await expect(page.locator(".toast").last()).toContainText("can’t go inside itself");
  const at = await centre(tile(page, "Music"));
  await page.evaluate((at) => window.__mockfs!.drop({ type: "over", paths: ["/x"], ...at }), at);
  await expect(tile(page, "Music")).toHaveClass(/\bdroptarget\b/);
  await page.evaluate(() => window.__mockfs!.drop({ type: "leave", paths: [], x: 0, y: 0 }));
  await expect(tile(page, "Music")).not.toHaveClass(/\bdroptarget\b/);
});

test("Cmd/Ctrl+N and Open in New Window open another window at that folder", async ({ page }) => {
  await start(page);
  await page.locator("#places button", { hasText: "Pictures" }).click();
  await page.keyboard.press("ControlOrMeta+n");
  await expect.poll(async () => (await log(page)).windows).toEqual([`${HOME}/Pictures`]);
  await page.locator("#places button", { hasText: "Home" }).click();
  await tile(page, "Music").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Open in New Window" }).click();
  await expect.poll(async () => (await log(page)).windows).toEqual([`${HOME}/Pictures`, `${HOME}/Music`]);
});
