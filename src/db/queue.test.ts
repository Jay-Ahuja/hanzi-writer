import "fake-indexeddb/auto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LEARN_AHEAD_MS } from "../domain/queue.ts";
import { studyDay } from "../domain/studyDay.ts";
import { createDb, newId, type HanziDb } from "./db.ts";
import { addWords, deckWords } from "./decks.ts";
import { activateHskDeck } from "./hsk.ts";
import { homeSummary, loadDueQueue, nextNewWords } from "./queue.ts";
import { saveReview } from "./reviews.ts";
import { SAMPLE_DECK_NAME, SAMPLE_WORDS, seed } from "./seed.ts";

const T0 = new Date("2026-12-10T10:00:00Z");
const LATER = new Date("2026-12-10T10:01:00Z");
const CLEAN = [
  { mistakes: 0, hinted: false },
  { mistakes: 0, hinted: false },
];
const HINTED = [
  { mistakes: 0, hinted: true },
  { mistakes: 0, hinted: false },
];

let db: HanziDb;

afterEach(async () => {
  db.close();
  await db.delete();
});

async function seeded() {
  db = createDb(`test-${crypto.randomUUID()}`);
  await seed(db, T0);
}

async function cardFor(hanzi: string) {
  const card = await db.cards.filter((c) => c.hanzi === hanzi).first();
  if (!card) throw new Error(`no card ${hanzi}`);
  return card;
}

const hanzi = (q: { card: { hanzi: string } }[]) => q.map((d) => d.card.hanzi);

describe("loadDueQueue", () => {
  it("lists every due seed card in word order, each with its deck", async () => {
    await seeded();
    const q = await loadDueQueue(db, LATER);
    expect(hanzi(q)).toEqual(SAMPLE_WORDS.map((w) => w.hanzi));
    expect(q.every((d) => d.deck.name === SAMPLE_DECK_NAME)).toBe(true);
  });

  it("leaves out the cards the session asked to skip", async () => {
    await seeded();
    const laoshi = await cardFor("老师");
    const q = await loadDueQueue(db, LATER, { skip: new Set([laoshi.id]) });
    expect(hanzi(q)).toEqual(SAMPLE_WORDS.slice(1).map((w) => w.hanzi));
  });

  it("is empty when the only deck is inactive", async () => {
    await seeded();
    await db.decks.toCollection().modify({ active: false });
    expect(await loadDueQueue(db, LATER)).toEqual([]);
  });

  it("is empty when nothing is due yet", async () => {
    await seeded();
    expect(await loadDueQueue(db, new Date(T0.getTime() - 60_000))).toEqual([]);
  });

  it("drops a card once it is graded", async () => {
    await seeded();
    await saveReview(db, (await cardFor("老师")).id, CLEAN, LATER);
    expect(hanzi(await loadDueQueue(db, LATER))).toEqual(SAMPLE_WORDS.slice(1).map((w) => w.hanzi));
  });

  it("brings back a card graded Again only when the session learns ahead", async () => {
    await seeded();
    await saveReview(db, (await cardFor("老师")).id, HINTED, LATER);
    expect(hanzi(await loadDueQueue(db, LATER))).not.toContain("老师");
    const q = await loadDueQueue(db, LATER, { learnAheadMs: LEARN_AHEAD_MS });
    expect(hanzi(q).at(-1)).toBe("老师"); // after the cards really due
    expect(q).toHaveLength(SAMPLE_WORDS.length);
  });

  it("includes a learning card due exactly at the edge of the learn-ahead window", async () => {
    await seeded();
    await saveReview(db, (await cardFor("老师")).id, HINTED, LATER);
    const due = (await cardFor("老师")).fsrs.due.getTime();
    const edge = new Date(due - LEARN_AHEAD_MS);
    expect(hanzi(await loadDueQueue(db, edge, { learnAheadMs: LEARN_AHEAD_MS }))).toContain("老师");
    const before = new Date(due - LEARN_AHEAD_MS - 1);
    expect(hanzi(await loadDueQueue(db, before, { learnAheadMs: LEARN_AHEAD_MS }))).not.toContain("老师");
  });

  it("doesn't pull forward a card that graduated to review (Easy) before its study day", async () => {
    await seeded();
    await saveReview(db, (await cardFor("老师")).id, CLEAN, LATER, "easy");
    const almost = new Date(studyDay((await cardFor("老师")).fsrs.due).start.getTime() - 60_000);
    expect(hanzi(await loadDueQueue(db, almost, { learnAheadMs: LEARN_AHEAD_MS }))).not.toContain("老师");
  });

  it("studies a card in two active decks once, from the deck with the lower id", async () => {
    await seeded();
    const sample = (await db.decks.toArray())[0];
    const other = { ...sample, id: "0-first", name: "Other" };
    await db.decks.add(other);
    await db.deckCards.add({ deckId: other.id, cardId: (await cardFor("老师")).id });
    const q = await loadDueQueue(db, LATER);
    expect(q).toHaveLength(SAMPLE_WORDS.length);
    expect(q[0]).toMatchObject({ card: { hanzi: "老师" }, deck: { name: "Other" } });
  });

  it("reads deck links in one query, not one per due card", async () => {
    await seeded();
    const where = vi.spyOn(db.deckCards, "where");
    expect(await loadDueQueue(db, LATER)).toHaveLength(SAMPLE_WORDS.length);
    expect(where).toHaveBeenCalledTimes(1);
  });
});

