import { expect, test, type Page } from "@playwright/test";

const mo = (page: Page) => page.locator("#moops .mo");
const tile = (page: Page, name: string) => page.locator(`#files .it[data-p$="/${name}"]`);

async function open(page: Page, w = 1280, h = 860) {
  await page.setViewportSize({ width: w, height: h });
  await page.goto("/");
  await expect(page.locator("#files .it").first()).toBeVisible();
}

test("Moops sits in the bottom-right card when the window has room", async ({ page }) => {
  await open(page);
  await expect(page.locator("#moops")).toBeVisible();
  const box = (await page.locator("#moops").boundingBox())!;
  expect(box.x + box.width).toBeGreaterThan(1180); // right column
  expect(box.y + box.height).toBeGreaterThan(780); // bottom
});

test("hidden in short or narrow windows", async ({ page }) => {
  await open(page, 1280, 680);
  await expect(page.locator("#moops")).toBeHidden();
  await open(page, 1100, 860);
  await expect(page.locator("#moops")).toBeHidden();
});

test("hover and click react, then Moops returns to idle", async ({ page }) => {
  await open(page);
  await page.locator("#moops .mo-btn").hover();
  await expect(mo(page)).toHaveAttribute("data-act", "hover");
  await expect(mo(page)).not.toHaveAttribute("data-act", /.+/, { timeout: 2000 });
  await page.locator("#moops .mo-btn").click();
  await expect(mo(page)).toHaveAttribute("data-act", "click");
});

test("file actions trigger reactions, queued one after another", async ({ page }) => {
  await open(page);
  await page.locator("#places button", { hasText: "Desktop" }).click();
  await expect(mo(page)).toHaveAttribute("data-act", "open");
  await tile(page, "todo.md").click();
  await page.keyboard.press("ControlOrMeta+c"); // copy queues behind "open"
  await expect(mo(page)).toHaveAttribute("data-act", "copy", { timeout: 2000 });
  await page.keyboard.press("Delete");
  await expect(mo(page)).toHaveAttribute("data-act", "trash", { timeout: 3000 });
});

test("errors make Moops worried", async ({ page }) => {
  await open(page);
  await page.keyboard.press("ControlOrMeta+l");
  await page.locator("#pathin").fill("~/Projects");
  await page.keyboard.press("Enter");
  await tile(page, "MoopsFiles").click();
  await page.keyboard.press("ControlOrMeta+x");
  await tile(page, "MoopsFiles").dblclick();
  await page.locator("#files").focus();
  await page.keyboard.press("ControlOrMeta+v"); // can't paste a folder inside itself
  await expect(mo(page)).toHaveAttribute("data-act", "error", { timeout: 3000 });
});

test("colour from Theme → Colours, and Show Moops in Settings", async ({ page }) => {
  await open(page);
  await page.locator("#theme-btn").click();
  const panel = page.getByRole("dialog", { name: "Theme and settings" });
  await panel.getByRole("tab", { name: "Colours" }).click();
  await panel.getByRole("button", { name: /^Moops colour/ }).click(); // the chip opens the palette
  await panel.getByRole("button", { name: "Plum Moops" }).click();
  const skin = await page.locator("#moops .mo-skin").evaluate((e) => getComputedStyle(e).fill);
  expect(skin).toBe("rgb(127, 90, 168)");
  await expect(mo(page)).toHaveAttribute("data-act", "theme");
  await panel.getByRole("tab", { name: "Settings" }).click();
  await panel.getByRole("switch", { name: "Show Moops" }).uncheck();
  await expect(page.locator("#moops")).toBeHidden();
  await expect.poll(() => page.evaluate(() => window.__mockfs!.settings())).toMatchObject({ showMascot: false, theme: { mascot: "#7f5aa8" } });
});

test("reduced motion: Moops stays still", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  const anim = await page.locator("#moops .mo-body").evaluate((e) => getComputedStyle(e).animationName);
  expect(anim).toBe("none");
});

test("each preset brings its own Moops colour", async ({ page }) => {
  await open(page);
  await page.locator("#theme-btn").click();
  const panel = page.getByRole("dialog", { name: "Theme and settings" });
  await panel.locator('.pre[data-theme-name="Lilac"]').click();
  await expect.poll(() => page.locator("#moops .mo-skin").evaluate((e) => getComputedStyle(e).fill)).toBe("rgb(127, 90, 168)");
  await expect(panel.locator('.pre[data-theme-name="Lilac"]')).toHaveAttribute("aria-pressed", "true");
  // Changing Moops' colour afterwards makes it a custom look, like any other colour change.
  await panel.getByRole("tab", { name: "Colours" }).click();
  await panel.getByRole("button", { name: /^Moops colour/ }).click();
  await panel.getByRole("button", { name: "Teal Moops" }).click();
  await panel.getByRole("tab", { name: "Presets" }).click();
  await expect(panel.locator('.pre[data-theme-name="Lilac"]')).toHaveAttribute("aria-pressed", "false");
});
