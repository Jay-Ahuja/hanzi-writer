import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { newDeck } from "../domain/deck.ts";
import { createDb, type HanziDb } from "./db.ts";
import { addWords, createDeck, setDeckActive } from "./decks.ts";
import { saveReview, undoReview } from "./reviews.ts";
import { seed, SAMPLE_DECK_NAME } from "./seed.ts";
import { loadStats } from "./stats.ts";

const NOW = new Date("2026-12-20T12:00:00");
const CLEAN = [
  { mistakes: 0, hinted: false },
  { mistakes: 0, hinted: false },
];
let db: HanziDb;

beforeEach(() => {
  db = createDb(`test-${crypto.randomUUID()}`);
});

afterEach(async () => {
  db.close();
  await db.delete();
});

const word = (hanzi: string, pinyin: string) => ({
  script: "simplified" as const,
  hanzi,
  pinyin,
  english: "x",
  contextNote: "",
});
const idOf = async (hanzi: string) => (await db.cards.filter((c) => c.hanzi === hanzi).first())!.id;
const learned = async () =>
  Object.fromEntries((await loadStats(db, NOW)).decks.map((d) => [d.name, `${d.learned}/${d.words}`]));

describe("loadStats (AC23)", () => {
  it("counts the words learned per deck: reviewed at least once, a shared word in each of its decks", async () => {
    await seed(db, NOW); // five new words
    const other = newDeck({ name: "Classroom", kind: "custom", script: "simplified" }, NOW);
    await createDeck(db, other, []);
    await addWords(db, other.id, [word("老师", "lǎoshī"), word("黑板", "hēibǎn")], NOW);
    expect(await learned()).toEqual({ [SAMPLE_DECK_NAME]: "0/5", Classroom: "0/2" });

    const log = await saveReview(db, await idOf("老师"), CLEAN, NOW);
    expect(await learned()).toEqual({ [SAMPLE_DECK_NAME]: "1/5", Classroom: "1/2" });
    await undoReview(db, log.id);
    expect(await learned()).toEqual({ [SAMPLE_DECK_NAME]: "0/5", Classroom: "0/2" });
  });

  it("forecasts learned words of active decks, each once; new words aren't due", async () => {
    await seed(db, NOW, { reviews: true }); // five due now
    const other = newDeck({ name: "Classroom", kind: "custom", script: "simplified" }, NOW);
    await createDeck(db, other, []);
    await addWords(db, other.id, [word("老师", "lǎoshī"), word("黑板", "hēibǎn")], NOW);
    expect((await loadStats(db, NOW)).forecast.map((d) => d.due)).toEqual([5, 0, 0, 0, 0, 0, 0]);

    const sample = (await db.decks.toArray()).find((d) => d.name === SAMPLE_DECK_NAME)!;
    await setDeckActive(db, sample.id, false);
    expect((await loadStats(db, NOW)).forecast[0].due).toBe(1); // 老师, through Classroom
  });

  it("reports today's reviews, the streak and overrides from the review logs", async () => {
    await seed(db, NOW, { reviews: true }); // a week ago: five reviews, all graded Easy over Good
    await saveReview(db, await idOf("老师"), CLEAN, NOW);
    expect(await loadStats(db, NOW)).toMatchObject({ today: 1, streak: 1, reviews: 6, overridden: 5 });
  });

  it("with nothing saved there is nothing to count", async () => {
    expect(await loadStats(db, NOW)).toMatchObject({ today: 0, streak: 0, reviews: 0, decks: [] });
  });
});
