import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { BACKUP_FORMAT, backupToJson, parseBackup, type Backup } from "../domain/backup.ts";
import { newDeck } from "../domain/deck.ts";
import { readFileSync } from "node:fs";
import { createDb, type HanziDb } from "./db.ts";
import { addWords, createDeck } from "./decks.ts";
import { loadDueQueue } from "./queue.ts";
import { readBackup, replaceAll } from "./backup.ts";
import { saveReview } from "./reviews.ts";
import { seed } from "./seed.ts";
import { getSettings, updateSettings } from "./settings.ts";

const NOW = new Date("2026-12-13T15:00:00Z");
const dbs: HanziDb[] = [];
let db: HanziDb;

function freshDb(): HanziDb {
  const d = createDb(`test-${crypto.randomUUID()}`);
  dbs.push(d);
  return d;
}

/** Every table, sorted, as stored: what an import must restore exactly. */
async function tables(d: HanziDb) {
  const byId = <T extends { id: string }>(rows: T[]) => rows.sort((a, b) => a.id.localeCompare(b.id));
  return {
    decks: byId(await d.decks.toArray()),
    cards: byId(await d.cards.toArray()),
    deckCards: (await d.deckCards.toArray()).sort((a, b) =>
      `${a.deckId}|${a.cardId}`.localeCompare(`${b.deckId}|${b.cardId}`),
    ),
    reviewLogs: byId(await d.reviewLogs.toArray()),
    charStats: (await d.charStats.toArray()).sort((a, b) => a.char.localeCompare(b.char)),
  };
}

beforeEach(async () => {
  db = freshDb();
  // Learned words with week-old reviews, one reviewed again today, a second deck sharing a card,
  // and a changed setting: every table and every kind of date has something in it.
  await seed(db, NOW, { reviews: true });
  const card = (await db.cards.toArray()).find((c) => c.hanzi === "老师")!;
  await saveReview(
    db,
    card.id,
    [
      { mistakes: 1, hinted: false },
      { mistakes: 0, hinted: false },
    ],
    NOW,
  );
  const other = newDeck({ name: "Classroom", kind: "custom", script: "simplified" }, NOW);
  await createDeck(db, other, []);
  await addWords(
    db,
    other.id,
    [{ script: "simplified", hanzi: "老师", pinyin: "lǎo shī", english: "teacher", contextNote: "" }],
    NOW,
  );
  await updateSettings(db, { strictness: "lenient", writingMode: "strokes", autoplay: false });
});

afterEach(async () => {
  for (const d of dbs.splice(0)) {
    d.close();
    await d.delete();
  }
});

async function exported(): Promise<string> {
  return backupToJson(await readBackup(db, NOW));
}

function parsed(text: string): Backup {
  const result = parseBackup(text);
  if (!result.ok) throw new Error(result.error);
  return result.backup;
}

/** The exported file as plain JSON, to break on purpose. */
async function exportedJson(): Promise<
  { [table: string]: Record<string, unknown>[] } & Record<string, unknown>
> {
  return JSON.parse(await exported());
}

function rejection(json: unknown): string {
  const result = parseBackup(typeof json === "string" ? json : JSON.stringify(json));
  if (result.ok) throw new Error("expected the backup to be rejected");
  return result.error;
}

