import { test, expect, addHskDeck, expectToday, openDeck } from "./fixtures.ts";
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
    await expectToday(page, 5, 0);
    await page.screenshot({ path: `test-results/screenshots/home-${name}.png` });

    await page.getByRole("button", { name: "Start writing" }).click();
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
    await expect(page.locator(".cover-glyph svg")).toHaveCount(7);
    await page.screenshot({ path: `test-results/screenshots/home-first-run-${name}.png` });

    await page.getByRole("button", { name: "Start HSK 1" }).click();
    await expect(page.getByRole("button", { name: "Start writing" })).toBeFocused();
    await addHskDeck(page, "HSK 1", "Traditional");
    await expect(page.getByRole("button", { name: "Options for HSK 1 · traditional" })).toBeFocused();
    await addHskDeck(page, "HSK 2", "Simplified");
    await expect(page.getByRole("button", { name: "Options for HSK 2 · simplified" })).toBeFocused();
    // Wait until HSK 2 is added: Playwright's retries on a disabled button scroll it to the top of
    // the page, which pushes Start writing off screen.
    await openDeck(page, "HSK 1 · traditional");
    const turnOff = page.getByRole("button", { name: "Turn off HSK 1 · traditional" });
    await expect(turnOff).toBeEnabled();
    await turnOff.click();
    await expect(page.getByRole("list", { name: "Turned-off decks" })).toContainText("HSK 1 · traditional");
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(page.getByRole("button", { name: "Start writing" })).toBeInViewport();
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
    await page.getByRole("button", { name: "Start writing" }).click();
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
    await expect(page.getByRole("button", { name: "Tap to skip" })).toBeInViewport({ ratio: 1 });
    const watchBox = await grid.boundingBox();
    await page.screenshot({ path: `test-results/screenshots/intro-watch-${name}.png` });

    await expect(grid).toHaveAttribute("data-step", "trace", { timeout: 15_000 });
    await expect(grid).toHaveAttribute("data-ready", "true");
    await fits();
    expect(await grid.boundingBox()).toEqual(watchBox); // "Tap to skip" going moves nothing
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
    await openDeck(page, "Food and drink");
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
    await page.getByRole("button", { name: "Stats" }).click();
    await expect(page.getByRole("list", { name: "Reviews due" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      viewport.width,
    );
    await page.screenshot({ path: `test-results/screenshots/stats-${name}.png`, fullPage: true });
  });
}
