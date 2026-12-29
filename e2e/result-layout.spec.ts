import { test, expect } from "./fixtures.ts";
import { drawStroke, medians, visiblePaths, WRONG_STROKE, writeCharacter } from "./strokes.ts";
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
/** What the grades stand on, always at the foot of the window. */
const gradesPanel = (page: Page) => result(page).locator(".feedback");
/** Nothing of it is cut off at the window's left or right. */
async function expectWithin(page: Page, l: Locator) {
  const box = (await l.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
}
const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name });

/** Every stroke of the character `char` is drawn in this colour. */
async function expectInk(character: Locator, char: string, rgb: string) {
  const svg = drawing(character).locator("svg");
  await expect.poll(() => visiblePaths(svg, rgb)).toBe(medians(char).length);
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

  await expectInk(characters(page).nth(0), "老", AMBER);
  await expect(characters(page).nth(0)).toContainText("1 mistake");
  await expectInk(characters(page).nth(1), "师", GREEN);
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
  await expectInk(characters(page).nth(0), "学", RED);
  await expectInk(characters(page).nth(1), "生", GREEN);
  await expect(button(page, "Again proposed")).toHaveCSS("background-color", `rgb(${RED})`);
  await button(page, "Again proposed").click();

  // 你好: clean.
  await writeCharacter(page, grid(page), "你");
  await writeCharacter(page, grid(page), "好");
  await expectInk(characters(page).nth(0), "你", GREEN);
  await expect(button(page, "Good proposed")).toHaveCSS("background-color", `rgb(${GREEN})`);
});

/** 老师, learned and due, written cleanly up to its result. */
async function writeDueWord(page: Page) {
  await page.goto("/");
  await button(page, "Start writing").click();
  await writeCharacter(page, grid(page), "老");
  await writeCharacter(page, grid(page), "师");
  await expect(result(page).getByText(/^radical/)).toHaveCount(2);
}

const VIEWPORTS = {
  "small phone": { width: 375, height: 667 },
  phone: { width: 390, height: 844 },
  ipad: { width: 820, height: 1180 },
  desktop: { width: 1280, height: 720 },
};
/** The least a character's grid may measure: one, two and three characters, on each screen. */
const SMALLEST: Record<keyof typeof VIEWPORTS, [number, number, number]> = {
  "small phone": [225, 155, 80],
  phone: [345, 165, 80],
  ipad: [480, 290, 185],
  desktop: [260, 260, 185],
};

for (const [name, viewport] of Object.entries(VIEWPORTS)) {
  for (const [i, word] of ["白", "老师", "对不起"].entries()) {
    test(`${word}: the characters are large and all in view above the grades on a ${name}`, async ({
      page,
      db,
    }) => {
      await page.setViewportSize(viewport);
      if (word === "老师") {
        await db.seed({ reviews: true });
        await writeDueWord(page);
      } else {
        test.setTimeout(60_000); // new words: each character is traced, then written
        await writeNewWord(page, word);
      }
      await expect(characters(page)).toHaveCount(word.length);
      const panel = (await gradesPanel(page).boundingBox())!;
      for (const character of await characters(page).all()) {
        const box = (await drawing(character).boundingBox())!;
        expect(box.width).toBeGreaterThanOrEqual(SMALLEST[name as keyof typeof VIEWPORTS][i]);
        expect(box.height).toBe(box.width);
        await expectWithin(page, character);
        const item = (await character.boundingBox())!;
        expect(item.y + item.height).toBeLessThanOrEqual(panel.y); // no detail hidden behind the panel
      }
      await page.screenshot({
        path: `test-results/screenshots/result-${word.length}-${viewport.width}.png`,
      });
    });
  }
}

