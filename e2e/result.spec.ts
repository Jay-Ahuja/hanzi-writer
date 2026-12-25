import { test, expect } from "./fixtures.ts";
import {
  drawStroke,
  HINT_RGB,
  medians,
  OUTLINE_RGB,
  visiblePaths,
  visibleStrokeIndexes,
  visibleStrokes,
  WRONG_STROKE,
  writeCharacter,
} from "./strokes.ts";
import type { Page } from "@playwright/test";

// Milestone 2: hints, reveal, result screen, grade override, undo (spec AC3, AC5, AC7, AC18).

async function startStudy(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start writing" }).click();
  await expect(page.getByRole("heading", { name: "teacher" })).toBeVisible();
}

const grid = (page: Page) => page.getByTestId("writing-grid");
const result = (page: Page) => page.getByRole("region", { name: "Result" });
const gradeButton = (page: Page, grade: string) =>
  result(page)
    .getByRole("group", { name: "Grade" })
    .getByRole("button", { name: new RegExp(`^${grade}`) });

/** The proposed grade is highlighted and named "<Grade> proposed"; the others aren't. */
async function expectProposed(page: Page, grade: string) {
  for (const g of ["Again", "Hard", "Good", "Easy"]) {
    await expect(gradeButton(page, g)).toHaveAccessibleName(g === grade ? `${g} proposed` : g);
    if (g === grade) await expect(gradeButton(page, g)).toHaveClass(/grade-proposed/);
    else await expect(gradeButton(page, g)).not.toHaveClass(/grade-proposed/);
  }
}

/** Draw the wrong stroke and wait until it is counted. */
async function mistake(page: Page, count: number) {
  await drawStroke(page, grid(page), WRONG_STROKE);
  await expect(grid(page)).toHaveAttribute("data-mistakes", String(count));
}

test("3 mistakes on the same stroke show that stroke as a hint, and the word is proposed Again", async ({
  page,
  db,
}) => {
  await db.seed({ writingMode: "strokes", reviews: true });
  await startStudy(page);
  await expect(grid(page)).toHaveAttribute("data-ready", "true");

  // Control: two mistakes show no hint, so the check below can tell the two apart.
  await mistake(page, 1);
  await mistake(page, 2);
  await expect.poll(() => visibleStrokes(grid(page))).toBe(0);
  expect(await visibleStrokes(grid(page), HINT_RGB)).toBe(0);
  await expect(grid(page)).toHaveAttribute("data-hinted", "false");

  await mistake(page, 3);
  await expect.poll(() => visibleStrokeIndexes(grid(page), HINT_RGB), { intervals: [50] }).toEqual([0]);
  await expect(grid(page)).toHaveAttribute("data-hinted", "true");

  await writeCharacter(page, grid(page), "老");
  await writeCharacter(page, grid(page), "师");
  await expectProposed(page, "Again");
  await expect(result(page).getByText("老: 3 mistakes, hint")).toBeVisible();
});

test("Hint shows the next stroke's outline and makes the proposed grade Again", async ({ page, db }) => {
  await db.seed({ writingMode: "strokes", reviews: true });
  await startStudy(page);
  await expect(grid(page)).toHaveAttribute("data-ready", "true");
  await drawStroke(page, grid(page), medians("老")[0]);
  await expect(grid(page)).toHaveAttribute("data-strokes-done", "1");
  expect(await visibleStrokes(grid(page), HINT_RGB)).toBe(0);

  await page.getByRole("button", { name: "Hint" }).click();
  await expect.poll(() => visibleStrokeIndexes(grid(page), HINT_RGB), { intervals: [50] }).toEqual([1]);
  await expect(grid(page)).toHaveAttribute("data-hinted", "true");
  await expect(grid(page)).toHaveAttribute("data-mistakes", "0");

  await writeCharacter(page, grid(page), "老", { from: 1 });
  await writeCharacter(page, grid(page), "师");
  await expectProposed(page, "Again");
  await expect(result(page).getByText("老: hint")).toBeVisible();
  await expect(result(page).getByText("师: no mistakes")).toBeVisible();
});

