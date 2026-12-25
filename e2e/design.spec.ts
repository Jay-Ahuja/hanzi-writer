import { test, expect, expectToday, openDeck, type Db } from "./fixtures.ts";
import type { Page } from "@playwright/test";
import { drawStroke, medians, WRONG_STROKE, writeCharacter } from "./strokes.ts";

// The navy front end (spec #83): tabs, home's next word and deck rows, hints in words, and the end
// of a session.

const SHOTS = "test-results/screenshots";
const grid = (page: Page) => page.getByTestId("writing-grid");
const tabs = (page: Page) => page.getByRole("navigation", { name: "Main" });
const tab = (page: Page, name: string) => tabs(page).getByRole("button", { name });

/** Write the word on screen without a mistake and confirm a grade. */
async function writeWord(page: Page, position: string, grade: "Good" | "Again") {
  await expect(page.getByText(position, { exact: true })).toBeVisible();
  const word = page.getByRole("list", { name: "Word" }).getByRole("listitem");
  const length = await word.count();
  for (let i = 0; i < length; i++) {
    await expect(page.getByRole("img", { name: `character ${i + 1} of ${length}` })).toBeVisible();
    await writeCharacter(page, grid(page), (await grid(page).getAttribute("data-char"))!);
  }
  await page
    .getByRole("group", { name: "Grade" })
    .getByRole("button", { name: new RegExp(`^${grade}`) })
    .click();
}

