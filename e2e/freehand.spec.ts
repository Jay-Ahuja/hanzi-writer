import { test, expect, goHome } from "./fixtures.ts";
import type { Page } from "@playwright/test";
import { drawStroke, medians, passIntro, writeCharacter } from "./strokes.ts";

// Freehand writing (spec decisions #78–#81, AC28–AC32): the whole character on a blank grid, then
// Check. The default writing mode.

const grid = (page: Page) => page.getByTestId("writing-grid");
const slots = (page: Page) => page.getByRole("list", { name: "Word" }).getByRole("listitem");
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const ink = (page: Page) => grid(page).locator(".ink path");
const refusal = (page: Page) => page.getByRole("alert").filter({ hasText: "Fix it or Reveal it" });

const practise = (page: Page) => page.getByRole("button", { name: /^Practise/ }).click();

async function startStudy(page: Page) {
  await page.goto("/");
  await button(page, "Start writing").click();
  await expect(grid(page)).toHaveAttribute("data-mode", "freehand");
}

/** Draw strokes without checking them. */
async function draw(page: Page, strokes: [number, number][][]) {
  for (const s of strokes) {
    const before = Number(await grid(page).getAttribute("data-strokes-done"));
    await drawStroke(page, grid(page), s);
    await expect(grid(page)).toHaveAttribute("data-strokes-done", String(before + 1));
  }
}

test("a character written freehand, in any stroke order, is only judged on Check, then fills its slot; a clean word saves Good (AC28)", async ({
  page,
  db,
}) => {
  await db.seed({ reviews: true });
  await startStudy(page);
  await expect(button(page, "Check")).toHaveAttribute("aria-disabled", "true"); // nothing to check yet
  await draw(page, medians("老").toReversed());
  // Complete and correct, but nothing happens until Check.
  await expect(ink(page)).toHaveCount(medians("老").length);
  await expect(slots(page)).toHaveText(["", ""]);
  await expect(grid(page)).toHaveAttribute("data-char", "老");
  await button(page, "Check").click();
  await expect(slots(page)).toHaveText(["老", ""]);
  await expect(ink(page)).toHaveCount(0);
  await writeCharacter(page, grid(page), "师");

  await page.getByRole("button", { name: /^Good/ }).click();
  await expect(page.getByRole("status")).toHaveText("老师: Good");
  expect(await db.sessionLogs()).toEqual([
    expect.objectContaining({ finalGrade: "good", mistakes: [0, 0], hinted: false }),
  ]);
});

test("another character is refused: the ink stays, it counts one mistake, and only changed ink can be checked again (AC29)", async ({
  page,
  db,
}) => {
  await db.seed({ reviews: true });
  await startStudy(page);
  await draw(page, medians("学"));
  await button(page, "Check").click();
  await expect(refusal(page)).toBeVisible();
  await expect(refusal(page)).not.toContainText("老");
  await expect(ink(page)).toHaveCount(medians("学").length);
  await expect(slots(page)).toHaveText(["", ""]);
  await expect(grid(page)).toHaveAttribute("data-mistakes", "1");

  // The same ink again: Check is off, and counts nothing.
  await expect(button(page, "Check")).toHaveAttribute("aria-disabled", "true");
  await button(page, "Check").click({ force: true });
  await expect(grid(page)).toHaveAttribute("data-mistakes", "1");

  await button(page, "Clear").click();
  await expect(ink(page)).toHaveCount(0);
  await expect(refusal(page)).toHaveCount(0);
  await writeCharacter(page, grid(page), "老");
  await expect(slots(page)).toHaveText(["老", ""]);
  await writeCharacter(page, grid(page), "师");
  await expect(page.getByRole("button", { name: /^Hard/ })).toBeFocused(); // proposed
  await page.getByRole("button", { name: /^Hard/ }).click();
  await expect(page.getByRole("status")).toHaveText("老师: Hard");
  expect(await db.sessionLogs()).toEqual([
    expect.objectContaining({ proposedGrade: "hard", mistakes: [1, 0], hinted: false }),
  ]);
});

