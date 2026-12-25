import { test, expect, type Db } from "./fixtures.ts";
import type { Page } from "@playwright/test";
import { drawStroke, WRONG_STROKE, writeCharacter } from "./strokes.ts";

// The Duolingo-style front end: tabs, the deck path, the session bar and the end of a session.

const SHOTS = "test-results/screenshots";
const grid = (page: Page) => page.getByTestId("writing-grid");
const tabs = (page: Page) => page.getByRole("navigation", { name: "Main" });
const tab = (page: Page, name: string) => tabs(page).getByRole("button", { name });

/** Write the word on screen without a mistake and confirm a grade. */
async function writeWord(page: Page, position: string, grade: "Good" | "Again") {
  await expect(page.getByText(position, { exact: true })).toBeVisible();
  const word = page.getByRole("list", { name: "Word" }).getByRole("listitem");
  const length = await word.count();
  for (let i = 0; i < length; i++) {
    await expect(page.getByRole("img", { name: `character ${i + 1} of ${length}` })).toBeVisible();
    await writeCharacter(page, grid(page), (await grid(page).getAttribute("data-char"))!);
  }
  await page
    .getByRole("group", { name: "Grade" })
    .getByRole("button", { name: new RegExp(`^${grade}`) })
    .click();
}

for (const width of [390, 1280]) {
  test(`the tabs move between the main screens at ${width}px, and are gone while writing`, async ({
    page,
    db,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await db.seed({ reviews: true, slips: { 老师: [1, 0] } });
    await page.goto("/");
    await expect(tab(page, "Learn")).toHaveAttribute("aria-current", "page");
    for (const name of ["Weak characters", "Stats", "Settings"]) {
      await tab(page, name).click();
      await expect(page.getByRole("heading", { name, level: 1 })).toBeFocused();
      await expect(tab(page, name)).toHaveAttribute("aria-current", "page");
      await expect(tabs(page).locator("[aria-current]")).toHaveCount(1);
    }
    await tab(page, "Learn").click();
    await expect(page.getByRole("heading", { name: "Hanzi Writer", level: 1 })).toBeFocused();

    await page.getByRole("button", { name: "Study", exact: true }).click();
    await expect(grid(page)).toBeVisible();
    await expect(tabs(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Leave session" }).click();

    await tab(page, "Weak characters").click();
    await page.getByRole("button", { name: "Practise" }).click();
    await expect(grid(page)).toBeVisible();
    await expect(tabs(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Leave practice" }).click();
    await expect(tabs(page)).toBeVisible();
  });
}

test("the path's current step starts the deck, by keyboard too, and is off when nothing is due", async ({
  page,
  db,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Start HSK 1" }).click();
  const step = page.getByRole("button", { name: "Study HSK 1 · simplified" });
  await expect(page.getByRole("list", { name: "Decks" })).toContainText("0 learned");
  await step.focus();
  await page.keyboard.press("Enter");
  await expect(grid(page)).toBeVisible();

  await db.reset();
  await db.seed({ reviews: true });
  await page.goto("/");
  await expect(page.getByRole("list", { name: "Decks" })).toContainText("5 learned");
  await expect(page.getByRole("button", { name: "Study HSK 1 sample" })).toHaveAttribute(
    "aria-disabled",
    "false",
  );
});

/** Open a session at phone size on the sample deck, without the words given. */
async function startSession(page: Page, db: Db, without: string[] = []) {
  await page.setViewportSize({ width: 390, height: 844 });
  await db.seed({ reviews: true });
  for (const word of without) await db.deleteCard(word);
  await page.goto("/");
  await page.getByRole("button", { name: "Study", exact: true }).click();
}

test("three words in a row turn the bar gold, and Again ends the run", async ({ page, db }) => {
  test.slow(); // four words by hand
  await startSession(page, db);
  await writeWord(page, "1 / 5", "Good");
  await writeWord(page, "2 / 5", "Good");
  await expect(page.getByText("3 / 5")).toBeVisible();
  await expect(page.getByText(/in a row/)).toHaveCount(0);
  await writeWord(page, "3 / 5", "Good");
  await expect(page.getByText("3 in a row")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/design-in-a-row.png` });
  await writeWord(page, "4 / 5", "Again");
  await expect(page.getByText("5 / 6")).toBeVisible();
  await expect(page.getByText(/in a row/)).toHaveCount(0);
});

test("a wrong stroke flashes the frame but never moves the grid from under the pen", async ({ page, db }) => {
  await startSession(page, db);
  await expect(grid(page)).toHaveAttribute("data-ready", "true");
  const before = await grid(page).boundingBox();
  await drawStroke(page, grid(page), WRONG_STROKE);
  await expect(page.locator(".grid-miss")).toHaveCount(1);
  expect(await grid(page).boundingBox()).toEqual(before);
});

test("the end of a session shows its numbers, and home then has nothing to start", async ({ page, db }) => {
  await startSession(page, db, ["学生", "中国", "谢谢"]);
  await writeWord(page, "1 / 2", "Good");
  await writeWord(page, "2 / 2", "Again");
  await writeWord(page, "3 / 3", "Good"); // the Again word comes back
  await expect(page.getByRole("heading", { name: "All done for now" })).toBeVisible();
  await expect(page.getByText("2 words reviewed (3 reviews), 1 graded Again.")).toBeVisible();
  await expect(page.locator(".done-value")).toHaveText(["2", "3", "67%"]);
  // The cards have popped in by the time their animations end; the mascot's never does.
  await page
    .locator(".done-cards")
    .evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((x) => x.finished)));
  await page.screenshot({ path: `${SHOTS}/design-done.png` });
  await page.getByRole("button", { name: "Home" }).click();
  await expect(page.getByRole("list", { name: "Your progress" })).toContainText("3 reviewed today");
  await expect(page.getByRole("list", { name: "Your progress" })).toContainText("1 day streak");
  await expect(page.getByRole("heading", { name: "All done for today" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Study HSK 1 sample" })).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await page.screenshot({ path: `${SHOTS}/design-all-done.png` });
});

test("with reduced motion nothing on home moves", async ({ page, db }) => {
  await db.seed({ reviews: true });
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Study", exact: true })).toBeVisible();
  const running = () => page.evaluate(() => document.getAnimations().length);
  expect(await running()).toBeGreaterThan(0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(running).toBe(0);
});

test("text uses the app's own font, pinyin's tone marks too", async ({ page, db }) => {
  await db.seed({ reviews: true });
  await page.goto("/");
  await page.getByRole("button", { name: "Study", exact: true }).click();
  await expect(page.getByText("lǎoshī")).toBeVisible();
  const loaded = () =>
    page.evaluate(() => [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.unicodeRange));
  // Latin, and the extended file that has ǎ.
  await expect.poll(async () => (await loaded()).length).toBe(2);
});
