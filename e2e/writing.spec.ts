import { test, expect } from "./fixtures.ts";
import { drawStroke, medians, visibleStrokes, WRONG_STROKE, writeCharacter } from "./strokes.ts";
import type { Page } from "@playwright/test";

async function startStudy(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Study", exact: true }).click();
  await expect(page.getByRole("heading", { name: "teacher" })).toBeVisible();
}

const grid = (page: Page) => page.getByTestId("writing-grid");
const slots = (page: Page) => page.getByRole("list", { name: "Word" }).getByRole("listitem");

/** Confirm a grade on the result screen. */
async function grade(page: Page, name: string) {
  await page
    .getByRole("group", { name: "Grade" })
    .getByRole("button", { name: new RegExp(`^${name}`) })
    .click();
}

test("writing 老师 cleanly fills each slot, saves Good, and reload keeps the new due date", async ({
  page,
  db,
}) => {
  await db.seed({ writingMode: "strokes", reviews: true });
  await page.goto("/");
  await expect(page.getByText("5 due · 0 new", { exact: true })).toBeVisible();
  await startStudy(page);

  await expect(page.getByText("lǎoshī")).toBeVisible();
  await expect(page.getByText("1 / 5")).toBeVisible();
  await expect(slots(page)).toHaveCount(2);
  await expect(slots(page)).toHaveText(["", ""]);

  await writeCharacter(page, grid(page), "老");
  // The last stroke snaps into place too: the whole character shows before the grid moves on.
  // That lasts 400 ms, which the default polling (up to 500 ms apart) can step over.
  await expect.poll(() => visibleStrokes(grid(page)), { intervals: [25] }).toBe(medians("老").length);
  await expect(slots(page)).toHaveText(["老", ""]);
  await writeCharacter(page, grid(page), "师");
  await grade(page, "Good");

  // Saved with the proposed grade, and the next due card loads.
  await expect(page.getByRole("status")).toHaveText("老师: Good");
  await expect(page.getByRole("heading", { name: "student" })).toBeVisible();
  // Good on a review schedules 老师 days ahead, so it doesn't come back in this session.
  await expect(page.getByText("2 / 5")).toBeVisible();

  const { cards } = await db.dump();
  const reviewLogs = await db.sessionLogs();
  const laoshi = cards.find((c) => c.hanzi === "老师")!;
  expect(reviewLogs).toEqual([
    expect.objectContaining({
      cardId: laoshi.id,
      proposedGrade: "good",
      finalGrade: "good",
      mistakes: [0, 0],
      hinted: false,
    }),
  ]);
  expect(laoshi.reps).toBe(2); // the seed's earlier review, then this one
  expect(new Date(laoshi.due).getTime()).toBeGreaterThan(Date.now());

  await page.reload();
  await expect(page.getByText("4 due · 0 new", { exact: true })).toBeVisible();
  const reloaded = (await db.dump()).cards.find((c) => c.hanzi === "老师")!;
  expect(reloaded.due).toBe(laoshi.due);
  await page.getByRole("button", { name: "Study", exact: true }).click();
  await expect(page.getByRole("heading", { name: "student" })).toBeVisible();
});

test("a wrong stroke is rejected, not kept on the grid, and counted as a mistake for that character", async ({
  page,
  db,
}) => {
  await db.seed({ writingMode: "strokes", reviews: true });
  await startStudy(page);
  const g = grid(page);
  await expect(g).toHaveAttribute("data-ready", "true");
  expect(await visibleStrokes(g)).toBe(0);

  await drawStroke(page, g, WRONG_STROKE, { release: false });
  await expect.poll(() => visibleStrokes(g)).toBe(1); // the learner's ink, while the pen is down
  await page.mouse.up();
  await expect(g).toHaveAttribute("data-mistakes", "1");
  await expect(g).toHaveAttribute("data-strokes-done", "0");
  await expect.poll(() => visibleStrokes(g)).toBe(0); // rejected: nothing left on the grid

  // Control: a correct stroke does stay, so the check above can tell the two apart.
  await drawStroke(page, g, medians("老")[0]);
  await expect(g).toHaveAttribute("data-strokes-done", "1");
  await expect.poll(() => visibleStrokes(g)).toBe(1);
  await expect(g).toHaveAttribute("data-mistakes", "1");

  await writeCharacter(page, g, "老", { from: 1 });
  await writeCharacter(page, grid(page), "师");
  await grade(page, "Hard");
  await expect(page.getByRole("status")).toHaveText("老师: Hard");

  expect(await db.sessionLogs()).toEqual([
    expect.objectContaining({ proposedGrade: "hard", finalGrade: "hard", mistakes: [1, 0] }),
  ]);
});

