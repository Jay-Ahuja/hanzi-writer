import type { Locator, Page } from "@playwright/test";
import { test, expect, expectToday, openDeck } from "./fixtures.ts";

// Words as public/data/cedict/ has them (CC-CEDICT, built by `npm run data:build`).
// 老师 lǎo shī "teacher"; 行 has two readings (háng, xíng); 猫老师 isn't in it; 𠀾 has no stroke data.

const decks = (page: Page) => page.getByRole("list", { name: "Decks" });
const words = (page: Page) => page.getByRole("region", { name: "Words to add" });
const word = (page: Page, hanzi: string) => words(page).getByRole("group", { name: hanzi, exact: true });

/** Open New deck, name it, paste and look up; unless `lookupFails`, wait for the result. */
async function startDeck(page: Page, name: string, pasted: string, lookupFails = false) {
  await page.getByRole("button", { name: "New deck" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "New deck" })).toBeFocused();
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Words, one per line").fill(pasted);
  await page.getByRole("button", { name: "Look up" }).click();
  if (lookupFails) return;
  await expect(
    words(page)
      .or(page.getByRole("region", { name: "Can't add" }))
      .first(),
  ).toBeVisible();
}

function deckRow(page: Page, name: string): Locator {
  return decks(page).getByRole("listitem").filter({ hasText: name });
}

test("pasting words fills pinyin and English, asks for a reading, rejects with reasons, and saves (AC14)", async ({
  page,
  db,
}) => {
  await page.goto("/");
  await startDeck(page, "Food", "老师\n行\nhello\n好𠀾\n猫老师\n老师");

  // Auto-filled from CC-CEDICT, chosen, English editable.
  const laoshi = word(page, "老师");
  await expect(laoshi.getByText("lǎo shī", { exact: true })).toBeVisible();
  await expect(laoshi.getByLabel("Add 老师 lǎo shī")).toBeChecked();
  await expect(laoshi.getByLabel("English for 老师 lǎo shī")).toHaveValue("teacher");

  // Rejected lines, each with its reason.
  const rejected = page.getByRole("region", { name: "Can't add" });
  await expect(rejected.getByRole("listitem")).toHaveText([
    "hello: Not Chinese characters only",
    "老师: Already in this list",
    "好𠀾: No stroke data for 𠀾, so it can't be written",
  ]);

  // Saving before picking a reading for 行 is refused, and points at 行.
  const xing = word(page, "行");
  await expect(xing).toContainText("Pick one or more readings");
  await expect(xing.getByRole("checkbox")).toHaveCount(2); // háng, xíng (héng's only sense names 行 itself)
  for (const box of await xing.getByRole("checkbox").all()) await expect(box).not.toBeChecked();
  // 猫老师 isn't in the dictionary: pinyin and English by hand, tone numbers allowed.
  const mao = word(page, "猫老师");
  await expect(mao).toContainText("Not in the dictionary");
  await mao.getByLabel("Pinyin for 猫老师").fill("mao1 lao3shi1");
  await mao.getByLabel("English for 猫老师").fill("cat teacher");

  await page.getByRole("button", { name: "Save deck" }).click();
  await expect(xing.getByText("Pick a reading for 行, or more than one")).toBeVisible();
  const hang = xing.getByLabel("Add 行 háng");
  await expect(hang).toBeFocused();
  await expect(hang).toHaveAttribute("aria-invalid", "true");
  expect((await db.dump()).cards).toEqual([]);

  // Pick one, edit English and the note, save.
  await hang.check();
  await laoshi.getByLabel("English for 老师 lǎo shī").fill("teacher (school)");
  await laoshi.getByLabel("Note for 老师 lǎo shī").fill("at school");
  await page.getByRole("button", { name: "Save deck" }).click();

  await expect(page.getByRole("heading", { level: 1, name: "Hanzi Writer" })).toBeFocused();
  await expect(page.getByRole("status")).toHaveText("Saved Food: 3 new words.");
  await expect(deckRow(page, "Food")).toContainText("3 today0 of 3 learned");
  const cards = (await db.dump()).cards.map((c) => [c.key, c.english, c.contextNote]);
  expect(cards.sort()).toEqual(
    [
      ["simplified|老师|lǎoshī", "teacher (school)", "at school"],
      ["simplified|行|háng", "(bound form) row; line; (bound form) line of business", ""],
      ["simplified|猫老师|māolǎoshī", "cat teacher", ""],
    ].sort(),
  );
});

