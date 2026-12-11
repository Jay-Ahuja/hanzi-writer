import { test, expect } from "./fixtures.ts";
import { drawStroke, WRONG_STROKE, writeCharacter } from "./strokes.ts";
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
  const drawn = g.locator("path").last(); // Hanzi Writer appends the learner's stroke last

  await drawStroke(page, g, WRONG_STROKE, { release: false });
  await expect(drawn).not.toHaveAttribute("opacity", "0"); // visible while the pen is down
  await page.mouse.up();
  await expect(g).toHaveAttribute("data-mistakes", "1");
  await expect(g).toHaveAttribute("data-strokes-done", "0");
  await expect(drawn).toHaveAttribute("opacity", "0"); // rejected: faded out, not kept

  await writeCharacter(page, g, "老");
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
  consoleErrors.length = 0; // the browser logs the deliberate 404
});

test("a save that fails shows a message and the word isn't counted as graded", async ({ page, db }) => {
  await db.seed();
  await startStudy(page);
  await writeCharacter(page, grid(page), "老");
  await db.deleteCard("老师");
  await writeCharacter(page, grid(page), "师");
  await expect(page.getByRole("alert").filter({ hasText: "Couldn't save your review" })).toBeVisible();
  await expect(page.getByRole("status")).not.toHaveText(/Good/);
  await expect(page.getByRole("heading", { name: "teacher" })).toBeVisible(); // stays on the word
  await expect(page.getByText("1 / 5")).toBeVisible();
  expect((await db.dump()).reviewLogs).toEqual([]);

  await page.getByRole("button", { name: "Leave session" }).click();
  await expect(page.getByText("4 due")).toBeVisible();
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
  await page.getByRole("button", { name: "Home" }).click();
  await expect(page.getByText("Nothing due")).toBeVisible();
});
