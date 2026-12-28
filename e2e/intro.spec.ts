import type { Locator, Page } from "@playwright/test";
import { test, expect, expectToday, openDeck } from "./fixtures.ts";
import { drawStroke, medians, OUTLINE_RGB, visibleStrokes, WRONG_STROKE, writeCharacter } from "./strokes.ts";

const grid = (page: Page) => page.getByTestId("writing-grid");
const slots = (page: Page) => page.getByRole("list", { name: "Word" }).getByRole("listitem");
const stepText = (page: Page) => page.getByTestId("intro-step");

/** Strokes of the character itself on the grid: every visible path except the outline's. */
async function characterStrokes(g: Locator): Promise<number> {
  return (await visibleStrokes(g)) - (await visibleStrokes(g, OUTLINE_RGB));
}

/** Watch `char`'s animation play, then trace it over its outline, ending on its from-memory step. */
async function watchAndTrace(page: Page, char: string, { traceMistake = false } = {}) {
  const g = grid(page);
  await expect(g).toHaveAttribute("data-char", char);
  // Watch: the strokes are drawn for the learner, over the outline, before any writing.
  await expect(stepText(page)).toHaveText(`Watch the stroke order of ${char}`);
  await expect
    .poll(async () => `${await g.getAttribute("data-step")}:${(await characterStrokes(g)) > 0}`, {
      intervals: [50],
    })
    .toBe("watch:true");

  // Trace: an outline of every stroke to write over; a wrong stroke there is not counted.
  await expect(g).toHaveAttribute("data-step", "trace");
  await expect(stepText(page)).toHaveText(`Trace ${char} over its outline`);
  await expect(g).toHaveAccessibleName(
    `Trace ${char} over its outline: writing grid, character ${char === "老" ? 1 : 2} of 2`,
  );
  await expect.poll(() => visibleStrokes(g, OUTLINE_RGB)).toBe(medians(char).length);
  if (traceMistake) {
    await expect(g).toHaveAttribute("data-ready", "true");
    await drawStroke(page, g, WRONG_STROKE);
    await expect(g).toHaveAttribute("data-mistakes", "1");
  }
  await writeCharacter(page, g, char);

  // From memory: an empty grid, no outline.
  await expect(g).toHaveAttribute("data-step", "write");
  await expect(stepText(page)).toHaveText(`Write ${char} from memory`);
  await expect(g).toHaveAttribute("data-mistakes", "0");
  await expect(g).toHaveAttribute("data-ready", "true");
  expect(await visibleStrokes(g, OUTLINE_RGB)).toBe(0);
}

test("a new word plays the animation, then a trace step, then a from-memory step; only from memory is graded (AC11)", async ({
  page,
  db,
}) => {
  await db.seed({ writingMode: "strokes" }); // new words
  for (const w of ["学生", "你好", "中国", "谢谢"]) await db.deleteCard(w);
  await page.goto("/");
  await expectToday(page, 0, 1);
  await page.getByRole("button", { name: "Start writing" }).click();
  await expect(page.getByRole("heading", { name: "teacher" })).toBeVisible();
  await expect(page.getByText("New word", { exact: true })).toBeVisible();

  // 老: watch, trace with a wrong stroke, then write cleanly from memory.
  await watchAndTrace(page, "老", { traceMistake: true });
  await expect(slots(page)).toHaveText(["", ""]); // tracing doesn't fill the slot
  await writeCharacter(page, grid(page), "老");
  await expect(slots(page)).toHaveText(["老", ""]);

  // 师: watch, trace cleanly, then one mistake from memory.
  await watchAndTrace(page, "师");
  await drawStroke(page, grid(page), WRONG_STROKE);
  await expect(grid(page)).toHaveAttribute("data-mistakes", "1");
  expect(await db.sessionLogs()).toEqual([]); // nothing graded during the intro
  await writeCharacter(page, grid(page), "师");

  // Graded on the from-memory steps only: 老 clean (its trace mistake ignored), 师 one mistake.
  const result = page.getByRole("region", { name: "Result" });
  await expect(result.getByRole("button", { name: /^Hard/ })).toHaveAccessibleName("Hard proposed");
  await result.getByRole("button", { name: /^Hard/ }).click();
  await expect(page.getByRole("status")).toHaveText("老师: Hard");
  expect(await db.sessionLogs()).toEqual([
    expect.objectContaining({ proposedGrade: "hard", finalGrade: "hard", mistakes: [0, 1], hinted: false }),
  ]);

  // Now learned: when 老师 comes back in this session (learning step), there is no intro.
  await expect(page.getByText("2 / 2")).toBeVisible();
  await expect(grid(page)).toHaveAttribute("data-char", "老");
  await expect(grid(page)).toHaveAttribute("data-step", "write");
  await expect(page.getByText("New word", { exact: true })).toHaveCount(0);
});

/** Start a session on a new word, on 老's Watch step with its strokes loaded. */
async function startWatching(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start writing" }).click();
  await expect(grid(page)).toHaveAttribute("data-char", "老");
  await expect(grid(page)).toHaveAttribute("data-step", "watch");
  await expect(grid(page)).toHaveAttribute("data-ready", "true");
}

const skipButton = (page: Page) => page.getByRole("button", { name: "Tap to skip" });
/** Far shorter than any animation here (老 has 6 strokes, 师 6), so reaching Trace in it means it was skipped. */
const SKIPPED = { timeout: 1000 };