test("a typed reading that doesn't fit the word is marked on its own field", async ({ page }) => {
  await page.goto("/");
  await startDeck(page, "Pets", "猫老师");
  const mao = word(page, "猫老师");
  await mao.getByLabel("Pinyin for 猫老师").fill("mao1");
  await page.getByRole("button", { name: "Save deck" }).click();
  const pinyin = mao.getByLabel("Pinyin for 猫老师");
  await expect(pinyin).toBeFocused();
  await expect(pinyin).toHaveAttribute("aria-invalid", "true");
  await expect(pinyin).toHaveAccessibleDescription("Pinyin for 猫老师 needs one syllable per character (3)");
  const english = mao.getByLabel("English for 猫老师");
  await expect(english).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByLabel("Name")).not.toHaveAttribute("aria-invalid", "true");
});

test("a deck can't be saved without a name or without words", async ({ page, db }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "New deck" }).click();
  await page.getByRole("button", { name: "Save deck" }).click();
  const name = page.getByLabel("Name");
  await expect(name).toBeFocused();
  await expect(name).toHaveAccessibleDescription("A deck needs a name");
  await expect(page.getByText("Add at least one word")).toBeVisible();

  // Every line rejected: still nothing to save.
  await name.fill("Junk");
  await page.getByLabel("Words, one per line").fill("hello\n123");
  await page.getByRole("button", { name: "Look up" }).click();
  await expect(page.getByRole("region", { name: "Can't add" }).getByRole("listitem")).toHaveCount(2);
  await page.getByRole("button", { name: "Save deck" }).click();
  await expect(page.getByText("Add at least one word")).toBeVisible();
  await expect(name).not.toHaveAttribute("aria-invalid", "true");
  expect((await db.dump()).cards).toEqual([]);

  // Cancel goes home, saving nothing, with focus back on New deck.
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("button", { name: "Start HSK 1" })).toBeVisible();
  await expect(page.getByRole("button", { name: "New deck" })).toBeFocused();
});

test("a failed dictionary lookup keeps the pasted words and works on retry", async ({
  page,
  consoleErrors,
}) => {
  let failures = 1;
  await page.route("**/data/cedict/*.json", (route) =>
    failures-- > 0 ? route.fulfill({ status: 503, body: "" }) : route.continue(),
  );
  await page.goto("/");
  await startDeck(page, "Food", "老师", true);
  await expect(page.getByRole("alert").filter({ hasText: "Couldn't look the words up" })).toBeVisible();
  await expect(page.getByLabel("Words, one per line")).toHaveValue("老师");
  // The browser logs the deliberate 503; nothing else may log an error.
  expect(consoleErrors.filter((e) => !e.includes("503"))).toEqual([]);
  consoleErrors.length = 0;
  await page.getByRole("button", { name: "Look up" }).click();
  await expect(word(page, "老师").getByLabel("English for 老师 lǎo shī")).toHaveValue("teacher");
  await expect(page.getByRole("alert").filter({ hasText: "Couldn't look the words up" })).toHaveCount(0);
});

test("changing the script drops looked-up words, even a lookup still on its way", async ({ page }) => {
  // Hold the dictionary's answer until the script has changed.
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  await page.route("**/data/cedict/*.json", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto("/");
  await startDeck(page, "Food", "老师", true);
  await expect(page.getByRole("button", { name: "Looking up…" })).toBeVisible();
  await page.getByLabel("Script").selectOption({ label: "Traditional" });
  const answered = page.waitForResponse("**/data/cedict/*.json");
  release();
  await answered;
  // Let the app handle the answer (parse, set state, render) before checking it was dropped.
  await page.evaluate(
    () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 50)))),
  );
  // The simplified answer never lands; the button is back for a fresh lookup.
  await expect(page.getByRole("button", { name: "Look up" })).toBeVisible();
  await expect(words(page)).toHaveCount(0);
  await page.getByLabel("Words, one per line").fill("老師");
  await page.getByRole("button", { name: "Look up" }).click();
  await expect(word(page, "老師").getByLabel("English for 老師 lǎo shī")).toHaveValue("teacher");
});