test("each grade says when the word comes back, and grading it schedules just that (AC49)", async ({
  page,
  db,
}) => {
  await page.setViewportSize(VIEWPORTS["small phone"]);
  await db.seed({ reviews: true });
  await writeDueWord(page);
  const grade = (name: string) => result(page).getByRole("button", { name: new RegExp(`^${name}`) });
  const back = async (name: string) => {
    await expect(grade(name)).toHaveAccessibleDescription(/^comes back (today|in \d+ days)$/);
    const text = (await grade(name).textContent())!;
    return text.includes("today") ? 0 : Number(/(\d+) days/.exec(text)![1]);
  };
  const [again, hard, good, easy] = [
    await back("Again"),
    await back("Hard"),
    await back("Good"),
    await back("Easy"),
  ];
  expect(again).toBe(0);
  expect(hard).toBeGreaterThan(0);
  expect(good).toBeGreaterThan(hard);
  expect(easy).toBeGreaterThan(good);

  // Under the grade's name, on one line, inside its button.
  for (const name of ["Again", "Hard", "Good", "Easy"]) {
    const box = (await grade(name).boundingBox())!;
    const label = (await grade(name).getByText(name, { exact: true }).boundingBox())!;
    const when = (await grade(name).locator(".grade-back").boundingBox())!;
    expect(when.y).toBeGreaterThanOrEqual(label.y + label.height - 1);
    expect(when.height).toBeLessThan(20);
    expect(when.x).toBeGreaterThanOrEqual(box.x);
    expect(when.x + when.width).toBeLessThanOrEqual(box.x + box.width);
  }

  await grade("Hard").click();
  await expect(page.getByRole("status")).toHaveText("老师: Hard");
  const card = (await db.dump()).cards.find((c) => c.hanzi === "老师")!;
  const days = (new Date(card.due).getTime() - Date.now()) / 86_400_000;
  expect(Math.abs(days - hard)).toBeLessThan(0.1);
});

test("turning the device lays the characters out again, and a replay cut short by it can be played again", async ({
  page,
  db,
}) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await db.seed({ reviews: true });
  await writeDueWord(page);
  const width = async () => (await drawing(characters(page).nth(0)).boundingBox())!.width;
  expect(await width()).toBeGreaterThan(280);
  const replay = button(page, "Replay 老");
  const first = drawing(characters(page).nth(0));
  await replay.click();
  await expect(first).toHaveAttribute("data-playing", "true");

  await page.setViewportSize({ width: 375, height: 667 });
  await expect.poll(width).toBeLessThan(170);
  for (const character of await characters(page).all()) await expectWithin(page, character);
  await expect(first).toHaveAttribute("data-playing", "false", { timeout: 1000 });
  await expectInk(characters(page).nth(0), "老", GREEN);
  await replay.click();
  await expect(first).toHaveAttribute("data-playing", "true");

  // Only the height: a phone browser's bars coming and going as the page scrolls. Nothing jumps.
  const before = await width();
  await page.setViewportSize({ width: 375, height: 560 });
  await expect.poll(() => page.evaluate(() => window.innerHeight)).toBe(560);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => setTimeout(r))));
  expect(await width()).toBe(before);
  await expect(first).toHaveAttribute("data-playing", "true"); // nor is the replay cut short
});

test("with long English the page scrolls, and the last detail can be brought above the grades", async ({
  page,
  db,
}) => {
  await page.setViewportSize(VIEWPORTS["small phone"]);
  await db.seed({ reviews: true });
  await db.setContextNote("老师", "(someone who teaches, in a school or anywhere else) ".repeat(8).trim());
  await writeDueWord(page);
  const last = result(page).getByText("teacher, professional, master");
  const foot = async (l: Locator) => {
    const box = (await l.boundingBox())!;
    return box.y + box.height;
  };
  const panelTop = async () => (await gradesPanel(page).boundingBox())!.y;
  expect(await foot(last)).toBeGreaterThan(await panelTop()); // hidden at first
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect.poll(async () => (await foot(last)) - (await panelTop())).toBeLessThanOrEqual(0);
  await expect(gradesPanel(page)).toBeInViewport({ ratio: 1 });
});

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
  await expectInk(characters(page).nth(0), "老", "242, 179, 92");
  await expectInk(characters(page).nth(1), "师", "92, 198, 106");
  await expect(result(page).getByText(/^radical/)).toHaveCount(2);
  await page.screenshot({ path: "test-results/screenshots/result-mistake-dark.png" });

  await button(page, "Edit English and note").click();
  const form = page.getByRole("form", { name: "Edit 老师" });
  await expect(form.getByRole("button", { name: "Save" })).toBeInViewport({ ratio: 1 });
  const [formBox, first] = [await form.boundingBox(), await characters(page).nth(0).boundingBox()];
  expect(formBox!.y + formBox!.height).toBeLessThanOrEqual(first!.y);
  await page.screenshot({ path: "test-results/screenshots/result-edit-dark.png" });
});