test("Reveal animates the character, then the learner traces it over the outline to continue", async ({
  page,
  db,
}) => {
  await db.seed({ writingMode: "strokes", reviews: true });
  await startStudy(page);
  await expect(grid(page)).toHaveAttribute("data-ready", "true");
  expect(await visibleStrokes(grid(page), OUTLINE_RGB)).toBe(0);
  await mistake(page, 1);
  await drawStroke(page, grid(page), medians("老")[0]);
  await expect(grid(page)).toHaveAttribute("data-strokes-done", "1");

  await page.getByRole("button", { name: "Reveal" }).click();
  await expect(grid(page)).toHaveAttribute("data-revealing", "true");
  await expect(page.getByRole("button", { name: "Hint" })).toBeDisabled();
  // The animation draws every stroke of 老, then hands the grid back for tracing.
  await expect.poll(() => visibleStrokes(grid(page))).toBeGreaterThanOrEqual(medians("老").length);
  await expect(grid(page)).toHaveAttribute("data-revealing", "false", { timeout: 15_000 });
  await expect.poll(() => visibleStrokes(grid(page), OUTLINE_RGB)).toBe(medians("老").length);
  // Tracing starts again from stroke 1; the mistake made before Reveal still counts.
  await expect(grid(page)).toHaveAttribute("data-strokes-done", "0");
  await expect(grid(page)).toHaveAttribute("data-mistakes", "1");
  await expect(page.getByRole("button", { name: "Reveal" })).toBeFocused(); // focus not dropped

  await writeCharacter(page, grid(page), "老");
  await writeCharacter(page, grid(page), "师");
  await expectProposed(page, "Again");
  await expect(result(page).getByText("老: 1 mistake, hint")).toBeVisible();
});

test("a clean word shows a result with Good proposed and saves Good when tapped anywhere", async ({
  page,
  db,
}) => {
  await db.seed({ writingMode: "strokes", reviews: true });
  await startStudy(page);
  await writeCharacter(page, grid(page), "老");
  await writeCharacter(page, grid(page), "师");

  await expectProposed(page, "Good");
  await expect(gradeButton(page, "Good")).toBeFocused();
  await expect(result(page).getByText("Tap anywhere to continue")).toBeVisible();
  expect(await db.sessionLogs()).toEqual([]); // nothing saved until confirmed

  await page.mouse.click(5, 5); // the page's corner, outside the result section and any button
  await expect(page.getByRole("status")).toHaveText("老师: Good");
  await expect(page.getByRole("heading", { name: "student" })).toBeVisible();
  expect(await db.sessionLogs()).toEqual([
    expect.objectContaining({ proposedGrade: "good", finalGrade: "good", overridden: false }),
  ]);
});

test("a word with mistakes shows four grades with Hard proposed; tapping Good saves it as an override", async ({
  page,
  db,
}) => {
  await db.seed({ writingMode: "strokes", reviews: true });
  await startStudy(page);
  await expect(grid(page)).toHaveAttribute("data-ready", "true");
  await mistake(page, 1);
  await writeCharacter(page, grid(page), "老");
  await writeCharacter(page, grid(page), "师");

  const grades = result(page).getByRole("group", { name: "Grade" }).getByRole("button");
  await expect(grades).toHaveCount(4);
  await expectProposed(page, "Hard");
  await expect(result(page).getByText("Tap anywhere to continue")).toHaveCount(0);
  // Tapping outside a button doesn't confirm a word with mistakes.
  await result(page).getByText("teacher", { exact: true }).click();
  await page.mouse.click(5, 5);
  await expect(result(page)).toBeVisible();
  expect(await db.sessionLogs()).toEqual([]);

  await gradeButton(page, "Good").click();
  await expect(page.getByRole("status")).toHaveText("老师: Good");
  await expect(page.getByRole("heading", { name: "student" })).toBeVisible();
  expect(await db.sessionLogs()).toEqual([
    expect.objectContaining({
      proposedGrade: "hard",
      finalGrade: "good",
      overridden: true,
      mistakes: [1, 0],
    }),
  ]);
});

