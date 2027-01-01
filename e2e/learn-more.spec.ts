import type { Page } from "@playwright/test";
import { test, expect, addHskDeck, goHome, openDeck, type Db } from "./fixtures.ts";
import { heard, listen } from "./sound.ts";
import { drawStroke, WRONG_STROKE, writeCharacter } from "./strokes.ts";

// Learning at any time: more new words than the day's (AC55) and practising words (AC56).

const DECK = "HSK 1 sample";
const SHOTS = "test-results/screenshots";
const grid = (page: Page) => page.getByTestId("writing-grid");
const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name });
const heading = (page: Page, name: string) => page.getByRole("heading", { name });
const newWord = (page: Page) => page.getByText("New word", { exact: true });
const result = (page: Page) => page.getByRole("region", { name: "Result" });
/** The deck's cover, whatever pressing it does now. */
const cover = (page: Page) => page.getByRole("list", { name: "Decks" }).getByRole("button").first();

/** The sample deck, written stroke by stroke, with only these of its words. */
async function start(page: Page, db: Db, words: string[], options: Parameters<Db["seed"]>[0]) {
  await db.seed({ writingMode: "strokes", ...options });
  for (const w of ["老师", "学生", "你好", "中国", "谢谢"]) if (!words.includes(w)) await db.deleteCard(w);
  await page.goto("/");
}

async function write(page: Page, word: string) {
  for (const char of word) await writeCharacter(page, grid(page), char);
  await expect(result(page)).toBeVisible();
}

/** Learn the new word on screen: skip its animations, trace it, write it, and grade it Easy (days away). */
async function learn(page: Page, word: string) {
  await expect(newWord(page)).toBeVisible();
  for (const char of word) {
    await expect(grid(page)).toHaveAttribute("data-char", char);
    await button(page, "Tap to skip").click();
    await expect(grid(page)).toHaveAttribute("data-step", "trace");
    await writeCharacter(page, grid(page), char);
    await expect(grid(page)).toHaveAttribute("data-step", "write");
    await writeCharacter(page, grid(page), char);
  }
  await grade(page, "Easy");
}

const grade = (page: Page, name: string) =>
  result(page)
    .getByRole("button", { name: new RegExp(`^${name}`) })
    .click();

test("with the day's new words done, the end of the session and home offer more, past the limit (AC55)", async ({
  page,
  db,
}) => {
  test.setTimeout(90_000); // three new words, each character traced and written
  await start(page, db, ["老师", "学生", "你好"], { newPerDay: 1 });
  await button(page, "Start writing").click();
  await expect(page.getByText("1 / 1")).toBeVisible(); // the limit holds until the learner asks
  await learn(page, "老师");
  await expect(heading(page, "All done for now")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/learn-more-done.png` });

  await button(page, "Learn 2 more words").click();
  await expect(page.getByText("2 / 3")).toBeVisible();
  await expect(heading(page, "student")).toBeFocused(); // the button that led here is gone

  // Undo still reaches the word before, and the words asked for are still there after it.
  await button(page, "Undo").click();
  await expect(page.getByRole("status")).toHaveText("Undone: 老师");
  await grade(page, "Easy");
  await expect(page.getByText("2 / 3")).toBeVisible();
  await learn(page, "学生");
  await expect(page.getByText("3 / 3")).toBeVisible();

  // Left halfway: the rest stays new, and home offers it.
  await button(page, "Leave session").click();
  await expect(heading(page, "All done for today")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/learn-more-home.png` });
  await button(page, "Learn 1 more word").click();
  await expect(page.getByText("1 / 1")).toBeVisible();
  await learn(page, "你好");
  await expect(heading(page, "All done for now")).toBeVisible();
  await expect(button(page, "Practise this word")).toBeVisible();
  await expect(button(page, /^Learn \d/)).toHaveCount(0); // no new word is left
  await button(page, "Home").click();
  await expect(button(page, "Practise recent words")).toBeVisible();
  await expect(button(page, /^Learn \d/)).toHaveCount(0);
});

