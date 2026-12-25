import { test, expect } from "./fixtures.ts";
import { writeCharacter } from "./strokes.ts";

// The app's real viewports: phone, iPad (portrait) and desktop. Each run saves screenshots of
// home and the writing screen to test-results/screenshots/ for review, outside Playwright's
// outputDir (which it empties every run), and checks the grid fits on screen.
const VIEWPORTS = {
  phone: { width: 390, height: 844 },
  ipad: { width: 820, height: 1180 },
  desktop: { width: 1280, height: 720 },
};

for (const [name, viewport] of Object.entries(VIEWPORTS)) {
  test(`home and writing screen fit a ${name} viewport`, async ({ page, db }) => {
    await page.setViewportSize(viewport);
    await db.seed({ reviews: true });
    await page.goto("/");
    await expect(page.getByText("5 due · 0 new", { exact: true })).toBeVisible();
    await page.screenshot({ path: `test-results/screenshots/home-${name}.png` });

    await page.getByRole("button", { name: "Study", exact: true }).click();
    const grid = page.getByTestId("writing-grid");
    await expect(grid).toHaveAttribute("data-ready", "true");
    const box = (await grid.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
    expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
    await expect(page.getByRole("button", { name: "Leave session" })).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: `test-results/screenshots/writing-${name}.png` });

    await writeCharacter(page, grid, "老");
    await expect(page.getByRole("list", { name: "Word" }).getByRole("listitem").first()).toHaveText("老");
    await page.screenshot({ path: `test-results/screenshots/writing-second-char-${name}.png` });

    // Result screen (milestone 2): word, breakdown and the grade buttons fit without scrolling.
    await writeCharacter(page, grid, "师");
    const grades = page.getByRole("group", { name: "Grade" });
    await expect(grades).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("button", { name: "Leave session" })).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: `test-results/screenshots/result-${name}.png` });

    // Milestone 6: editing English and note on the result screen; nothing wider than the screen.
    await page.getByRole("button", { name: "Edit English and note" }).click();
    await expect(page.getByRole("form", { name: "Edit 老师" })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/screenshots/result-edit-${name}.png`, fullPage: true });
  });
}

for (const [name, viewport] of Object.entries(VIEWPORTS)) {
  test(`home with HSK decks fits a ${name} viewport`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Start HSK 1" })).toBeVisible();
    await page.screenshot({ path: `test-results/screenshots/home-first-run-${name}.png` });

    await page.getByRole("button", { name: "Start HSK 1" }).click();
    const add = page.getByRole("region", { name: "Add an HSK deck" });
    await add.getByLabel("Script").selectOption({ label: "Traditional" });
    await add.getByRole("button", { name: "Add" }).click();
    await add.getByLabel("Level").selectOption({ label: "HSK 2" });
    await add.getByLabel("Script").selectOption({ label: "Simplified" });
    await add.getByRole("button", { name: "Add" }).click();
    // Wait until HSK 2 is added: Playwright's retries on a disabled button scroll it to the top of
    // the page, which pushes Study off screen.
    const turnOff = page.getByRole("button", { name: "Turn off HSK 1 · traditional" });
    await expect(turnOff).toBeEnabled();
    await turnOff.click();
    await expect(page.getByRole("list", { name: "Turned-off decks" })).toContainText("HSK 1 · traditional");
    await expect(page.getByRole("button", { name: "Study", exact: true })).toBeInViewport();
    // Nothing wider than the screen.
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/screenshots/home-hsk-${name}.png`, fullPage: true });
  });
}

