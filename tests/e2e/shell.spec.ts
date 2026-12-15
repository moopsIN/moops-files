import { expect, test, type Page } from "@playwright/test";

const visible = (page: Page, sel: string) => page.locator(sel).isVisible();
const width = (page: Page, sel: string) => page.locator(sel).evaluate((e) => e.getBoundingClientRect().width);

async function open(page: Page, w: number, query = "") {
  await page.setViewportSize({ width: w, height: 760 });
  await page.goto(`/${query}`);
  await expect(page.locator("#files .it").first()).toBeVisible();
}

test.describe("layout at each window width", () => {
  test("1280: three columns, info visible, no info toggle", async ({ page }) => {
    await open(page, 1280);
    expect(await visible(page, "#info")).toBe(true);
    expect(await visible(page, "#info-btn")).toBe(false);
    expect(await width(page, ".side")).toBeGreaterThan(200);
  });

  test("1000 and 800: the info column stays visible, no toggle", async ({ page }) => {
    for (const w of [1000, 800]) {
      await open(page, w);
      expect(await visible(page, "#info")).toBe(true);
      expect(await visible(page, "#info-btn")).toBe(false);
      expect(await visible(page, "#notesc")).toBe(true);
      // The files toolbar still shows the current folder in full.
      await expect(page.locator("#crumbs .crumb").last()).toHaveText("Home");
      const crumb = await page.locator("#crumbs .crumb").last().boundingBox();
      const sort = await page.locator("#sort").boundingBox();
      expect(crumb!.x + crumb!.width).toBeLessThanOrEqual(sort!.x);
    }
  });

  test("720: info hidden, toggle opens and Escape closes it", async ({ page }) => {
    await open(page, 720);
    expect(await visible(page, "#info")).toBe(false);
    await page.locator("#info-btn").click();
    await expect(page.locator("#info")).toBeVisible();
    await expect(page.locator("#info-btn")).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Escape");
    await expect(page.locator("#info")).toBeHidden();
  });

  test("720: Cmd/Ctrl+I toggles the info panel", async ({ page }) => {
    await open(page, 720);
    await page.locator("#files").focus();
    await page.keyboard.press("ControlOrMeta+i");
    await expect(page.locator("#info")).toBeVisible();
  });

  test("800: sidebar collapses to icons and expands on hover", async ({ page }) => {
    await open(page, 800);
    expect(await width(page, ".side")).toBeLessThan(80);
    await page.locator(".side").hover();
    await expect.poll(() => width(page, ".side")).toBeGreaterThan(200);
  });

  test("660: search collapses to an icon that reveals the field", async ({ page }) => {
    await open(page, 660);
    expect(await visible(page, ".search")).toBe(false);
    await page.locator("#search-btn").click();
    await expect(page.locator("#q")).toBeFocused();
  });

  test("the window never scrolls, only the file list", async ({ page }) => {
    for (const w of [1280, 1000, 800, 660]) {
      await open(page, w);
      const doc = await page.evaluate(() => ({
        sh: document.documentElement.scrollHeight, ch: document.documentElement.clientHeight,
        sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth,
      }));
      expect(doc.sh, `height at ${w}`).toBeLessThanOrEqual(doc.ch);
      expect(doc.sw, `width at ${w}`).toBeLessThanOrEqual(doc.cw);
    }
  });
});

test.describe("title bar", () => {
  test("macOS: traffic-light slot, no drawn window buttons", async ({ page }) => {
    await open(page, 1280, "?os=mac");
    await expect(page.locator(".lights")).toHaveCount(1);
    await expect(page.locator(".winctl")).toHaveCount(0);
  });

  test("Windows and Linux: drawn minimise, maximise and close", async ({ page }) => {
    for (const os of ["windows", "linux"]) {
      await open(page, 1280, `?os=${os}`);
      await expect(page.locator(".lights")).toHaveCount(0);
      for (const name of ["Minimise", "Maximise", "Close"]) {
        await expect(page.getByRole("button", { name, exact: true })).toBeVisible();
      }
    }
  });

  test("the title bar is a window drag region", async ({ page }) => {
    await open(page, 1280);
    await expect(page.locator(".titlebar")).toHaveAttribute("data-tauri-drag-region", "");
  });
});

test.describe("views and theme", () => {
  test("view switch and size slider", async ({ page }) => {
    await open(page, 1280);
    await page.getByRole("button", { name: "List view" }).click();
    await expect(page.locator("#files")).toHaveClass(/\blist\b/);
    await expect(page.locator(".lh")).toBeVisible();
    await page.locator("#sz").fill("120");
    await expect(page.locator("#szv")).toHaveText("120px");
  });

  test("dark mode uses dark cards with dark text on the selected tile", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await open(page, 1280);
    await page.locator('#files .it[data-p$="/notes.txt"]').click();
    const card = await page.locator(".files-card").evaluate((e) => getComputedStyle(e).backgroundColor);
    expect(card).toBe("rgb(36, 34, 44)"); // #24222c
    const sel = await page.locator(".it.sel .nm").evaluate((e) => getComputedStyle(e).color);
    expect(sel).toBe("rgb(20, 20, 20)"); // --on
  });

  test("the Theme button toggles the theme panel", async ({ page }) => {
    await open(page, 1280);
    await page.locator("#theme-btn").click();
    await expect(page.getByRole("dialog", { name: "Theme and settings" })).toBeVisible();
    await expect(page.locator("#theme-btn")).toHaveAttribute("aria-expanded", "true");
    await page.locator("#theme-btn").click();
    await expect(page.getByRole("dialog", { name: "Theme and settings" })).toBeHidden();
  });
});

test("reduced motion turns off animations and transitions", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, 1280);
  const s = await page.locator("#files .it").first().evaluate((e) => {
    const cs = getComputedStyle(e);
    return { anim: cs.animationName, trans: cs.transitionDuration };
  });
  expect(s.anim).toBe("none");
  expect(s.trans).toBe("0s");
});

test("toolbar controls in the files bar share one height", async ({ page }) => {
  // Regression: the native sort select rendered shorter than the buttons next to it.
  await open(page, 1280);
  const h = (sel: string) => page.locator(sel).evaluate((e) => Math.round(e.getBoundingClientRect().height));
  const button = await h("#bk");
  expect(await h("#sort")).toBe(button);
  expect(await h("#hid")).toBe(button);
});

test("short windows get a compact Storage card", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  await expect(page.locator("#storec .meter")).toBeVisible();
  const tall = (await page.locator("#storec").boundingBox())!.height;
  await page.setViewportSize({ width: 1000, height: 640 });
  await expect.poll(async () => (await page.locator("#storec").boundingBox())!.height).toBeLessThan(tall - 25);
  // The percentage sits beside the meter.
  const meter = (await page.locator("#storec .meter").boundingBox())!;
  const note = (await page.locator("#storec .note").boundingBox())!;
  expect(Math.abs(note.y + note.height / 2 - (meter.y + meter.height / 2))).toBeLessThan(6);
  await expect(page.locator("#storec .note")).toHaveText(/\d+% full/);
});
