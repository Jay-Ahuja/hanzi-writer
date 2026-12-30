import type { Page } from "@playwright/test";
import { test, expect, openDeck, type Db } from "./fixtures.ts";
import { become, heard, listen, MAC_VOICES, packUrl } from "./sound.ts";
import { writeCharacter } from "./strokes.ts";

// Spec 02: a word's recording on the result screen (milestone 1, AC33–AC36), and the device voice
// when there is none (milestone 2, AC38, AC39). The device voice is fake (sound.ts `fakeSpeech`).

const grid = (page: Page) => page.getByTestId("writing-grid");
const result = (page: Page) => page.getByRole("region", { name: "Result" });
const speaker = (page: Page) => page.getByRole("button", { name: "Play the word" });
const good = (page: Page) => result(page).getByRole("button", { name: /^Good/ });

/** Start a session on the sample deck, every word learned before (no intro). */
async function startReviews(page: Page, db: Db) {
  await db.seed({ reviews: true });
  await page.goto("/");
  await page.getByRole("button", { name: "Start writing" }).click();
}

async function write(page: Page, word: string) {
  for (const char of word) await writeCharacter(page, grid(page), char);
  await expect(result(page)).toBeVisible();
}

test("a written word is said once on its result screen without a tap (AC33)", async ({ page, db }) => {
  await listen(page);
  await startReviews(page, db);
  await write(page, "老师");
  await expect.poll(() => heard(page)).toEqual(["老师 starts", "老师 ends"]);
  await expect(speaker(page)).toHaveAttribute("data-playing", "false");
  // Not again while the learner looks at the result.
  await expect(result(page).getByText("Tap anywhere to continue")).toBeVisible();
  expect(await heard(page)).toEqual(["老师 starts", "老师 ends"]);
});

test("the speaker button says the word again, from the start if it is playing, and never grades or continues (AC34)", async ({
  page,
  db,
}) => {
  await listen(page, { slow: true });
  await startReviews(page, db);
  await write(page, "老师");
  await expect.poll(() => heard(page)).toEqual(["老师 starts"]);
  await expect(speaker(page)).toHaveAttribute("data-playing", "true");
  // From here a tap anywhere but on a button continues.
  await expect(result(page).getByText("Tap anywhere to continue")).toBeVisible();
  await speaker(page).click();
  await expect.poll(() => heard(page)).toEqual(["老师 starts", "老师 stops", "老师 starts"]);
  await speaker(page).press("Enter");
  await expect.poll(async () => (await heard(page)).length).toBe(5);
  await expect(speaker(page)).toHaveAttribute("data-playing", "true");

  // Editing the English neither stops nor repeats it.
  await result(page).getByRole("button", { name: "Edit English and note" }).click();
  await page.getByRole("form", { name: "Edit 老师" }).getByLabel("English").fill("schoolteacher");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Saved the English");
  expect((await heard(page)).length).toBe(5);

  await expect(result(page)).toBeVisible();
  expect(await db.sessionLogs()).toEqual([]);
});

test("the speaker button is big enough to tap, and a tap on its icon after the word ended doesn't continue (AC34)", async ({
  page,
  db,
}) => {
  await listen(page);
  await startReviews(page, db);
  await write(page, "老师");
  await expect.poll(() => heard(page)).toEqual(["老师 starts", "老师 ends"]);
  await expect(result(page).getByText("Tap anywhere to continue")).toBeVisible();
  const box = (await speaker(page).boundingBox())!;
  expect(box.width).toBeGreaterThanOrEqual(44);
  expect(box.height).toBeGreaterThanOrEqual(44);
  // The icon under the pointer changes as the tap is handled.
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect.poll(async () => (await heard(page)).at(2)).toBe("老师 starts");
  await expect(result(page)).toBeVisible();
  expect(await db.sessionLogs()).toEqual([]);
});

