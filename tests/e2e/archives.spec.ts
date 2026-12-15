import { expect, test, type Page } from "@playwright/test";

// Dev mock: compress/extract are simulated; real behaviour is covered by Rust tests (archive.rs).
const tile = (page: Page, name: string) => page.locator(`#files .it[data-p$="/${name}"]`);
const item = (page: Page, name: string | RegExp) => page.getByRole("menu").getByRole("menuitem", { name });

async function open(page: Page, os?: string, place = "Desktop") {
  await page.goto(os ? `/?os=${os}` : "/");
  await expect(page.locator("#files .it").first()).toBeVisible();
  await page.locator("#places button", { hasText: place }).click();
}

test("Compress one item makes name.zip and selects it", async ({ page }) => {
  await open(page);
  await tile(page, "Moodboard").click({ button: "right" });
  await item(page, "Compress").click();
  await expect(tile(page, "Moodboard.zip")).toHaveClass(/\bsel\b/);
  await expect(page.locator(".toast").last()).toContainText("Created “Moodboard.zip”");
});

test("Compress several items makes Archive.zip, then Archive 2.zip", async ({ page }) => {
  await open(page);
  await tile(page, "todo.md").click();
  await tile(page, "beats.mp3").click({ modifiers: ["ControlOrMeta"] });
  await tile(page, "beats.mp3").click({ button: "right" });
  await item(page, "Compress 2 items").click();
  await expect(tile(page, "Archive.zip")).toBeVisible();
  await tile(page, "todo.md").click();
  await tile(page, "beats.mp3").click({ modifiers: ["ControlOrMeta"] });
  await tile(page, "beats.mp3").click({ button: "right" });
  await item(page, "Compress 2 items").click();
  await expect(tile(page, "Archive 2.zip")).toBeVisible();
});

test("Linux offers both .zip and .tar.gz", async ({ page }) => {
  await open(page, "linux");
  await tile(page, "todo.md").click({ button: "right" });
  await expect(item(page, "Compress to .zip")).toBeVisible();
  await item(page, "Compress to .tar.gz").click();
  await expect(tile(page, "todo.md.tar.gz")).toBeVisible();
});

test("macOS/Windows offer zip only", async ({ page }) => {
  await open(page);
  await tile(page, "todo.md").click({ button: "right" });
  await expect(item(page, /tar\.gz/)).toHaveCount(0);
});

test("Extract here appears only for archives and makes a folder", async ({ page }) => {
  await open(page, undefined, "Downloads");
  await tile(page, "wallpaper.jpg").click({ button: "right" });
  await expect(item(page, "Extract here")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await tile(page, "font-pack.zip").click({ button: "right" });
  await item(page, "Extract here").click();
  await expect(tile(page, "font-pack")).toHaveClass(/\bsel\b/);
  await expect(page.locator(".toast").last()).toContainText("Extracted to “font-pack”");
});

test("a malicious archive is refused with a clear message", async ({ page }) => {
  await open(page, undefined, "Downloads");
  await tile(page, "evil.zip").click({ button: "right" });
  await item(page, "Extract here").click();
  await expect(page.locator(".toast").last()).toContainText("outside its folder");
});

test("the info card has details only, no preview box", async ({ page }) => {
  await open(page);
  await tile(page, "todo.md").click();
  await expect(page.locator("#selc .ttl")).toHaveText("todo.md");
  await expect(page.locator("#selc dl")).toContainText("Document");
  await expect(page.locator("#selc .ic, #selc :not(.ctog) > svg")).toHaveCount(0); // the fold arrow is the only icon
});
