import type { Page } from "@playwright/test";
import { test, expect, goHome } from "./fixtures.ts";
import { become, heard, listen, packUrl } from "./sound.ts";
import { writeCharacter } from "./strokes.ts";

// Spec 02, milestone 3: a new word is said as it appears and keeps a speaker button through its intro
// (AC41), "Say words automatically" turns that and the result screen's sound off (AC42), and the button
// costs the writing grid nothing on a small phone (AC45). The device voice is fake (sound.ts).

const grid = (page: Page) => page.getByTestId("writing-grid");
const result = (page: Page) => page.getByRole("region", { name: "Result" });
const prompt = (page: Page) => page.getByRole("region", { name: "Prompt" });
const speaker = (page: Page) => page.getByRole("button", { name: "Play the word" });
const audioSetting = (page: Page) => page.getByRole("group", { name: "Audio" });

const SAID = ["老师 starts", "老师 ends"];
/** 老师 said from beginning to end, `n` times. */
const times = (n: number) => Array.from({ length: n }, () => SAID).flat();

/** Start a session on the sample deck's five new words: 老师 comes first, on its Watch step. */
async function startNewWords(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start writing" }).click();
}

async function onStep(page: Page, char: string, step: "watch" | "trace" | "write") {
  await expect(grid(page)).toHaveAttribute("data-char", char);
  // Watching a character's strokes takes a few seconds.
  await expect(grid(page)).toHaveAttribute("data-step", step, { timeout: 15_000 });
}

/** Tap the speaker button; the word is said once more, to its end: `n` times in all. */
async function tapSpeaker(page: Page, n: number) {
  await speaker(page).click();
  await expect.poll(() => heard(page)).toEqual(times(n));
}

async function openSettings(page: Page) {
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeFocused();
}

test("a new word is said once as it appears, not again for later steps or characters, and its speaker button says it in every step (AC41)", async ({
  page,
  db,
}) => {
  test.setTimeout(90_000); // two characters, each watched, traced and written
  await listen(page);
  await db.seed(); // new words
  await startNewWords(page);
  await expect(prompt(page).getByText("New word", { exact: true })).toBeVisible();
  await onStep(page, "老", "watch");
  await expect(speaker(page)).toBeVisible();
  // Said by itself, with no tap, as the first character's Watch step starts.
  await expect.poll(() => heard(page)).toEqual(times(1));
  await expect(speaker(page)).toHaveAttribute("data-playing", "false");

  // Every later step of both characters. (老's Watch may be over by now, so Watch is tapped on 师.)
  let said = 1;
  const later = [
    ["老", "trace"],
    ["老", "write"],
    ["师", "watch"],
    ["师", "trace"],
    ["师", "write"],
  ] as const;
  for (const [char, step] of later) {
    await onStep(page, char, step);
    // Nothing was said for getting here; the button is still beside the pinyin.
    expect(await heard(page)).toEqual(times(said));
    await expect(prompt(page).getByText("lǎoshī", { exact: true })).toBeVisible();
    await speaker(page).click();
    expect(await grid(page).getAttribute("data-step")).toBe(step); // tapped in this step
    await expect.poll(() => heard(page)).toEqual(times(++said));
    if (step === "watch") continue; // it goes on to Trace by itself
    await expect(grid(page)).toHaveAttribute("data-step", step); // a tap on it is no stroke and no step
    await writeCharacter(page, grid(page), char);
  }

  // The result screen says it again (Flow 2, step 3), and the next new word is said as it appears.
  await expect(result(page)).toBeVisible();
  await expect.poll(() => heard(page)).toEqual(times(said + 1));
  await result(page).getByRole("button", { name: /^Good/ }).click();
  await expect(page.getByRole("heading", { name: "student" })).toBeVisible();
  await expect
    .poll(async () => (await heard(page)).slice(times(said + 1).length))
    .toEqual(["学生 starts", "学生 ends"]);
  await expect(grid(page)).toHaveAttribute("data-char", "学");

  // Undo goes back to 老师's result screen in silence; graded again, 学生 appears again and is said again.
  const before = times(said + 1).length + 2;
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("status")).toHaveText("Undone: 老师");
  await expect(result(page).getByText("Tap anywhere to continue")).toBeVisible();
  expect((await heard(page)).length).toBe(before);
  await result(page).getByRole("button", { name: /^Good/ }).click();
  await onStep(page, "学", "watch");
  await expect.poll(async () => (await heard(page)).slice(before)).toEqual(["学生 starts", "学生 ends"]);
});