for (const { mode, value, shows, hides } of [
  { mode: "English and pinyin", value: "english+pinyin", shows: ["teacher", "lǎoshī"], hides: [] },
  { mode: "English only", value: "english", shows: ["teacher"], hides: ["lǎoshī"] },
  { mode: "Pinyin only", value: "pinyin", shows: ["lǎoshī"], hides: ["teacher"] },
]) {
  test(`a review prompted with ${mode} gives nothing away before the result screen (AC35)`, async ({
    page,
    db,
  }) => {
    await listen(page);
    await db.seed({ reviews: true });
    await page.goto("/");
    await openDeck(page, "HSK 1 sample");
    await page.getByLabel("Prompt for HSK 1 sample").selectOption({ label: mode });
    await expect(page.getByLabel("Prompt for HSK 1 sample")).toHaveValue(value); // saved
    const loaded = page.waitForResponse(packUrl("老师", "lǎoshī")); // in the background, while writing
    await page.getByRole("button", { name: "Start writing" }).click();
    const prompt = page.getByRole("region", { name: "Prompt" });
    for (const text of shows) await expect(prompt.getByText(text)).toBeVisible();
    for (const text of hides) await expect(prompt.getByText(text)).toHaveCount(0);
    await loaded;
    await writeCharacter(page, grid(page), "老");
    await expect(grid(page)).toHaveAttribute("data-char", "师");
    await expect(speaker(page)).toHaveCount(0);
    expect(await heard(page)).toEqual([]);

    await writeCharacter(page, grid(page), "师");
    await expect(speaker(page)).toBeVisible();
    await expect.poll(async () => (await heard(page)).at(0)).toBe("老师 starts");
  });
}

test("grading stops the word at once, and so does tapping to continue (AC36)", async ({ page, db }) => {
  await listen(page, { slow: true });
  await startReviews(page, db);
  await write(page, "老师");
  await expect.poll(() => heard(page)).toEqual(["老师 starts"]);
  // At once: before the grade is saved and the next word loads.
  await db.holdTable("reviewLogs");
  await good(page).click();
  await expect.poll(() => heard(page)).toEqual(["老师 starts", "老师 stops"]);
  await expect(result(page)).toBeVisible();
  await db.releaseTable();
  await expect(page.getByRole("heading", { name: "student" })).toBeVisible();
  expect(await heard(page)).toEqual(["老师 starts", "老师 stops"]);

  await write(page, "学生");
  await expect.poll(async () => (await heard(page)).at(2)).toBe("学生 starts");
  await expect(result(page).getByText("Tap anywhere to continue")).toBeVisible();
  await page.mouse.click(5, 5);
  await expect(page.getByRole("heading", { name: "hello" })).toBeVisible();
  expect((await heard(page)).slice(2)).toEqual(["学生 starts", "学生 stops"]);
});

test("leaving the session stops the word (AC36)", async ({ page, db }) => {
  await listen(page, { slow: true });
  await startReviews(page, db);
  await write(page, "老师");
  await expect.poll(() => heard(page)).toEqual(["老师 starts"]);
  await page.getByRole("button", { name: "Leave session" }).click();
  await expect(page.getByRole("list", { name: "Today" })).toBeVisible();
  expect(await heard(page)).toEqual(["老师 starts", "老师 stops"]);
});

test("the app going to the background stops the word, and coming back doesn't resume it (AC36)", async ({
  page,
  db,
}) => {
  await listen(page, { slow: true });
  await startReviews(page, db);
  await write(page, "老师");
  await expect.poll(() => heard(page)).toEqual(["老师 starts"]);
  await become(page, "hidden");
  await expect.poll(() => heard(page)).toEqual(["老师 starts", "老师 stops"]);
  await become(page, "visible");
  await expect(speaker(page)).toHaveAttribute("data-playing", "false");
  expect(await heard(page)).toEqual(["老师 starts", "老师 stops"]);
});

test("a word finished as the app goes to the background isn't said there, nor on coming back (AC36)", async ({
  page,
  db,
}) => {
  await listen(page, { slow: true });
  const pack = page.waitForResponse(packUrl("老师", "lǎoshī"));
  await startReviews(page, db);
  await (await pack).finished();
  await become(page, "hidden");
  await write(page, "老师");
  await expect(speaker(page)).toBeVisible();
  await become(page, "visible");
  await page.waitForTimeout(500); // the recording is loaded: a wrong play would have started by now
  expect(await heard(page)).toEqual([]);
  await speaker(page).click();
  await expect.poll(() => heard(page)).toEqual(["老师 starts"]);
});