test("one stroke missing or one too many is refused, too many saying how many it has, and correcting that stroke is enough", async ({
  page,
  db,
}) => {
  await db.seed({ reviews: true });
  await startStudy(page);
  const strokes = medians("老");
  await draw(page, strokes.slice(0, -1));
  await button(page, "Check").click();
  // Fewer may be two strokes joined, so the count says nothing.
  await expect(refusal(page)).toHaveText("That doesn't look like the character. Fix it or Reveal it.");
  await expect(grid(page)).toHaveAttribute("data-mistakes", "1");

  await draw(page, [strokes[strokes.length - 1], [[700, 780], [900, 780]]]); // prettier-ignore
  await button(page, "Check").click();
  await expect(refusal(page)).toHaveText("You wrote 7 strokes; this character has 6. Fix it or Reveal it.");
  await expect(button(page, "I wrote it right")).toBeVisible();
  await expect(grid(page)).toHaveAttribute("data-mistakes", "2");
  await expect(slots(page)).toHaveText(["", ""]);

  await button(page, "Erase last").click();
  await expect(refusal(page)).toHaveCount(0);
  await button(page, "Check").click();
  await expect(slots(page)).toHaveText(["老", ""]);
});

test("'I wrote it right' takes refused ink as the character and takes its mistake back; it goes once the ink changes (AC30)", async ({
  page,
  db,
}) => {
  await db.seed({ reviews: true });
  await startStudy(page);
  await draw(page, medians("学"));
  await button(page, "Check").click();
  await expect(button(page, "I wrote it right")).toBeVisible();
  await draw(page, [medians("一")[0]]);
  await expect(button(page, "I wrote it right")).toHaveCount(0);
  await expect(refusal(page)).toHaveCount(0);

  await button(page, "Check").click();
  await expect(grid(page)).toHaveAttribute("data-mistakes", "2");
  await button(page, "I wrote it right").click();
  await expect(slots(page)).toHaveText(["老", ""]);
  await writeCharacter(page, grid(page), "师");
  await page.getByRole("button", { name: /^Hard/ }).click();
  // The first refusal was of other ink, so it still counts.
  await expect.poll(() => db.sessionLogs()).toEqual([expect.objectContaining({ mistakes: [1, 0] })]);
});

test("Erase last takes back one stroke at a time, and Clear all of them", async ({ page, db }) => {
  await db.seed({ reviews: true });
  await startStudy(page);
  for (const name of ["Erase last", "Clear"]) {
    await expect(button(page, name)).toHaveAttribute("aria-disabled", "true");
  }
  // 老 with a stroke that doesn't belong: erased, it is accepted.
  await draw(page, [...medians("老"), medians("一")[0]]);
  await button(page, "Erase last").click();
  await expect(ink(page)).toHaveCount(medians("老").length);
  await button(page, "Erase last").click();
  await expect(ink(page)).toHaveCount(medians("老").length - 1);
  await draw(page, [medians("老").at(-1)!]);
  await button(page, "Check").click();
  await expect(slots(page)).toHaveText(["老", ""]);
  await draw(page, medians("师").slice(0, 3));
  await button(page, "Clear").click();
  await expect(ink(page)).toHaveCount(0);
});

test("Reveal shows the character's strokes, then a blank grid to write it from memory, and proposes Again (AC31)", async ({
  page,
  db,
}) => {
  await db.seed({ reviews: true });
  await startStudy(page);
  await draw(page, medians("老").slice(0, 2));
  await button(page, "Reveal").click();
  await expect(grid(page)).toHaveAttribute("data-step", "watch");
  await expect(button(page, "Reveal")).toHaveAttribute("aria-disabled", "true");
  await expect(button(page, "Reveal")).toBeFocused();
  await expect(grid(page)).toHaveAttribute("data-mode", "freehand", { timeout: 15_000 });
  await expect(ink(page)).toHaveCount(0);
  await expect(grid(page)).toHaveAttribute("data-hinted", "true");
  await writeCharacter(page, grid(page), "老");
  await writeCharacter(page, grid(page), "师");
  await page.getByRole("button", { name: /^Again/ }).click();
  await expect
    .poll(() => db.sessionLogs())
    .toEqual([expect.objectContaining({ proposedGrade: "again", mistakes: [0, 0], hinted: true })]);
});

