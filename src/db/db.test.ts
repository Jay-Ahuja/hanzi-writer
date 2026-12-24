import "fake-indexeddb/auto";
import { Dexie } from "dexie";
import { createEmptyCard, State } from "ts-fsrs";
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
    await v1.table("cards").add({
      id: "c1",
      key: "simplified|老师|lǎoshī",
      script: "simplified",
      hanzi: "老师",
      pinyin: "lǎoshī",
    });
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

  it("v3 → v4 rekeys cards by canonical pinyin and keeps id, display pinyin and progress", async () => {
    const name = `test-${crypto.randomUUID()}`;
    const v3 = new Dexie(name);
    v3.version(3).stores({
      decks: "id, kind, active",
      cards: "id, &key, fsrs.due, [fsrs.state+fsrs.due], introducedAt",
      deckCards: "[deckId+cardId], deckId, cardId",
      reviewLogs: "id, cardId, reviewedAt",
    });
    const fsrs = { ...createEmptyCard(new Date("2026-12-01T00:00:00Z")), reps: 3, state: State.Review };
    const introducedAt = new Date("2026-11-20T00:00:00Z");
    await v3.table("cards").bulkAdd([
      {
        id: "c1",
        key: "simplified|西安|Xī'ān",
        script: "simplified",
        hanzi: "西安",
        pinyin: "Xī'ān",
        fsrs,
        introducedAt,
      },
      {
        id: "c2",
        key: "traditional|老師|lǎoshī",
        script: "traditional",
        hanzi: "老師",
        pinyin: "lǎoshī",
        fsrs,
        introducedAt,
      },
    ]);
    v3.close();

    db = createDb(name);
    const c1 = await db.cards.get("c1");
    expect(c1?.key).toBe("simplified|西安|xīān");
    expect(c1?.pinyin).toBe("Xī'ān");
    expect(c1?.fsrs.reps).toBe(3);
    expect(c1?.fsrs.state).toBe(State.Review);
    expect(c1?.introducedAt).toEqual(introducedAt);
    expect((await db.cards.where("key").equals("simplified|西安|xīān").first())?.id).toBe("c1");
    expect((await db.cards.get("c2"))?.key).toBe("traditional|老師|lǎoshī");
  });

  it("v3 → v4 fails to open, changing nothing, when two cards would get one key", async () => {
    const name = `test-${crypto.randomUUID()}`;
    const v3 = new Dexie(name);
    v3.version(3).stores({
      decks: "id, kind, active",
      cards: "id, &key, fsrs.due, [fsrs.state+fsrs.due], introducedAt",
      deckCards: "[deckId+cardId], deckId, cardId",
      reviewLogs: "id, cardId, reviewedAt",
    });
    const card = { script: "simplified", hanzi: "老师", fsrs: createEmptyCard(new Date()) };
    await v3.table("cards").bulkAdd([
      { ...card, id: "c1", key: "simplified|老师|lǎoshī", pinyin: "lǎoshī" },
      { ...card, id: "c2", key: "simplified|老师|lǎo shī", pinyin: "lǎo shī" },
    ]);
    v3.close();

    db = createDb(name);
    await expect(db.open()).rejects.toThrow();
    db.close();
    const after = new Dexie(name);
    await after.open();
    expect(after.verno).toBe(3);
    expect(await after.table("cards").count()).toBe(2);
    after.close();
  });

  it("v4 → v5 adds an empty settings table and keeps cards, links and logs", async () => {
    const name = `test-${crypto.randomUUID()}`;
    const v4 = new Dexie(name);
    v4.version(4).stores({
      decks: "id, kind, active",
      cards: "id, &key, fsrs.due, [fsrs.state+fsrs.due], introducedAt",
      deckCards: "[deckId+cardId], deckId, cardId",
      reviewLogs: "id, cardId, reviewedAt",
    });
    await v4.table("cards").add({
      id: "c1",
      key: "simplified|老师|lǎoshī",
      script: "simplified",
      hanzi: "老师",
      pinyin: "lǎoshī",
      fsrs: { ...createEmptyCard(new Date()), reps: 2 },
    });
    await v4.table("deckCards").add({ deckId: "d1", cardId: "c1" });
    await v4.table("reviewLogs").add({
      id: "l1",
      cardId: "c1",
      reviewedAt: new Date(),
      mistakes: [0, 0],
      hinted: false,
    });
    v4.close();

    db = createDb(name);
    expect((await db.cards.get("c1"))?.fsrs.reps).toBe(2);
    expect(await db.deckCards.count()).toBe(1);
    expect(await db.reviewLogs.count()).toBe(1);
    expect(await db.settings.count()).toBe(0);
  });

  it("v5 → v6 fills character stats from the reviews of the last 90 days and keeps everything else", async () => {
    const name = `test-${crypto.randomUUID()}`;
    const v5 = new Dexie(name);
    v5.version(5).stores({
      decks: "id, kind, active",
      cards: "id, &key, fsrs.due, [fsrs.state+fsrs.due], introducedAt",
      deckCards: "[deckId+cardId], deckId, cardId",
      reviewLogs: "id, cardId, reviewedAt",
      settings: "id",
    });
    await v5.table("cards").add({
      id: "c1",
      key: "simplified|老师|lǎoshī",
      script: "simplified",
      hanzi: "老师",
      pinyin: "lǎoshī",
      fsrs: { ...createEmptyCard(new Date()), reps: 2 },
    });
    const day = 24 * 60 * 60 * 1000;
    const recent = new Date(Date.now() - 2 * day);
    const review = { cardId: "c1", mistakes: [0, 2], hinted: false };
    await v5.table("reviewLogs").bulkAdd([
      { ...review, id: "l1", reviewedAt: new Date(Date.now() - 100 * day) },
      { ...review, id: "l2", reviewedAt: recent },
    ]);
    await v5.table("settings").add({ id: "settings", strictness: "strict", lastExportAt: null });
    v5.close();

    db = createDb(name);
    expect(await db.charStats.toArray()).toEqual([
      { script: "simplified", char: "师", events: [recent, recent] },
    ]);
    expect((await db.cards.get("c1"))?.fsrs.reps).toBe(2);
    expect(await db.reviewLogs.count()).toBe(2);
    expect((await db.settings.get("settings"))?.strictness).toBe("strict");
    expect(db.verno).toBe(6);
  });
});