test("a recording that loads after the learner moved on is never played (AC36)", async ({ page, db }) => {
  await listen(page, { slow: true });
  let release!: () => void;
  const released = new Promise<void>((done) => (release = done));
  await page.route(packUrl("老师", "lǎoshī"), async (route) => {
    await released;
    await route.continue();
  });
  await startReviews(page, db);
  await write(page, "老师");
  await good(page).click();
  await write(page, "学生");
  await expect.poll(() => heard(page)).toEqual(["学生 starts"]);

  const late = page.waitForResponse(packUrl("老师", "lǎoshī"));
  release();
  await (await late).finished();
  // Once 学生 has been said again, the late one has had its chance.
  await speaker(page).click();
  await expect.poll(() => heard(page)).toEqual(["学生 starts", "学生 stops", "学生 starts"]);
});

/** Hold back the list of recordings until the function returned is called; it resolves once it has loaded. */
async function holdIndex(page: Page) {
  let release!: () => void;
  const released = new Promise<void>((done) => (release = done));
  await page.route("**/data/audio/index.json", async (route) => {
    await released;
    await route.continue();
  });
  return async () => {
    const loaded = page.waitForResponse("**/data/audio/index.json");
    release();
    await (await loaded).finished();
  };
}

test("a list of recordings that loads late is used for the word on screen, not the one before (AC36)", async ({
  page,
  db,
}) => {
  await listen(page);
  const release = await holdIndex(page);
  await startReviews(page, db);
  await write(page, "老师");
  await good(page).click();
  await expect(page.getByRole("heading", { name: "student" })).toBeVisible();
  await release();
  await write(page, "学生");
  await expect(speaker(page)).toBeVisible();
  await expect.poll(() => heard(page)).toEqual(["学生 starts", "学生 ends"]);
});

test("a list of recordings that loads after leaving the session fetches nothing more", async ({
  page,
  db,
}) => {
  const packs: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith(".bin")) packs.push(request.url());
  });
  const release = await holdIndex(page);
  await startReviews(page, db);
  await expect(grid(page)).toHaveAttribute("data-ready", "true");
  await page.getByRole("button", { name: "Leave session" }).click();
  await expect(page.getByRole("list", { name: "Today" })).toBeVisible();
  await release();
  await page.waitForLoadState("networkidle");
  expect(packs).toEqual([]);
  // The list did load: a new session fetches its word's recording.
  await page.getByRole("button", { name: "Start writing" }).click();
  await expect.poll(() => packs.length).toBe(1);
});

test("Undo back to a result screen doesn't say the word, but its speaker button does", async ({
  page,
  db,
}) => {
  await listen(page, { slow: true });
  await startReviews(page, db);
  await write(page, "老师");
  await expect.poll(() => heard(page)).toEqual(["老师 starts"]);
  await good(page).click();
  await expect(page.getByRole("heading", { name: "student" })).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("status")).toHaveText("Undone: 老师");
  await expect(speaker(page)).toHaveAttribute("data-playing", "false");
  await expect(result(page).getByText("Tap anywhere to continue")).toBeVisible();
  expect(await heard(page)).toEqual(["老师 starts", "老师 stops"]);
  await speaker(page).click();
  await expect.poll(async () => (await heard(page)).slice(2)).toEqual(["老师 starts"]);
});

const VOICE = "said by Tingting zh-CN"; // the first mainland voice in MAC_VOICES, after a Taiwan and a Cantonese one

/**
 * Write the sample deck's first two words, graded Good: 你好, which has no recording, comes next. A test
 * that writes three words takes 20–30 s, near the 30 s default (one timed out with the offline tests
 * running beside it), so it gets 60.
 */
async function toHello(page: Page) {
  test.setTimeout(60_000);
  for (const word of ["老师", "学生"]) {
    await write(page, word);
    await good(page).click();
  }
}

test("a word without a recording is said in a Mandarin device voice, never a Cantonese one, and its speaker button says it again (AC38)", async ({
  page,
  db,
}) => {
  await listen(page, { slow: true }); // the voice talks for 30 s, so a tap lands while it plays
  await startReviews(page, db);
  // The tap that started the session unlocked speech, once (spec 02, Flow 1).
  expect(await page.evaluate(() => window.__speechUnlocks)).toBe(1);
  await toHello(page);
  await write(page, "你好");
  await expect.poll(async () => (await heard(page)).at(-1)).toBe(`你好 ${VOICE} starts`);
  await expect(speaker(page)).toHaveAttribute("data-playing", "true");
  await expect(result(page).getByText("Tap anywhere to continue")).toBeVisible();
  await speaker(page).click();
  await expect
    .poll(async () => (await heard(page)).slice(-3))
    .toEqual([`你好 ${VOICE} starts`, `你好 ${VOICE} stops`, `你好 ${VOICE} starts`]);
  await expect(speaker(page)).toHaveAttribute("data-playing", "true");
  await good(page).click();
  await expect(page.getByRole("status")).toHaveText("你好: Good");
  expect((await heard(page)).join()).not.toContain("unknown");
});