describe("export then import (AC17)", () => {
  it("restores identical decks, cards, links, logs, character stats and settings on an empty database, dates as dates", async () => {
    const before = await tables(db);
    const target = freshDb();
    await replaceAll(target, parsed(await exported()));

    const after = await tables(target);
    expect(after).toEqual(before);
    expect(after.cards[0].fsrs.due).toBeInstanceOf(Date);
    expect(after.cards[0].createdAt).toBeInstanceOf(Date);
    const reviewed = after.cards.find((c) => c.hanzi === "老师")!;
    expect(reviewed.introducedAt).toBeInstanceOf(Date);
    expect(reviewed.fsrs.last_review).toBeInstanceOf(Date);
    expect(after.reviewLogs[0].reviewedAt).toBeInstanceOf(Date);
    expect(after.reviewLogs[0].before.due).toBeInstanceOf(Date);
    expect(after.decks[0].createdAt).toBeInstanceOf(Date);
    expect(after.charStats).toEqual([{ script: "simplified", char: "老", events: [NOW] }]);
    // Exporting counts as the last export: the imported copy was backed up at that moment.
    expect(await getSettings(target)).toEqual({
      strictness: "lenient",
      writingMode: "strokes",
      autoplay: false,
      lastExportAt: NOW,
    });
  });

  it("an imported database studies like the original (dates indexed as dates)", async () => {
    const target = freshDb();
    await replaceAll(target, parsed(await exported()));
    const ids = (q: Awaited<ReturnType<typeof loadDueQueue>>) => q.map((d) => d.card.id);
    expect(ids(await loadDueQueue(target, NOW))).toEqual(ids(await loadDueQueue(db, NOW)));
    expect((await loadDueQueue(target, NOW)).length).toBe(4); // 老师 was reviewed today
  });

  it("replaces everything already there, settings included", async () => {
    const target = freshDb();
    const old = newDeck({ name: "Old", kind: "custom", script: "traditional" }, NOW);
    await createDeck(target, old, [
      { script: "traditional", hanzi: "貓", pinyin: "māo", english: "cat", contextNote: "" },
    ]);
    await updateSettings(target, { strictness: "strict" });

    await replaceAll(target, parsed(await exported()));
    expect(await tables(target)).toEqual(await tables(db));
    expect((await getSettings(target)).strictness).toBe("lenient");
  });

  it("summarises the backup: decks, cards, reviews and the last review", async () => {
    const result = parseBackup(await exported());
    expect(result.ok && result.summary).toEqual({ decks: 2, cards: 5, reviews: 6, lastReviewAt: NOW });
  });

  // A file written by the format-1 app (2026-12-13). Never regenerate or edit it: learners' old
  // backups look like this, whatever format the app writes now (spec decision #66).
  it("imports a saved format-1 file: decks, cards, reviews and settings, with character stats from its reviews", async () => {
    const text = readFileSync(new URL("fixtures/backup-format-1.json", import.meta.url), "utf8");
    expect(JSON.parse(text).format).toBe(1);
    const target = freshDb();
    await replaceAll(target, parsed(text));

    expect((await target.decks.toArray()).map((d) => d.name).sort()).toEqual([
      "HSK 1 (traditional)",
      "HSK 1 sample",
    ]);
    const cards = await target.cards.toArray();
    // With the words HSK 1 lacked then, in its traditional deck (spec decisions #93, #94).
    const added = ["地", "乾", "還", "出", "歲"];
    expect(cards.map((c) => c.hanzi).sort()).toEqual(
      ["中国", "你好", "学生", "學生", "老师", "谢谢", ...added].sort(),
    );
    expect(cards.find((c) => c.hanzi === "學生")!.contextNote).toBe("(at school)");
    expect(await target.deckCards.count()).toBe(6 + added.length);
    const logs = await target.reviewLogs.orderBy("reviewedAt").toArray();
    expect(logs).toHaveLength(6);
    expect(logs[5]).toMatchObject({ reviewedAt: NOW, mistakes: [1, 0], hinted: true });
    // Writing modes and autoplay came later: a file without them gets the defaults.
    expect(await getSettings(target)).toEqual({
      strictness: "lenient",
      writingMode: "freehand",
      autoplay: true,
      lastExportAt: NOW,
    });
    // Format 1 has no character stats: 老's mistake comes from the review; its hint, logged for the
    // whole word, can't be given to a character.
    expect(await target.charStats.toArray()).toEqual([{ script: "simplified", char: "老", events: [NOW] }]);
    // Due dates came back as dates: the queue finds the four words not reviewed today, and the new ones.
    expect(await loadDueQueue(target, NOW)).toHaveLength(5 + added.length);
  });

  it("an import that fails part-way changes nothing", async () => {
    const target = freshDb();
    await seed(target, NOW); // five new words
    const before = await tables(target);
    const broken = parsed(await exported());
    // Past the checks: two cards with one key, which the database's unique index refuses.
    broken.cards[1] = { ...broken.cards[1], key: broken.cards[0].key };
    await expect(replaceAll(target, broken)).rejects.toThrow();
    expect(await tables(target)).toEqual(before);
    expect((await getSettings(target)).strictness).toBe("normal");
  });
});

