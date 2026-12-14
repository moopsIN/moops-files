import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/prototype/index.html");
  await expect(page.locator("#files .it").first()).toBeVisible();
});

test("file names sit below their icons, never on top", async ({ page }) => {
  // Regression: in WebKit the icon SVG overflowed and covered the name.
  const overlaps = await page.$$eval("#files .it", (tiles) =>
    tiles
      .map((t) => {
        const ic = t.querySelector(".ic svg")!.getBoundingClientRect();
        const nm = t.querySelector(".nm")!.getBoundingClientRect();
        return { name: (t as HTMLElement).dataset.n, gap: nm.top - ic.bottom };
      })
      .filter((r) => r.gap < 0),
  );
  expect(overlaps).toEqual([]);
});

test("switching views changes the layout", async ({ page }) => {
  await page.getByRole("button", { name: "List view" }).click();
  await expect(page.locator("#files")).toHaveClass(/\blist\b/);
  await expect(page.locator(".lh")).toBeVisible();
  await page.getByRole("button", { name: "Grid view" }).click();
  await expect(page.locator("#files")).toHaveClass(/\bgrid\b/);
});

test("right-clicking a file opens the themed menu", async ({ page }) => {
  await page.locator('#files .it[data-n="todo.md"]').click({ button: "right" });
  const menu = page.locator("#menu");
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: /Rename/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
});