test("only Reveal needs the character's own strokes: without them freehand writing works, and Reveal skips the word", async ({
  page,
  db,
  consoleErrors,
}) => {
  await db.seed({ reviews: true });
  await page.route(/\/strokes\/(%E8%80%81|%E5%B8%88)\.json/, (r) => r.fulfill({ status: 503 })); // 老, 师
  await startStudy(page);
  await writeCharacter(page, grid(page), "老");
  await expect(slots(page)).toHaveText(["老", ""]);
  await button(page, "Reveal").click();
  await expect(page.getByRole("alert")).toContainText("Couldn't load the strokes for 师");
  await expect(page.getByRole("heading", { name: "student" })).toBeVisible();
  expect(await db.sessionLogs()).toEqual([]);
  consoleErrors.length = 0; // the browser logs the deliberate 503
});

test("a stroke still being drawn: Check and 'I wrote it right' wait for it, Reveal drops it, and the next grid can be written on", async ({
  page,
  db,
}) => {
  await db.seed({ reviews: true });
  await startStudy(page);
  await draw(page, medians("学"));
  await expect(grid(page)).toHaveAttribute("data-ready", "true");
  const hold = () => drawStroke(page, grid(page), medians("一")[0], { release: false });
  await hold();
  await button(page, "Check").press("Enter");
  await expect(ink(page)).toHaveCount(medians("学").length + 1);
  await expect(grid(page)).toHaveAttribute("data-mistakes", "0");
  await page.mouse.up();
  await button(page, "Check").press("Enter");
  await expect(grid(page)).toHaveAttribute("data-mistakes", "1"); // the same key, once the pen is up
  await hold();
  await button(page, "I wrote it right").press("Enter");
  await expect(grid(page)).toHaveAttribute("data-mistakes", "1");
  await expect(slots(page)).toHaveText(["", ""]);

  await button(page, "Reveal").press("Enter");
  await expect(grid(page)).toHaveAttribute("data-step", "watch");
  await expect(grid(page)).toHaveAttribute("data-mode", "freehand", { timeout: 15_000 });
  await expect(ink(page)).toHaveCount(0);
  await page.mouse.up();
  await writeCharacter(page, grid(page), "老");
  await expect(slots(page)).toHaveText(["老", ""]);
});

test("a touch the system takes away leaves no ink, and the next stroke draws", async ({ page, db }) => {
  await db.seed({ reviews: true });
  await startStudy(page);
  const box = (await grid(page).boundingBox())!;
  const at = (x: number) => [{ x: box.x + box.width * x, y: box.y + box.height / 2 }];
  const cdp = await page.context().newCDPSession(page);
  const touch = (
    type: "touchStart" | "touchMove" | "touchCancel" | "touchEnd",
    touchPoints: { x: number; y: number }[],
  ) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
  await touch("touchStart", at(0.2));
  await touch("touchMove", at(0.5));
  await expect(ink(page)).toHaveCount(1);
  await touch("touchCancel", []);
  await expect(ink(page)).toHaveCount(0);
  await touch("touchStart", at(0.2));
  await touch("touchMove", at(0.5));
  await touch("touchEnd", []);
  await expect(grid(page)).toHaveAttribute("data-strokes-done", "1");
});