describe("homeSummary", () => {
  it("lists decks with their word counts and the due and new counts", async () => {
    await seeded();
    const empty = { id: newId(), name: "Empty", kind: "custom" as const, script: "simplified" as const };
    await db.decks.add({ ...empty, promptMode: "english", newPerDay: 5, active: true, createdAt: T0 });
    const s = await homeSummary(db, LATER);
    expect([s.due, s.new]).toEqual([0, SAMPLE_WORDS.length]); // all new words, nothing to review yet
    expect(s.decks.map((d) => [d.name, d.wordCount]).sort()).toEqual([
      ["Empty", 0],
      [SAMPLE_DECK_NAME, SAMPLE_WORDS.length],
    ]);
  });

  it("gives each custom deck's first word as its word list shows it, and none for an empty or HSK deck", async () => {
    await seeded();
    const sample = (await db.decks.toArray())[0];
    await db.decks.add({ ...sample, id: "empty", name: "Empty" });
    await activateHskDeck(db, 1, "simplified", [{ s: "爱", t: "愛", p: "ài", e: "to love" }], T0);
    // Off, and with an older word added to it last: the list is oldest first.
    await db.decks.add({ ...sample, id: "off", name: "Off", active: false });
    const old = { script: "simplified" as const, pinyin: "chá", english: "tea", contextNote: "" };
    await addWords(db, "off", [{ ...old, hanzi: "水", pinyin: "shuǐ", english: "water" }], T0);
    await addWords(db, "off", [{ ...old, hanzi: "茶" }], new Date(T0.getTime() - 1000));
    const first = Object.fromEntries((await homeSummary(db, LATER)).decks.map((d) => [d.id, d.firstWord]));
    expect(first).toEqual({
      [sample.id]: (await deckWords(db, sample.id))[0].card.hanzi,
      empty: null,
      off: "茶",
      "hsk-1-simplified": null,
    });
  });

  it("doesn't count a learning card that isn't due yet (no learn-ahead on home)", async () => {
    await seeded();
    await saveReview(db, (await cardFor("老师")).id, HINTED, LATER);
    const s = await homeSummary(db, LATER);
    expect([s.due, s.new]).toEqual([0, SAMPLE_WORDS.length - 1]);
  });

  it("is empty for a brand-new database", async () => {
    db = createDb(`test-${crypto.randomUUID()}`);
    expect(await homeSummary(db, LATER)).toEqual({
      decks: [],
      due: 0,
      new: 0,
      more: 0,
      nextNew: null,
      nextDue: null,
    });
  });
});