test("a new word without a recording is said in the device's Mandarin voice as it appears (AC41)", async ({
  page,
  db,
}) => {
  await listen(page);
  await db.seed();
  for (const word of ["老师", "学生"]) await db.deleteCard(word); // 你好, which has no recording, is first
  await startNewWords(page);
  await onStep(page, "你", "watch");
  const VOICE = "你好 said by Tingting zh-CN";
  await expect.poll(() => heard(page)).toEqual([`${VOICE} starts`, `${VOICE} ends`]);
  await speaker(page).click();
  await expect.poll(async () => (await heard(page)).slice(2)).toEqual([`${VOICE} starts`, `${VOICE} ends`]);
});

test("with no recording and no Mandarin voice a new word appears in silence, and its speaker button says why (AC41)", async ({
  page,
  db,
}) => {
  await listen(page, { voices: [] });
  await db.seed();
  for (const word of ["老师", "学生"]) await db.deleteCard(word);
  await startNewWords(page);
  // Watching takes longer than the 1.5 s a recording gets and the 1 s the device voice waits for voices.
  await onStep(page, "你", "trace");
  await expect(page.getByRole("status")).toHaveText("");
  await speaker(page).click();
  await expect(page.getByRole("status")).toHaveText("No audio for this word on this device");
  await expect(speaker(page)).toHaveAttribute("data-playing", "false");
  expect(await heard(page)).toEqual([]);
  // The word can still be learned.
  await writeCharacter(page, grid(page), "你");
  await onStep(page, "你", "write");
});

test("leaving while a new word is being said stops it (AC41)", async ({ page, db }) => {
  await listen(page, { slow: true });
  await db.seed();
  await startNewWords(page);
  await expect.poll(() => heard(page)).toEqual(["老师 starts"]);
  await expect(speaker(page)).toHaveAttribute("data-playing", "true");
  await page.getByRole("button", { name: "Leave session" }).click();
  await expect(page.getByRole("list", { name: "Today" })).toBeVisible();
  expect(await heard(page)).toEqual(["老师 starts", "老师 stops"]);
});

test("a new word skipped before its recording loaded is never said; the next new word is (AC41)", async ({
  page,
  db,
  consoleErrors,
}) => {
  await listen(page);
  await db.seed();
  // 老's strokes can't be loaded, so 老师 is skipped as soon as it appears.
  await page.route("**/strokes/%E8%80%81.json", (route) => route.fulfill({ status: 404, body: "not found" }));
  // Its recording is slow, inside the page (.claude/rules/testing.md): the pack waits until the test lets it go.
  const pack = packUrl("老师", "lǎoshī").replace("**", "");
  await page.addInitScript((pack) => {
    const { fetch } = window;
    let release!: () => void;
    const released = new Promise<void>((done) => (release = done));
    Object.assign(window, { __releasePack: release });
    window.fetch = async (input, init) => {
      if (String(input).endsWith(pack)) await released;
      return fetch(input, init);
    };
  }, pack);
  await startNewWords(page);
  await expect(page.getByRole("alert").filter({ hasText: "Skipped 老师" })).toBeVisible();
  await onStep(page, "学", "watch");
  await expect.poll(() => heard(page)).toEqual(["学生 starts", "学生 ends"]);

  // 老师's recording arrives now, with 学生 on screen: it is dropped, not played over it.
  const late = page.waitForResponse(`**${pack}`);
  await page.evaluate(() => (window as unknown as { __releasePack(): void }).__releasePack());
  await (await late).finished();
  // Once 学生 has been said again, the late one has had its chance.
  await speaker(page).click();
  await expect.poll(() => heard(page)).toEqual(["学生 starts", "学生 ends", "学生 starts", "学生 ends"]);
  consoleErrors.length = 0; // the browser logs the deliberate 404
});