// Reported on a real iPad: quick strokes one after the other counted as a double tap, and Safari
// selected text on the page instead of drawing. Chromium has no such gesture, so this checks what
// turns it off in Safari: the page cancelling the touch.
test("touches on the grid are kept from the browser's own gestures, touches on the buttons are not", async ({
  page,
  db,
}) => {
  await db.seed({ reviews: true });
  await startStudy(page);
  await page.evaluate(() => {
    const seen: string[] = [];
    Object.assign(window, { seen });
    for (const type of ["touchstart", "touchmove"]) {
      window.addEventListener(type, (e) => seen.push(`${type} ${e.defaultPrevented ? "kept" : "browser"}`));
    }
  });
  const seen = () => page.evaluate(() => (window as unknown as { seen: string[] }).seen.splice(0));
  const cdp = await page.context().newCDPSession(page);
  const swipeDown = async (target: ReturnType<typeof grid>) => {
    const box = (await target.boundingBox())!;
    const at = (y: number) => [{ x: box.x + box.width / 2, y: box.y + box.height * y }];
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(0.2) });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(0.8) });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };
  for (const strokes of ["1", "2", "3"]) {
    await swipeDown(grid(page));
    await expect(grid(page)).toHaveAttribute("data-strokes-done", strokes);
    const events = await seen();
    expect(events).toContain("touchstart kept");
    expect(events.filter((e) => e.endsWith("browser"))).toEqual([]);
  }
  // A cancelled touch never becomes a click, so the buttons' touches must stay the browser's.
  await swipeDown(button(page, "Erase last"));
  expect(await seen()).toContain("touchstart browser");
  // The grid that comes after Reveal is a new element.
  await button(page, "Reveal").click();
  await expect(grid(page)).toHaveAttribute("data-step", "watch");
  await expect(grid(page)).toHaveAttribute("data-mode", "freehand", { timeout: 15_000 });
  await swipeDown(grid(page));
  await expect(grid(page)).toHaveAttribute("data-strokes-done", "1");
  expect(await seen()).toContain("touchstart kept");
});

test("a stroke that starts above the grid selects no text while writing, in Study and practice; the result's text can be selected", async ({
  page,
  db,
}) => {
  await db.seed({ reviews: true, slips: { 老师: [1, 0] } });
  const selected = () => page.evaluate(() => window.getSelection()!.toString().trim());
  /** Drag down from the start of the heading, as a stroke that misses the grid does. */
  const dragFromHeading = async () => {
    const box = (await page.getByRole("heading", { level: 1 }).boundingBox())!;
    await page.mouse.move(box.x + 1, box.y + 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width - 2, box.y + box.height + 30, { steps: 5 });
    await page.mouse.up();
  };
  await page.goto("/");
  await button(page, "Weak characters").click();
  await practise(page);
  await expect(grid(page)).toHaveAttribute("data-mode", "freehand");
  await dragFromHeading();
  expect(await selected()).toBe("");
  await button(page, "Leave practice").click();

  await startStudy(page);
  await dragFromHeading();
  expect(await selected()).toBe("");
  await writeCharacter(page, grid(page), "老");
  await writeCharacter(page, grid(page), "师");
  const result = page.getByRole("region", { name: "Result" });
  await expect(result).toBeVisible();
  await result.getByText("老师", { exact: true }).first().selectText();
  expect(await selected()).toBe("老师");
});

test("with the keyboard, Check keeps the focus from one character to the next; a second tap on it doesn't grade the word", async ({
  page,
  db,
}) => {
  await db.seed({ reviews: true });
  await startStudy(page);
  await draw(page, medians("老"));
  await button(page, "Check").press("Enter");
  await expect(slots(page)).toHaveText(["老", ""]);
  await expect(button(page, "Check")).toBeFocused();
  await draw(page, medians("师"));
  await button(page, "Check").click();
  const result = page.getByRole("region", { name: "Result" });
  await expect(result).toBeVisible();
  await page.mouse.click(5, 5); // too soon to be meant for this screen
  await expect(page.getByText("Tap anywhere to continue")).toBeVisible();
  await expect(result).toBeVisible();
  expect(await db.sessionLogs()).toEqual([]);
  await page.mouse.click(5, 5);
  await expect(page.getByRole("status")).toHaveText("老师: Good");
});

