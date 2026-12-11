import "fake-indexeddb/auto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LEARN_AHEAD_MS } from "../domain/queue.ts";
import { createDb, newId, type HanziDb } from "./db.ts";
import { homeSummary, loadDueQueue } from "./queue.ts";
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

  it("doesn't pull forward a card that graduated to review (Easy)", async () => {
    await seeded();
    await saveReview(db, (await cardFor("老师")).id, CLEAN, LATER, "easy");
    const almost = new Date((await cardFor("老师")).fsrs.due.getTime() - 60_000);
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
  it("lists decks with their word counts and the due count", async () => {
    await seeded();
    const empty = { id: newId(), name: "Empty", kind: "custom" as const, script: "simplified" as const };
    await db.decks.add({ ...empty, promptMode: "english", newPerDay: 5, active: true, createdAt: T0 });
    const s = await homeSummary(db, LATER);
    expect(s.due).toBe(SAMPLE_WORDS.length);
    expect(s.decks.map((d) => [d.name, d.wordCount]).sort()).toEqual([
      ["Empty", 0],
      [SAMPLE_DECK_NAME, SAMPLE_WORDS.length],
    ]);
  });

  it("doesn't count a learning card that isn't due yet (no learn-ahead on home)", async () => {
    await seeded();
    await saveReview(db, (await cardFor("老师")).id, HINTED, LATER);
    expect((await homeSummary(db, LATER)).due).toBe(SAMPLE_WORDS.length - 1);
  });

  it("is empty for a brand-new database", async () => {
    db = createDb(`test-${crypto.randomUUID()}`);
    expect(await homeSummary(db, LATER)).toEqual({ decks: [], due: 0 });
  });
});