async function setNewPerDay(n: number) {
  await db.decks.toCollection().modify({ newPerDay: n });
}

describe("loadDueQueue: new words and the study day", () => {
  it("introduces at most the deck's newPerDay, reading only the cards it chooses", async () => {
    await seeded();
    await setNewPerDay(2);
    const bulkGet = vi.spyOn(db.cards, "bulkGet");
    const q = await loadDueQueue(db, LATER);
    expect(hanzi(q)).toEqual(SAMPLE_WORDS.slice(0, 2).map((w) => w.hanzi));
    expect(q.every((e) => e.isNew)).toBe(true);
    expect(bulkGet).toHaveBeenCalledTimes(1);
    expect(bulkGet.mock.calls[0][0]).toHaveLength(2);
  });

  it("counts a word introduced earlier in the study day against the limit", async () => {
    await seeded();
    await setNewPerDay(2);
    const laoshi = await cardFor("老师");
    await saveReview(db, laoshi.id, CLEAN, LATER);
    const q = await loadDueQueue(db, LATER, { learnAheadMs: LEARN_AHEAD_MS });
    // 学生 takes the last slot; 老师 comes back last, in its learning step.
    expect(hanzi(q)).toEqual(["学生", "老师"]);
  });

  it("keeps the day's new-word count until 04:00 local, then resets it (AC9)", async () => {
    await seeded();
    await setNewPerDay(1);
    // Vitest runs in America/New_York. Introduce 老师 at 23:00 local on the 10th.
    const at23 = new Date("2026-12-11T04:00:00Z");
    await saveReview(db, (await cardFor("老师")).id, CLEAN, at23, "easy");
    const at02 = new Date("2026-12-11T07:00:00Z");
    expect((await loadDueQueue(db, at02)).filter((e) => e.isNew)).toEqual([]);
    const at04 = new Date("2026-12-11T09:00:00Z");
    expect(hanzi((await loadDueQueue(db, at04)).filter((e) => e.isNew))).toEqual(["学生"]);
  });

  it("studies only the deck asked for", async () => {
    await seeded();
    const sample = (await db.decks.toArray())[0];
    const other = { ...sample, id: "0-first", name: "Other" };
    await db.decks.add(other);
    await db.deckCards.add({ deckId: other.id, cardId: (await cardFor("中国")).id });
    const q = await loadDueQueue(db, LATER, { deckId: other.id });
    expect(q.map((e) => [e.card.hanzi, e.deck.name])).toEqual([["中国", "Other"]]);
  });

  it("includes a review card due later in the study day", async () => {
    await seeded();
    await saveReview(db, (await cardFor("老师")).id, CLEAN, LATER, "easy");
    const card = await cardFor("老师");
    const sameDay = new Date(card.fsrs.due.getTime() - 60 * 60_000);
    // Only if an hour before it is due is still the same study day as `due` itself.
    const dayOf = (d: Date) => new Date(d.getTime() - 4 * 3600_000).toDateString();
    expect(dayOf(sameDay)).toBe(dayOf(card.fsrs.due));
    expect(hanzi(await loadDueQueue(db, sameDay))).toContain("老师");
  });
});