for (const [name, viewport] of Object.entries(VIEWPORTS)) {
  test(`the new-word intro fits a ${name} viewport`, async ({ page, db }) => {
    await page.setViewportSize(viewport);
    await db.seed(); // new words
    await page.goto("/");
    await page.getByRole("button", { name: "Study", exact: true }).click();
    const grid = page.getByTestId("writing-grid");
    await expect(grid).toHaveAttribute("data-step", "watch");
    await expect(grid).toHaveAttribute("data-ready", "true");
    const fits = async () => {
      const box = (await grid.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
      expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
      await expect(page.getByRole("button", { name: "Leave session" })).toBeInViewport({ ratio: 1 });
    };
    await fits();
    await page.screenshot({ path: `test-results/screenshots/intro-watch-${name}.png` });

    await expect(grid).toHaveAttribute("data-step", "trace", { timeout: 15_000 });
    await expect(grid).toHaveAttribute("data-ready", "true");
    await fits();
    await page.screenshot({ path: `test-results/screenshots/intro-trace-${name}.png` });

    await writeCharacter(page, grid, "老");
    await expect(grid).toHaveAttribute("data-step", "write");
    await fits();
    await page.screenshot({ path: `test-results/screenshots/intro-write-${name}.png` });
  });
}

for (const [name, viewport] of Object.entries(VIEWPORTS)) {
  test(`new deck and edit deck screens fit a ${name} viewport`, async ({ page, db }) => {
    await page.setViewportSize(viewport);
    await db.seed({ reviews: true });
    await page.goto("/");
    await page.getByRole("button", { name: "New deck" }).click();
    await page.getByLabel("Name").fill("Food and drink");
    await page.getByLabel("Words, one per line").fill("老师\n行\n猫老师\nhello\n好𠀾");
    await page.getByRole("button", { name: "Look up" }).click();
    await expect(page.getByRole("region", { name: "Can't add" })).toBeVisible();
    await page.getByRole("button", { name: "Save deck" }).click();
    await expect(page.getByText("Pick a reading for 行, or more than one")).toBeVisible();
    // Nothing runs off the side at phone width.
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(width).toBeLessThanOrEqual(viewport.width);
    await page.screenshot({ path: `test-results/screenshots/new-deck-${name}.png`, fullPage: true });

    await page.getByLabel("Add 行 xíng").check();
    await page.getByRole("button", { name: "Save deck" }).click();
    await page.getByRole("button", { name: "Edit Food and drink" }).click();
    await page.getByRole("button", { name: "Edit 老师" }).click();
    await expect(page.getByRole("form", { name: "Edit 老师" })).toBeVisible();
    await page.getByRole("button", { name: "Delete deck" }).click();
    await expect(page.getByRole("group", { name: "Delete Food and drink?" })).toBeVisible();
    await page.screenshot({ path: `test-results/screenshots/edit-deck-${name}.png`, fullPage: true });
  });
}

for (const [name, viewport] of Object.entries(VIEWPORTS)) {
  test(`weak characters, practice and stats fit a ${name} viewport`, async ({ page, db }) => {
    await page.setViewportSize(viewport);
    await db.seed({ reviews: true, slips: { 老师: [1, 2], 学生: [4, 0], 谢谢: [1, 0] } });
    await page.goto("/");
    await page.getByRole("button", { name: "Weak characters" }).click();
    await expect(page.getByRole("list", { name: "Weak characters" }).getByRole("listitem")).toHaveCount(4);
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(width).toBeLessThanOrEqual(viewport.width);
    await page.screenshot({ path: `test-results/screenshots/weak-${name}.png`, fullPage: true });

    await page.getByRole("button", { name: "Practise" }).click();
    await expect(page.getByTestId("writing-grid")).toHaveAttribute("data-ready", "true");
    await expect(page.getByTestId("writing-grid")).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("button", { name: "Leave practice" })).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: `test-results/screenshots/practice-${name}.png` });

    await page.getByRole("button", { name: "Leave practice" }).click();
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await page.getByRole("button", { name: "Stats" }).click();
    await expect(page.getByRole("list", { name: "Reviews due" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      viewport.width,
    );
    await page.screenshot({ path: `test-results/screenshots/stats-${name}.png`, fullPage: true });
  });
}