test("words changed after Look up must be looked up again before saving", async ({ page, db }) => {
  await page.goto("/");
  await startDeck(page, "Food", "老师\n喝茶");
  const box = page.getByLabel("Words, one per line");
  await box.fill("老师");
  await page.getByRole("button", { name: "Save deck" }).click();
  await expect(box).toBeFocused();
  await expect(box).toHaveAttribute("aria-invalid", "true");
  await expect(box).toHaveAccessibleDescription("Press Look up to check these words before saving");
  expect((await db.dump()).cards).toEqual([]);

  await page.getByRole("button", { name: "Look up" }).click();
  await expect(word(page, "喝茶")).toHaveCount(0);
  await page.getByRole("button", { name: "Save deck" }).click();
  await expect(page.getByRole("status")).toHaveText("Saved Food: 1 new word.");
  expect((await db.dump()).cards.map((c) => c.hanzi)).toEqual(["老师"]);
});

test("a word written in the other script is rejected, not added by hand", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "New deck" }).click();
  await page.getByLabel("Script").selectOption({ label: "Traditional" });
  await page.getByLabel("Name").fill("Trad");
  await page.getByLabel("Words, one per line").fill("學習\n学习");
  await page.getByRole("button", { name: "Look up" }).click();
  await expect(word(page, "學習")).toBeVisible();
  await expect(page.getByRole("region", { name: "Can't add" }).getByRole("listitem")).toHaveText([
    "学习: Simplified characters: this deck is traditional",
  ]);
  await expect(word(page, "学习")).toHaveCount(0);
});

test("looking up again keeps the edits made to words still in the list", async ({ page }) => {
  await page.goto("/");
  await startDeck(page, "Food", "老师");
  await word(page, "老师").getByLabel("English for 老师 lǎo shī").fill("my teacher");
  await page.getByLabel("Words, one per line").fill("老师\n喝茶");
  await page.getByRole("button", { name: "Look up" }).click();
  await expect(word(page, "喝茶")).toBeVisible();
  await expect(word(page, "老师").getByLabel("English for 老师 lǎo shī")).toHaveValue("my teacher");
});

test("a word already in another deck is linked with its progress, not duplicated (AC15)", async ({
  page,
  db,
}) => {
  await db.seed({ reviews: true }); // 老师 lǎoshī, reviewed a week ago
  await page.goto("/");
  const before = (await db.dump()).cards.find((c) => c.hanzi === "老师")!;
  await startDeck(page, "Review", "老师\n喝茶");
  await expect(word(page, "喝茶")).toBeVisible();
  await page.getByRole("button", { name: "Save deck" }).click();
  await expect(page.getByRole("status")).toHaveText(
    "Saved Review: 1 new word, 1 already in another deck (progress kept).",
  );
  const laoshi = (await db.dump()).cards.filter((c) => c.hanzi === "老师");
  expect(laoshi).toEqual([before]);
  // Due in both decks, counted once at the top.
  await expect(deckRow(page, "Review")).toContainText("2 today1 of 2 learned");
  await expect(deckRow(page, "HSK 1 sample")).toContainText("5 today");
  await expectToday(page, 5, 1);
});