describe("homeSummary: counts per deck", () => {
  it("shows each active deck's due and new counts, and none for an inactive deck", async () => {
    await seeded();
    await setNewPerDay(3);
    await saveReview(db, (await cardFor("老师")).id, HINTED, LATER);
    const sample = (await db.decks.toArray())[0];
    await db.decks.add({ ...sample, id: "zz-off", name: "Off", active: false });
    await db.deckCards.add({ deckId: "zz-off", cardId: (await cardFor("中国")).id });
    const s = await homeSummary(db, new Date(LATER.getTime() + 2 * 60_000)); // 老师 (Again, 1 min) is due
    expect(s.due).toBe(1);
    expect(s.new).toBe(2); // 3 per day, 老师 already introduced
    expect(s.decks.map((d) => [d.name, d.due, d.new])).toEqual([
      [SAMPLE_DECK_NAME, 1, 2],
      ["Off", 0, 0],
    ]);
  });

  it("gives the next new word to study, and none once the day's new words are used up", async () => {
    await seeded();
    await setNewPerDay(2);
    expect((await homeSummary(db, LATER)).nextNew).toMatchObject({ hanzi: "老师", pinyin: "lǎoshī" });
    await saveReview(db, (await cardFor("老师")).id, CLEAN, LATER);
    expect((await homeSummary(db, LATER)).nextNew).toMatchObject({ hanzi: "学生" });
    await saveReview(db, (await cardFor("学生")).id, CLEAN, LATER);
    expect((await homeSummary(db, LATER)).nextNew).toBeNull();
  });

  it("gives the next due time when nothing is left today", async () => {
    await seeded();
    await setNewPerDay(0);
    await saveReview(db, (await cardFor("老师")).id, CLEAN, LATER, "easy");
    const next = (await cardFor("老师")).fsrs.due;
    const s = await homeSummary(db, LATER);
    expect([s.due, s.new]).toEqual([0, 0]);
    expect(s.nextDue).toEqual(next);
  });
});

describe("more new words than the day's (AC55)", () => {
  it("gives the next set once the limit is used up, and the queue then holds exactly those", async () => {
    await seeded();
    await setNewPerDay(1);
    await saveReview(db, (await cardFor("老师")).id, CLEAN, LATER, "easy");
    expect(await loadDueQueue(db, LATER)).toEqual([]);
    const ids = await nextNewWords(db, LATER);
    const q = await loadDueQueue(db, LATER, { extra: new Set(ids) });
    expect(hanzi(q)).toEqual(SAMPLE_WORDS.slice(1).map((w) => w.hanzi));
    expect(q.every((e) => e.isNew)).toBe(true);
  });

  it("leaves tomorrow's new words as they are", async () => {
    await seeded();
    await setNewPerDay(1);
    for (const w of ["老师", "学生"]) await saveReview(db, (await cardFor(w)).id, CLEAN, LATER, "easy");
    const tomorrow = new Date(LATER.getTime() + 24 * 3600_000);
    expect(hanzi((await loadDueQueue(db, tomorrow)).filter((e) => e.isNew))).toEqual(["你好"]);
  });

  it("leaves out skipped words and other decks' words", async () => {
    await seeded();
    const sample = (await db.decks.toArray())[0];
    await db.decks.add({ ...sample, id: "0-other", name: "Other" });
    await db.deckCards.add({ deckId: "0-other", cardId: (await cardFor("中国")).id });
    const skip = new Set([(await cardFor("老师")).id]);
    expect(await nextNewWords(db, LATER, { skip })).toHaveLength(SAMPLE_WORDS.length - 1);
    expect(await nextNewWords(db, LATER, { deckId: "0-other" })).toEqual([(await cardFor("中国")).id]);
  });

  it("home counts the next set, per deck and in all; none for a deck turned off or with no new words", async () => {
    await seeded();
    await setNewPerDay(1);
    await saveReview(db, (await cardFor("老师")).id, CLEAN, LATER, "easy");
    const sample = (await db.decks.toArray())[0];
    await db.decks.add({ ...sample, id: "zz-off", name: "Off", active: false });
    await db.deckCards.add({ deckId: "zz-off", cardId: (await cardFor("中国")).id });
    await db.decks.add({ ...sample, id: "zz-learned", name: "Learned" });
    await db.deckCards.add({ deckId: "zz-learned", cardId: (await cardFor("老师")).id });
    const s = await homeSummary(db, LATER);
    expect([s.new, s.more]).toEqual([0, 4]);
    expect(Object.fromEntries(s.decks.map((d) => [d.name, d.more]))).toEqual({
      [SAMPLE_DECK_NAME]: 4,
      Off: 0,
      Learned: 0,
    });
  });
});