test("a new word that appears while the app is in the background isn't said, nor on coming back (AC41)", async ({
  page,
  db,
}) => {
  await listen(page);
  await db.seed();
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Start writing" })).toBeVisible();
  await become(page, "hidden");
  await page.getByRole("button", { name: "Start writing" }).click();
  await onStep(page, "老", "trace"); // long after a wrong play would have started
  await become(page, "visible");
  expect(await heard(page)).toEqual([]);
  await tapSpeaker(page, 1);
});

test("with Say words automatically off nothing plays by itself in the intro or on the result screen, the speaker buttons still work, and the choice survives a reload (AC42)", async ({
  page,
  db,
}) => {
  test.setTimeout(90_000);
  await listen(page);
  await db.seed();
  await page.goto("/");
  await openSettings(page);
  await expect(audioSetting(page).getByRole("radio", { name: /^On/ })).toBeChecked();
  await expect(audioSetting(page)).toContainText("Say words automatically");
  await expect(audioSetting(page)).not.toContainText("without a recording"); // iPhone and iPad only
  await audioSetting(page).getByRole("radio", { name: /^Off/ }).check();
  await expect(page.getByRole("status")).toHaveText("Say words automatically: Off.");

  await page.reload();
  await openSettings(page);
  await expect(audioSetting(page).getByRole("radio", { name: /^Off/ })).toBeChecked();
  await expect(audioSetting(page).getByRole("radio", { name: /^On/ })).not.toBeChecked();

  await goHome(page);
  await page.getByRole("button", { name: "Start writing" }).click();
  // The intro: silent through the whole Watch step, which is longer than a recording may take to load.
  await onStep(page, "老", "trace");
  expect(await heard(page)).toEqual([]);
  await tapSpeaker(page, 1);

  for (const char of ["老", "师"]) {
    for (const step of ["trace", "write"] as const) {
      await onStep(page, char, step);
      await writeCharacter(page, grid(page), char);
    }
  }
  // The result screen: silent too, though the recording is loaded and would start at once.
  await expect(result(page).getByText("Tap anywhere to continue")).toBeVisible();
  expect(await heard(page)).toEqual(times(1));
  await tapSpeaker(page, 2);

  // The next new word appears in silence as well.
  await result(page).getByRole("button", { name: /^Good/ }).click();
  await onStep(page, "学", "trace");
  expect(await heard(page)).toEqual(times(2));

  // Back on: the next session's new word is said again.
  await page.getByRole("button", { name: "Leave session" }).click();
  await openSettings(page);
  await audioSetting(page).getByRole("radio", { name: /^On/ }).check();
  await expect(page.getByRole("status")).toHaveText("Say words automatically: On.");
  await goHome(page);
  await page.getByRole("button", { name: "Start writing" }).click();
  await expect.poll(async () => (await heard(page)).slice(4)).toEqual(["学生 starts", "学生 ends"]);
});

