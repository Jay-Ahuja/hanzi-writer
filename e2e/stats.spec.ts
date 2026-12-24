import { test, expect } from "./fixtures.ts";
import type { Page } from "@playwright/test";
import { writeCharacter } from "./strokes.ts";

// Milestone 8: minimal stats (spec Flow 7, AC23). The maths is unit-tested in src/domain/stats.test.ts.

/** The value shown beside a label. */
const stat = (page: Page, label: string) =>
  page
    .locator("dl > div")
    .filter({ has: page.getByText(label, { exact: true }) })
    .locator("dd");

async function openStats(page: Page) {
  await page.getByRole("button", { name: "Stats" }).click();
  await expect(page.getByRole("heading", { name: "Stats", level: 1 })).toBeFocused();
}

test("stats show today's reviews, the streak, overrides, words learned per deck and 7 days of due reviews (AC23)", async ({
  page,
  db,
}) => {
  await db.seed({ reviews: true }); // five reviews a week ago, each graded Easy over Good
  await page.goto("/");
  await openStats(page);
  await expect(stat(page, "Reviews today")).toHaveText("0");
  await expect(stat(page, "Streak")).toHaveText("0 days");
  await expect(stat(page, "Grades you changed")).toHaveText("100% (5 of 5 reviews)");
  const forecast = page.getByRole("list", { name: "Reviews due" }).getByRole("listitem");
  await expect(forecast).toHaveCount(7);
  await expect(forecast.first()).toHaveText(/^Today.*5$/);
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.getByRole("button", { name: "Stats" })).toBeFocused();

  await page.getByRole("button", { name: "Study", exact: true }).click();
  const grid = page.getByTestId("writing-grid");
  await writeCharacter(page, grid, "老");
  await writeCharacter(page, grid, "师");
  await page.getByRole("button", { name: /^Good/ }).click();
  await expect(page.getByRole("status")).toHaveText("老师: Good");
  await page.getByRole("button", { name: "Leave session" }).click();

  await openStats(page);
  await expect(stat(page, "Reviews today")).toHaveText("1");
  await expect(stat(page, "Streak")).toHaveText("1 day");
  await expect(stat(page, "Grades you changed")).toHaveText("83% (5 of 6 reviews)");
  await expect(forecast.first()).toHaveText(/^Today.*4$/);
  await expect(page.getByRole("list", { name: "Words learned" }).getByRole("listitem")).toHaveText([
    /^HSK 1 sample.*5 of 5$/,
  ]);
});

test("before the first review, stats say there are none yet", async ({ page, db }) => {
  await db.seed();
  await page.goto("/");
  await openStats(page);
  await expect(stat(page, "Grades you changed")).toHaveText("No reviews yet");
  await expect(page.getByRole("list", { name: "Words learned" })).toContainText("0 of 5");
});

test("if stats can't be loaded, Try again loads them", async ({ page, db }) => {
  await db.seed({ reviews: true });
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Stats" })).toBeVisible();
  await db.closeDb();
  await page.getByRole("button", { name: "Stats" }).click();
  await expect(page.getByRole("alert")).toContainText("Couldn't load your stats");
  await db.openDb();
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(stat(page, "Reviews today")).toHaveText("0");
  await expect(page.getByRole("alert")).toHaveCount(0);
});
