import { test, expect, goHome } from "./fixtures.ts";
import type { Page } from "@playwright/test";
import { writeCharacter } from "./strokes.ts";

// Milestone 8: minimal stats (spec Flow 7, AC23). The maths is unit-tested in src/domain/stats.test.ts.

/** The value shown beside a label. */
const stat = (page: Page, label: string) => page.locator("dl > div").filter({ hasText: label }).locator("dd");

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
  await expect(stat(page, "reviews today")).toHaveText("0");
  await expect(stat(page, "day streak")).toHaveText("0");
  await expect(stat(page, "grades you changed (5 of 5 reviews)")).toHaveText("100%");
  const forecast = page.getByRole("list", { name: "Reviews due" }).getByRole("listitem");
  await expect(forecast).toHaveCount(7);
  await expect(forecast.first()).toHaveText(/^Today.*5$/);
  await expect(forecast.nth(1)).toHaveText(/0$/);
  // Today's five reviews stand tall; a day with none has no bar.
  const bars = page.getByRole("list", { name: "Reviews due" }).locator(".forecast-bar");
  expect((await bars.first().boundingBox())!.height).toBeGreaterThan(50);
  expect((await bars.nth(1).boundingBox())!.height).toBe(0);
  await goHome(page);

  await page.getByRole("button", { name: "Start writing" }).click();
  const grid = page.getByTestId("writing-grid");
  await writeCharacter(page, grid, "老");
  await writeCharacter(page, grid, "师");
  await page.getByRole("button", { name: /^Good/ }).click();
  await expect(page.getByRole("status")).toHaveText("老师: Good");
  await page.getByRole("button", { name: "Leave session" }).click();

  await openStats(page);
  await expect(stat(page, "review today")).toHaveText("1");
  await expect(stat(page, "day streak")).toHaveText("1");
  await expect(stat(page, "grades you changed (5 of 6 reviews)")).toHaveText("83%");
  await expect(forecast.first()).toHaveText(/^Today.*4$/);
  await expect(page.getByRole("list", { name: "Words learned" }).getByRole("listitem")).toHaveText([
    /^HSK 1 sample.*5 of 5$/,
  ]);
});

test("before the first review, stats leave out the share of grades changed", async ({ page, db }) => {
  await db.seed();
  await page.goto("/");
  await openStats(page);
  await expect(stat(page, "reviews today")).toHaveText("0");
  await expect(page.getByText("grades you changed")).toHaveCount(0);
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
  await expect(stat(page, "reviews today")).toHaveText("0");
  await expect(page.getByRole("alert")).toHaveCount(0);
});