test("an audio setting that can't be saved goes back to On with a message; choosing again saves it", async ({
  page,
  db,
}) => {
  await page.goto("/");
  await openSettings(page);
  await expect(audioSetting(page).getByRole("radio", { name: /^On/ })).toBeChecked();
  await db.closeDb();
  await audioSetting(page).getByRole("radio", { name: /^Off/ }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Couldn't save the audio setting" })).toBeVisible();
  await expect(audioSetting(page).getByRole("radio", { name: /^On/ })).toBeChecked();
  await expect(page.getByRole("status")).toHaveText("");

  await db.openDb();
  await audioSetting(page).getByRole("radio", { name: /^Off/ }).check();
  await expect(page.getByRole("status")).toHaveText("Say words automatically: Off.");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await page.reload();
  await openSettings(page);
  await expect(audioSetting(page).getByRole("radio", { name: /^Off/ })).toBeChecked();
});

test("the speaker button doesn't shrink the writing grid or push it off a 375×667 screen (AC45)", async ({
  page,
  db,
}) => {
  const viewport = { width: 375, height: 667 };
  await page.setViewportSize(viewport);
  await db.seed();
  await startNewWords(page);
  await onStep(page, "老", "watch");
  await expect(grid(page)).toHaveAttribute("data-ready", "true");
  await page.evaluate(() => document.fonts.ready); // the text is a line taller until the app's font loads

  const button = (await speaker(page).boundingBox())!;
  expect(button.width).toBeGreaterThanOrEqual(44);
  expect(button.height).toBeGreaterThanOrEqual(44);
  expect(button.x).toBeGreaterThanOrEqual(0);
  expect(button.x + button.width).toBeLessThanOrEqual(viewport.width);
  // Beside the pinyin, on its line; the pinyin stays in the middle of the screen.
  const pinyin = (await prompt(page).getByText("lǎoshī", { exact: true }).boundingBox())!;
  expect(button.x).toBeGreaterThanOrEqual(pinyin.x + pinyin.width);
  expect(Math.abs(button.y + button.height / 2 - (pinyin.y + pinyin.height / 2))).toBeLessThanOrEqual(2);
  expect(Math.abs(pinyin.x + pinyin.width / 2 - viewport.width / 2)).toBeLessThanOrEqual(1);

  // The grid is as large as a review's on this screen (667 − 380 px of prompt and buttons), and all on it.
  const withButton = { prompt: (await prompt(page).boundingBox())!, grid: (await grid(page).boundingBox())! };
  expect(withButton.grid.width).toBe(287);
  expect(withButton.grid.height).toBe(287);
  expect(withButton.grid.y + withButton.grid.height).toBeLessThanOrEqual(viewport.height);
  await expect(page.getByRole("button", { name: "Leave session" })).toBeInViewport({ ratio: 1 });

  // Without the button nothing is a pixel higher or smaller: it costs the prompt and the grid nothing.
  await speaker(page).evaluate((el) => (el.style.display = "none"));
  await expect(speaker(page)).toBeHidden();
  expect((await prompt(page).boundingBox())!).toEqual(withButton.prompt);
  expect((await grid(page).boundingBox())!).toEqual(withButton.grid);
});

test("a seven-character word's pinyin stays on one line beside the speaker button on a 375 px screen, and wraps with the button still beside it at 320 px (AC45)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto("/");
  await page.getByRole("button", { name: "New deck" }).click();
  await page.getByLabel("Name").fill("Long words");
  await page.getByLabel("Words, one per line").fill("中华人民共和国");
  await page.getByRole("button", { name: "Look up" }).click();
  await expect(page.getByRole("region", { name: "Words to add" })).toBeVisible();
  await page.getByRole("button", { name: "Save deck" }).click();
  await page.getByRole("button", { name: "Start writing", exact: true }).click();
  await onStep(page, "中", "watch");
  await page.evaluate(() => document.fonts.ready);

  const pinyin = prompt(page).getByText("Zhōng huá Rén mín Gòng hé guó", { exact: true });
  const oneLine = () =>
    pinyin.evaluate(
      (el) => el.getBoundingClientRect().height < 1.5 * parseFloat(getComputedStyle(el).lineHeight),
    );
  expect(await oneLine()).toBe(true);
  // The button is on screen, right of the pinyin, and the prompt is no taller for it.
  const button = (await speaker(page).boundingBox())!;
  const text = (await pinyin.boundingBox())!;
  expect(button.width).toBeGreaterThanOrEqual(44);
  expect(button.x).toBeGreaterThanOrEqual(text.x + text.width);
  expect(button.x + button.width).toBeLessThanOrEqual(375);
  const height = (await prompt(page).boundingBox())!.height;
  await speaker(page).evaluate((el) => (el.style.display = "none"));
  expect((await prompt(page).boundingBox())!.height).toBe(height);
  // By its attribute: a hidden button has no role to find it by.
  await page
    .locator('button[aria-label="Play the word"]')
    .evaluate((el: HTMLElement) => (el.style.display = ""));
  await expect(speaker(page)).toBeVisible();

  // On a 320 px screen it can't: the pinyin wraps, and the button stays whole, on screen and beside it.
  await page.setViewportSize({ width: 320, height: 667 });
  await expect.poll(oneLine).toBe(false);
  const narrow = (await speaker(page).boundingBox())!;
  const wrapped = (await pinyin.boundingBox())!;
  expect(narrow.width).toBeGreaterThanOrEqual(44);
  expect(narrow.x).toBeGreaterThanOrEqual(wrapped.x + wrapped.width);
  expect(narrow.x + narrow.width).toBeLessThanOrEqual(320);
  expect(narrow.y).toBeGreaterThanOrEqual(wrapped.y - narrow.height);
  expect(narrow.y).toBeLessThanOrEqual(wrapped.y + wrapped.height);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
});
