import { expect, test, type Page } from "@playwright/test";

// Sidebar: collapses to an icon rail, groups open and close, and it scrolls when it runs out of height.
const side = (page: Page) => page.locator("#side");
const sideBtn = (page: Page) => page.locator("#side-btn");
const header = (page: Page, name: string) => side(page).getByRole("button", { name, exact: true });
const settings = (page: Page) => page.evaluate(() => window.__mockfs!.settings());

/** The dev mock keeps settings in memory; store them where it looks on load, then reload. */
async function keepAndReload(page: Page) {
  await page.evaluate(() => localStorage.setItem("mock:settings", JSON.stringify(window.__mockfs!.settings())));
  await page.reload();
  await expect(page.locator("#files .it").first()).toBeVisible();
}

async function start(page: Page) {
  await page.goto("/");
  await expect(page.locator("#files .it").first()).toBeVisible();
}

test("the toolbar button collapses the sidebar to an icon rail and back", async ({ page }) => {
  await start(page);
  await expect(sideBtn(page)).toHaveAttribute("aria-expanded", "true");
  await sideBtn(page).click();
  await expect(sideBtn(page)).toHaveAttribute("aria-expanded", "false");
  await expect.poll(async () => (await side(page).boundingBox())!.width).toBeLessThan(80);
  // Labels are hidden visually but every place keeps its name for screen readers and is still clickable.
  await expect(header(page, "Places")).toBeHidden();
  const desktop = side(page).getByRole("button", { name: "Desktop" });
  await expect(desktop).toBeVisible();
  await desktop.click();
  await expect(page.locator("#crumbs .crumb").last()).toHaveText("Desktop");
  await expect.poll(() => settings(page)).toMatchObject({ sidebarCollapsed: true });

  await sideBtn(page).click();
  await expect.poll(async () => (await side(page).boundingBox())!.width).toBeGreaterThan(200);
  await expect(header(page, "Places")).toBeVisible();
  await expect.poll(() => settings(page)).toMatchObject({ sidebarCollapsed: false });
});

test("Cmd/Ctrl+Alt+S toggles the sidebar, and the choice is remembered", async ({ page }) => {
  await start(page);
  await page.keyboard.press("ControlOrMeta+Alt+KeyS");
  await expect(sideBtn(page)).toHaveAttribute("aria-expanded", "false");
  await expect.poll(() => settings(page)).toMatchObject({ sidebarCollapsed: true }); // saved (debounced)
  await keepAndReload(page);
  await expect(sideBtn(page)).toHaveAttribute("aria-expanded", "false");
  await expect.poll(async () => (await side(page).boundingBox())!.width).toBeLessThan(80);
});

test("group headers close and open their list, and stay that way", async ({ page }) => {
  await start(page);
  const drives = header(page, "Drives");
  const main = side(page).getByRole("button", { name: /Main drive/ });
  await expect(drives).toHaveAttribute("aria-expanded", "true");
  await drives.click();
  await expect(drives).toHaveAttribute("aria-expanded", "false");
  await expect(main).toBeHidden();
  await expect.poll(() => settings(page)).toMatchObject({ closedGroups: ["drives"] });
  await keepAndReload(page);
  await expect(header(page, "Drives")).toHaveAttribute("aria-expanded", "false");
  await header(page, "Drives").click();
  await expect(main).toBeVisible();
  await expect.poll(() => settings(page)).toMatchObject({ closedGroups: [] });
});

test("the rail always shows every place, even from closed groups", async ({ page }) => {
  await start(page);
  await header(page, "Places").click();
  await expect(side(page).getByRole("button", { name: "Desktop" })).toBeHidden();
  await sideBtn(page).click();
  await expect(side(page).getByRole("button", { name: "Desktop" })).toBeVisible();
});

test("a short window makes the sidebar scroll, and the current place stays in view", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 420 });
  await start(page);
  const m = await side(page).evaluate((el) => ({ sh: el.scrollHeight, ch: el.clientHeight, oy: getComputedStyle(el).overflowY }));
  expect(m.oy).toBe("auto");
  expect(m.sh).toBeGreaterThan(m.ch);
  await side(page).getByRole("button", { name: /USB/ }).click();
  await expect(side(page).locator("button.on")).toBeInViewport({ ratio: 1 });
});

test("title bar: 'moops' wordmark, sidebar button just inside the sidebar's right edge, no wordmark when collapsed", async ({ page }) => {
  await start(page);
  const word = page.locator(".titlebar .wordmark");
  await expect(word).toHaveText("moops");
  const btn = (await sideBtn(page).boundingBox())!;
  const bar = (await side(page).boundingBox())!;
  const right = bar.x + bar.width;
  expect(btn.x + btn.width).toBeLessThanOrEqual(right);
  expect(btn.x + btn.width).toBeGreaterThan(right - 16);
  // The search starts level with the files card.
  const search = (await page.locator(".search").boundingBox())!;
  const card = (await page.locator(".files-card").boundingBox())!;
  expect(Math.abs(search.x - card.x)).toBeLessThan(3);
  await sideBtn(page).click();
  await expect(word).toBeHidden();
});