test("the result screen shows tone-coloured pinyin, a replay per character, and each character's meaning, pinyin and radical", async ({
  page,
  db,
}) => {
  await db.seed({ writingMode: "strokes", reviews: true });
  await startStudy(page);
  await writeCharacter(page, grid(page), "老");
  await writeCharacter(page, grid(page), "师");
  const r = result(page);

  // Word and pinyin, one colour per tone: lǎo is tone 3 (blue), shī tone 1 (red). On the navy top
  // they're the lighter shades.
  await expect(r.getByRole("heading", { level: 1 })).toHaveText("老师");
  const pinyin = r.getByTestId("result-pinyin");
  await expect(pinyin).toHaveText("lǎoshī");
  await expect(pinyin.getByText("lǎo")).toHaveCSS("color", "rgb(140, 196, 255)");
  await expect(pinyin.getByText("shī")).toHaveCSS("color", "rgb(255, 154, 154)");
  await expect(r.getByRole("heading", { level: 1 }).getByText("老")).toHaveCSS("color", "rgb(140, 196, 255)");

  // Breakdown: meaning, pinyin with the tone number (colour is never the only signal), radical.
  const chars = r.getByRole("list", { name: "Characters" }).getByRole("listitem");
  await expect(chars).toHaveCount(2);
  await expect(chars.nth(0)).toContainText("lǎo tone 3");
  await expect(chars.nth(0)).toContainText("old");
  await expect(chars.nth(0)).toContainText("radical 老");
  await expect(chars.nth(1)).toContainText("shī tone 1");
  await expect(chars.nth(1)).toContainText("teacher, professional, master");
  await expect(chars.nth(1)).toContainText("radical 巾");

  // Replay: the character is shown whole over its outline; the replay redraws it stroke by stroke.
  const replay = chars.nth(0).getByTestId("stroke-replay");
  const svg = replay.locator("svg");
  const drawn = async () => (await visiblePaths(svg)) - (await visiblePaths(svg, OUTLINE_RGB));
  const strokes = medians("老").length;
  await expect.poll(drawn).toBe(strokes);
  await chars.nth(0).getByRole("button", { name: "Replay 老" }).click();
  await expect(replay).toHaveAttribute("data-playing", "true");
  await expect.poll(drawn, { intervals: [50] }).toBeLessThan(strokes);
  await expect(replay).toHaveAttribute("data-playing", "false", { timeout: 15_000 });
  await expect.poll(drawn).toBe(strokes);
  await expect(chars.nth(1).getByRole("button", { name: "Replay 师" })).toBeVisible();

  // Replaying didn't confirm the grade.
  await expect(r).toBeVisible();
  expect(await db.sessionLogs()).toEqual([]);
});

test("Undo on the next card restores the schedule, removes the log and returns to the result screen", async ({
  page,
  db,
}) => {
  await db.seed({ writingMode: "strokes", reviews: true });
  await startStudy(page);
  const before = (await db.dump()).cards.find((c) => c.hanzi === "老师")!;
  await expect(page.getByRole("button", { name: "Undo" })).toHaveCount(0); // nothing to undo yet
  await writeCharacter(page, grid(page), "老");
  await writeCharacter(page, grid(page), "师");
  await gradeButton(page, "Good").click();
  await expect(page.getByRole("heading", { name: "student" })).toBeVisible();
  expect(await db.sessionLogs()).toHaveLength(1);

  await page.getByRole("button", { name: "Undo" }).click();
  await expect(result(page)).toBeVisible();
  await expect(result(page).getByRole("heading", { level: 1 })).toHaveText("老师");
  await expectProposed(page, "Good");
  await expect(page.getByText("1 / 5")).toBeVisible();
  const undone = await db.dump();
  expect(await db.sessionLogs()).toEqual([]);
  expect(undone.reviewLogs).toHaveLength(5); // the seed's earlier reviews are untouched
  const card = undone.cards.find((c) => c.hanzi === "老师")!;
  // Back as seeded: still introduced (by its earlier review), due now again.
  expect(card).toMatchObject({ due: before.due, reps: before.reps, introducedAt: before.introducedAt });

  // Grade again, differently; only one level of undo.
  await gradeButton(page, "Easy").click();
  await expect(page.getByRole("status")).toHaveText("老师: Easy");
  expect(await db.sessionLogs()).toEqual([expect.objectContaining({ finalGrade: "easy", overridden: true })]);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(result(page)).toBeVisible();
  await gradeButton(page, "Good").click();
  await expect(page.getByRole("heading", { name: "student" })).toBeVisible();
  // Undone reviews don't count: one review saved, 老师 scheduled days ahead.
  await expect(page.getByText("2 / 5")).toBeVisible();
});

test("Undo at session end returns to the last word's result screen", async ({ page, db }) => {
  await db.seed({ writingMode: "strokes", reviews: true });
  for (const w of ["学生", "你好", "中国", "谢谢"]) await db.deleteCard(w);
  await startStudy(page);
  await writeCharacter(page, grid(page), "老");
  await writeCharacter(page, grid(page), "师");
  await gradeButton(page, "Easy").click(); // days ahead: nothing comes back today
  await expect(page.getByRole("heading", { name: "All done for now" })).toBeVisible();
  await expect(page.getByText("1 word reviewed, 0 graded Again.")).toBeVisible();

  await page.getByRole("button", { name: "Undo" }).click();
  await expect(result(page).getByRole("heading", { level: 1 })).toHaveText("老师");
  expect(await db.sessionLogs()).toEqual([]);
});