test("a custom deck's settings and words can be edited (Flow 4)", async ({ page, db }) => {
  await page.goto("/");
  await startDeck(page, "Food", "老师\n喝茶");
  await page.getByRole("button", { name: "Save deck" }).click();
  await openDeck(page, "Food");
  await page.getByRole("button", { name: "Edit Food" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Food" })).toBeFocused();

  // Settings, behind their row: opening moves focus in, Escape gives it back and drops the change.
  const settings = page.getByRole("button", { name: "Deck settings" });
  await settings.click();
  await expect(page.getByLabel("Name")).toBeFocused();
  await page.getByLabel("Name").fill("Dropped");
  await page.keyboard.press("Escape");
  await expect(page.getByLabel("Name")).toHaveCount(0);
  await expect(settings).toBeFocused();
  await settings.click();
  await expect(page.getByLabel("Name")).toHaveValue("Food");
  await page.getByLabel("Name").fill("Drinks");
  await page.getByLabel("New words per day").fill("3");
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Drinks" })).toBeVisible();
  await expect(page.getByRole("status")).toHaveText("Saved.");
  await expect(settings).toBeFocused();
  await expect(settings).toContainText("3 new words per day");

  // Add a word. The form opens on its first field; Escape gives focus back and keeps what was typed.
  const add = page.getByRole("button", { name: "Add words" });
  await add.click();
  await expect(page.getByLabel("Words, one per line")).toBeFocused();
  await page.getByLabel("Words, one per line").fill("老");
  await page.keyboard.press("Escape");
  await expect(add).toBeFocused();
  await add.click();
  await expect(page.getByLabel("Words, one per line")).toHaveValue("老");
  await page.getByLabel("Words, one per line").fill("老师\n了");
  await page.getByRole("button", { name: "Look up" }).click();
  await word(page, "了").getByLabel("Add 了 le").check();
  await page.getByRole("button", { name: "Add words" }).click();
  await expect(page.getByRole("status")).toHaveText("Added 1 new word. 1 was already in this deck.");
  const list = page.getByRole("list", { name: "Words in this deck" });
  await expect(list.getByRole("listitem")).toHaveCount(3);
  await expect(add).toBeFocused();
  await add.click();
  await expect(page.getByLabel("Words, one per line")).toHaveValue("");

  // A double tap on Add words adds once.
  await page.getByLabel("Words, one per line").fill("水");
  await page.getByRole("button", { name: "Look up" }).click();
  await expect(word(page, "水")).toBeVisible();
  await page.getByRole("button", { name: "Add words" }).dblclick();
  await expect(page.getByRole("status")).toHaveText("Added 1 new word.");
  await expect(list.getByRole("listitem")).toHaveCount(4);
  await page.waitForTimeout(300); // give a second add time to (wrongly) overwrite the status
  await expect(page.getByRole("status")).toHaveText("Added 1 new word.");

  // Remove one, through a confirm that takes focus, closes on Escape and gives focus back.
  const remove = list.getByRole("button", { name: "Remove 喝茶" });
  await remove.click();
  const confirm = page.getByRole("group", { name: "Remove 喝茶?" });
  await expect(confirm).toContainText("Its progress will be deleted.");
  await expect(confirm.getByRole("button", { name: "Remove", exact: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(confirm).toHaveCount(0);
  await expect(remove).toBeFocused();
  await remove.click();
  await page
    .getByRole("group", { name: "Remove 喝茶?" })
    .getByRole("button", { name: "Remove", exact: true })
    .click();
  await expect(list.getByRole("listitem")).toHaveCount(3);
  expect((await db.dump()).cards.map((c) => c.hanzi).sort()).toEqual(["了", "水", "老师"].sort());

  await page.getByRole("button", { name: "Back" }).click();
  await expect(deckRow(page, "Drinks")).toContainText("3 today0 of 3 learned");
  await expect(page.getByRole("button", { name: "Options for Drinks" })).toBeFocused();
});

test("deleting a custom deck says how many words lose their progress; shared words stay (AC16)", async ({
  page,
  db,
}) => {
  await db.seed({ reviews: true });
  await page.goto("/");
  await startDeck(page, "Mixed", "老师\n喝茶");
  await page.getByRole("button", { name: "Save deck" }).click();
  await openDeck(page, "Mixed");
  await page.getByRole("button", { name: "Edit Mixed" }).click();

  const del = page.getByRole("button", { name: "Delete deck" });
  await del.click();
  const confirm = page.getByRole("group", { name: "Delete Mixed?" });
  await expect(confirm).toContainText(
    "1 word will lose its progress. 1 word is also in another deck and keeps it.",
  );
  const cancel = confirm.getByRole("button", { name: "Cancel" });
  await cancel.click();
  await expect(del).toBeFocused();

  await del.click();
  await page
    .getByRole("group", { name: "Delete Mixed?" })
    .getByRole("button", { name: "Delete deck" })
    .click();
  await expect(page.getByRole("status")).toHaveText("Deleted Mixed.");
  await expect(page.getByRole("heading", { level: 1, name: "Hanzi Writer" })).toBeFocused();
  await expect(deckRow(page, "Mixed")).toHaveCount(0);
  const hanzi = (await db.dump()).cards.map((c) => c.hanzi);
  expect(hanzi).toContain("老师");
  expect(hanzi).not.toContain("喝茶");
});

test("HSK decks have no Edit or Delete", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Start HSK 1" }).click();
  await expect(deckRow(page, "HSK 1 · simplified")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Edit / })).toHaveCount(0);
});
