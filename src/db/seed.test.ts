import "fake-indexeddb/auto";
import { afterEach, describe, expect, it } from "vitest";
import { createDb, type HanziDb } from "./db.ts";
import { State } from "ts-fsrs";
import { reset, seed, SAMPLE_WORDS } from "./seed.ts";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

let db: HanziDb;

afterEach(async () => {
  db.close();
  await db.delete();
});

describe("seed", () => {
  it("fills a brand-new database with one deck and its words", async () => {
    db = createDb(`test-${crypto.randomUUID()}`);
    await seed(db);
    expect(await db.decks.count()).toBe(1);
    expect(await db.cards.count()).toBe(SAMPLE_WORDS.length);
    expect(await db.deckCards.count()).toBe(SAMPLE_WORDS.length);
  });

  it("replaces existing data instead of duplicating it", async () => {
    db = createDb(`test-${crypto.randomUUID()}`);
    await seed(db);
    await seed(db);
    expect(await db.decks.count()).toBe(1);
    expect(await db.cards.count()).toBe(SAMPLE_WORDS.length);
  });

  it("by default makes every word new and due now, never introduced, with no reviews", async () => {
    db = createDb(`test-${crypto.randomUUID()}`);
    const now = new Date("2026-12-11T10:00:00");
    await seed(db, now);
    const cards = await db.cards.toArray();
    expect(cards.map((c) => c.fsrs.state)).toEqual(SAMPLE_WORDS.map(() => State.New));
    expect(cards.every((c) => c.introducedAt === null && c.fsrs.due <= now)).toBe(true);
    expect(await db.reviewLogs.count()).toBe(0);
  });

  it("with reviews: every word is learned a week ago and due now, in list order, with one review each", async () => {
    db = createDb(`test-${crypto.randomUUID()}`);
    const now = new Date("2026-12-11T10:00:00");
    await seed(db, now, { reviews: true });
    const cards = await db.cards.orderBy("fsrs.due").toArray();
    expect(cards.map((c) => c.hanzi)).toEqual(SAMPLE_WORDS.map((w) => w.hanzi));
    for (const c of cards) {
      expect(c.fsrs.state).toBe(State.Review);
      expect(c.fsrs.due.getTime()).toBeLessThanOrEqual(now.getTime());
      expect(c.introducedAt).toEqual(new Date(now.getTime() - WEEK_MS));
      expect(c.createdAt).toEqual(c.introducedAt); // never learned before it existed
    }
    const logs = await db.reviewLogs.toArray();
    expect(logs.map((l) => l.cardId).sort()).toEqual(cards.map((c) => c.id).sort());
    expect(logs.every((l) => l.before.state === State.New && l.before.due <= l.reviewedAt)).toBe(true);
  });

  it("reset empties every table", async () => {
    db = createDb(`test-${crypto.randomUUID()}`);
    await seed(db);
    await reset(db);
    for (const t of db.tables) expect(await t.count()).toBe(0);
  });
});
