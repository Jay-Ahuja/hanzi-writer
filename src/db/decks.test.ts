import "fake-indexeddb/auto";
import { State } from "ts-fsrs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { newCard, type CardFields } from "../domain/card.ts";
import { DEFAULT_NEW_PER_DAY, newDeck } from "../domain/deck.ts";
import { createDb, type HanziDb } from "./db.ts";
import { addWords, createDeck, deckWords, deleteDeck, removeWords, updateDeck } from "./decks.ts";
import { saveReview } from "./reviews.ts";

const NOW = new Date("2026-12-11T15:00:00Z");
const word = (hanzi: string, pinyin: string, english = hanzi): CardFields => ({
  script: "simplified",
  hanzi,
  pinyin,
  english,
  contextNote: "",
});
const LAOSHI = word("老师", "lǎoshī", "teacher");
const XUESHENG = word("学生", "xuésheng", "student");
const ZHONGGUO = word("中国", "Zhōngguó", "China");

let db: HanziDb;
beforeEach(() => {
  db = createDb(`test-${crypto.randomUUID()}`);
});
afterEach(async () => {
  db.close();
  await db.delete();
});

const custom = (name: string) => newDeck({ name, kind: "custom", script: "simplified" }, NOW);
const hskDeck = () =>
  newDeck({ name: "HSK 1 · simplified", kind: "hsk", hskLevel: 1, script: "simplified" }, NOW);
const cardIdsOf = async (deckId: string) =>
  (await db.deckCards.where("deckId").equals(deckId).toArray()).map((dc) => dc.cardId).sort();
const cardOf = async (hanzi: string) => (await db.cards.toArray()).find((c) => c.hanzi === hanzi);
const learn = async (cardId: string) => {
  const card = (await db.cards.get(cardId))!;
  const perCharacter = Array.from(card.hanzi, () => ({ mistakes: 0, hinted: false }));
  await saveReview(db, cardId, perCharacter, NOW, "easy");
};

