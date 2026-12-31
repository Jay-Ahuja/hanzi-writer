import type { Page } from "@playwright/test";
import { test, expect, addHskDeck, expectToday, openDeck } from "./fixtures.ts";
import { passIntro, writeCharacter } from "./strokes.ts";

// HSK 1 as built by `npm run data:build` (public/data/hsk-1.json): 500 words, first 爱 ài.
const HSK1_WORDS = 500;
const FIRST_ENGLISH = "to love; to be fond of; to like";
const FIRST_NOTE = "(strongest everyday affection)"; // scripts/data/context-notes.json

const decks = (page: Page) => page.getByRole("list", { name: "Decks" });
const prompt = (page: Page) => page.getByRole("region", { name: "Prompt" });

/** The levels on the shelf, for the script chosen above it. */
const books = (page: Page) => page.getByRole("list", { name: "HSK levels to add" }).getByRole("button");

test("activating HSK 1 (simplified) creates the deck with its words, and home shows its new count (AC13)", async ({
  page,
  db,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Start HSK 1" }).click();
  const deck = decks(page).getByRole("listitem");
  await expect(deck).toHaveCount(1);
  // The first-run button is gone; focus moves to Start writing.
  await expect(page.getByRole("button", { name: "Start writing" })).toBeFocused();
  await expect(deck).toContainText("HSK 1 · simplified");
  await expect(deck).toContainText(`0 of ${HSK1_WORDS} learned`);
  await expect(deck).toContainText("10 today");
  await expectToday(page, 0, 10);

  const dump = await db.dump();
  expect(dump.cards).toHaveLength(HSK1_WORDS);
  expect(dump.cards.every((c) => c.script === "simplified" && c.introducedAt === null)).toBe(true);

  // Studying starts with the list's first word, prompted in English and pinyin.
  await page.getByRole("button", { name: "Start writing" }).click();
  await expect(prompt(page).getByRole("heading", { name: FIRST_ENGLISH })).toBeVisible();
  await expect(prompt(page).getByText("ài", { exact: true })).toBeVisible();
  await expect(page.getByText("1 / 10")).toBeVisible();
});

test("an HSK deck's words come with their context note, shown in English-only mode (AC25)", async ({
  page,
}) => {
  test.slow(); // the intro, tracing and writing 爱 take ~15 s
  const start = new Date("2026-12-01T10:00:00");
  await page.clock.install({ time: start });
  await page.goto("/");
  await page.getByRole("button", { name: "Start HSK 1" }).click();
  await expect(decks(page)).toContainText("HSK 1 · simplified");
  await openDeck(page, "HSK 1 · simplified");
  await page.getByLabel("Prompt for HSK 1 · simplified").selectOption({ label: "English only" });

  // A new word's intro shows its note, and pinyin too whatever the mode (spec decision #54).
  await page.getByRole("button", { name: "Start writing" }).click();
  const heading = prompt(page).getByRole("heading", { level: 1 });
  await expect(heading).toHaveText(`${FIRST_ENGLISH} ${FIRST_NOTE}`);
  const grid = page.getByTestId("writing-grid");
  await passIntro(page, grid, "爱");
  await writeCharacter(page, grid, "爱");
  await page.getByRole("group", { name: "Grade" }).getByRole("button", { name: /^Easy/ }).click();
  await page.getByRole("button", { name: "Leave session" }).click();

  // A month later 爱 is due: its review prompt is English with the note, and no pinyin.
  await page.clock.setSystemTime(new Date(start.getTime() + 30 * 24 * 3600 * 1000));
  await page.reload();
  await page.getByRole("button", { name: "Start writing" }).click();
  await expect(grid).toHaveAttribute("data-char", "爱");
  await expect(prompt(page)).not.toContainText("New word");
  await expect(heading).toHaveText(`${FIRST_ENGLISH} ${FIRST_NOTE}`);
  await expect(prompt(page).getByText("ài", { exact: true })).toHaveCount(0);
});

test("a traditional HSK deck makes separate cards and expects traditional strokes (AC21)", async ({
  page,
  db,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Start HSK 1" }).click();
  await expect(decks(page)).toContainText("HSK 1 · simplified");
  await addHskDeck(page, "HSK 1", "Traditional");
  await expect(decks(page).getByRole("listitem")).toHaveCount(2);
  // The book left the shelf; focus follows it to its deck.
  await expect(page.getByRole("button", { name: "Options for HSK 1 · traditional" })).toBeFocused();
  await expect(books(page)).toHaveCount(6);
  await expect(page.getByRole("button", { name: "Add HSK 1", exact: true })).toHaveCount(0);

  const cards = (await db.dump()).cards;
  expect(cards.filter((c) => c.key === "simplified|爱|ài")).toHaveLength(1);
  expect(cards.filter((c) => c.key === "traditional|愛|ài")).toHaveLength(1);

  // Study only the traditional deck: the grid wants 愛, and its strokes complete the word.
  await decks(page).getByRole("button", { name: "Study HSK 1 · traditional" }).click();
  await expect(page.getByTestId("session-deck")).toHaveText("HSK 1 · traditional");
  const grid = page.getByTestId("writing-grid");
  await expect(grid).toHaveAttribute("data-char", "愛");
  await passIntro(page, grid, "愛"); // a new word: watched and traced first
  await writeCharacter(page, grid, "愛");
  const result = page.getByRole("region", { name: "Result" });
  await expect(result.getByRole("heading", { level: 1 })).toHaveText("愛");
});

test("studying one deck shows only its words, from that deck", async ({ page, db }) => {
  await db.seed({ reviews: true });
  await page.goto("/");
  await addHskDeck(page, "HSK 1", "Simplified");
  await expect(decks(page).getByRole("listitem")).toHaveCount(2);
  await decks(page).getByRole("button", { name: "Study HSK 1 sample" }).click();
  await expect(page.getByTestId("session-deck")).toHaveText("HSK 1 sample");
  await expect(prompt(page).getByRole("heading", { name: "teacher" })).toBeVisible();
  await expect(page.getByText("1 / 5")).toBeVisible();
});

test("prompt mode per deck: both, English with its context note only, pinyin only (AC12)", async ({
  page,
  db,
}) => {
  await db.seed({ reviews: true });
  await db.setContextNote("老师", "(at school)");
  await page.goto("/");
  const mode = page.getByLabel("Prompt for HSK 1 sample");
  await openDeck(page, "HSK 1 sample");
  await expect(mode).toHaveValue("english+pinyin");

  async function studyFirstWord() {
    await page.getByRole("button", { name: "Start writing" }).click();
    await expect(page.getByTestId("writing-grid")).toHaveAttribute("data-char", "老");
  }
  async function leave() {
    await page.getByRole("button", { name: "Leave session" }).click();
  }

  await studyFirstWord();
  await expect(prompt(page).getByRole("heading", { level: 1 })).toHaveText("teacher (at school)");
  await expect(prompt(page).getByText("lǎoshī")).toBeVisible();
  await leave();

  await openDeck(page, "HSK 1 sample");
  await mode.selectOption({ label: "English only" });
  await expect(mode).toHaveValue("english"); // shows the saved mode, so the save has finished
  await page.reload(); // the choice is saved
  await openDeck(page, "HSK 1 sample");
  await expect(mode).toHaveValue("english");
  await studyFirstWord();
  await expect(prompt(page).getByRole("heading", { level: 1 })).toHaveText("teacher (at school)");
  await expect(prompt(page).getByText("lǎoshī")).toHaveCount(0);
  await leave();

  await openDeck(page, "HSK 1 sample");
  await mode.selectOption({ label: "Pinyin only" });
  await expect(mode).toHaveValue("pinyin");
  // Saving doesn't take the select away from a keyboard user.
  await mode.focus();
  await mode.selectOption({ label: "English and pinyin" });
  await expect(page.getByRole("status")).toHaveText("");
  await expect(mode).toBeFocused();
  await mode.selectOption({ label: "Pinyin only" });
  await expect(page.getByRole("status")).toHaveText("");
  await studyFirstWord();
  await expect(prompt(page).getByRole("heading", { level: 1 })).toHaveText("lǎoshī");
  await expect(prompt(page).getByText("teacher")).toHaveCount(0);
  await expect(prompt(page).getByText("(at school)")).toHaveCount(0);
});

test("turning a deck off leaves it out of Study, and turning it on brings it back", async ({ page, db }) => {
  await db.seed();
  await page.goto("/");
  await openDeck(page, "HSK 1 sample");
  await page.getByRole("button", { name: "Turn off HSK 1 sample" }).click();
  await expect(page.getByText("No decks turned on.")).toBeVisible();
  // The deck moved lists; focus follows it to its Turn on button.
  await expect(page.getByRole("button", { name: "Turn on HSK 1 sample" })).toBeFocused();
  await expect(page.getByRole("button", { name: "Start writing" })).toHaveCount(0);
  const off = page.getByRole("list", { name: "Turned-off decks" });
  await expect(off).toContainText("HSK 1 sample");
  await expect(off).toContainText("5 words");

  await page.getByRole("button", { name: "Turn on HSK 1 sample" }).click();
  await expectToday(page, 0, 5);
  await expect(off).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Options for HSK 1 sample" })).toBeFocused();
});

test("a deck added before the lists were corrected has the right readings and the missing words the next time the app opens", async ({
  page,
  db,
}) => {
  // HSK 2 as it was: 脏 with the reading and English of another word, and 大海 with a wrong tone.
  await page.route("**/data/hsk-2.json", (route) =>
    route.fulfill({
      json: [
        { s: "脏", t: "臟", p: "zàng", e: "viscera; (anatomy) organ", n: "(internal organs, viscera)" },
        { s: "大海", t: "大海", p: "dǎhǎi", e: "sea; ocean", n: "(the open sea)" },
      ],
    }),
  );
  await page.goto("/");
  await addHskDeck(page, "HSK 2", "Simplified");
  await expect(decks(page)).toContainText("HSK 2 · simplified");
  const words = async () => (await db.dump()).cards.map((c) => [c.hanzi, c.pinyin, c.english]).sort();
  expect(await words()).toEqual([
    ["大海", "dǎhǎi", "sea; ocean"],
    ["脏", "zàng", "viscera; (anatomy) organ"],
  ]);

  await page.reload();
  await page.getByRole("button", { name: "Start writing" }).click();
  await expect(prompt(page).getByRole("heading", { name: "dirty; filthy" })).toBeVisible();
  await expect(prompt(page).getByText("zāng", { exact: true })).toBeVisible();
  expect(await words()).toEqual(
    [
      ["大海", "dàhǎi", "sea; ocean"],
      ["脏", "zāng", "dirty; filthy"],
      ["长", "cháng", "long; length"],
      ["倒", "dǎo", "to fall over; to collapse; to go bankrupt"],
      ["得", "dé", "to get; to obtain; to win"],
    ].sort(),
  );
});

test("a word list that fails to load shows an error, adds nothing, and a second try works", async ({
  page,
  db,
  consoleErrors,
}) => {
  await db.seed();
  await page.route("**/data/hsk-2.json", (route) => route.fulfill({ status: 500, body: "down" }));
  await page.setViewportSize({ width: 390, height: 667 }); // the shelf is well below the message
  await page.goto("/");
  await addHskDeck(page, "HSK 2", "Traditional");
  await expect(page.getByRole("alert")).toContainText("Couldn't add HSK 2. Try again.");
  await expect(page.getByRole("alert")).toBeInViewport();
  await expect(decks(page).getByRole("listitem")).toHaveCount(1);
  // The book is still on the shelf, for the script chosen.
  await expect(page.getByRole("button", { name: "Traditional" })).toHaveAttribute("aria-pressed", "true");

  await page.unroute("**/data/hsk-2.json");
  await page.getByRole("button", { name: "Add HSK 2" }).click();
  await expect(decks(page)).toContainText("HSK 2 · traditional");
  await expect(page.getByRole("alert")).toHaveCount(0);
  consoleErrors.length = 0; // the browser logs the deliberate 500
});

test("the shelf has every level with its word count in the chosen script; a first run can start at any", async ({
  page,
}) => {
  await page.goto("/");
  const shelf = page.getByRole("list", { name: "HSK levels to add" }).getByRole("listitem");
  await expect(shelf).toHaveCount(7);
  await expect(shelf.first()).toContainText("500 words");
  await expect(shelf.last()).toContainText("5,625 words");
  await page.getByRole("button", { name: "Traditional" }).click();
  await expect(shelf.first()).toContainText("498 words");
  await page.getByRole("button", { name: "Add HSK 3" }).click();
  await expect(decks(page)).toContainText("HSK 3 · traditional");
  await expect(page.getByRole("button", { name: "Start writing" })).toBeFocused();
  await expect(decks(page)).toContainText("0 of 966 learned");
  // The script chosen on the first run stays chosen.
  await expect(page.getByRole("button", { name: "Traditional", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(shelf).toHaveCount(6);
});

test("with every level of a script added, the shelf says so and the other script still has its books", async ({
  page,
}) => {
  await page.route("**/data/hsk-*.json", (route) =>
    route.fulfill({ json: [{ s: "爱", t: "愛", p: "ài", e: "to love" }] }),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Start HSK 1" }).click();
  for (const level of ["HSK 2", "HSK 3", "HSK 4", "HSK 5", "HSK 6", "HSK 7–9"]) {
    await page.getByRole("button", { name: `Add ${level}` }).click();
    await expect(page.getByRole("button", { name: `Options for ${level} · simplified` })).toBeFocused();
  }
  await expect(page.getByText("You have every simplified level.")).toBeVisible();
  await expect(books(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Traditional" }).click();
  await expect(books(page)).toHaveCount(7);
});

test("a book says Adding while its word list loads, and a second tap adds nothing more", async ({
  page,
  db,
}) => {
  await db.seed();
  let answer = () => {};
  const held = new Promise<void>((done) => (answer = done));
  const fetched: string[] = [];
  await page.route("**/data/hsk-*.json", async (route) => {
    fetched.push(route.request().url());
    await held;
    await route.continue();
  });
  await page.goto("/");
  const book = page.getByRole("button", { name: "Add HSK 2" });
  await book.click();
  await expect(book).toContainText("Adding…");
  await expect(page.getByRole("button", { name: "Add HSK 3" })).not.toContainText("Adding…");
  await page.getByRole("button", { name: "Add HSK 3" }).click({ force: true });
  answer();
  await expect(decks(page)).toContainText("HSK 2 · simplified");
  await expect(decks(page).getByRole("listitem")).toHaveCount(2);
  expect(fetched).toHaveLength(1);
});

test("a double tap on Start HSK 1 loads the word list once and makes one deck", async ({ page }) => {
  const fetched: string[] = [];
  page.on("request", (r) => r.url().endsWith("/data/hsk-1.json") && fetched.push(r.url()));
  await page.goto("/");
  await page.getByRole("button", { name: "Start HSK 1" }).dblclick();
  await expect(decks(page).getByRole("listitem")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Start writing" })).toBeFocused();
  expect(fetched).toHaveLength(1);
});

test("a double tap on Turn off or Turn on keeps the keyboard's place", async ({ page, db }) => {
  await db.seed();
  await page.goto("/");
  await openDeck(page, "HSK 1 sample");
  await page.getByRole("button", { name: "Turn off HSK 1 sample" }).dblclick();
  const turnOn = page.getByRole("button", { name: "Turn on HSK 1 sample" });
  await expect(turnOn).toBeFocused();
  await turnOn.dblclick();
  await expect(page.getByRole("button", { name: "Options for HSK 1 sample" })).toBeFocused();
});

test("after a failed add, only the book being added says Adding", async ({ page, consoleErrors }) => {
  await page.route("**/data/hsk-2.json", (route) => route.fulfill({ status: 500, body: "down" }));
  let answer = () => {};
  const held = new Promise<void>((done) => (answer = done));
  await page.route("**/data/hsk-1.json", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Add HSK 2" }).click();
  await expect(page.getByRole("alert")).toContainText("Couldn't add HSK 2.");
  await page.getByRole("button", { name: "Start HSK 1" }).click();
  await expect(page.getByRole("button", { name: "Add HSK 1", exact: true })).toContainText("Adding…");
  await expect(page.getByRole("button", { name: "Add HSK 2" })).not.toContainText("Adding…");
  answer();
  await expect(decks(page)).toContainText("HSK 1 · simplified");
  consoleErrors.length = 0; // the browser logs the deliberate 500
});

test("a turned-off HSK deck is not on the shelf, and turning it on doesn't download its word list again", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Start HSK 1" }).click();
  await openDeck(page, "HSK 1 · simplified");
  await page.getByRole("button", { name: "Turn off HSK 1 · simplified" }).click();
  await expect(page.getByRole("list", { name: "Turned-off decks" })).toContainText("HSK 1 · simplified");

  const fetched: string[] = [];
  page.on("request", (r) => r.url().includes("/data/hsk-") && fetched.push(r.url()));
  await expect(books(page)).toHaveCount(6);
  await expect(page.getByRole("button", { name: "Add HSK 1", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Turn on HSK 1 · simplified" }).click();
  await expect(decks(page)).toContainText("HSK 1 · simplified");
  expect(fetched).toEqual([]);
});

test("when home can't re-read the decks it keeps them on screen, and Try again reads them", async ({
  page,
  db,
  consoleErrors,
}) => {
  await db.seed();
  await page.goto("/");
  await expect(decks(page)).toContainText("HSK 1 sample");
  await db.closeDb();
  await openDeck(page, "HSK 1 sample");
  await page.getByRole("button", { name: "Turn off HSK 1 sample" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Couldn't change the deck." })).toBeVisible();
  await expect(page.getByRole("alert").filter({ hasText: "Couldn't refresh your decks" })).toBeVisible();
  await expect(decks(page)).toContainText("HSK 1 sample"); // still on screen

  await db.openDb();
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Couldn't refresh" })).toHaveCount(0);
  await expect(decks(page)).toContainText("0 of 5 learned");
  await expect(decks(page)).toContainText("5 today");
  consoleErrors.length = 0; // Dexie may log the closed database
});