test("a word skipped while Undo is saving doesn't replace the undone result screen", async ({ page, db }) => {
  // 学's stroke data waits inside the page until the test lets it fail, so the skip (and the load
  // of the word after it) starts while the Undo is still being saved.
  await page.addInitScript(() => {
    const realFetch = window.fetch.bind(window);
    let open: () => void = () => {};
    const gate = new Promise<void>((resolve) => (open = resolve));
    (window as unknown as { openStrokeGate: () => void }).openStrokeGate = () => open();
    window.fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.includes("/strokes/%E5%AD%A6.json")) {
        await gate;
        return new Response("not found", { status: 404 });
      }
      return realFetch(input, init);
    };
  });
  await db.seed({ writingMode: "strokes", reviews: true });
  await startStudy(page);
  await writeCharacter(page, grid(page), "老");
  await writeCharacter(page, grid(page), "师");
  await gradeButton(page, "Good").click();
  await expect(page.getByRole("heading", { name: "student" })).toBeVisible();

  await db.holdTable("reviewLogs"); // the Undo below can't finish until released
  await page.getByRole("button", { name: "Undo" }).click();
  await page.evaluate(() => (window as unknown as { openStrokeGate: () => void }).openStrokeGate());
  await expect(page.getByRole("alert").filter({ hasText: "Couldn't load the strokes for 学" })).toBeVisible();
  // The skip's load now waits behind the Undo (both use the cards table): Undo finishes first.
  await db.releaseTable();
  await expect(page.getByRole("status")).toHaveText("Undone: 老师");
  await expect(result(page).getByRole("heading", { level: 1 })).toHaveText("老师");

  // A write to the cards table runs only after the skip's load has finished; one frame later,
  // whatever that load would show is on screen.
  await db.setContextNote("谢谢", "after the load");
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => setTimeout(r))));
  await expect(result(page).getByRole("heading", { level: 1 })).toHaveText("老师");
  await expect(grid(page)).toHaveCount(0);
  expect(await db.sessionLogs()).toEqual([]);

  // The session goes on from the undone word: 学生 stays skipped, 你好 comes next.
  await gradeButton(page, "Good").click();
  await expect(page.getByRole("heading", { name: "hello" })).toBeVisible();
  expect(await db.sessionLogs()).toEqual([expect.objectContaining({ finalGrade: "good" })]);
});

test("a save that fails keeps the result screen with a message, and choosing a grade again saves it", async ({
  page,
  db,
}) => {
  await db.seed({ writingMode: "strokes", reviews: true });
  await startStudy(page);
  await writeCharacter(page, grid(page), "老");
  await writeCharacter(page, grid(page), "师");
  await db.deleteCard("老师");
  await gradeButton(page, "Good").click();
  const failed = page.getByRole("alert").filter({ hasText: "Couldn't save your review" });
  await expect(failed).toBeVisible();
  await expect(result(page)).toBeVisible();
  await expect(gradeButton(page, "Good")).toBeEnabled();
  await expect(gradeButton(page, "Good")).toBeFocused();
  await expect(page.locator("[aria-busy=true]")).toHaveCount(0);
  expect(await db.sessionLogs()).toEqual([]);

  await db.restoreCard("老师");
  await gradeButton(page, "Good").click();
  await expect(page.getByRole("status")).toHaveText("老师: Good");
  await expect(failed).toBeHidden();
  await expect(page.getByRole("heading", { name: "student" })).toBeVisible();
  expect(await db.sessionLogs()).toEqual([expect.objectContaining({ mistakes: [0, 0], finalGrade: "good" })]);
});

test("an undo that fails stays on the current word with a message, and Undo again succeeds", async ({
  page,
  db,
}) => {
  await db.seed({ writingMode: "strokes", reviews: true });
  await startStudy(page);
  await writeCharacter(page, grid(page), "老");
  await writeCharacter(page, grid(page), "师");
  await gradeButton(page, "Good").click();
  await expect(page.getByRole("heading", { name: "student" })).toBeVisible();

  await db.deleteCard("老师");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Couldn't undo" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "student" })).toBeVisible();
  expect(await db.sessionLogs()).toHaveLength(1);

  await db.restoreCard("老师");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(result(page).getByRole("heading", { level: 1 })).toHaveText("老师");
  expect(await db.sessionLogs()).toEqual([]);
});

test("a double tap on a clean result saves one review", async ({ page, db }) => {
  await db.seed({ writingMode: "strokes", reviews: true });
  await startStudy(page);
  await writeCharacter(page, grid(page), "老");
  await writeCharacter(page, grid(page), "师");
  await expect(result(page).getByText("Tap anywhere to continue")).toBeVisible();
  await result(page).getByText("teacher", { exact: true }).dblclick();
  await expect(page.getByRole("heading", { name: "student" })).toBeVisible();
  expect(await db.sessionLogs()).toHaveLength(1);
});