test("a deck that is done for today still opens from its cover: on new words, even with a limit of 0 (AC55)", async ({
  page,
  db,
}) => {
  await start(page, db, ["老师", "学生"], { newPerDay: 0 });
  await expect(heading(page, "All done for today")).toBeVisible();
  // Study-all leaves a deck with no new words a day alone; the deck's own cover doesn't.
  await expect(button(page, /^Learn \d/)).toHaveCount(0);
  await expect(cover(page)).toHaveAccessibleName(`Done today: ${DECK} Learn more`);
  await cover(page).focus();
  await page.keyboard.press("Enter");
  await expect(newWord(page)).toBeVisible();
  await expect(page.getByText("1 / 2")).toBeVisible();
});

test("the words just written can be practised, again and again, and nothing is graded (AC56)", async ({
  page,
  db,
}) => {
  test.setTimeout(60_000);
  await start(page, db, ["老师", "你好"], { reviews: true });
  await button(page, "Start writing").click();
  for (const word of ["老师", "你好"]) {
    await write(page, word);
    await grade(page, "Easy");
  }
  await expect(heading(page, "All done for now")).toBeVisible();
  const before = await db.dump();

  await button(page, "Practise these words").click();
  await expect(page.getByText("1 / 2")).toBeVisible();
  await expect(page.getByText(`Practice · ${DECK}`)).toBeVisible();
  await expect(heading(page, "teacher")).toBeFocused();
  await expect(newWord(page)).toHaveCount(0);
  await expect(grid(page)).toHaveAttribute("data-ready", "true");
  await drawStroke(page, grid(page), WRONG_STROKE);
  await expect(grid(page)).toHaveAttribute("data-mistakes", "1");
  await write(page, "老师");

  // The result shows how it went, with one way on and no grades.
  await expect(result(page).getByText("1 mistake")).toBeVisible();
  await expect(page.getByRole("group", { name: "Grade" })).toHaveCount(0);
  await expect(button(page, "Edit English and note")).toHaveCount(0);
  await expect(button(page, "Continue")).toBeFocused();
  await page.screenshot({ path: `${SHOTS}/practise-result.png` });
  await button(page, "Continue").click();
  await expect(page.getByText("2 / 2")).toBeVisible();
  await write(page, "你好");
  await page.getByText("Tap anywhere to continue").click(); // a clean word goes on with a tap
  await expect(heading(page, "Practice done")).toBeFocused();
  await expect(page.getByText("2 words practised, 1 without mistakes or hints.")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/practise-done.png` });

  await button(page, "Practise again").click();
  await expect(page.getByText("1 / 2")).toBeVisible();
  await expect(heading(page, "teacher")).toBeFocused();
  await button(page, "Leave practice").click();
  await expect(heading(page, "Morning Ink")).toBeFocused();
  expect(await db.dump()).toEqual(before);
});

test("learned words can be practised from home and from their deck, whether or not any are due (AC56)", async ({
  page,
  db,
}) => {
  await start(page, db, ["老师"], { reviews: true });
  // Due today: the cover studies, and the deck's options practise.
  await expect(cover(page)).toHaveAccessibleName(`Study ${DECK} 1 today`);
  await openDeck(page, DECK);
  await page.screenshot({ path: `${SHOTS}/practise-options.png` });
  await button(page, `Practise ${DECK}`).click();
  await expect(page.getByText(`Practice · ${DECK}`)).toBeVisible();
  await button(page, "Leave practice").click();

  await button(page, "Start writing").click();
  await write(page, "老师");
  await grade(page, "Easy");
  await button(page, "Home").click();
  // Done, with no new word left: the cover practises too, like the big button.
  await expect(cover(page)).toHaveAccessibleName(`Done today: ${DECK} Practise`);
  for (const start of [cover(page), button(page, "Practise recent words")]) {
    await start.click();
    await expect(page.getByText(`Practice · ${DECK}`)).toBeVisible();
    await button(page, "Leave practice").click();
  }
  await expect(heading(page, "All done for today")).toBeVisible();
});

test("the end of one deck's session offers that deck's new words only", async ({ page, db }) => {
  await start(page, db, ["老师"], { reviews: true });
  await addHskDeck(page, "HSK 1", "Simplified"); // hundreds of new words, in another deck
  await expect(button(page, "Options for HSK 1 · simplified")).toBeVisible();
  await page.getByRole("button", { name: `Study ${DECK} 1 today` }).click();
  await write(page, "老师");
  await grade(page, "Easy");
  await expect(heading(page, "All done for now")).toBeVisible();
  await expect(button(page, "Practise this word")).toBeVisible();
  await expect(button(page, /^Learn \d/)).toHaveCount(0);
});

test("a deck with nothing learned offers no practice", async ({ page, db }) => {
  await start(page, db, ["老师"], {});
  await openDeck(page, DECK);
  await expect(button(page, `Turn off ${DECK}`)).toBeVisible();
  await expect(button(page, /^Practise/)).toHaveCount(0);
});

test("a practised word is said once it is written, not before", async ({ page, db }) => {
  await listen(page);
  await start(page, db, ["老师"], { reviews: true });
  await openDeck(page, DECK);
  await button(page, `Practise ${DECK}`).click();
  await writeCharacter(page, grid(page), "老");
  await expect(grid(page)).toHaveAttribute("data-char", "师");
  expect(await heard(page)).toEqual([]);
  await writeCharacter(page, grid(page), "师");
  await expect.poll(() => heard(page)).toEqual(["老师 starts", "老师 ends"]);
});

test("with Say words automatically off, practice is silent but for the speaker button (AC42)", async ({
  page,
  db,
}) => {
  await listen(page);
  await start(page, db, ["老师"], { reviews: true });
  await button(page, "Settings").click();
  await page.getByRole("group", { name: "Audio" }).getByRole("radio", { name: /^Off/ }).check();
  await expect(page.getByRole("status")).toHaveText("Say words automatically: Off.");
  await goHome(page);
  await openDeck(page, DECK);
  await button(page, `Practise ${DECK}`).click();
  await write(page, "老师");
  await expect(result(page).getByText("Tap anywhere to continue")).toBeVisible();
  expect(await heard(page)).toEqual([]);
  await button(page, "Play the word").click();
  await expect.poll(() => heard(page)).toEqual(["老师 starts", "老师 ends"]);
});

test("Continue stops a word still being said, even when the next word sounds the same", async ({
  page,
  db,
}) => {
  test.setTimeout(60_000);
  await listen(page, { slow: true });
  // 你好 in both scripts: two cards, one sound.
  await start(page, db, ["你好"], { reviews: true });
  await button(page, "New deck").click();
  await page.getByLabel("Name").fill("Traditional");
  await page.getByLabel("Script").selectOption("traditional");
  await page.getByLabel("Words, one per line").fill("你好");
  await button(page, "Look up").click();
  await expect(page.getByRole("region", { name: "Words to add" })).toBeVisible();
  await button(page, "Save deck").click();
  await button(page, "Study Traditional 1 today").click();
  await learn(page, "你好");
  await button(page, "Home").click();
  await button(page, "Start writing").click(); // the simplified one is still due
  await write(page, "你好");
  await grade(page, "Easy");
  await button(page, "Home").click();

  await button(page, "Practise recent words").click();
  await expect(page.getByText("1 / 2")).toBeVisible();
  const before = (await heard(page)).length;
  await write(page, "你好");
  const since = async () => (await heard(page)).slice(before).map((s) => s.split(" ").at(-1));
  await expect.poll(since).toEqual(["starts"]);
  await button(page, "Continue").click();
  await expect(page.getByText("2 / 2")).toBeVisible();
  await expect.poll(since).toEqual(["starts", "stops"]);
});

test("if the character details don't load in practice, the message says nothing of grades, and Try again loads them", async ({
  page,
  db,
  consoleErrors,
}) => {
  let fail = true;
  await page.route("**/data/characters.json", (r) => (fail ? r.fulfill({ status: 503 }) : r.continue()));
  await start(page, db, ["老师"], { reviews: true });
  await openDeck(page, DECK);
  await button(page, `Practise ${DECK}`).click();
  await write(page, "老师");
  await expect(page.getByRole("alert")).toHaveText("Couldn't load character details. You can still go on.");
  fail = false;
  await button(page, "Try again").click();
  await expect(page.getByText("old, aged; experienced")).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  consoleErrors.length = 0; // the browser logs the deliberate 503
});

test("in practice, a word whose strokes don't load is skipped with a message", async ({
  page,
  db,
  consoleErrors,
}) => {
  await page.route("**/strokes/%E5%B8%88.json", (route) => route.fulfill({ status: 404, body: "not found" })); // 师
  await start(page, db, ["老师", "你好"], { reviews: true });
  await openDeck(page, DECK);
  await button(page, `Practise ${DECK}`).click();
  await writeCharacter(page, grid(page), "老");
  await expect(page.getByRole("alert")).toHaveText("Couldn't load the strokes for 师. Skipped 老师.");
  await expect(page.getByText("2 / 2")).toBeVisible();
  await write(page, "你好");
  await button(page, "Continue").click();
  await expect(page.getByText("1 word practised, 1 without mistakes or hints.")).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  consoleErrors.length = 0; // the browser logs the deliberate 404
});

test("a session whose words were all skipped offers neither those again nor practice", async ({
  page,
  db,
  consoleErrors,
}) => {
  await page.route("**/strokes/%E8%80%81.json", (route) => route.fulfill({ status: 404, body: "not found" })); // 老
  await start(page, db, ["老师"], {});
  await button(page, "Start writing").click();
  await expect(heading(page, "All done for now")).toBeVisible();
  await expect(page.getByText("0 words reviewed, 0 graded Again.")).toBeVisible();
  await expect(button(page, "Home")).toBeVisible();
  await expect(button(page, /^(Learn|Practise)/)).toHaveCount(0);
  consoleErrors.length = 0; // the browser logs the deliberate 404
});

test("if the words can't be read, Try again reads them", async ({ page, db }) => {
  await start(page, db, ["老师"], { reviews: true });
  await openDeck(page, DECK);
  await db.closeDb();
  await button(page, `Practise ${DECK}`).click();
  await expect(page.getByRole("alert")).toContainText("Couldn't load the words to practise");
  await db.openDb();
  await button(page, "Try again").click();
  await expect(heading(page, "teacher")).toBeFocused();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("with the words gone meanwhile, practice says so and leads home", async ({ page, db }) => {
  await start(page, db, ["老师"], { reviews: true });
  await openDeck(page, DECK);
  await db.deleteCard("老师");
  await button(page, `Practise ${DECK}`).click();
  await expect(heading(page, "Nothing to practise yet")).toBeFocused();
  await button(page, "Home").click();
  await expect(heading(page, "Morning Ink")).toBeFocused();
});

for (const [name, viewport] of Object.entries({
  "small phone": { width: 375, height: 667 },
  desktop: { width: 1280, height: 720 },
})) {
  test(`the end of a session fits a ${name}, every button in view`, async ({ page, db }) => {
    await page.setViewportSize(viewport);
    await start(page, db, ["老师", "学生"], { newPerDay: 1 });
    await button(page, "Start writing").click();
    await learn(page, "老师");
    await expect(heading(page, "All done for now")).toBeVisible();
    for (const label of ["Learn 1 more word", "Practise this word", "Home", "Undo last grade"]) {
      await expect(button(page, label)).toBeInViewport({ ratio: 1 });
    }
    await page.screenshot({ path: `${SHOTS}/learn-more-${name.replace(" ", "-")}.png` });
  });
}