describe("newDeck", () => {
  it("fills in the defaults: English and pinyin prompts, the default new-per-day limit, active", () => {
    const deck = custom("Food");
    expect(deck).toMatchObject({
      name: "Food",
      kind: "custom",
      script: "simplified",
      promptMode: "english+pinyin",
      newPerDay: DEFAULT_NEW_PER_DAY,
      active: true,
      createdAt: NOW,
    });
    expect(deck.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(newDeck({ name: "x", kind: "custom", script: "traditional", newPerDay: 3 }, NOW).newPerDay).toBe(
      3,
    );
  });

  it("keeps a default when a field is passed as undefined", () => {
    const deck = newDeck(
      { name: "x", kind: "custom", script: "simplified", newPerDay: undefined, promptMode: undefined },
      NOW,
    );
    expect([deck.newPerDay, deck.promptMode]).toEqual([DEFAULT_NEW_PER_DAY, "english+pinyin"]);
  });
});

describe("createDeck", () => {
  it("saves the deck and its words as new cards", async () => {
    const deck = custom("Class");
    const result = await createDeck(db, deck, [LAOSHI, XUESHENG], NOW);
    expect(result).toEqual({ added: 2, linked: 0 });
    expect(await db.decks.get(deck.id)).toMatchObject({ name: "Class" });
    expect(await db.cards.count()).toBe(2);
    expect((await cardOf("老师"))!).toMatchObject({ english: "teacher", introducedAt: null, createdAt: NOW });
    expect((await cardOf("老师"))!.fsrs.state).toBe(State.New);
  });

  it("uses a word's own due time when it has one, else now", async () => {
    const due = new Date("2000-01-01T00:00:00Z");
    await createDeck(db, custom("Class"), [{ ...LAOSHI, due }, XUESHENG], NOW);
    expect((await cardOf("老师"))!.fsrs.due).toEqual(due);
    expect((await cardOf("学生"))!.fsrs.due).toEqual(NOW);
  });

  it("saves nothing when the deck id is taken", async () => {
    const deck = custom("Class");
    await createDeck(db, deck, [LAOSHI], NOW);
    await expect(createDeck(db, { ...deck, name: "Other" }, [XUESHENG], NOW)).rejects.toThrow();
    expect([await db.decks.count(), await db.cards.count()]).toEqual([1, 1]);
  });
});

describe("addWords", () => {
  it("links a word that is already a card in another deck, keeping its progress (AC15)", async () => {
    const a = custom("A");
    await createDeck(db, a, [LAOSHI], NOW);
    const laoshi = (await cardOf("老师"))!;
    await learn(laoshi.id);
    const learned = (await db.cards.get(laoshi.id))!;

    const b = custom("B");
    await createDeck(db, b, [], NOW);
    const result = await addWords(db, b.id, [{ ...LAOSHI, english: "teacher (B)" }, ZHONGGUO], NOW);

    expect(result).toEqual({ added: 1, linked: 1 });
    expect(await db.cards.where("key").equals(laoshi.key).count()).toBe(1);
    const after = (await db.cards.get(laoshi.id))!;
    expect(after.fsrs).toEqual(learned.fsrs);
    expect(after.introducedAt).toEqual(learned.introducedAt);
    expect(after.english).toBe("teacher");
    expect(await cardIdsOf(b.id)).toContain(laoshi.id);
    expect(await cardIdsOf(a.id)).toEqual([laoshi.id]);
  });

  it("adds one card for a key repeated in one call, keeping the first", async () => {
    const deck = custom("A");
    await createDeck(db, deck, [], NOW);
    const result = await addWords(db, deck.id, [LAOSHI, { ...LAOSHI, english: "again" }], NOW);
    expect(result).toEqual({ added: 1, linked: 0 });
    expect((await db.cards.toArray()).map((c) => c.english)).toEqual(["teacher"]);
    expect(await db.deckCards.count()).toBe(1);
  });

  it("counts a word already in this deck as neither added nor linked, and changes nothing", async () => {
    const deck = custom("A");
    await createDeck(db, deck, [LAOSHI], NOW);
    expect(await addWords(db, deck.id, [LAOSHI, XUESHENG], NOW)).toEqual({ added: 1, linked: 0 });
    expect([await db.cards.count(), await db.deckCards.count()]).toEqual([2, 2]);
  });

  it("fails for a deck that doesn't exist, adding nothing", async () => {
    await expect(addWords(db, "nope", [LAOSHI], NOW)).rejects.toThrow(/nope/);
    expect([await db.cards.count(), await db.deckCards.count()]).toEqual([0, 0]);
  });

  it("refuses an HSK deck, adding nothing", async () => {
    const hsk = hskDeck();
    await createDeck(db, hsk, [LAOSHI], NOW);
    await expect(addWords(db, hsk.id, [XUESHENG], NOW)).rejects.toThrow(/HSK/);
    expect([await db.cards.count(), await db.deckCards.count()]).toEqual([1, 1]);
  });
});

describe("removeWords", () => {
  it("takes words out of the deck, deleting a card no other deck has, with its logs", async () => {
    const a = custom("A");
    const b = custom("B");
    await createDeck(db, a, [LAOSHI, XUESHENG], NOW);
    await createDeck(db, b, [LAOSHI], NOW);
    const laoshi = (await cardOf("老师"))!;
    const xuesheng = (await cardOf("学生"))!;
    await learn(laoshi.id);
    await learn(xuesheng.id);

    await removeWords(db, a.id, [laoshi.id, xuesheng.id]);

    expect(await cardIdsOf(a.id)).toEqual([]);
    expect(await db.cards.get(laoshi.id)).toBeDefined();
    expect(await db.reviewLogs.where("cardId").equals(laoshi.id).count()).toBe(1);
    expect(await db.cards.get(xuesheng.id)).toBeUndefined();
    expect(await db.reviewLogs.where("cardId").equals(xuesheng.id).count()).toBe(0);
  });

  it("leaves a card alone that isn't in this deck", async () => {
    const a = custom("A");
    const b = custom("B");
    await createDeck(db, a, [LAOSHI], NOW);
    await createDeck(db, b, [XUESHENG], NOW);
    const xuesheng = (await cardOf("学生"))!;
    await removeWords(db, a.id, [xuesheng.id]);
    expect(await db.cards.get(xuesheng.id)).toBeDefined();
    expect(await cardIdsOf(b.id)).toEqual([xuesheng.id]);
  });

  it("leaves a card alone that is in no deck at all", async () => {
    const a = custom("A");
    await createDeck(db, a, [LAOSHI], NOW);
    const loose = newCard(XUESHENG, NOW);
    await db.cards.add(loose);
    await removeWords(db, a.id, [loose.id]);
    expect(await db.cards.get(loose.id)).toBeDefined();
    expect(await cardIdsOf(a.id)).toHaveLength(1);
  });

  it("refuses an HSK deck, removing nothing", async () => {
    const hsk = hskDeck();
    await createDeck(db, hsk, [LAOSHI], NOW);
    const laoshi = (await cardOf("老师"))!;
    await expect(removeWords(db, hsk.id, [laoshi.id])).rejects.toThrow(/HSK/);
    expect([await db.cards.count(), await db.deckCards.count()]).toEqual([1, 1]);
  });
});

describe("deleteDeck", () => {
  it("deletes the deck and its cards no other deck has, with their logs; shared cards stay (AC16)", async () => {
    const a = custom("A");
    const b = custom("B");
    await createDeck(db, a, [LAOSHI, XUESHENG], NOW);
    await createDeck(db, b, [LAOSHI, ZHONGGUO], NOW);
    const laoshi = (await cardOf("老师"))!;
    const xuesheng = (await cardOf("学生"))!;
    await learn(laoshi.id);
    await learn(xuesheng.id);

    await deleteDeck(db, a.id);

    expect(await db.decks.get(a.id)).toBeUndefined();
    expect(await cardIdsOf(a.id)).toEqual([]);
    expect((await db.cards.toArray()).map((c) => c.hanzi).sort()).toEqual(["中国", "老师"].sort());
    expect(await db.reviewLogs.where("cardId").equals(laoshi.id).count()).toBe(1);
    expect(await db.reviewLogs.where("cardId").equals(xuesheng.id).count()).toBe(0);
    expect((await cardIdsOf(b.id)).length).toBe(2);
  });

  it("refuses an HSK deck, deleting nothing (AC16)", async () => {
    const hsk = hskDeck();
    await createDeck(db, hsk, [LAOSHI], NOW);
    await expect(deleteDeck(db, hsk.id)).rejects.toThrow(/HSK/);
    expect([await db.decks.count(), await db.cards.count(), await db.deckCards.count()]).toEqual([1, 1, 1]);
  });

  it("fails for a deck that doesn't exist", async () => {
    await expect(deleteDeck(db, "nope")).rejects.toThrow(/nope/);
  });
});

describe("deckWords", () => {
  it("lists a deck's cards, oldest first, saying which another deck also has", async () => {
    const food = custom("Food");
    const other = custom("Other");
    await createDeck(db, food, [LAOSHI, XUESHENG], NOW);
    await createDeck(db, other, [ZHONGGUO], new Date(NOW.getTime() + 1000));
    await addWords(db, food.id, [ZHONGGUO]);
    const words = await deckWords(db, food.id);
    expect(words.map((w) => [w.card.hanzi, w.shared])).toEqual([
      ["学生", false],
      ["老师", false],
      ["中国", true],
    ]);
  });

  it("is empty for a deck with no words, and fails for a deck that doesn't exist", async () => {
    const food = custom("Food");
    await createDeck(db, food, [], NOW);
    expect(await deckWords(db, food.id)).toEqual([]);
    await expect(deckWords(db, "nope")).rejects.toThrow("Deck nope not found");
  });
});

describe("updateDeck", () => {
  it("changes name, prompt mode, new-per-day and active", async () => {
    const deck = custom("A");
    await createDeck(db, deck, [], NOW);
    await updateDeck(db, deck.id, { name: "B", promptMode: "pinyin", newPerDay: 5, active: false });
    expect(await db.decks.get(deck.id)).toMatchObject({
      name: "B",
      promptMode: "pinyin",
      newPerDay: 5,
      active: false,
    });
  });

  it("fails for a deck that doesn't exist", async () => {
    await expect(updateDeck(db, "nope", { name: "B" })).rejects.toThrow(/nope/);
    expect(await db.decks.count()).toBe(0);
  });

  it.each([NaN, -1, 1.5, Infinity])("refuses new-per-day %s, changing nothing", async (newPerDay) => {
    const deck = custom("A");
    await createDeck(db, deck, [], NOW);
    await expect(updateDeck(db, deck.id, { name: "B", newPerDay })).rejects.toThrow(/new words per day/i);
    expect(await db.decks.get(deck.id)).toMatchObject({ name: "A", newPerDay: DEFAULT_NEW_PER_DAY });
  });

  it("allows a new-per-day of 0", async () => {
    const deck = custom("A");
    await createDeck(db, deck, [], NOW);
    await updateDeck(db, deck.id, { newPerDay: 0 });
    expect((await db.decks.get(deck.id))!.newPerDay).toBe(0);
  });

  it("refuses a blank name, and trims a name", async () => {
    const deck = custom("A");
    await createDeck(db, deck, [], NOW);
    await expect(updateDeck(db, deck.id, { name: "  " })).rejects.toThrow(/name/);
    await updateDeck(db, deck.id, { name: "  Food  " });
    expect((await db.decks.get(deck.id))!.name).toBe("Food");
  });

  it("lets an HSK deck change only prompt mode and active, not name or new-per-day", async () => {
    const hsk = hskDeck();
    await createDeck(db, hsk, [], NOW);
    await updateDeck(db, hsk.id, { promptMode: "english", active: false });
    await expect(updateDeck(db, hsk.id, { name: "Mine" })).rejects.toThrow(/HSK/);
    await expect(updateDeck(db, hsk.id, { newPerDay: 20 })).rejects.toThrow(/HSK/);
    expect(await db.decks.get(hsk.id)).toMatchObject({
      name: "HSK 1 · simplified",
      newPerDay: DEFAULT_NEW_PER_DAY,
      promptMode: "english",
      active: false,
    });
  });
});
