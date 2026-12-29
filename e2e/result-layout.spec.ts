import { test, expect } from "./fixtures.ts";
import { drawStroke, visiblePaths, WRONG_STROKE, writeCharacter } from "./strokes.ts";
import type { Locator, Page } from "@playwright/test";

// The result screen's look (spec 01 #90): the characters just written stay large, each in the colour
// of how it went, with the grades under them.

const GREEN = "31, 122, 65"; // --grade-good, light theme
const AMBER = "138, 83, 0"; // --grade-hard
const RED = "179, 32, 31"; // --grade-again

const grid = (page: Page) => page.getByTestId("writing-grid");
const result = (page: Page) => page.getByRole("region", { name: "Result" });
const characters = (page: Page) =>
  result(page).getByRole("list", { name: "Characters" }).getByRole("listitem");
const drawing = (character: Locator) => character.getByTestId("stroke-replay");
const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name });

/** Every stroke the learner can see of a character is in this colour (and there are some). */
async function expectInk(character: Locator, rgb: string) {
  const svg = drawing(character).locator("svg");
  await expect.poll(() => visiblePaths(svg, rgb)).toBeGreaterThan(0);
}

/** Study one new word of its own deck, writing each character cleanly, up to its result. */
async function writeNewWord(page: Page, word: string) {
  await page.goto("/");
  await button(page, "New deck").click();
  await page.getByLabel("Name").fill("Mine");
  await page.getByLabel("Words, one per line").fill(word);
  await button(page, "Look up").click();
  await expect(page.getByRole("region", { name: "Words to add" })).toBeVisible();
  await button(page, "Save deck").click();
  await button(page, "Start writing").click();
  for (const c of word) {
    await expect(grid(page)).toHaveAttribute("data-char", c);
    await button(page, "Tap to skip").click();
    await expect(grid(page)).toHaveAttribute("data-step", "trace");
    await writeCharacter(page, grid(page), c);
    await expect(grid(page)).toHaveAttribute("data-step", "write");
    await writeCharacter(page, grid(page), c);
  }
  await expect(result(page)).toBeVisible();
  await expect(result(page).getByText(/^radical/)).toHaveCount(word.length); // the details are in
}

test("a word of one character shows its pinyin once, with the tone and radical under the character", async ({
  page,
}) => {
  await writeNewWord(page, "白");
  await expect(result(page).getByText("bái", { exact: true })).toHaveCount(1);
  await expect(characters(page)).toContainText("tone 2");
  await expect(characters(page)).toContainText("radical 白");
});

test("each character is drawn in the colour of how it went, and the proposed grade is in the word's", async ({
  page,
  db,
}) => {
  await db.seed({ writingMode: "strokes", reviews: true });
  await page.goto("/");
  await button(page, "Start writing").click();
  await expect(grid(page)).toHaveAttribute("data-ready", "true");
  await drawStroke(page, grid(page), WRONG_STROKE);
  await expect(grid(page)).toHaveAttribute("data-mistakes", "1");
  await writeCharacter(page, grid(page), "老");
  await writeCharacter(page, grid(page), "师");

  await expectInk(characters(page).nth(0), AMBER);
  await expect(characters(page).nth(0)).toContainText("1 mistake");
  await expectInk(characters(page).nth(1), GREEN);
  await expect(characters(page).nth(1)).toContainText("no mistakes");
  await expect(button(page, "Hard proposed")).toHaveCSS("background-color", `rgb(${AMBER})`);
  await expect(result(page).getByText("1 mistake, so Hard is proposed.")).toBeVisible();

  // 学生: 学 with a hint, 生 clean.
  await button(page, "Hard proposed").click();
  await expect(grid(page)).toHaveAttribute("data-char", "学");
  await expect(grid(page)).toHaveAttribute("data-ready", "true");
  await button(page, "Hint").click();
  await expect(grid(page)).toHaveAttribute("data-hinted", "true");
  await writeCharacter(page, grid(page), "学");
  await writeCharacter(page, grid(page), "生");
  await expectInk(characters(page).nth(0), RED);
  await expectInk(characters(page).nth(1), GREEN);
  await expect(button(page, "Again proposed")).toHaveCSS("background-color", `rgb(${RED})`);
  await button(page, "Again proposed").click();

  // 你好: clean.
  await writeCharacter(page, grid(page), "你");
  await writeCharacter(page, grid(page), "好");
  await expectInk(characters(page).nth(0), GREEN);
  await expect(button(page, "Good proposed")).toHaveCSS("background-color", `rgb(${GREEN})`);
});

const VIEWPORTS = {
  "small phone": { width: 375, height: 667 },
  phone: { width: 390, height: 844 },
  ipad: { width: 820, height: 1180 },
  desktop: { width: 1280, height: 720 },
};

for (const [name, viewport] of Object.entries(VIEWPORTS)) {
  for (const [word, smallest] of [
    ["白", 220],
    ["爸爸", 150],
    ["对不起", 72],
  ] as const) {
    test(`${word}: the characters are large and all in view above the grades on a ${name}`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await writeNewWord(page, word);
      await expect(characters(page)).toHaveCount(word.length);
      const grades = (await result(page).getByRole("group", { name: "Grade" }).boundingBox())!;
      expect(grades.y + grades.height).toBeLessThanOrEqual(viewport.height);
      const panel = (await result(page).locator(".feedback").boundingBox())!; // the grades' own background
      for (let i = 0; i < word.length; i++) {
        const box = (await drawing(characters(page).nth(i)).boundingBox())!;
        expect(box.width).toBeGreaterThanOrEqual(smallest);
        expect(box.height).toBe(box.width);
        const item = (await characters(page).nth(i).boundingBox())!;
        expect(item.x).toBeGreaterThanOrEqual(0);
        expect(item.x + item.width).toBeLessThanOrEqual(viewport.width);
        expect(item.y + item.height).toBeLessThanOrEqual(panel.y); // no detail hidden behind the panel
      }
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
      await page.screenshot({
        path: `test-results/screenshots/result-${word.length}-${viewport.width}.png`,
      });
    });
  }
}

test("with mistakes, in the dark theme, and with the edit form open above the characters", async ({
  page,
  db,
}) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.setViewportSize(VIEWPORTS.phone);
  await db.seed({ writingMode: "strokes", reviews: true });
  await page.goto("/");
  await button(page, "Start writing").click();
  await expect(grid(page)).toHaveAttribute("data-ready", "true");
  await drawStroke(page, grid(page), WRONG_STROKE);
  await expect(grid(page)).toHaveAttribute("data-mistakes", "1");
  await writeCharacter(page, grid(page), "老");
  await writeCharacter(page, grid(page), "师");
  await expectInk(characters(page).nth(0), "242, 179, 92");
  await expectInk(characters(page).nth(1), "92, 198, 106");
  await expect(result(page).getByText(/^radical/)).toHaveCount(2);
  await page.screenshot({ path: "test-results/screenshots/result-mistake-dark.png" });

  await button(page, "Edit English and note").click();
  const form = page.getByRole("form", { name: "Edit 老师" });
  await expect(form.getByRole("button", { name: "Save" })).toBeInViewport({ ratio: 1 });
  const [formBox, first] = [await form.boundingBox(), await characters(page).nth(0).boundingBox()];
  expect(formBox!.y + formBox!.height).toBeLessThanOrEqual(first!.y);
  await page.screenshot({ path: "test-results/screenshots/result-edit-dark.png" });
});
