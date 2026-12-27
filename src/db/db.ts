import { Dexie, type EntityTable, type Table } from "dexie";
import { createEmptyCard, type Card as FsrsCard } from "ts-fsrs";
import { cardKey } from "../domain/card.ts";
import { charStatsFromReviews } from "../domain/charStats.ts";
import type { Grade } from "../domain/grade.ts";

export type { FsrsCard };

/**
 * Name of the app's IndexedDB database. Still the app's old name (Morning Ink since spec #87): a new
 * name would open an empty database and leave everyone's decks and progress behind.
 */
export const DB_NAME = "hanzi-writer";

/** The schema version this build opens: the last `version()` in createDb. */
export const SCHEMA_VERSION = 6;

export type Script = "simplified" | "traditional";
export type PromptMode = "english+pinyin" | "english" | "pinyin";
/** How closely writing must match the character to be accepted (spec decisions #31, #80). */
export type Strictness = "strict" | "normal" | "lenient";
/**
 * How characters are written from memory (spec decision #78): "freehand", the whole character on a
 * blank grid and then checked, or "strokes", each stroke checked as it is drawn.
 */
export type WritingMode = "freehand" | "strokes";

/** The learner's settings (spec Data: Settings). The study day's 04:00 start is fixed, not a setting. */
export interface Settings {
  strictness: Strictness;
  writingMode: WritingMode;
  /**
   * "Say words automatically" (spec 02): a new word as it appears and every word once written. Set by
   * the settings screen and by importing a backup, never cleared (a row from before it reads as true); a
   * session reads it once, as it starts.
   */
  autoplay: boolean;
  /** When the last backup was exported; null until the first one. */
  lastExportAt: Date | null;
}

/** The one stored settings row; a missing row means every default. */
export type SettingsRow = Settings & { id: "settings" };

export interface Deck {
  id: string;
  name: string;
  kind: "hsk" | "custom";
  hskLevel?: number;
  script: Script;
  promptMode: PromptMode;
  newPerDay: number;
  active: boolean;
  createdAt: Date;
}

export interface Card {
  id: string;
  /** `script|hanzi|canonical pinyin` (`cardKey`), unique. */
  key: string;
  script: Script;
  hanzi: string;
  pinyin: string;
  english: string;
  contextNote: string;
  /** Scheduling state, exactly as ts-fsrs returns it (due, stability, difficulty, reps, lapses, state, last_review, …). */
  fsrs: FsrsCard;
  /** Set by the first review; null while the card is a new word. */
  introducedAt: Date | null;
  createdAt: Date;
}

export interface DeckCard {
  deckId: string;
  cardId: string;
}

/** One review: a graded writing of a card. */
export interface ReviewLog {
  id: string;
  cardId: string;
  reviewedAt: Date;
  proposedGrade: Grade;
  finalGrade: Grade;
  overridden: boolean;
  /** Mistakes per character, in word order. */
  mistakes: number[];
  hinted: boolean;
  /** The card's FSRS state before this review, for undo. */
  before: FsrsCard;
}

/** When the learner made mistakes on a character or needed a hint, in any word (spec Data: CharStat). */
export interface CharStat {
  script: Script;
  char: string;
  /** One date per mistake and one per hinted writing, oldest first, from the last 90 days. */
  events: Date[];
}

export type HanziDb = Dexie & {
  decks: EntityTable<Deck, "id">;
  cards: EntityTable<Card, "id">;
  deckCards: EntityTable<DeckCard>;
  reviewLogs: EntityTable<ReviewLog, "id">;
  settings: EntityTable<SettingsRow, "id">;
  charStats: Table<CharStat, [Script, string]>;
};

/**
 * Open (and, on first use, create) the database. Schema changes go in a new `version()`, and only
 * add tables and indexes: an older tab's Dexie puts a dropped or changed one back when it opens
 * the database, before `watchForUpgrade` can refuse.
 */
export function createDb(name: string = DB_NAME): HanziDb {
  const db = new Dexie(name) as HanziDb;
  db.version(1).stores({
    decks: "id, kind, active",
    cards: "id, &key",
    deckCards: "[deckId+cardId], deckId, cardId",
  });
  db.version(2)
    .stores({
      cards: "id, &key, fsrs.due",
      reviewLogs: "id, cardId, reviewedAt",
    })
    .upgrade((tx) =>
      // Version 1 cards (dev sample data only) had no schedule: make them new words due now.
      tx
        .table("cards")
        .toCollection()
        .modify((c: Partial<Card>) => {
          c.fsrs ??= createEmptyCard(new Date());
        }),
    );
  // Version 3 (milestone 3): the queue reads new cards as keys only, in list order, by state and
  // due; and counts today's new words by introducedAt (null, for a new word, is left out of the index).
  db.version(3).stores({
    cards: "id, &key, fsrs.due, [fsrs.state+fsrs.due], introducedAt",
  });
  // Version 4 (spec decision #56): the key uses canonical pinyin. Recompute it; the unique index
  // fails the upgrade loudly if two cards would merge (none do in the HSK data).
  db.version(4)
    .stores({})
    .upgrade((tx) =>
      tx
        .table("cards")
        .toCollection()
        .modify((c: Card) => {
          c.key = cardKey(c.script, c.hanzi, c.pinyin);
        }),
    );
  // Version 5 (milestone 7): one settings row. A missing row reads as the defaults, so no data moves.
  db.version(5).stores({ settings: "id" });
  // Version 6 (milestone 8): mistakes and hints per character, filled from the reviews so far.
  db.version(SCHEMA_VERSION)
    .stores({ charStats: "[script+char]" })
    .upgrade(async (tx) => {
      const cards = (await tx.table("cards").toArray()) as Card[];
      const logs = (await tx.table("reviewLogs").toArray()) as ReviewLog[];
      await tx.table("charStats").bulkAdd(charStatsFromReviews(cards, logs, new Date()));
    });
  return db;
}

export function newId(): string {
  return crypto.randomUUID();
}
