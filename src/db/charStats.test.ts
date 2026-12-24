import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDb, type HanziDb } from "./db.ts";
import { loadWeakCharacters } from "./charStats.ts";
import { deleteDeck } from "./decks.ts";
import { saveReview, undoReview } from "./reviews.ts";
import { seed } from "./seed.ts";

const NOW = new Date("2026-12-20T15:00:00Z");
const EARLIER = new Date("2026-12-19T15:00:00Z");
let db: HanziDb;

beforeEach(async () => {
  db = createDb(`test-${crypto.randomUUID()}`);
  await seed(db, EARLIER, { reviews: true });
});

afterEach(async () => {
  db.close();
  await db.delete();
});

const idOf = async (hanzi: string) => (await db.cards.filter((c) => c.hanzi === hanzi).first())!.id;
const stats = async () =>
  Object.fromEntries((await db.charStats.toArray()).map((s) => [`${s.script} ${s.char}`, s.events]));

describe("character stats", () => {
  it("saving a review records each character's mistakes and hint; clean characters get nothing", async () => {
    await saveReview(
      db,
      await idOf("老师"),
      [
        { mistakes: 2, hinted: true },
        { mistakes: 0, hinted: false },
      ],
      NOW,
    );
    expect(await stats()).toEqual({ "simplified 老": [NOW, NOW, NOW] });
  });

  it("a word that repeats a character counts both writings of it", async () => {
    await saveReview(
      db,
      await idOf("谢谢"),
      [
        { mistakes: 1, hinted: false },
        { mistakes: 1, hinted: true },
      ],
      NOW,
    );
    expect(await stats()).toEqual({ "simplified 谢": [NOW, NOW, NOW] });
  });

  it("undo takes back that review's marks and keeps earlier ones", async () => {
    const id = await idOf("老师");
    const slip = [
      { mistakes: 1, hinted: false },
      { mistakes: 0, hinted: false },
    ];
    await saveReview(db, id, slip, EARLIER);
    const log = await saveReview(
      db,
      id,
      [
        { mistakes: 1, hinted: true },
        { mistakes: 3, hinted: true },
      ],
      NOW,
    );
    expect(Object.keys(await stats()).sort()).toEqual(["simplified 师", "simplified 老"]);
    await undoReview(db, log.id);
    expect(await stats()).toEqual({ "simplified 老": [EARLIER] });
  });

  it("a review that can't be saved records nothing", async () => {
    await expect(saveReview(db, await idOf("老师"), [{ mistakes: 2, hinted: false }], NOW)).rejects.toThrow();
    expect(await stats()).toEqual({});
  });

  it("if the stats can't be written, the review isn't saved either", async () => {
    const id = await idOf("老师");
    const before = await db.cards.get(id);
    db.charStats.hook("creating", () => {
      throw new Error("disk full");
    });
    const slip = [
      { mistakes: 1, hinted: false },
      { mistakes: 0, hinted: false },
    ];
    await expect(saveReview(db, id, slip, NOW)).rejects.toThrow("disk full");
    expect(await db.cards.get(id)).toEqual(before);
    expect(await db.reviewLogs.where("cardId").equals(id).count()).toBe(1); // the seed's
  });

  it("deleting a deck keeps its characters' stats", async () => {
    const slip = [
      { mistakes: 1, hinted: false },
      { mistakes: 0, hinted: false },
    ];
    await saveReview(db, await idOf("老师"), slip, NOW);
    await deleteDeck(db, (await db.decks.toArray())[0].id);
    expect(await db.cards.count()).toBe(0);
    expect((await loadWeakCharacters(db, NOW)).map((w) => [w.char, w.count])).toEqual([["老", 1]]);
  });
});