test("a new word is still watched and traced first, then written freehand", async ({ page, db }) => {
  await db.seed();
  await page.goto("/");
  await button(page, "Start writing").click();
  await passIntro(page, grid(page), "老");
  await expect(grid(page)).toHaveAttribute("data-mode", "freehand");
  await writeCharacter(page, grid(page), "老");
  await expect(slots(page)).toHaveText(["老", ""]);
});

test("if what checks the writing can't be loaded, the ink stays and Try again loads it", async ({
  page,
  db,
  consoleErrors,
}) => {
  await db.seed({ reviews: true });
  let fail = true;
  await page.route("**/strokes/shapes.json", (r) => (fail ? r.fulfill({ status: 503 }) : r.continue()));
  await startStudy(page);
  await draw(page, medians("老"));
  await expect(page.getByRole("alert").filter({ hasText: "Couldn't load" })).toBeVisible();
  await expect(button(page, "Check")).toHaveAttribute("aria-disabled", "true");
  fail = false;
  await button(page, "Try again").click();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(button(page, "Check")).toBeFocused();
  await expect(ink(page)).toHaveCount(medians("老").length);
  await button(page, "Check").click();
  await expect(slots(page)).toHaveText(["老", ""]);
  // The deliberate 503, which Chromium logs.
  expect(consoleErrors.filter((e) => !e.includes("503"))).toEqual([]);
  consoleErrors.length = 0;
});

test("a palm on the grid doesn't draw: the pen takes over from it, and touches after the pen are ignored", async ({
  page,
  db,
}) => {
  await db.seed({ reviews: true });
  await startStudy(page);
  const box = (await grid(page).boundingBox())!;
  const at = (x: number, y: number) => ({ x: box.x + box.width * x, y: box.y + box.height * y });
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", points: { x: number; y: number }[]) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points });
  const pen = (type: "mousePressed" | "mouseMoved" | "mouseReleased", p: { x: number; y: number }) =>
    cdp.send("Input.dispatchMouseEvent", {
      type,
      ...p,
      button: "left",
      buttons: type === "mouseReleased" ? 0 : 1,
      clickCount: 1,
      pointerType: "pen",
    });
  // A finger alone draws.
  await touch("touchStart", [at(0.2, 0.2)]);
  await touch("touchMove", [at(0.5, 0.2)]);
  await touch("touchEnd", []);
  await expect(ink(page)).toHaveCount(1);
  await button(page, "Clear").click();
  // The palm lands first, then the pen writes.
  await touch("touchStart", [at(0.9, 0.9)]);
  await pen("mousePressed", at(0.2, 0.5));
  await pen("mouseMoved", at(0.7, 0.5));
  await touch("touchMove", [at(0.8, 0.9)]);
  await pen("mouseReleased", at(0.7, 0.5));
  await touch("touchEnd", []);
  await expect(ink(page)).toHaveCount(1);
  await touch("touchStart", [at(0.9, 0.9)]);
  await touch("touchMove", [at(0.8, 0.8)]);
  await touch("touchEnd", []);
  await expect(ink(page)).toHaveCount(1);
  // What's left is the pen's stroke: flat, across the middle.
  const drawn = (await ink(page).boundingBox())!;
  expect(drawn.y + drawn.height / 2).toBeCloseTo(at(0, 0.5).y, 0);
});