for (const width of [390, 1280]) {
  test(`the tabs move between the main screens at ${width}px, and are gone while writing`, async ({
    page,
    db,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await db.seed({ reviews: true, slips: { 老师: [1, 0] } });
    await page.goto("/");
    await expect(tab(page, "Learn")).toHaveAttribute("aria-current", "page");
    for (const name of ["Weak characters", "Stats", "Settings"]) {
      await tab(page, name).click();
      await expect(page.getByRole("heading", { name, level: 1 })).toBeFocused();
      await expect(tab(page, name)).toHaveAttribute("aria-current", "page");
      await expect(tabs(page).locator("[aria-current]")).toHaveCount(1);
    }
    await tab(page, "Learn").click();
    await expect(page.getByRole("heading", { name: "Hanzi Writer", level: 1 })).toBeFocused();

    await page.getByRole("button", { name: "Start writing" }).click();
    await expect(grid(page)).toBeVisible();
    await expect(tabs(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Leave session" }).click();

    await tab(page, "Weak characters").click();
    await page.getByRole("button", { name: "Practise" }).click();
    await expect(grid(page)).toBeVisible();
    await expect(tabs(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Leave practice" }).click();
    await expect(tabs(page)).toBeVisible();
  });
}

const hero = (page: Page) => page.locator(".hero");

test("home shows the next new word with its strokes, and none when only reviews are left", async ({
  page,
  db,
}) => {
  await db.seed(); // new words: 老师 first
  await page.goto("/");
  await expect(hero(page)).toContainText("Next new word");
  await expect(hero(page)).toContainText("lǎoshī");
  await expect(hero(page)).toContainText("teacher");
  await expect(hero(page)).toContainText(`${medians("老").length + medians("师").length} strokes`);
  await expect(hero(page).locator(".char-box svg.glyph")).toHaveCount(2);
  await expectToday(page, 0, 5);

  await db.seed({ reviews: true });
  await page.reload();
  await expect(hero(page)).toContainText("5 words to review today.");
  await expect(hero(page)).not.toContainText("老"); // it would give the answer away
  await expect(hero(page)).not.toContainText("Next new word");
});

test("home shows the next new word as text when its strokes can't be loaded", async ({
  page,
  db,
  consoleErrors,
}) => {
  await db.seed();
  await page.route("**/strokes/%E8%80%81.json", (route) => route.fulfill({ status: 503 })); // 老
  await page.goto("/");
  const boxes = hero(page).locator(".char-box");
  await expect(boxes.nth(1).locator("svg.glyph")).toHaveCount(1); // 师 loaded
  await expect(boxes.nth(0).locator("svg.glyph")).toHaveCount(0);
  await expect(boxes.nth(0).getByText("老")).not.toHaveClass(/visually-hidden/);
  await expect(hero(page)).not.toContainText(/stroke/);
  consoleErrors.length = 0; // the browser logs the deliberate 503
});

test("a deck's row studies it, by keyboard too, and does nothing when nothing is due", async ({
  page,
  db,
}) => {
  await db.seed({ reviews: true });
  for (const word of ["学生", "中国", "谢谢", "你好"]) await db.deleteCard(word);
  await page.goto("/");
  const row = page.getByRole("button", { name: "Study HSK 1 sample" });
  await expect(row).toContainText("1 of 5 learned"); // deleteCard leaves the deck's links
  await expect(row).toContainText("1 today");
  await row.focus();
  await page.keyboard.press("Enter");
  await expect(grid(page)).toBeVisible();
  await writeWord(page, "1 / 1", "Good");
  await page.getByRole("button", { name: "Home" }).click();
  await expect(row).toContainText("Done today");
  await expect(row).toHaveAttribute("aria-disabled", "true");
  await row.click({ force: true });
  await expect(page.getByRole("heading", { name: "All done for today" })).toBeVisible();
});

test("a deck's options take focus when they open, and give it back on Escape", async ({ page, db }) => {
  await db.seed();
  await page.goto("/");
  const options = page.getByRole("button", { name: "Options for HSK 1 sample" });
  await expect(options).toHaveAttribute("aria-expanded", "false");
  await openDeck(page, "HSK 1 sample");
  await expect(options).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByLabel("Prompt for HSK 1 sample")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByLabel("Prompt for HSK 1 sample")).toHaveCount(0);
  await expect(options).toBeFocused();
});

/** Open a session at phone size on the sample deck, without the words given. */
async function startSession(page: Page, db: Db, without: string[] = []) {
  await page.setViewportSize({ width: 390, height: 844 });
  await db.seed({ writingMode: "strokes", reviews: true });
  for (const word of without) await db.deleteCard(word);
  await page.goto("/");
  await page.getByRole("button", { name: "Start writing" }).click();
}

test("a hint says what to do until its stroke is written", async ({ page, db }) => {
  await startSession(page, db);
  const message = page.getByText("Watch the next stroke, then draw it.");
  await expect(grid(page)).toHaveAttribute("data-ready", "true");
  await expect(message).toHaveCount(0);
  await page.getByRole("button", { name: "Hint" }).click();
  await expect(message).toBeVisible();
  await writeCharacter(page, grid(page), "老", { to: 1 });
  await expect(message).toHaveCount(0);
});

test("tracing a new word counts its strokes", async ({ page, db }) => {
  await db.seed();
  await page.goto("/");
  await page.getByRole("button", { name: "Start writing" }).click();
  await expect(grid(page)).toHaveAttribute("data-step", "trace", { timeout: 15_000 });
  const steps = page.getByRole("list", { name: "Steps" });
  await expect(steps.locator("[aria-current=step]")).toHaveText("Trace");
  await expect(page.getByText("Stroke 1 of 6")).toBeVisible();
  await writeCharacter(page, grid(page), "老", { to: 2 });
  await expect(page.getByText("Stroke 3 of 6")).toBeVisible();
});

test("a wrong stroke flashes the frame but never moves the grid from under the pen", async ({ page, db }) => {
  await startSession(page, db);
  await expect(grid(page)).toHaveAttribute("data-ready", "true");
  const before = await grid(page).boundingBox();
  await drawStroke(page, grid(page), WRONG_STROKE);
  await expect(page.locator(".grid-miss")).toHaveCount(1);
  expect(await grid(page).boundingBox()).toEqual(before);
});

test("freehand: a refusal flashes the frame each time and its message leaves the grid and buttons in place; an accepted character gets the green frame", async ({
  page,
  db,
}) => {
  await db.seed({ reviews: true });
  await page.goto("/");
  await page.getByRole("button", { name: "Start writing" }).click();
  await expect(grid(page)).toHaveAttribute("data-ready", "true");
  const check = page.getByRole("button", { name: "Check" });
  const places = async () => [await grid(page).boundingBox(), await check.boundingBox()];
  const before = await places();
  const flash = page.locator(".grid-miss");
  const flashes = () => flash.evaluate((el) => el.getAnimations().length);
  for (const s of medians("学")) await drawStroke(page, grid(page), s);
  await expect(flash).toHaveCount(0);
  await check.click();
  await expect(page.getByRole("alert")).toHaveText(/doesn't look like the character/);
  expect(await flashes()).toBe(1);
  expect(await places()).toEqual(before);
  // More ink takes the flash away, and the next refusal plays it again.
  await drawStroke(page, grid(page), medians("一")[0]);
  await expect(flash).toHaveCount(0);
  await check.click();
  expect(await flashes()).toBe(1);

  await expect(grid(page)).not.toHaveClass(/grid-complete/);
  // Read in one go: the next character's grid comes 400 ms later, and would hide what stayed.
  const accepted = await page.getByRole("button", { name: "I wrote it right" }).evaluate(async (button) => {
    (button as HTMLButtonElement).click();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    return {
      green: document.querySelectorAll(".grid-complete").length,
      messages: document.querySelectorAll("[role=alert]").length,
      flashes: document.querySelectorAll(".grid-miss").length,
    };
  });
  expect(accepted).toEqual({ green: 1, messages: 0, flashes: 0 });
});

test("the end of a session shows its numbers and what was written, and home then has nothing to start", async ({
  page,
  db,
}) => {
  await startSession(page, db, ["学生", "中国", "谢谢"]);
  await writeWord(page, "1 / 2", "Good");
  await writeWord(page, "2 / 2", "Again");
  await writeWord(page, "3 / 3", "Good"); // the Again word comes back
  await expect(page.getByRole("heading", { name: "All done for now" })).toBeVisible();
  await expect(page.getByText("2 words reviewed (3 reviews), 1 graded Again.")).toBeVisible();
  // Each character once, in the order written, though one word was written twice.
  const wall = page.getByRole("list", { name: "Characters you wrote" });
  await expect(wall.getByRole("listitem")).toHaveText(["老", "师", "你", "好"]);
  await expect(wall.locator("svg.glyph")).toHaveCount(4);
  await page.screenshot({ path: `${SHOTS}/design-done.png` });
  await page.getByRole("button", { name: "Home" }).click();
  await expect(page.getByText("1-day streak")).toBeVisible();
  await expect(page.getByRole("heading", { name: "All done for today" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Start writing" })).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}/design-all-done.png` });
});

test("text uses the app's own fonts, pinyin's tone marks too", async ({ page, db }) => {
  await db.seed({ reviews: true });
  await page.goto("/");
  await page.getByRole("button", { name: "Start writing" }).click();
  await expect(page.getByText("lǎoshī")).toBeVisible();
  const loaded = () =>
    page.evaluate(() =>
      [...document.fonts]
        .filter((f) => f.status === "loaded")
        .map(
          (f) =>
            `${f.family.replaceAll('"', "")} ${f.unicodeRange.startsWith("U+0-") ? "Latin" : "extended"}`,
        )
        .sort(),
    );
  // Headings in one, the rest in the other, whose extended file has ǎ.
  await expect
    .poll(loaded)
    .toEqual(
      expect.arrayContaining([
        "EB Garamond Variable Latin",
        "Source Sans 3 Variable Latin",
        "Source Sans 3 Variable extended",
      ]),
    );
});
