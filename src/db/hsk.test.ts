import "fake-indexeddb/auto";
import { State } from "ts-fsrs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { HskWord } from "../domain/hsk.ts";
import { createDb, type HanziDb } from "./db.ts";
import { setDeckActive, setPromptMode } from "./decks.ts";
import { activateHskDeck } from "./hsk.ts";
import { homeSummary, loadDueQueue } from "./queue.ts";
import { saveReview } from "./reviews.ts";

const NOW = new Date("2026-12-10T15:00:00Z");
const LEVEL_1: HskWord[] = [
  { s: "老师", t: "老師", p: "lǎoshī", e: "teacher" },
  { s: "学生", t: "學生", p: "xuésheng", e: "student" },
  { s: "妈妈", t: null, p: "māma", e: "mum" },
];
const LEVEL_2: HskWord[] = [
  { s: "老师", t: "老師", p: "lǎoshī", e: "teacher" },
  { s: "中国", t: "中國", p: "Zhōngguó", e: "China" },
];

let db: HanziDb;
beforeEach(() => {
  db = createDb(`test-${crypto.randomUUID()}`);
});
afterEach(async () => {
  db.close();
  await db.delete();
});

const cardsByHanzi = async () => (await db.cards.toArray()).map((c) => c.hanzi).sort();

describe("activateHskDeck", () => {
  it("creates the deck with its words as new cards, and home shows its new count (AC13)", async () => {
    const deck = await activateHskDeck(db, 1, "simplified", LEVEL_1, NOW);
    expect(deck).toMatchObject({
      name: "HSK 1 · simplified",
      kind: "hsk",
      hskLevel: 1,
      script: "simplified",
      promptMode: "english+pinyin",
      newPerDay: 10,
      active: true,
    });
    expect(await cardsByHanzi()).toEqual(["妈妈", "学生", "老师"]);
    const card = (await db.cards.toArray()).find((c) => c.hanzi === "老师")!;
    expect(card).toMatchObject({ key: "simplified|老师|lǎoshī", english: "teacher", introducedAt: null });
    expect(card.fsrs.state).toBe(State.New);
    const home = await homeSummary(db, NOW);
    expect(home.decks.map((d) => [d.name, d.wordCount, d.new])).toEqual([["HSK 1 · simplified", 3, 3]]);
  });

  it("gives each card its word's context note, or none (AC25)", async () => {
    const words: HskWord[] = [{ ...LEVEL_1[0], n: "(at school)" }, LEVEL_1[1]];
    await activateHskDeck(db, 1, "simplified", words, NOW);
    const notes = (await db.cards.toArray()).map((c) => [c.hanzi, c.contextNote]).sort();
    expect(notes).toEqual([
      ["学生", ""],
      ["老师", "(at school)"],
    ]);
  });

  it("keeps the list's order for new words", async () => {
    await activateHskDeck(db, 1, "simplified", LEVEL_1, NOW);
    expect((await loadDueQueue(db, NOW)).map((e) => e.card.hanzi)).toEqual(["老师", "学生", "妈妈"]);
  });

  it("puts a lower level's new words first, whichever deck was activated first", async () => {
    await activateHskDeck(db, 2, "simplified", [{ s: "中国", t: "中國", p: "Zhōngguó", e: "China" }], NOW);
    await activateHskDeck(db, 1, "simplified", LEVEL_1, new Date(NOW.getTime() + 60_000));
    const q = await loadDueQueue(db, new Date(NOW.getTime() + 60_000));
    expect(q.map((e) => e.card.hanzi)).toEqual(["老师", "学生", "妈妈", "中国"]);
  });

  it("makes a traditional deck with separate cards in traditional script, leaving out words it can't write (AC21)", async () => {
    await activateHskDeck(db, 1, "simplified", LEVEL_1, NOW);
    const deck = await activateHskDeck(db, 1, "traditional", LEVEL_1, NOW);
    expect(deck.name).toBe("HSK 1 · traditional");
    expect(await db.deckCards.where("deckId").equals(deck.id).count()).toBe(2);
    expect(await cardsByHanzi()).toEqual(["妈妈", "学生", "老师", "學生", "老師"].sort());
    expect((await db.cards.where("key").equals("traditional|老師|lǎoshī").first())?.script).toBe(
      "traditional",
    );
  });

  it("links a word that is already a card instead of copying it, keeping its progress", async () => {
    await activateHskDeck(db, 1, "simplified", LEVEL_1, NOW);
    const laoshi = (await db.cards.where("key").equals("simplified|老师|lǎoshī").first())!;
    await saveReview(
      db,
      laoshi.id,
      [
        { mistakes: 0, hinted: false },
        { mistakes: 0, hinted: false },
      ],
      NOW,
      "easy",
    );
    const level2 = await activateHskDeck(db, 2, "simplified", LEVEL_2, NOW);
    expect(await db.cards.where("key").equals("simplified|老师|lǎoshī").count()).toBe(1);
    const after = (await db.cards.get(laoshi.id))!;
    expect(after.fsrs.state).toBe(State.Review);
    expect(await db.deckCards.where("deckId").equals(level2.id).count()).toBe(2);
  });

  it("re-activates an existing deck without adding anything", async () => {
    const deck = await activateHskDeck(db, 1, "simplified", LEVEL_1, NOW);
    await setDeckActive(db, deck.id, false);
    const again = await activateHskDeck(db, 1, "simplified", LEVEL_1, NOW);
    expect(again).toMatchObject({ id: deck.id, active: true });
    expect([await db.decks.count(), await db.cards.count(), await db.deckCards.count()]).toEqual([1, 3, 3]);
  });

  it("makes one deck when activated twice at once (a double tap): both calls succeed with it", async () => {
    const [a, b] = await Promise.all([
      activateHskDeck(db, 1, "simplified", LEVEL_1, NOW),
      activateHskDeck(db, 1, "simplified", LEVEL_1, NOW),
    ]);
    expect(b.id).toBe(a.id);
    expect([await db.decks.count(), await db.cards.count(), await db.deckCards.count()]).toEqual([1, 3, 3]);
  });

  it("makes one card for a word listed twice in a level (same key), keeping the first", async () => {
    const twice = [...LEVEL_1, { ...LEVEL_1[0], e: "teacher (again)" }];
    await activateHskDeck(db, 1, "simplified", twice, NOW);
    const laoshi = await db.cards.where("key").equals("simplified|老师|lǎoshī").toArray();
    expect(laoshi.map((c) => c.english)).toEqual(["teacher"]);
    expect(await db.deckCards.count()).toBe(3);
  });
});

