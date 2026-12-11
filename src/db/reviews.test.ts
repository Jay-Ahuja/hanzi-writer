import "fake-indexeddb/auto";
import { createEmptyCard, fsrs, Rating } from "ts-fsrs";
import { afterEach, describe, expect, it } from "vitest";
import { createDb, type HanziDb } from "./db.ts";
import { countDue, nextDueCard, saveReview } from "./reviews.ts";
import { seed, SAMPLE_WORDS } from "./seed.ts";

const T0 = new Date("2026-12-10T10:00:00Z");
const LATER = new Date("2026-12-10T10:01:00Z");

let db: HanziDb;
const name = () => `test-${crypto.randomUUID()}`;

afterEach(async () => {
  db.close();
  await db.delete();
});

async function cardFor(hanzi: string) {
  const card = await db.cards.filter((c) => c.hanzi === hanzi).first();
  if (!card) throw new Error(`no card ${hanzi}`);
  return card;
}

describe("nextDueCard", () => {
  it("returns the earliest due card, starting with 老师 in the seed deck", async () => {
    db = createDb(name());
    await seed(db, T0);
    const next = await nextDueCard(db, LATER);
    expect(next?.card.hanzi).toBe(SAMPLE_WORDS[0].hanzi);
    expect(next?.deck.name).toBe("HSK 1 sample");
  });

  it("leaves out the cards the session asked to skip", async () => {
    db = createDb(name());
    await seed(db, T0);
    const laoshi = await cardFor("老师");
    expect((await nextDueCard(db, LATER, new Set([laoshi.id])))?.card.hanzi).toBe(SAMPLE_WORDS[1].hanzi);
    expect(await countDue(db, LATER, new Set([laoshi.id]))).toBe(SAMPLE_WORDS.length - 1);
  });

  it("skips cards whose only deck is inactive", async () => {
    db = createDb(name());
    await seed(db, T0);
    await db.decks.toCollection().modify({ active: false });
    expect(await nextDueCard(db, LATER)).toBeUndefined();
    expect(await countDue(db, LATER)).toBe(0);
  });

  it("counts due cards in active decks, dropping one once it is graded", async () => {
    db = createDb(name());
    await seed(db, T0);
    expect(await countDue(db, LATER)).toBe(SAMPLE_WORDS.length);
    const card = await cardFor("老师");
    await saveReview(
      db,
      card.id,
      [
        { mistakes: 0, hinted: false },
        { mistakes: 0, hinted: false },
      ],
      LATER,
    );
    expect(await countDue(db, LATER)).toBe(SAMPLE_WORDS.length - 1);
  });

  it("returns undefined when nothing is due", async () => {
    db = createDb(name());
    await seed(db, T0);
    expect(await nextDueCard(db, new Date(T0.getTime() - 60_000))).toBeUndefined();
  });
});

describe("saveReview", () => {
  it("updates the card's FSRS state with ts-fsrs and writes a ReviewLog", async () => {
    db = createDb(name());
    await seed(db, T0);
    const before = await cardFor("老师");

    await saveReview(
      db,
      before.id,
      [
        { mistakes: 0, hinted: false },
        { mistakes: 1, hinted: false },
      ],
      LATER,
    );

    const after = await cardFor("老师");
    const expected = fsrs().next(before.fsrs, LATER, Rating.Hard).card;
    expect(after.fsrs).toEqual(expected);
    expect(after.fsrs.due.getTime()).toBeGreaterThan(LATER.getTime());
    expect(after.introducedAt).toEqual(LATER);

    const logs = await db.reviewLogs.where("cardId").equals(before.id).toArray();
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      cardId: before.id,
      reviewedAt: LATER,
      proposedGrade: "hard",
      finalGrade: "hard",
      overridden: false,
      mistakes: [0, 1],
      hinted: false,
      before: before.fsrs,
    });
  });

  it("keeps the new due date after the database is reopened", async () => {
    const dbName = name();
    db = createDb(dbName);
    await seed(db, T0);
    const card = await cardFor("老师");
    await saveReview(
      db,
      card.id,
      [
        { mistakes: 0, hinted: false },
        { mistakes: 0, hinted: false },
      ],
      LATER,
    );
    const savedDue = (await cardFor("老师")).fsrs.due;
    db.close();

    db = createDb(dbName);
    const reopened = await cardFor("老师");
    expect(reopened.fsrs.due).toEqual(savedDue);
    expect(reopened.fsrs.due.getTime()).toBeGreaterThan(LATER.getTime());
    expect((await nextDueCard(db, LATER))?.card.hanzi).toBe(SAMPLE_WORDS[1].hanzi);
  });

  it("keeps introducedAt from the first review", async () => {
    db = createDb(name());
    await seed(db, T0);
    const card = await cardFor("老师");
    const clean = [
      { mistakes: 0, hinted: false },
      { mistakes: 0, hinted: false },
    ];
    await saveReview(db, card.id, clean, LATER);
    await saveReview(db, card.id, clean, new Date(LATER.getTime() + 3_600_000));
    expect((await cardFor("老师")).introducedAt).toEqual(LATER);
  });

  it("rejects an unknown card and writes nothing", async () => {
    db = createDb(name());
    await seed(db, T0);
    await expect(saveReview(db, "missing", [{ mistakes: 0, hinted: false }], LATER)).rejects.toThrow(
      /not found/,
    );
    expect(await db.reviewLogs.count()).toBe(0);
  });

  it("rejects an attempt whose character count doesn't match the word, changing nothing", async () => {
    db = createDb(name());
    await seed(db, T0);
    const card = await cardFor("老师");
    await expect(saveReview(db, card.id, [{ mistakes: 0, hinted: false }], LATER)).rejects.toThrow(
      /2 characters/,
    );
    expect(await db.reviewLogs.count()).toBe(0);
    expect((await cardFor("老师")).fsrs).toEqual(card.fsrs);
  });
});

describe("seed", () => {
  it("makes every seeded card new and due at the seed time, in word order", async () => {
    db = createDb(name());
    await seed(db, T0);
    const cards = await db.cards.orderBy("fsrs.due").toArray();
    expect(cards.map((c) => c.hanzi)).toEqual(SAMPLE_WORDS.map((w) => w.hanzi));
    for (const c of cards) {
      expect(c.fsrs.reps).toBe(0);
      expect(c.fsrs.due.getTime()).toBeLessThanOrEqual(T0.getTime());
    }
    expect(createEmptyCard(T0).state).toBe(cards[0].fsrs.state);
  });
});