test("strictness decides how close freehand writing must be", async ({ page, db }) => {
  // 老, narrow and leaning hard: readable, but far from the model. Its error (`Recognizer.measure`) is
  // 1.05, between what Strict (0.95) and Lenient (1.12) accept.
  const LEAN = 1.9;
  const leaning = medians("老").map((s) =>
    s.map(([x, y]) => [x * 0.6 + (450 - y) * LEAN * 0.4 + 200, y] as [number, number]),
  );
  for (const [level, accepted] of [
    ["Strict", false],
    ["Lenient", true],
  ] as const) {
    // prettier-ignore
    await db.seed({ reviews: true });
    await page.goto("/");
    await button(page, "Settings").click();
    await page.getByRole("radio", { name: new RegExp(`^${level}`) }).check();
    await expect(page.getByRole("status")).toHaveText(`Strictness: ${level}.`);
    await startStudy(page);
    await draw(page, leaning);
    await button(page, "Check").click();
    if (accepted) await expect(slots(page)).toHaveText(["老", ""]);
    else await expect(refusal(page)).toBeVisible();
  }
});

test("the writing mode setting switches Study and practice between freehand and stroke by stroke (AC32)", async ({
  page,
  db,
}) => {
  await db.seed({ reviews: true, slips: { 老师: [1, 0] } });
  await page.goto("/");
  await button(page, "Settings").click();
  await expect(page.getByRole("radio", { name: /^Freehand/ })).toBeChecked();
  await page.getByRole("radio", { name: /^Stroke by stroke/ }).check();
  await expect(page.getByRole("status")).toHaveText("Writing: Stroke by stroke.");
  await page.reload();
  await button(page, "Settings").click();
  await expect(page.getByRole("radio", { name: /^Stroke by stroke/ })).toBeChecked();
  await goHome(page);

  await button(page, "Start writing").click();
  await expect(grid(page)).toHaveAttribute("data-ready", "true");
  await expect(button(page, "Hint")).toBeVisible();
  await expect(button(page, "Check")).toHaveCount(0);
  await button(page, "Leave session").click();
  await button(page, "Weak characters").click();
  await practise(page);
  await expect(button(page, "Hint")).toBeVisible();
  await button(page, "Leave practice").click();

  await button(page, "Settings").click();
  await page.getByRole("radio", { name: /^Freehand/ }).check();
  await expect(page.getByRole("status")).toHaveText("Writing: Freehand.");
  await goHome(page);
  await button(page, "Weak characters").click();
  await practise(page);
  await expect(button(page, "Check")).toBeVisible();
  await expect(button(page, "Hint")).toHaveCount(0);
});

test("practice is freehand too: a refused character counts there and nothing is saved", async ({
  page,
  db,
}) => {
  await db.seed({ reviews: true, slips: { 老师: [1, 0] } });
  await page.goto("/");
  const before = await db.dump();
  await button(page, "Weak characters").click();
  await practise(page);
  await draw(page, medians("学"));
  await button(page, "Check").click();
  await expect(refusal(page)).toBeVisible();
  await button(page, "Clear").click();
  await writeCharacter(page, grid(page), "老");
  await expect(page.getByText("1 character practised, 0 without mistakes or hints.")).toBeVisible();
  expect(await db.dump()).toEqual(before);
});

for (const [width, height] of [
  [375, 667],
  [390, 844],
  [820, 1180],
  [1280, 720],
]) {
  // prettier-ignore
  test(`the grid, its buttons and a refusal fit a ${width}×${height} screen`, async ({ page, db }) => {
    await page.setViewportSize({ width, height });
    await db.seed({ reviews: true });
    await startStudy(page);
    await expect(grid(page)).toHaveAttribute("data-ready", "true");
    for (const name of ["Erase last", "Clear", "Reveal", "Check", "Leave session"]) {
      await expect(button(page, name)).toBeInViewport({ ratio: 1 });
    }
    await draw(page, medians("学"));
    await page.screenshot({ path: `test-results/screenshots/freehand-${width}.png` });
    await button(page, "Check").click();
    await expect(grid(page)).toBeInViewport({ ratio: 1 });
    await expect(button(page, "I wrote it right")).toBeInViewport({ ratio: 1 });
    await expect(refusal(page)).toBeInViewport({ ratio: 1 });
    expect((await button(page, "Erase last").boundingBox())!.height).toBeLessThan(50); // one line
    await page.screenshot({ path: `test-results/screenshots/freehand-refused-${width}.png` });
  });
}
