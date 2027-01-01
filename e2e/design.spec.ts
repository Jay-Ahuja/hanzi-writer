import { test, expect, addHskDeck, expectToday, openDeck, type Db } from "./fixtures.ts";
import type { Locator, Page } from "@playwright/test";
import { drawStroke, medians, WRONG_STROKE, writeCharacter } from "./strokes.ts";

// The navy front end (spec #83): tabs, home's next word and deck covers, hints in words, and the end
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
    await expect(page.getByRole("heading", { name: "Morning Ink", level: 1 })).toBeFocused();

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

test("a deck's cover studies it, by keyboard too, and does nothing once it has no words", async ({
  page,
  db,
}) => {
  await db.seed({ reviews: true });
  for (const word of ["学生", "中国", "谢谢", "你好"]) await db.deleteCard(word);
  await page.goto("/");
  const row = page.getByRole("button", { name: "Study HSK 1 sample" });
  // deleteCard leaves the deck's links
  await expect(page.getByRole("list", { name: "Decks" })).toContainText("1 of 5 learned");
  await expect(row).toContainText("1 today");
  await row.focus();
  await page.keyboard.press("Enter");
  await expect(grid(page)).toBeVisible();
  await writeWord(page, "1 / 1", "Good");
  await page.getByRole("button", { name: "Home" }).click();
  // Done for today, with a learned word: the cover isn't a dead end (AC56, learn-more.spec.ts).
  await expect(page.getByRole("button", { name: "Done today: HSK 1 sample Practise" })).toBeEnabled();
  await db.deleteCard("老师");
  await page.reload();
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

const box = async (l: Locator) => (await l.boundingBox())!;

test("a cover draws its deck's character, which no name reads out, and a failed one leaves the title", async ({
  page,
  db,
  consoleErrors,
}) => {
  await db.seed();
  await page.route("**/strokes/%E4%B9%A6.json", (route) => route.fulfill({ status: 503 })); // 书
  await page.goto("/");
  await addHskDeck(page, "HSK 1", "Simplified");
  const cover = (name: string) => page.getByRole("button", { name, exact: true });
  await expect(cover("Study HSK 1 sample 5 today").locator("svg")).toHaveCount(1);
  await expect(cover("Study HSK 1 · simplified 10 today")).toBeVisible();
  await expect(cover("Study HSK 1 · simplified 10 today").locator("svg")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Add HSK 2" }).locator("svg.glyph")).toHaveCount(1);
  consoleErrors.length = 0; // the browser logs the deliberate 503
});

test("on a phone two covers share a row, and options open under it across the page", async ({ page, db }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await db.seed();
  await page.goto("/");
  await addHskDeck(page, "HSK 1", "Simplified");
  const covers = page.getByRole("list", { name: "Decks" }).getByRole("button", { name: /^Study/ });
  await expect(covers).toHaveCount(2);
  const [left, right] = [await box(covers.nth(0)), await box(covers.nth(1))];
  expect(right.y).toBe(left.y);
  expect(right.x).toBeGreaterThan(left.x + left.width);

  await page
    .getByRole("button", { name: /^Options for/ })
    .first()
    .click();
  const panel = await box(page.locator(".deck-options"));
  expect((await box(covers.nth(1))).y).toBe(left.y); // the right-hand deck stayed in its place
  expect(panel.y).toBeGreaterThan(left.y + left.height);
  expect(panel.x).toBe(left.x);
  expect(panel.x + panel.width).toBeCloseTo(right.x + right.width, 0);
});

for (const [width, perRow] of [
  [320, 2],
  [820, 4],
  [1280, 4],
] as const) {
  test(`home at ${width}px has ${perRow} decks in a row, nothing off the side and level names on one line`, async ({
    page,
    db,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await db.seed();
    await page.goto("/");
    await addHskDeck(page, "HSK 1", "Simplified");
    await addHskDeck(page, "HSK 1", "Traditional");
    const covers = page.getByRole("list", { name: "Decks" }).getByRole("button", { name: /^Study/ });
    await expect(covers).toHaveCount(3);
    const tops = await covers.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().top));
    const first = await box(page.getByRole("button", { name: "New deck" }));
    const y = [...tops, first.y].map(Math.round);
    expect(y.filter((t) => t === y[0])).toHaveLength(perRow);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(over).toBeLessThanOrEqual(0);
    // The longest level name stays on one line, inside its book.
    const book = page.getByRole("button", { name: "Add HSK 7–9" });
    const [cover, name] = [await box(book), await box(book.locator("strong"))];
    expect(name.height).toBeLessThan(30);
    const nameWidth = await book.locator("strong").evaluate((e) => e.scrollWidth);
    expect(name.x + nameWidth).toBeLessThanOrEqual(cover.x + cover.width);
  });
}

test("adding a level never moves the page under the finger, and Start HSK 1 says it is working", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 1100 });
  let answer = () => {};
  const held = new Promise<void>((done) => (answer = done));
  await page.route("**/data/hsk-1.json", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto("/");
  const book = page.getByRole("button", { name: "Add HSK 1", exact: true });
  await expect(book).toBeVisible();
  await page.evaluate(() => document.fonts.ready); // the text is a line taller until its font loads
  const before = await box(book);
  await book.click();
  await expect(book).toContainText("Adding…");
  await expect(page.getByRole("status")).toHaveText("Adding HSK 1…"); // for screen readers
  await expect(page.locator(".hero").getByRole("button", { name: "Adding HSK 1…" })).toBeVisible();
  expect(await box(book)).toEqual(before);
  answer();
  await expect(page.getByRole("button", { name: "Start writing" })).toBeFocused();
});

test("counts over a thousand are written the same on a deck, turned on or off, as on the shelf", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Add HSK 6" }).click();
  await expect(page.getByRole("list", { name: "Decks" })).toContainText("0 of 1,136 learned");
  await openDeck(page, "HSK 6 · simplified");
  await page.getByRole("button", { name: "Turn off HSK 6 · simplified" }).click();
  await expect(page.getByRole("list", { name: "Turned-off decks" })).toContainText("1,136 words");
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
  await expect(page.getByRole("alert")).toHaveText(/Fix it or Reveal it/);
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
  // Three words written take 20–30 s, the whole default limit: on a busy machine (load 67) the test
  // reached its last screen and ran out of time there (2026-12-27).
  test.setTimeout(60_000);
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
