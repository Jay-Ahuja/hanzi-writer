import "fake-indexeddb/auto";
import { afterEach, beforeEach, expect, it } from "vitest";
import { createDb, type HanziDb } from "./db.ts";
import { loadPracticeWords, PRACTICE_WORDS } from "./practice.ts";
import { saveReview } from "./reviews.ts";
import { addWords } from "./decks.ts";
import { SAMPLE_WORDS, seed } from "./seed.ts";

const T0 = new Date("2026-12-10T10:00:00Z");
const at = (minutes: number) => new Date(T0.getTime() + minutes * 60_000);
const CLEAN = [
  { mistakes: 0, hinted: false },
  { mistakes: 0, hinted: false },
];

let db: HanziDb;

beforeEach(async () => {
  db = createDb(`test-${crypto.randomUUID()}`);
  await seed(db, T0);
});

afterEach(async () => {
  db.close();
  await db.delete();
});

const idOf = async (hanzi: string) => (await db.cards.filter((c) => c.hanzi === hanzi).first())!.id;
const learn = async (hanzi: string, minutes: number) =>
  saveReview(db, await idOf(hanzi), CLEAN, at(minutes), "easy");
const hanzi = (words: { card: { hanzi: string } }[]) => words.map((w) => w.card.hanzi);

it("gives the words reviewed so far, the longest ago first, each with its deck, and no new word (AC56)", async () => {
  expect(await loadPracticeWords(db)).toEqual([]);
  await learn("你好", 1);
  await learn("老师", 2);
  await learn("你好", 3);
  const words = await loadPracticeWords(db);
  expect(hanzi(words)).toEqual(["老师", "你好"]);
  expect(words.every((w) => w.deck.name === "HSK 1 sample" && !w.isNew)).toBe(true);
});

it("orders words reviewed at the same time by when they are due", async () => {
  await seed(db, T0, { reviews: true }); // every word reviewed at one moment, due in list order
  expect(hanzi(await loadPracticeWords(db))).toEqual(SAMPLE_WORDS.map((w) => w.hanzi));
});

it("gives only the cards asked for, leaving out one that is gone or was never reviewed", async () => {
  await learn("老师", 1);
  await learn("学生", 2);
  const cardIds = [await idOf("学生"), await idOf("你好"), "gone"];
  expect(hanzi(await loadPracticeWords(db, { cardIds }))).toEqual(["学生"]);
});

it("gives only the words of the deck asked for, and none of a deck turned off", async () => {
  await learn("老师", 1);
  await learn("学生", 2);
  const sample = (await db.decks.toArray())[0];
  await db.decks.add({ ...sample, id: "other", name: "Other" });
  await db.deckCards.add({ deckId: "other", cardId: await idOf("学生") });
  const words = await loadPracticeWords(db, { deckId: "other" });
  expect(words.map((w) => [w.card.hanzi, w.deck.name])).toEqual([["学生", "Other"]]);
  await db.decks.toCollection().modify({ active: false });
  expect(await loadPracticeWords(db)).toEqual([]);
});

it("keeps the latest words when there are more than fit one practice", async () => {
  const deck = (await db.decks.toArray())[0];
  const many = Array.from({ length: PRACTICE_WORDS + 2 }, (_, i) => String.fromCodePoint(0x4e00 + i));
  await addWords(
    db,
    deck.id,
    many.map((h) => ({ script: deck.script, hanzi: h, pinyin: "yī", english: h, contextNote: "" })),
    T0,
  );
  for (const [i, h] of many.entries()) await saveReview(db, await idOf(h), CLEAN.slice(1), at(i), "easy");
  expect(hanzi(await loadPracticeWords(db))).toEqual(many.slice(2));
});
