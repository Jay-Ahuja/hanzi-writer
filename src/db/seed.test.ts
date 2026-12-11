import "fake-indexeddb/auto";
import { afterEach, describe, expect, it } from "vitest";
import { createDb, type HanziDb } from "./db.ts";
import { reset, seed, SAMPLE_WORDS } from "./seed.ts";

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

  it("reset empties every table", async () => {
    db = createDb(`test-${crypto.randomUUID()}`);
    await seed(db);
    await reset(db);
    for (const t of db.tables) expect(await t.count()).toBe(0);
  });
});
