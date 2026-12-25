import { test, expect } from "./fixtures.ts";
import type { Page } from "@playwright/test";
import { drawStroke, writeCharacter, WRONG_STROKE } from "./strokes.ts";

// Milestone 8: weak characters (spec Flow 6, AC22).

const SLIPS = { 老师: [1, 0], 中国: [3, 2] };

const list = (page: Page) => page.getByRole("list", { name: "Weak characters" });
const heading = (page: Page, name: string) => page.getByRole("heading", { name, level: 1 });

async function openWeak(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Weak characters" }).click();
  await expect(heading(page, "Weak characters")).toBeFocused();
}

test("a mistake in Study puts the character on the list, ranked by count, with its meaning and pinyin (AC22)", async ({
  page,
  db,
}) => {
  await db.seed({ writingMode: "strokes", reviews: true, slips: SLIPS });
  await page.goto("/");
  await page.getByRole("button", { name: "Study", exact: true }).click();
  const grid = page.getByTestId("writing-grid");
  await writeCharacter(page, grid, "老");
  await expect(grid).toHaveAttribute("data-char", "师");
  await expect(grid).toHaveAttribute("data-ready", "true");
  for (const n of ["1", "2"]) {
    await drawStroke(page, grid, WRONG_STROKE);
    await expect(grid).toHaveAttribute("data-mistakes", n);
  }
  await writeCharacter(page, grid, "师");
  await page.getByRole("button", { name: /^Hard/ }).click();
  await expect(page.getByRole("status")).toHaveText("老师: Hard");

  await openWeak(page);
  // 师's two mistakes are more recent than 国's, so it comes first of the two.
  await expect(list(page).getByRole("listitem")).toHaveText([
    /^中.*zhōng.*central.*3 mistakes or hints$/,
    /^师.*shī.*2 mistakes or hints$/,
    /^国.*guó.*2 mistakes or hints$/,
    /^老.*lǎo.*1 mistake or hint$/,
  ]);

  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.getByRole("button", { name: "Weak characters" })).toBeFocused();
});

test("practice goes through the characters, prompted by meaning and pinyin, and changes no schedule, review or count (AC22)", async ({
  page,
  db,
}) => {
  await db.seed({ writingMode: "strokes", reviews: true, slips: { 老师: [1, 2] } });
  await openWeak(page);
  const before = await db.dump();
  await page.getByRole("button", { name: "Practise" }).click();

  const prompt = page.getByRole("region", { name: "Prompt" });
  const grid = page.getByTestId("writing-grid");
  await expect(prompt.getByRole("heading", { level: 1 })).toBeFocused();
  await expect(prompt).toContainText("1 / 2");
  await expect(prompt).toContainText("shī");
  await expect(prompt).not.toContainText("师");
  await expect(grid).toHaveAttribute("data-ready", "true");
  await drawStroke(page, grid, WRONG_STROKE);
  await expect(grid).toHaveAttribute("data-mistakes", "1");
  await writeCharacter(page, grid, "师");

  await expect(prompt).toContainText("2 / 2");
  await expect(prompt).toContainText("lǎo");
  await expect(page.getByRole("status")).toHaveText("Last character: 1 mistake");
  await writeCharacter(page, grid, "老");

  await expect(heading(page, "Practice done")).toBeFocused();
  await expect(page.getByText("2 characters practised, 1 without mistakes or hints.")).toBeVisible();
  expect(await db.dump()).toEqual(before);

  await page.getByRole("button", { name: "Practise again" }).click();
  await expect(prompt).toContainText("1 / 2");
  await page.getByRole("button", { name: "Leave practice" }).click();
  await expect(page.getByRole("button", { name: "Practise" })).toBeFocused();
  expect(await db.dump()).toEqual(before);
});

test("practice uses the strictness setting", async ({ page, db }) => {
  await db.seed({ writingMode: "strokes", reviews: true, slips: SLIPS });
  await page.goto("/");
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("radio", { name: /^Lenient/ }).check();
  await expect(page.getByRole("status")).toHaveText("Strictness: Lenient.");
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await page.getByRole("button", { name: "Weak characters" }).click();
  await page.getByRole("button", { name: "Practise" }).click();
  await expect(page.getByTestId("writing-grid")).toHaveAttribute("data-leniency", "1.5");
});

test("with no mistakes in the last 30 days the list says so and offers no practice", async ({ page, db }) => {
  await db.seed({ reviews: true });
  await openWeak(page);
  await expect(page.getByText(/^No weak characters/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Practise" })).toHaveCount(0);
});

test("if the characters can't be loaded, Try again loads them", async ({ page, db }) => {
  await db.seed({ reviews: true, slips: SLIPS });
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Weak characters" })).toBeVisible();
  await db.closeDb();
  await page.getByRole("button", { name: "Weak characters" }).click();
  await expect(page.getByRole("alert")).toContainText("Couldn't load your weak characters");
  await db.openDb();
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(list(page).getByRole("listitem")).toHaveCount(3);
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("a character whose strokes don't load is skipped with a message, and practice goes on", async ({
  page,
  db,
  consoleErrors,
}) => {
  await db.seed({ writingMode: "strokes", reviews: true, slips: { 老师: [1, 2] } });
  await page.route(/\/strokes\/(%E5%B8%88|师)\.json/, (route) => route.fulfill({ status: 503 }));
  await openWeak(page);
  await page.getByRole("button", { name: "Practise" }).click();
  await expect(page.getByRole("alert")).toHaveText(
    "Couldn't load the strokes for the last character. Skipped it.",
  );
  await writeCharacter(page, page.getByTestId("writing-grid"), "老");
  await expect(page.getByText("1 character practised, 1 without mistakes or hints.")).toBeVisible();
  // The deliberate 503, which Chromium logs.
  expect(consoleErrors.filter((e) => !e.includes("503"))).toEqual([]);
  consoleErrors.length = 0;
});