describe("setDeckActive", () => {
  it("takes a deck out of Study and due counts, and puts it back", async () => {
    const deck = await activateHskDeck(db, 1, "simplified", LEVEL_1, NOW);
    await setDeckActive(db, deck.id, false);
    expect(await loadDueQueue(db, NOW)).toEqual([]);
    expect((await homeSummary(db, NOW)).decks[0]).toMatchObject({ active: false, new: 0, wordCount: 3 });
    await setDeckActive(db, deck.id, true);
    expect(await loadDueQueue(db, NOW)).toHaveLength(3);
  });

  it("fails for a deck that doesn't exist", async () => {
    await expect(setDeckActive(db, "nope", true)).rejects.toThrow(/nope/);
  });
});

describe("setPromptMode", () => {
  it("saves the deck's prompt mode, which the queue then carries", async () => {
    const deck = await activateHskDeck(db, 1, "simplified", LEVEL_1, NOW);
    await setPromptMode(db, deck.id, "pinyin");
    expect((await loadDueQueue(db, NOW))[0].deck.promptMode).toBe("pinyin");
  });

  it("fails for a deck that doesn't exist, adding nothing", async () => {
    await expect(setPromptMode(db, "nope", "english")).rejects.toThrow(/nope/);
    expect(await db.decks.count()).toBe(0);
  });
});
