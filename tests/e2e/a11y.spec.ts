import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

async function scan(page: Page, include?: string) {
  // Let entrance animations finish: mid-fade text would fail the contrast check.
  // (capped: Moops and spinners keep animating, and a busy machine shouldn't stall the scan)
  await page.evaluate(() =>
    Promise.race([
      Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {}))),
      new Promise((r) => setTimeout(r, 1500)),
    ]),
  );
  let b = new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]);
  if (include) b = b.include(include);
  const r = await b.analyze();
  return r.violations.map((v) => ({
    id: v.id,
    impact: v.impact,
    help: v.help,
    nodes: v.nodes.slice(0, 3).map((n) => n.target.join(" ")),
  }));
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#files .it").first()).toBeVisible();
});

for (const scheme of ["light", "dark"] as const) {
  test(`main window has no WCAG A/AA violations (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.locator('#files .it[data-p$="/notes.txt"]').click();
    expect(await scan(page)).toEqual([]);
  });
}

test("list view has no violations", async ({ page }) => {
  await page.getByRole("button", { name: "List view" }).click();
  expect(await scan(page)).toEqual([]);
});

test("right-click menu has no violations", async ({ page }) => {
  await page.locator('#files .it[data-p$="/notes.txt"]').click({ button: "right" });
  await expect(page.getByRole("menu")).toBeVisible();
  expect(await scan(page, ".menu")).toEqual([]);
});

test("theme panel has no violations, every tab", async ({ page }) => {
  await page.locator("#theme-btn").click();
  const panel = page.getByRole("dialog", { name: "Theme and settings" });
  await expect(panel).toBeVisible();
  for (const tab of ["Presets", "Colours", "Shape", "Settings"]) {
    await panel.getByRole("tab", { name: tab }).click();
    expect(await scan(page, ".themepanel"), tab).toEqual([]);
  }
});

test("confirm dialog has no violations", async ({ page }) => {
  await page.locator('#files .it[data-p$="/notes.txt"]').click();
  await page.keyboard.press("Shift+Delete");
  await expect(page.getByRole("alertdialog")).toBeVisible();
  expect(await scan(page, ".modal")).toEqual([]);
});

test("every Settings section has no violations (light), and two in dark", async ({ page }) => {
  test.setTimeout(90_000);
  await page.keyboard.press("ControlOrMeta+Comma");
  const sections = ["General", "Files & folders", "Sidebar", "Appearance", "Right-click menu", "System", "Shortcuts", "Advanced", "About"];
  const found: Record<string, unknown> = {};
  for (const name of sections) {
    await page.locator("#setnav").getByRole("tab", { name }).click();
    const v = await scan(page);
    if (v.length) found[name] = v;
  }
  await page.emulateMedia({ colorScheme: "dark" });
  for (const name of ["General", "Right-click menu"]) {
    await page.locator("#setnav").getByRole("tab", { name }).click();
    const v = await scan(page);
    if (v.length) found[`${name} (dark)`] = v;
  }
  await page.locator("#setnav").getByRole("searchbox").fill("show");
  const v = await scan(page);
  if (v.length) found.search = v;
  expect(found).toEqual({});
});

test("a short window with folded info cards has no violations", async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 640 });
  await expect(page.locator("#storec .ctog")).toBeVisible();
  expect(await scan(page)).toEqual([]);
});

for (const scheme of ["light", "dark"] as const) {
  test(`the Computer view has no violations (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.locator("#drives button").first().click();
    await expect(page.locator("#files .pcd").first()).toBeVisible();
    await page.locator("#files .pcd").last().click();
    expect(await scan(page)).toEqual([]);
  });
}