describe("parseBackup refuses a file that isn't a valid backup", () => {
  it("not JSON", () => {
    expect(rejection("{ not json")).toMatch(/isn't a backup/i);
  });

  it("JSON that isn't a Morning Ink backup", () => {
    expect(rejection({ hello: "world" })).toMatch(/isn't a backup/i);
  });

  it("a backup from a newer version of the app", async () => {
    const json = await exportedJson();
    expect(rejection({ ...json, format: BACKUP_FORMAT + 1 })).toMatch(/newer version/i);
  });

  it("a date that isn't a date, naming where", async () => {
    const json = await exportedJson();
    (json.cards[2].fsrs as Record<string, unknown>).due = "soon";
    expect(rejection(json)).toMatch(/cards\[2\]\.fsrs\.due/);
  });

  it("a review log whose 'before' state has a bad date", async () => {
    const json = await exportedJson();
    (json.reviewLogs[0].before as Record<string, unknown>).due = 12;
    expect(rejection(json)).toMatch(/reviewLogs\[0\]\.before\.due/);
  });

  it("a card in no deck", async () => {
    const json = await exportedJson();
    const cardId = json.cards[3].id;
    json.deckCards = json.deckCards.filter((l) => l.cardId !== cardId);
    expect(rejection(json)).toMatch(/in no deck/i);
  });

  it("a deck link to a card that isn't there", async () => {
    const json = await exportedJson();
    json.deckCards.push({ deckId: json.decks[0].id, cardId: "missing" });
    expect(rejection(json)).toMatch(/deckCards\[\d+\].*missing/);
  });

  it("a review of a card that isn't there", async () => {
    const json = await exportedJson();
    json.reviewLogs[0].cardId = "missing";
    expect(rejection(json)).toMatch(/reviewLogs\[0\].*missing/);
  });

  it("two cards with the same word, script and reading", async () => {
    const json = await exportedJson();
    json.cards[1] = { ...json.cards[1], hanzi: json.cards[0].hanzi, pinyin: json.cards[0].pinyin };
    expect(rejection(json)).toMatch(/same word/i);
  });

  it("a deck whose new words per day isn't a whole number, 0 or more", async () => {
    const json = await exportedJson();
    json.decks[0].newPerDay = -1;
    expect(rejection(json)).toMatch(/decks\[0\].*new words per day/i);
  });

  it("an HSK deck whose id isn't its level and script's, or a custom deck with an HSK deck's id", async () => {
    const json = await exportedJson();
    const hsk = {
      ...json.decks[0],
      id: "hsk-1-simplified",
      kind: "hsk",
      hskLevel: 1,
      script: "simplified",
    };
    const asHsk = (deck: Record<string, unknown>) => {
      const copy = structuredClone(json);
      copy.deckCards = copy.deckCards.map((l) =>
        l.deckId === json.decks[0].id ? { ...l, deckId: deck.id } : l,
      );
      copy.decks[0] = deck;
      return copy;
    };
    expect(parseBackup(JSON.stringify(asHsk(hsk))).ok).toBe(true); // the matching id is accepted
    expect(rejection(asHsk({ ...hsk, id: "hsk-2-simplified" }))).toMatch(/decks\[0\].*hsk-1-simplified/);
    expect(rejection(asHsk({ ...hsk, kind: "custom", hskLevel: undefined }))).toMatch(
      /decks\[0\].*HSK deck's id/,
    );
  });

  it("a card in a deck of the other script", async () => {
    const json = await exportedJson();
    const link = json.deckCards[0];
    const card = json.cards.find((c) => c.id === link.cardId)!;
    card.script = "traditional";
    expect(rejection(json)).toMatch(/deckCards\[0\].*script/);
  });

  it("an unknown strictness", async () => {
    const json = await exportedJson();
    (json.settings as unknown as Record<string, unknown>).strictness = "loose";
    expect(rejection(json)).toMatch(/settings\.strictness/);
  });

  it("an unknown writing mode, though a format-2 file from before writing modes is fine", async () => {
    const json = await exportedJson();
    const settings = json.settings as unknown as Record<string, unknown>;
    settings.writingMode = "typed";
    expect(rejection(json)).toMatch(/settings\.writingMode/);
    settings.writingMode = null;
    expect(rejection(json)).toMatch(/settings\.writingMode/);
    delete settings.writingMode;
    expect(parsed(JSON.stringify(json)).settings.writingMode).toBe("freehand");
  });

  it("an autoplay that isn't true or false, though a file from before autoplay imports as On (AC43)", async () => {
    const json = await exportedJson();
    const settings = json.settings as unknown as Record<string, unknown>;
    expect(settings.autoplay).toBe(false); // exported as saved
    settings.autoplay = "off";
    expect(rejection(json)).toMatch(/settings\.autoplay/);
    settings.autoplay = null;
    expect(rejection(json)).toMatch(/settings\.autoplay/);
    delete settings.autoplay;
    expect(parsed(JSON.stringify(json)).settings.autoplay).toBe(true);
    // Imported over a device where it was off: On, as the file's default, not what was there.
    const target = freshDb();
    await updateSettings(target, { autoplay: false });
    await replaceAll(target, parsed(JSON.stringify(json)));
    expect((await getSettings(target)).autoplay).toBe(true);
  });

  it("character stats that are missing, twice for one character, or not dates", async () => {
    const json = await exportedJson();
    expect(json.format).toBe(2);
    expect(rejection({ ...json, charStats: undefined })).toMatch(/charStats is missing/);
    expect(rejection({ ...json, charStats: [json.charStats[0], json.charStats[0]] })).toMatch(
      /charStats\[1\].*appears twice/,
    );
    expect(rejection({ ...json, charStats: [{ ...json.charStats[0], events: ["soon"] }] })).toMatch(
      /charStats\[0\]\.events\[0\]/,
    );
    expect(rejection({ ...json, charStats: [{ ...json.charStats[0], char: "老师" }] })).toMatch(
      /charStats\[0\]\.char/,
    );
    // The same character in the other script is its own row.
    const both = [json.charStats[0], { ...json.charStats[0], script: "traditional" }];
    expect(parseBackup(JSON.stringify({ ...json, charStats: both })).ok).toBe(true);
  });

  it("a mistake count no one could make, rather than running out of memory on it", async () => {
    const json = await exportedJson();
    json.reviewLogs[0].mistakes = [1e10, 0];
    expect(rejection({ ...json, format: 1 })).toMatch(/reviewLogs\[0\]\.mistakes\[0\]/);
  });

  it("a format older than the first", async () => {
    expect(rejection({ ...(await exportedJson()), format: 0 })).toMatch(/format 0/);
  });

  it("a card whose stored key doesn't match its word: the key is recomputed, so it imports", async () => {
    const json = await exportedJson();
    json.cards[0].key = "stale";
    const backup = parsed(JSON.stringify(json));
    expect(backup.cards[0].key).not.toBe("stale");
    expect(backup.cards[0].key).toBe((await db.cards.get(backup.cards[0].id))!.key);
  });
});