test("stroke data that fails to load shows a message, skips the word and grades nothing", async ({
  page,
  db,
  consoleErrors,
}) => {
  await db.seed({ writingMode: "strokes", reviews: true });
  await page.route("**/strokes/%E5%B8%88.json", (route) => route.fulfill({ status: 404, body: "not found" })); // 师
  await startStudy(page);
  await writeCharacter(page, grid(page), "老");
  await expect(page.getByRole("alert").filter({ hasText: "Couldn't load the strokes for 师" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "student" })).toBeVisible(); // skipped to the next word
  await expect(page.getByText("2 / 5")).toBeVisible();
  expect(await db.sessionLogs()).toEqual([]);

  await page.getByRole("button", { name: "Leave session" }).click();
  await expect(page.getByText("5 due · 0 new", { exact: true })).toBeVisible();
  consoleErrors.length = 0; // the browser logs the deliberate 404
});

test("the session ends with a done message when nothing is left", async ({ page, db }) => {
  await db.seed({ writingMode: "strokes", reviews: true });
  await page.goto("/");
  await expect(page.getByText("5 due · 0 new", { exact: true })).toBeVisible();
  // Leave only 老师 due, so one word ends the session.
  for (const w of ["学生", "你好", "中国", "谢谢"]) await db.deleteCard(w);
  await page.reload();
  await expect(page.getByText("1 due · 0 new", { exact: true })).toBeVisible();
  await startStudy(page);
  await writeCharacter(page, grid(page), "老");
  await writeCharacter(page, grid(page), "师");
  await grade(page, "Easy"); // days ahead, so nothing brings it back today
  await expect(page.getByRole("heading", { name: "All done for now" })).toBeVisible();
  await expect(page.getByText("1 word reviewed, 0 graded Again.")).toBeVisible();
  await page.getByRole("button", { name: "Home" }).click();
  await expect(page.getByRole("heading", { name: "All done for today" })).toBeVisible();
  await expect(page.getByText(/^Next review: /)).toBeVisible(); // 老师, graded Easy
});

test("a word in a relearning step comes back later in the same session, with a new position", async ({
  page,
  db,
}) => {
  await db.seed({ writingMode: "strokes", reviews: true });
  for (const w of ["你好", "中国", "谢谢"]) await db.deleteCard(w);
  await startStudy(page);
  await expect(page.getByText("1 / 2")).toBeVisible();

  // 老师 with one mistake, graded Again: ts-fsrs brings it back in 10 minutes (relearning step).
  await expect(grid(page)).toHaveAttribute("data-ready", "true");
  await drawStroke(page, grid(page), WRONG_STROKE);
  await expect(grid(page)).toHaveAttribute("data-mistakes", "1");
  await writeCharacter(page, grid(page), "老");
  await writeCharacter(page, grid(page), "师");
  await grade(page, "Again");
  await expect(page.getByRole("status")).toHaveText("老师: Again");
  await expect(page.getByText("2 / 3")).toBeVisible(); // 学生, then 老师 again

  // 学生 Easy is days ahead; 老师 isn't due for minutes, but the session pulls it forward.
  await writeCharacter(page, grid(page), "学");
  await writeCharacter(page, grid(page), "生");
  await grade(page, "Easy");
  await expect(page.getByRole("status")).toHaveText("学生: Easy");
  await expect(page.getByRole("heading", { name: "teacher" })).toBeVisible();
  await expect(page.getByText("3 / 3")).toBeVisible();
  const laoshi = (await db.dump()).cards.find((c) => c.hanzi === "老师")!;
  expect(new Date(laoshi.due).getTime()).toBeGreaterThan(Date.now()); // not really due yet
});