test("a tap on the grid, or Tap to skip by keyboard, ends the animation and goes to the trace step, which still has to be written (AC47)", async ({
  page,
  db,
}) => {
  await db.seed({ writingMode: "strokes" }); // new words
  await startWatching(page);
  const g = grid(page);
  await g.click();
  await expect(g).toHaveAttribute("data-step", "trace", SKIPPED);
  await expect(stepText(page)).toHaveText("Trace 老 over its outline");
  await expect(skipButton(page)).toHaveCount(0); // only the animation can be skipped
  await expect(g).toHaveAttribute("data-ready", "true");
  await g.click(); // a tap skips nothing here
  await writeCharacter(page, g, "老");
  await expect(g).toHaveAttribute("data-step", "write");
  await expect(g).toHaveAttribute("data-ready", "true");
  await writeCharacter(page, g, "老");

  // The word's next character, before its animation has got anywhere.
  await expect(g).toHaveAttribute("data-char", "师");
  await expect(g).toHaveAttribute("data-step", "watch");
  await skipButton(page).focus();
  await page.keyboard.press("Enter");
  await expect(g).toHaveAttribute("data-step", "trace", SKIPPED);
  await expect(stepText(page)).toHaveText("Trace 师 over its outline");
  expect(await db.sessionLogs()).toEqual([]);
});

test("two skips at once leave the trace step in place (AC47)", async ({ page, db }) => {
  await db.seed(); // new words
  await startWatching(page);
  // Both before React draws the next step, as a tap landing just as the animation ends would be.
  await skipButton(page).evaluate((el: HTMLElement) => {
    el.click();
    el.click();
  });
  await expect(stepText(page)).not.toHaveText("Watch the stroke order of 老");
  await expect(grid(page)).toHaveAttribute("data-step", "trace");
});

test("freehand's Reveal has no Skip: a tap doesn't cut it short", async ({ page, db }) => {
  await db.seed({ reviews: true });
  await page.goto("/");
  await page.getByRole("button", { name: "Start writing" }).click();
  await expect(grid(page)).toHaveAttribute("data-ready", "true");
  await page.getByRole("button", { name: "Reveal" }).click();
  await expect(grid(page)).toHaveAttribute("data-step", "watch");
  await expect(grid(page)).toHaveAttribute("data-ready", "true");
  await expect(skipButton(page)).toHaveCount(0);
  await grid(page).click();
  await expect.poll(() => characterStrokes(grid(page))).toBeGreaterThan(1); // still playing
  await expect(grid(page)).toHaveAttribute("data-step", "watch");
});

test("a due review goes straight to writing from memory, with no intro", async ({ page, db }) => {
  await db.seed({ reviews: true });
  await page.goto("/");
  await page.getByRole("button", { name: "Start writing" }).click();
  await expect(page.getByRole("heading", { name: "teacher" })).toBeVisible();
  await expect(grid(page)).toHaveAttribute("data-step", "write");
  await expect(page.getByText("New word", { exact: true })).toHaveCount(0);
  await expect(stepText(page)).toHaveCount(0);
});

test("stroke data that fails to load during the intro skips the word, ungraded", async ({
  page,
  db,
  consoleErrors,
}) => {
  await db.seed();
  await page.route("**/strokes/%E8%80%81.json", (route) => route.fulfill({ status: 404, body: "not found" })); // 老
  await page.goto("/");
  await page.getByRole("button", { name: "Start writing" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Couldn't load the strokes for 老" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "student" })).toBeVisible();
  await expect(grid(page)).toHaveAttribute("data-step", "watch");
  expect(await db.sessionLogs()).toEqual([]);
  consoleErrors.length = 0; // the browser logs the deliberate 404
});

test("a new word shows its English and pinyin whatever the deck's prompt mode; a review follows the mode", async ({
  page,
  db,
}) => {
  await db.seed(); // new words
  await page.goto("/");
  await openDeck(page, "HSK 1 sample");
  await page.getByLabel("Prompt for HSK 1 sample").selectOption({ label: "Pinyin only" });
  await expect(page.getByLabel("Prompt for HSK 1 sample")).toHaveValue("pinyin");
  await page.getByRole("button", { name: "Start writing" }).click();
  const prompt = page.getByRole("region", { name: "Prompt" });
  await expect(grid(page)).toHaveAttribute("data-step", "watch");
  await expect(prompt.getByRole("heading", { level: 1 })).toHaveText("teacher");
  await expect(prompt.getByText("lǎoshī", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Leave session" }).click();

  // Control: the same deck's due reviews are prompted in pinyin only.
  await db.seed({ reviews: true });
  await page.reload();
  await openDeck(page, "HSK 1 sample");
  await page.getByLabel("Prompt for HSK 1 sample").selectOption({ label: "Pinyin only" });
  await expect(page.getByLabel("Prompt for HSK 1 sample")).toHaveValue("pinyin");
  await page.getByRole("button", { name: "Start writing" }).click();
  await expect(grid(page)).toHaveAttribute("data-step", "write");
  await expect(prompt.getByRole("heading", { level: 1 })).toHaveText("lǎoshī");
  await expect(prompt.getByText("teacher")).toHaveCount(0);
});
