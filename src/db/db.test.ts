import "fake-indexeddb/auto";
import { Dexie } from "dexie";
import { afterEach, describe, expect, it } from "vitest";
import { createDb, type HanziDb } from "./db.ts";

let db: HanziDb;

afterEach(async () => {
  db.close();
  await db.delete();
});

describe("schema upgrade", () => {
  it("v1 → v2 gives existing cards a new-word schedule, due now", async () => {
    const name = `test-${crypto.randomUUID()}`;
    const v1 = new Dexie(name);
    v1.version(1).stores({
      decks: "id, kind, active",
      cards: "id, &key",
      deckCards: "[deckId+cardId], deckId, cardId",
    });
    await v1.table("cards").add({ id: "c1", key: "simplified|老师|lǎoshī", hanzi: "老师" });
    v1.close();

    const before = Date.now();
    db = createDb(name);
    const card = await db.cards.get("c1");
    expect(card?.fsrs.reps).toBe(0);
    expect(card?.fsrs.due.getTime()).toBeGreaterThanOrEqual(before);
    expect(card?.fsrs.due.getTime()).toBeLessThanOrEqual(Date.now());
    expect(await db.cards.where("fsrs.due").belowOrEqual(new Date()).count()).toBe(1);
    expect(await db.reviewLogs.count()).toBe(0);
  });
});