test.describe("on an iPhone, where the device voice stops the music of other apps (AC50)", () => {
  test.use({
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1",
  });

  test("words play mixed with the music, and the device voice is used only for a tap on a word without a recording", async ({
    page,
    db,
  }) => {
    await listen(page, { slow: true });
    // Safari's Audio Session API, which Chromium lacks: note how the page's sound was declared when
    // its sound was first switched on.
    await page.addInitScript(() => {
      const session = { type: "auto" };
      Object.defineProperty(navigator, "audioSession", { value: session });
      const Real = window.AudioContext;
      window.AudioContext = class extends Real {
        constructor() {
          super();
          document.documentElement.dataset.soundAs = session.type;
        }
      };
    });
    const unlocks = () => page.evaluate(() => window.__speechUnlocks ?? 0);
    await startReviews(page, db);
    await expect(page.locator("html")).toHaveAttribute("data-sound-as", "ambient");
    await toHello(page);
    await expect.poll(() => heard(page)).toContain("学生 starts"); // recordings still play by themselves
    await write(page, "你好");
    await expect(result(page).getByText("Tap anywhere to continue")).toBeVisible();
    // Silence leaves nothing to wait for: longer than a recording's 1.5 s.
    await page.waitForTimeout(2500);
    expect((await heard(page)).join()).not.toContain("你好");
    expect(await unlocks()).toBe(0);
    await speaker(page).click();
    await expect.poll(async () => (await heard(page)).at(-1)).toBe(`你好 ${VOICE} starts`);
    expect(await unlocks()).toBe(1);
  });

  test("a word only the computer voice has recorded plays by itself, without the device voice", async ({
    page,
    db,
  }) => {
    await listen(page);
    await startReviews(page, db);
    await toHello(page);
    await write(page, "你好");
    await good(page).click();
    await write(page, "中国");
    await expect.poll(async () => (await heard(page)).slice(-2)).toEqual(["中国 starts", "中国 ends"]);
    expect(await page.evaluate(() => window.__speechUnlocks ?? 0)).toBe(0);
  });

  test("Settings says which words wait for a tap", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Settings" }).click();
    await expect(page.getByRole("group", { name: "Audio" })).toContainText(
      "A word without a recording waits for a tap on its speaker button, because saying it can stop your music",
    );
  });
});

for (const { device, voices } of [
  { device: "no Chinese voice", voices: [] },
  { device: "only a Cantonese voice", voices: MAC_VOICES.filter((v) => v.lang === "zh-HK") },
]) {
  test(`with no recording and ${device}, nothing plays, the speaker button says why, and the word can be graded (AC39)`, async ({
    page,
    db,
  }) => {
    await listen(page, { voices });
    await startReviews(page, db);
    await toHello(page);
    await write(page, "你好");
    await expect(result(page).getByText("Tap anywhere to continue")).toBeVisible();
    // Failing leaves no trace to wait for: give it longer than the recording's 1.5 s and the 1 s
    // the device voice waits for a list of voices.
    await page.waitForTimeout(3000);
    // Autoplay fails silently: the status line still shows the last grade.
    await expect(page.getByRole("status")).toHaveText("学生: Good");
    await speaker(page).click();
    await expect(page.getByRole("status")).toHaveText("No audio for this word on this device");
    await expect(speaker(page)).toHaveAttribute("data-playing", "false");
    expect((await heard(page)).join()).not.toContain("你好");
    await good(page).click();
    await expect(page.getByRole("status")).toHaveText("你好: Good");
  });
}

