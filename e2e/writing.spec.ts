import { test, expect } from "./fixtures.ts";
import { drawStroke, medians, visibleStrokes, WRONG_STROKE, writeCharacter } from "./strokes.ts";
import type { Page } from "@playwright/test";

async function startStudy(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Study" }).click();
  await expect(page.getByRole("heading", { name: "teacher" })).toBeVisible();
}

const grid = (page: Page) => page.getByTestId("writing-grid");
const slots = (page: Page) => page.getByRole("list", { name: "Word" }).getByRole("listitem");

test("writing 老师 cleanly fills each slot, saves Good, and reload keeps the new due date", async ({
  page,
  db,
}) => {
  await db.seed();
  await page.goto("/");
  await expect(page.getByText("5 due")).toBeVisible();
  await startStudy(page);

  await expect(page.getByText("lǎoshī")).toBeVisible();
  await expect(page.getByText("1 / 5")).toBeVisible();
  await expect(slots(page)).toHaveCount(2);
  await expect(slots(page)).toHaveText(["", ""]);

  await writeCharacter(page, grid(page), "老");
  // The last stroke snaps into place too: the whole character shows before the grid moves on.
  await expect.poll(() => visibleStrokes(grid(page))).toBe(medians("老").length);
  await expect(slots(page)).toHaveText(["老", ""]);
  await writeCharacter(page, grid(page), "师");

  // Saved with the proposed grade, and the next due card loads.
  await expect(page.getByRole("status")).toHaveText("老师: Good");
  await expect(page.getByRole("heading", { name: "student" })).toBeVisible();
  await expect(page.getByText("2 / 5")).toBeVisible();

  const { cards, reviewLogs } = await db.dump();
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
  expect(laoshi.reps).toBe(1);
  expect(new Date(laoshi.due).getTime()).toBeGreaterThan(Date.now());

  await page.reload();
  await expect(page.getByText("4 due")).toBeVisible();
  const reloaded = (await db.dump()).cards.find((c) => c.hanzi === "老师")!;
  expect(reloaded.due).toBe(laoshi.due);
  await page.getByRole("button", { name: "Study" }).click();
  await expect(page.getByRole("heading", { name: "student" })).toBeVisible();
});

test("a wrong stroke is rejected, not kept on the grid, and counted as a mistake for that character", async ({
  page,
  db,
}) => {
  await db.seed();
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
  await expect(page.getByRole("status")).toHaveText("老师: Hard");

  const { reviewLogs } = await db.dump();
  expect(reviewLogs).toEqual([
    expect.objectContaining({ proposedGrade: "hard", finalGrade: "hard", mistakes: [1, 0] }),
  ]);
});

test("stroke data that fails to load shows a message, skips the word and grades nothing", async ({
  page,
  db,
  consoleErrors,
}) => {
  await db.seed();
  await page.route("**/strokes/%E5%B8%88.json", (route) => route.fulfill({ status: 404, body: "not found" })); // 师
  await startStudy(page);
  await writeCharacter(page, grid(page), "老");
  await expect(page.getByRole("alert").filter({ hasText: "Couldn't load the strokes for 师" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "student" })).toBeVisible(); // skipped to the next word
  await expect(page.getByText("2 / 5")).toBeVisible();
  expect((await db.dump()).reviewLogs).toEqual([]);

  await page.getByRole("button", { name: "Leave session" }).click();
  await expect(page.getByText("5 due")).toBeVisible();
  consoleErrors.length = 0; // the browser logs the deliberate 404
});

test("a save that fails shows a message, grades nothing, and Try again saves the written word", async ({
  page,
  db,
}) => {
  await db.seed();
  await startStudy(page);
  await writeCharacter(page, grid(page), "老");
  await db.deleteCard("老师");
  await writeCharacter(page, grid(page), "师");
  const failed = page.getByRole("alert").filter({ hasText: "Couldn't save your review" });
  await expect(failed).toBeVisible();
  await expect(page.getByRole("status")).not.toHaveText(/Good/);
  await expect(page.getByRole("heading", { name: "teacher" })).toBeVisible(); // stays on the word
  await expect(page.getByText("1 / 5")).toBeVisible();
  await expect(page.locator("[aria-busy=true]")).toHaveCount(0); // not pretending to load
  expect((await db.dump()).reviewLogs).toEqual([]);

  // Still failing: stays put.
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(failed).toBeVisible();
  expect((await db.dump()).reviewLogs).toEqual([]);

  // Storage is back: the same written word is saved without rewriting it.
  await db.restoreCard("老师");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("status")).toHaveText("老师: Good");
  await expect(failed).toBeHidden();
  await expect(page.getByRole("heading", { name: "student" })).toBeVisible();
  expect((await db.dump()).reviewLogs).toEqual([
    expect.objectContaining({ mistakes: [0, 0], finalGrade: "good" }),
  ]);
});

test("the session ends with a done message when nothing is left", async ({ page, db }) => {
  await db.seed();
  await page.goto("/");
  await expect(page.getByText("5 due")).toBeVisible();
  // Leave only 老师 due, so one word ends the session.
  for (const w of ["学生", "你好", "中国", "谢谢"]) await db.deleteCard(w);
  await page.reload();
  await expect(page.getByText("1 due")).toBeVisible();
  await startStudy(page);
  await writeCharacter(page, grid(page), "老");
  await writeCharacter(page, grid(page), "师");
  await expect(page.getByRole("heading", { name: "All done for now" })).toBeVisible();
  await expect(page.getByText("1 review saved.")).toBeVisible();
  await page.getByRole("button", { name: "Home" }).click();
  await expect(page.getByText("Nothing due")).toBeVisible();
});

test("a word that comes due again in the session gets a new position and the total grows", async ({
  page,
  db,
}) => {
  await page.clock.install();
  await db.seed();
  for (const w of ["你好", "中国", "谢谢"]) await db.deleteCard(w);
  await startStudy(page);
  await expect(page.getByText("1 / 2")).toBeVisible();

  // 老师 with one mistake: Hard, which ts-fsrs brings back in a few minutes (learning step).
  await expect(grid(page)).toHaveAttribute("data-ready", "true");
  await drawStroke(page, grid(page), WRONG_STROKE);
  await expect(grid(page)).toHaveAttribute("data-mistakes", "1");
  await writeCharacter(page, grid(page), "老");
  await writeCharacter(page, grid(page), "师");
  await expect(page.getByRole("status")).toHaveText("老师: Hard");
  await expect(page.getByText("2 / 2")).toBeVisible();

  const due = new Date((await db.dump()).cards.find((c) => c.hanzi === "老师")!.due);
  await page.clock.setSystemTime(new Date(due.getTime() + 1000));
  await writeCharacter(page, grid(page), "学");
  await writeCharacter(page, grid(page), "生");
  await expect(page.getByRole("status")).toHaveText("学生: Good");
  await expect(page.getByRole("heading", { name: "teacher" })).toBeVisible();
  await expect(page.getByText("3 / 3")).toBeVisible();
});
