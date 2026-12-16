import { expect, test, type Page } from "@playwright/test";

// The full Settings page: opens inside the main window, one section at a time, saves as you go.
const tile = (page: Page, name: string) => page.locator("#files .it").filter({ has: page.locator(".nm", { hasText: new RegExp(`^${name}$`) }) });
const nav = (page: Page) => page.locator("#setnav");
const sp = (page: Page) => page.locator("#setpage");
const settings = (page: Page) => page.evaluate(() => window.__mockfs!.settings());
const section = (page: Page, name: string) => nav(page).getByRole("tab", { name });
const row = (page: Page, label: string) => sp(page).locator(".sr").filter({ has: page.locator(".st", { hasText: new RegExp(`^${label}$`) }) });

async function start(page: Page, query = "") {
  await page.goto(`/${query}`);
  await expect(page.locator("#files .it").first()).toBeVisible();
}
async function openSettings(page: Page, name?: string) {
  await page.keyboard.press("ControlOrMeta+Comma");
  await expect(sp(page)).toBeVisible();
  if (name) await section(page, name).click();
}
async function done(page: Page) {
  await sp(page).getByRole("button", { name: "Done" }).click();
  await expect(sp(page)).toBeHidden();
}
async function openFolder(page: Page, name: string) {
  await page.locator("#side .nav button", { hasText: name }).first().click();
  await expect(page.locator("#crumbs .crumb").last()).toHaveText(name);
}