for (const { failure, answer } of [
  { failure: "won't load", answer: { status: 503 } },
  { failure: "is damaged", answer: { body: Buffer.alloc(100_000) } },
]) {
  test(`a recording that ${failure} is said in the device voice, and the recording plays once it loads (AC38)`, async ({
    page,
    db,
    consoleErrors,
  }) => {
    await listen(page);
    await page.route(packUrl("老师", "lǎoshī"), (route) => route.fulfill(answer));
    await startReviews(page, db);
    await write(page, "老师");
    await expect.poll(() => heard(page)).toEqual([`老师 ${VOICE} starts`, `老师 ${VOICE} ends`]);
    await expect(page.getByRole("status")).toHaveText("");

    await page.unroute(packUrl("老师", "lǎoshī"));
    await speaker(page).click();
    await expect.poll(async () => (await heard(page)).slice(2)).toEqual(["老师 starts", "老师 ends"]);
    // Chromium logs the deliberate 503s itself.
    expect(consoleErrors.filter((e) => !e.includes("503"))).toEqual([]);
    consoleErrors.length = 0;
  });
}

test("a recording not ready within 1.5 s gives way to the device voice, and isn't played when it arrives (AC38)", async ({
  page,
  db,
}) => {
  await listen(page);
  const pack = packUrl("老师", "lǎoshī").replace("**", "");
  // Slow inside the page (.claude/rules/testing.md): 老师's pack waits until the test lets it go.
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
  await startReviews(page, db);
  await write(page, "老师");
  const written = Date.now();
  await expect.poll(() => heard(page)).toEqual([`老师 ${VOICE} starts`, `老师 ${VOICE} ends`]);
  expect(Date.now() - written).toBeGreaterThan(1000); // it waited for the recording first

  const late = page.waitForResponse(`**${pack}`);
  await page.evaluate(() => (window as unknown as { __releasePack(): void }).__releasePack());
  await (await late).finished();
  await page.waitForTimeout(500); // long enough to decode it: a wrong play would have started by now
  expect(await heard(page)).toEqual([`老师 ${VOICE} starts`, `老师 ${VOICE} ends`]);
  // The recording did arrive, unplayed: the speaker button plays it, from the speaker's own copy.
  await speaker(page).click();
  await expect.poll(async () => (await heard(page)).slice(2)).toEqual(["老师 starts", "老师 ends"]);
});

test("saving an edit after a tap that failed shows that it was saved", async ({ page, db }) => {
  // A damaged recording, and no device voice (the fixture's).
  await page.route(packUrl("老师", "lǎoshī"), (route) => route.fulfill({ body: Buffer.alloc(100_000) }));
  await startReviews(page, db);
  await write(page, "老师");
  await speaker(page).click();
  await expect(page.getByRole("status")).toHaveText("No audio for this word on this device");
  await result(page).getByRole("button", { name: "Edit English and note" }).click();
  await page.getByRole("form", { name: "Edit 老师" }).getByLabel("English").fill("schoolteacher");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Saved the English and note of 老师");
});

test("a list of recordings that fails once and then loads gives the word its sound and its button", async ({
  page,
  db,
  consoleErrors,
}) => {
  await listen(page);
  await page.route("**/data/audio/index.json", (route) => route.fulfill({ status: 503 }), { times: 1 });
  await startReviews(page, db);
  await write(page, "老师");
  await expect.poll(async () => (await heard(page)).at(0)).toBe("老师 starts");
  await expect(speaker(page)).toBeVisible();
  expect(consoleErrors.filter((e) => !e.includes("503"))).toEqual([]);
  consoleErrors.length = 0;
});

test("a browser that can't make sound at all still lets the learner study", async ({ page, db }) => {
  await page.addInitScript(() => {
    window.AudioContext = class {
      constructor() {
        throw new Error("no sound here");
      }
    } as unknown as typeof AudioContext;
    for (const name of ["speechSynthesis", "SpeechSynthesisUtterance"])
      Object.defineProperty(window, name, { value: undefined, configurable: true });
  });
  await startReviews(page, db);
  await write(page, "老师");
  await good(page).click();
  await expect(page.getByRole("status")).toHaveText("老师: Good");
});

test("without the list of recordings the device voice says the word, and the next word gets its recording once it loads (AC38)", async ({
  page,
  db,
  consoleErrors,
}) => {
  await listen(page);
  await page.route("**/data/audio/index.json", (route) => route.fulfill({ status: 503 }));
  await startReviews(page, db);
  await write(page, "老师");
  await expect.poll(async () => (await heard(page)).at(0)).toBe(`老师 ${VOICE} starts`);
  await page.unroute("**/data/audio/index.json");
  await good(page).click();
  await write(page, "学生");
  await expect.poll(() => heard(page)).toContain("学生 starts");
  expect(consoleErrors.filter((e) => !e.includes("503"))).toEqual([]);
  consoleErrors.length = 0;
});