test("a double tap on Undo undoes once, with no error", async ({ page, db, consoleErrors }) => {
  await db.seed({ writingMode: "strokes", reviews: true });
  await startStudy(page);
  await writeCharacter(page, grid(page), "老");
  await writeCharacter(page, grid(page), "师");
  await gradeButton(page, "Good").click();
  await expect(page.getByRole("heading", { name: "student" })).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).dblclick();
  await expect(result(page).getByRole("heading", { level: 1 })).toHaveText("老师");
  await expect(page.getByRole("status")).toHaveText("Undone: 老师");
  await expect(page.getByRole("alert").filter({ hasText: "Couldn't undo" })).toHaveCount(0);
  expect(await db.sessionLogs()).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test("Hint and Reveal are off while a finished character pauses on the grid", async ({
  page,
  db,
  consoleErrors,
}) => {
  await db.seed({ writingMode: "strokes", reviews: true });
  await startStudy(page);
  const strokes = medians("老");
  await writeCharacter(page, grid(page), "老", { to: strokes.length - 1 });
  await drawStroke(page, grid(page), strokes[strokes.length - 1]);
  // In one read, while 老 is still on the grid: both buttons are off.
  const now = await page.evaluate(() => ({
    char: document.querySelector("[data-testid=writing-grid]")?.getAttribute("data-char"),
    off: Array.from(document.querySelectorAll("button"))
      .filter((b) => b.textContent === "Hint" || b.textContent === "Reveal")
      .map((b) => b.disabled || b.getAttribute("aria-disabled") === "true"),
  }));
  expect(now).toEqual({ char: "老", off: [true, true] });
  await page.getByRole("button", { name: "Hint" }).click({ force: true });
  await writeCharacter(page, grid(page), "师");
  await expectProposed(page, "Good"); // the click did nothing: not hinted
  expect(consoleErrors).toEqual([]);
});

test("the summary counts each word once, every review, and reviews graded Again", async ({ page, db }) => {
  await db.seed({ writingMode: "strokes", reviews: true });
  for (const w of ["学生", "你好", "中国", "谢谢"]) await db.deleteCard(w);
  await startStudy(page);
  await writeCharacter(page, grid(page), "老");
  await writeCharacter(page, grid(page), "师");
  await gradeButton(page, "Again").click(); // override: relearning in 10 minutes, pulled forward
  await expect(page.getByText("2 / 2")).toBeVisible();
  await writeCharacter(page, grid(page), "老");
  await writeCharacter(page, grid(page), "师");
  await gradeButton(page, "Easy").click();
  await expect(page.getByText("1 word reviewed (2 reviews), 1 graded Again.")).toBeVisible();
});

test("if the character details don't load, Try again loads them without grading the word", async ({
  page,
  db,
  consoleErrors,
}) => {
  await db.seed({ writingMode: "strokes", reviews: true });
  let fail = true;
  await page.route("**/data/characters.json", (route) =>
    fail ? route.fulfill({ status: 503 }) : route.continue(),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Start writing" }).click();
  const grid = page.getByTestId("writing-grid");
  await writeCharacter(page, grid, "老");
  await writeCharacter(page, grid, "师");
  const problem = page.getByText("Couldn't load character details. You can still grade the word.");
  await expect(problem).toHaveCount(1);
  fail = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("old, aged; experienced")).toBeVisible();
  await expect(problem).toHaveCount(0);
  expect(await db.sessionLogs()).toEqual([]);
  // The deliberate 503, which Chromium logs.
  expect(consoleErrors.filter((e) => !e.includes("503"))).toEqual([]);
  consoleErrors.length = 0;
});

test("Replay keeps keyboard focus while it plays, and can play again", async ({ page, db }) => {
  await db.seed({ writingMode: "strokes", reviews: true });
  await page.goto("/");
  await page.getByRole("button", { name: "Start writing" }).click();
  const grid = page.getByTestId("writing-grid");
  await writeCharacter(page, grid, "老");
  await writeCharacter(page, grid, "师");
  const replay = page.getByRole("button", { name: "Replay 老" });
  const drawing = page.getByTestId("stroke-replay").first();
  await replay.focus();
  for (let i = 0; i < 2; i++) {
    await page.keyboard.press("Enter");
    await expect(drawing).toHaveAttribute("data-playing", "true");
    await expect(replay).toBeFocused();
    await expect(drawing).toHaveAttribute("data-playing", "false", { timeout: 10_000 });
    await expect(replay).toBeFocused();
  }
});