test("opens from the quick panel and Cmd/Ctrl+, inside the window; Done and Escape go back", async ({ page }) => {
  await start(page);
  await page.locator("#theme-btn").click();
  await page.getByRole("button", { name: "All settings…" }).click();
  await expect(page.getByRole("dialog", { name: "Theme and settings" })).toHaveCount(0);
  await expect(sp(page).getByRole("heading", { level: 1 })).toHaveText("General");
  // The file manager's controls step aside.
  for (const sel of ["#files", "#side", "#q", ".seg", "#side-btn"]) await expect(page.locator(sel)).toBeHidden();
  await expect(page.locator("#theme-btn")).toBeVisible();
  await done(page);
  await expect(page.locator("#files")).toBeVisible();
  await expect(page.locator("#q")).toBeVisible();

  await page.keyboard.press("ControlOrMeta+Comma");
  await expect(sp(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sp(page)).toBeHidden();
  await page.keyboard.press("ControlOrMeta+Comma");
  await page.keyboard.press("ControlOrMeta+Comma");
  await expect(sp(page)).toBeHidden();
});

test("sections: click or arrow through them; file shortcuts are off meanwhile", async ({ page }) => {
  await start(page);
  await openSettings(page);
  await expect(section(page, "General")).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("ArrowDown");
  await expect(sp(page).getByRole("heading", { level: 1 })).toHaveText("Files & folders");
  await expect(section(page, "Files & folders")).toBeFocused();
  await section(page, "About").click();
  await expect(sp(page)).toContainText(/Version \d+\.\d+\.\d+/);
  await page.keyboard.press("ControlOrMeta+Shift+KeyN"); // New folder: ignored here
  await done(page);
  await expect(tile(page, "untitled folder")).toHaveCount(0);
});

test("search finds settings across sections, and says when nothing matches", async ({ page }) => {
  await start(page);
  await openSettings(page);
  await nav(page).getByRole("searchbox", { name: "Find a setting" }).fill("extension");
  await expect(sp(page).getByRole("heading", { level: 1 })).toHaveText("Search");
  await expect(row(page, "Show file extensions")).toBeVisible();
  await expect(sp(page).locator(".shit")).toHaveText(["Files & folders"]);
  await nav(page).getByRole("searchbox").fill("autostart");
  await expect(row(page, "Open at login")).toBeVisible();
  await nav(page).getByRole("searchbox").fill("zzzz");
  await expect(sp(page)).toContainText("Nothing matches “zzzz”");
  await page.keyboard.press("Escape"); // clears the search first
  await expect(sp(page).getByRole("heading", { level: 1 })).toHaveText("General");
});

test("files & folders: extensions, folders first, dates and sizes change the file list", async ({ page }) => {
  await start(page);
  await openFolder(page, "Desktop");
  await openSettings(page, "Files & folders");
  await row(page, "Show file extensions").getByRole("switch").uncheck();
  await row(page, "Folders before files").getByRole("switch").uncheck();
  await row(page, "Dates").getByRole("button", { name: "2026-12-08" }).click();
  await row(page, "Sizes").getByRole("button", { name: "1 KB = 1000 bytes" }).click();
  await expect.poll(() => settings(page)).toMatchObject({ showExtensions: false, foldersFirst: false, dateFormat: "iso", sizeUnits: "decimal" });
  await done(page);
  await expect(tile(page, "todo")).toBeVisible();
  await expect(tile(page, "todo.md")).toHaveCount(0);
  // Folders mixed in by name: "beats" < "Budget" < "invoice" < … < "Moodboard"
  const names = await page.locator("#files .it .nm").allTextContents();
  expect(names.indexOf("Moodboard")).toBeGreaterThan(names.indexOf("Budget"));
  await page.getByRole("button", { name: "List view" }).click();
  await expect(page.locator("#files .it").filter({ hasText: "todo" }).locator(".dt")).toHaveText(/^\d{4}-\d{2}-\d{2}$/);
  await expect(page.locator("#files .it").filter({ hasText: "todo" }).locator(".sz")).toHaveText("3 KB"); // 3072 B / 1000
  // Renaming still shows the full name.
  await tile(page, "todo").click();
  await page.keyboard.press("F2");
  await expect(page.locator("#files .rename")).toHaveValue("todo.md");
  await page.keyboard.press("Escape");
});

test("general: single click opens; default sort applies at once", async ({ page }) => {
  await start(page);
  await openSettings(page, "General");
  await row(page, "Open items with").getByRole("button", { name: "Single click" }).click();
  await row(page, "Sort by").getByRole("button", { name: "Size" }).click();
  await row(page, "Sort order").getByRole("button", { name: "Descending" }).click();
  await done(page);
  await expect(page.locator("#sort")).toHaveValue("size");
  await tile(page, "Projects").click();
  await expect(page.locator("#crumbs .crumb").last()).toHaveText("Projects");
});

test("sidebar: hide and reorder places, hide Trash and drives", async ({ page }) => {
  await start(page);
  await openSettings(page, "Sidebar");
  const places = sp(page).locator(".olist").first();
  await places.getByRole("switch", { name: "Show Music" }).uncheck();
  await places.getByRole("switch", { name: "Show Trash" }).uncheck();
  await places.getByRole("button", { name: "Move Desktop up" }).click();
  await row(page, "Show drives").getByRole("switch").uncheck();
  await expect(places.getByRole("button", { name: "Move Desktop up" })).toBeDisabled(); // now first
  await done(page);
  const labels = await page.locator("#places button span").allTextContents();
  expect(labels.slice(0, 2)).toEqual(["Desktop", "Home"]);
  expect(labels).not.toContain("Music");
  await expect(page.locator("#trash")).toBeHidden();
  await expect(page.locator("#grp-drives")).toBeHidden();
  await openSettings(page, "Sidebar");
  await sp(page).getByRole("button", { name: "Reset order" }).click();
  await done(page);
  expect((await page.locator("#places button span").allTextContents())[0]).toBe("Home");
});

test("right-click menu: hide, move, add dividers and reset", async ({ page }) => {
  await start(page);
  await openFolder(page, "Desktop");
  await openSettings(page, "Right-click menu");
  const fileMenu = sp(page).locator(".sg").first();
  await fileMenu.getByRole("switch", { name: "Show Copy", exact: true }).uncheck();
  await expect(fileMenu.getByRole("switch", { name: "Show Move to Trash" })).toBeDisabled();
  await fileMenu.getByRole("button", { name: "Move Open in Terminal up" }).click();
  await expect(fileMenu.locator(".mp")).not.toContainText(/^Copy$/m);
  await done(page);
  await tile(page, "todo.md").click({ button: "right" });
  const items = await page.getByRole("menu").getByRole("menuitem").allTextContents();
  expect(items.some((t) => t.startsWith("Copy") && !t.startsWith("Copy path"))).toBe(false);
  expect(items.findIndex((t) => t.startsWith("Open in Terminal"))).toBeLessThan(items.findIndex((t) => t.startsWith("Open with")));
  await page.keyboard.press("Escape");
  await openSettings(page, "Right-click menu");
  await fileMenu.getByRole("button", { name: "Add divider" }).click();
  await expect.poll(async () => (await settings(page)).menuFile.at(-1)).toBe("-");
  await fileMenu.getByRole("button", { name: "Reset to default" }).click();
  await expect.poll(() => settings(page)).toMatchObject({ menuFile: [], menuHidden: [] });
});

test("system: preferred terminal and open at login", async ({ page }) => {
  await start(page);
  await openSettings(page, "System");
  await row(page, "Open in Terminal uses").getByRole("combobox").selectOption("iterm");
  await row(page, "Open at login").getByRole("switch").check();
  await expect.poll(() => page.evaluate(() => window.__mockfs!.settings().terminal)).toBe("iterm");
  await done(page);
  await tile(page, "Projects").click({ button: "right" });
  await page.getByRole("menuitem", { name: /Open in Terminal/ }).click();
  await expect(page.locator(".toast").last()).toContainText("Opened iTerm here");
  await openSettings(page, "System");
  await expect(row(page, "Open at login").getByRole("switch")).toBeChecked();
});

test("appearance: presets, density and motion", async ({ page }) => {
  await start(page);
  await openSettings(page, "Appearance");
  await sp(page).locator('.pre[data-theme-name="Mint"]').click();
  await row(page, "Density").getByRole("button", { name: "Compact" }).click();
  await row(page, "Motion").getByRole("button", { name: "Reduce" }).click();
  await expect(page.locator("html")).toHaveClass(/\bdense\b/);
  await expect(page.locator("html")).toHaveClass(/\bmotion-reduce\b/);
  await expect.poll(() => settings(page)).toMatchObject({ density: "compact", motion: "reduce", theme: { name: "Mint" } });
});

test("advanced: export, import, forget views and reset (keeping tags and pins)", async ({ page }) => {
  await start(page);
  await openSettings(page, "Files & folders");
  await row(page, "Dates").getByRole("button", { name: "With time" }).click();
  await section(page, "Advanced").click();
  await expect(row(page, "Location")).toContainText("settings.json");
  await page.evaluate(() => window.__mockfs!.queueDialog("/Users/sample/Desktop/mine.json"));
  await row(page, "Export settings").getByRole("button").click();
  await expect(page.locator(".toast").last()).toContainText("Exported your settings");
  // Import a file that turns single-click on.
  await page.evaluate(() => {
    localStorage.setItem("mock:file:/x/in.json", JSON.stringify({ version: 1, openOn: "single", pins: ["/Users/sample/Music"] }));
    window.__mockfs!.queueDialog("/x/in.json");
  });
  await row(page, "Import settings").getByRole("button").click();
  await expect(page.locator(".toast").last()).toContainText("Imported settings");
  await expect.poll(() => settings(page)).toMatchObject({ openOn: "single", dateFormat: "short", pins: ["/Users/sample/Music"] });
  await row(page, "Reset all settings").getByRole("button").click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Reset" }).click();
  await expect.poll(() => settings(page)).toMatchObject({ openOn: "double", pins: ["/Users/sample/Music"] });
});

test("shortcuts list uses each OS's keys", async ({ page }) => {
  await start(page);
  await openSettings(page, "Shortcuts");
  await expect(row(page, "New folder").locator("kbd")).toHaveText("⇧⌘N");
  await start(page, "?os=windows");
  await openSettings(page, "Shortcuts");
  await expect(row(page, "New folder").locator("kbd")).toHaveText("Ctrl+Shift+N");
  await expect(row(page, "Move to Trash").locator("kbd")).toHaveText("Del");
});


test("About tells you who makes it, the name, one line and the version, with working links", async ({ page }) => {
  await start(page);
  await openSettings(page, "About");
  const hero = sp(page).locator(".about-hero");
  await expect(hero.locator(".about-name")).toHaveText("Files by Moops");
  await expect(hero.locator(".about-line")).toHaveText("A simple, colourful file manager.");
  await expect(hero.locator(".about-ver")).toHaveText(/^Version \d+\.\d+\.\d+$/);
  await expect(row(page, "Moops Design")).toBeVisible();
  await expect(row(page, "Website")).toContainText("moops.in");
  await expect(row(page, "Email")).toContainText("design.moops@gmail.com");
  await row(page, "Website").getByRole("button", { name: "Visit" }).click();
  await row(page, "Email").getByRole("button", { name: "Write" }).click();
  await expect.poll(async () => (await page.evaluate(() => window.__mockfs!.log.opened)).slice(-2)).toEqual([
    "https://moops.in",
    "mailto:design.moops@gmail.com?subject=Files%20by%20Moops",
  ]);
  // Search finds it too.
  await nav(page).getByRole("searchbox").fill("contact");
  await expect(row(page, "Email")).toBeVisible();
});
