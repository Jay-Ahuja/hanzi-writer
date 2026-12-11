import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures.ts";
import { writeCharacter } from "./strokes.ts";

// HSK 1 as built by `npm run data:build` (public/data/hsk-1.json): 497 words, first 爱 ài.
const HSK1_WORDS = 497;
const FIRST_ENGLISH = "to love; to be fond of; to like";

const decks = (page: Page) => page.getByRole("list", { name: "Decks" });
const prompt = (page: Page) => page.getByRole("region", { name: "Prompt" });

async function addHskDeck(page: Page, level: string, script: "Simplified" | "Traditional") {
  const add = page.getByRole("region", { name: "Add an HSK deck" });
  await add.getByLabel("Level").selectOption({ label: level });
  await add.getByLabel("Script").selectOption({ label: script });
  await add.getByRole("button", { name: "Add" }).click();
}

test("activating HSK 1 (simplified) creates the deck with its words, and home shows its new count (AC13)", async ({
  page,
  db,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Start HSK 1" }).click();
  const deck = decks(page).getByRole("listitem");
  await expect(deck).toHaveCount(1);
  await expect(deck).toContainText("HSK 1 · simplified");
  await expect(deck).toContainText(`0 due · 10 new · ${HSK1_WORDS} words`);
  await expect(page.getByText("0 due · 10 new", { exact: true })).toBeVisible();

  const dump = await db.dump();
  expect(dump.cards).toHaveLength(HSK1_WORDS);
  expect(dump.cards.every((c) => c.script === "simplified" && c.introducedAt === null)).toBe(true);

  // Studying starts with the list's first word, prompted in English and pinyin.
  await page.getByRole("button", { name: "Study" }).click();
  await expect(prompt(page).getByRole("heading", { name: FIRST_ENGLISH })).toBeVisible();
  await expect(prompt(page).getByText("ài", { exact: true })).toBeVisible();
  await expect(prompt(page)).toContainText(`1 / 10`);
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
  await expect(page.getByRole("region", { name: "Add an HSK deck" }).getByRole("button")).toHaveText("Added");

  const cards = (await db.dump()).cards;
  expect(cards.filter((c) => c.key === "simplified|爱|ài")).toHaveLength(1);
  expect(cards.filter((c) => c.key === "traditional|愛|ài")).toHaveLength(1);

  // Study only the traditional deck: the grid wants 愛, and its strokes complete the word.
  await decks(page).getByRole("button", { name: "HSK 1 · traditional", exact: true }).click();
  await expect(prompt(page)).toContainText("HSK 1 · traditional");
  const grid = page.getByTestId("writing-grid");
  await expect(grid).toHaveAttribute("data-char", "愛");
  await writeCharacter(page, grid, "愛");
  const result = page.getByRole("region", { name: "Result" });
  await expect(result.getByRole("heading", { level: 1 })).toHaveText("愛");
});

test("studying one deck shows only its words, from that deck", async ({ page, db }) => {
  await db.seed();
  await page.goto("/");
  await addHskDeck(page, "HSK 1", "Simplified");
  await expect(decks(page).getByRole("listitem")).toHaveCount(2);
  await decks(page).getByRole("button", { name: "HSK 1 sample", exact: true }).click();
  await expect(prompt(page)).toContainText("HSK 1 sample");
  await expect(prompt(page).getByRole("heading", { name: "teacher" })).toBeVisible();
  await expect(prompt(page)).toContainText("1 / 5");
});

test("prompt mode per deck: both, English with its context note only, pinyin only (AC12)", async ({
  page,
  db,
}) => {
  await db.seed();
  await db.setContextNote("老师", "(at school)");
  await page.goto("/");
  const mode = page.getByLabel("Prompt for HSK 1 sample");
  await expect(mode).toHaveValue("english+pinyin");

  async function studyFirstWord() {
    await page.getByRole("button", { name: "Study" }).click();
    await expect(page.getByTestId("writing-grid")).toHaveAttribute("data-char", "老");
  }
  async function leave() {
    await page.getByRole("button", { name: "Leave session" }).click();
  }

  await studyFirstWord();
  await expect(prompt(page).getByRole("heading", { level: 1 })).toHaveText("teacher (at school)");
  await expect(prompt(page).getByText("lǎoshī")).toBeVisible();
  await leave();

  await mode.selectOption({ label: "English only" });
  await page.reload(); // the choice is saved
  await expect(mode).toHaveValue("english");
  await studyFirstWord();
  await expect(prompt(page).getByRole("heading", { level: 1 })).toHaveText("teacher (at school)");
  await expect(prompt(page).getByText("lǎoshī")).toHaveCount(0);
  await leave();

  await mode.selectOption({ label: "Pinyin only" });
  await expect(mode).toHaveValue("pinyin");
  await studyFirstWord();
  await expect(prompt(page).getByRole("heading", { level: 1 })).toHaveText("lǎoshī");
  await expect(prompt(page).getByText("teacher")).toHaveCount(0);
  await expect(prompt(page).getByText("(at school)")).toHaveCount(0);
});

test("turning a deck off leaves it out of Study, and turning it on brings it back", async ({ page, db }) => {
  await db.seed();
  await page.goto("/");
  await page.getByRole("button", { name: "Turn off HSK 1 sample" }).click();
  await expect(page.getByText("No decks turned on.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Study" })).toHaveCount(0);
  const off = page.getByRole("list", { name: "Turned-off decks" });
  await expect(off).toContainText("HSK 1 sample");
  await expect(off).toContainText("5 words");

  await page.getByRole("button", { name: "Turn on HSK 1 sample" }).click();
  await expect(page.getByText("0 due · 5 new", { exact: true })).toBeVisible();
  await expect(off).toHaveCount(0);
});

test("a word list that fails to load shows an error, adds nothing, and a second try works", async ({
  page,
  db,
  consoleErrors,
}) => {
  await db.seed();
  await page.route("**/data/hsk-2.json", (route) => route.fulfill({ status: 500, body: "down" }));
  await page.goto("/");
  await addHskDeck(page, "HSK 2", "Simplified");
  await expect(page.getByRole("alert")).toContainText("Couldn't add HSK 2. Try again.");
  await expect(decks(page).getByRole("listitem")).toHaveCount(1);
  // The choice is kept for the retry.
  const add = page.getByRole("region", { name: "Add an HSK deck" });
  await expect(add.getByLabel("Level")).toHaveValue("2");

  await page.unroute("**/data/hsk-2.json");
  await add.getByRole("button", { name: "Add" }).click();
  await expect(decks(page)).toContainText("HSK 2 · simplified");
  await expect(page.getByRole("alert")).toHaveCount(0);
  consoleErrors.length = 0; // the browser logs the deliberate 500
});
