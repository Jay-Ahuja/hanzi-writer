import type { Card, CharStat, Deck, DeckCard, FsrsCard, ReviewLog, Settings } from "../db/db.ts";
import { cardKey, charactersOf } from "./card.ts";
import { charStatKey, charStatsFromReviews } from "./charStats.ts";
import { deckSettingsErrors } from "./deck.ts";
import { HSK_LEVELS, hskDeckId } from "./hsk.ts";
import { PROMPT_MODES } from "./prompt.ts";
import { DEFAULT_SETTINGS, STRICTNESS_LEVELS, WRITING_MODES } from "./settings.ts";

/**
 * The backup file's format (spec Flow 5). Bump it when the file's shape changes, and keep reading
 * the older formats (spec decision #66). Format 2 added character stats; for a format-1 file they
 * are worked out from its reviews.
 */
export const BACKUP_FORMAT = 2;

/** Everything the learner has, as one file: every table and the settings. */
export interface Backup {
  /** The app's old name, kept so backups move between versions from before and after the rename (#87). */
  app: "hanzi-writer";
  format: number;
  exportedAt: Date;
  decks: Deck[];
  cards: Card[];
  deckCards: DeckCard[];
  reviewLogs: ReviewLog[];
  charStats: CharStat[];
  settings: Settings;
}

/** What an import would bring in, shown before the learner confirms (Flow 5 step 2). */
export interface BackupSummary {
  decks: number;
  cards: number;
  reviews: number;
  lastReviewAt: Date | null;
}

export type ParsedBackup =
  { ok: true; backup: Backup; summary: BackupSummary } | { ok: false; error: string };

/** The file's text. Dates become ISO strings; parseBackup turns them back into dates. */
export function backupToJson(backup: Backup): string {
  return JSON.stringify(backup);
}

/** `morning-ink-backup-YYYY-MM-DD.json`, dated by the device's local day. */
export function backupFileName(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `morning-ink-backup-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.json`;
}

export function summarizeBackup(b: Backup): BackupSummary {
  let last: Date | null = null;
  for (const l of b.reviewLogs) if (!last || l.reviewedAt > last) last = l.reviewedAt;
  return { decks: b.decks.length, cards: b.cards.length, reviews: b.reviewLogs.length, lastReviewAt: last };
}

/** A reason the file can't be imported, with where in the file it is. */
class Invalid extends Error {}

const NOT_A_BACKUP = "This file isn't a backup from Morning Ink.";

/**
 * Read a backup file's text: check its format and every record's shape, turn dates back into
 * dates, recompute each card's key, and check that it hangs together (unique ids and keys, every
 * link and review pointing at something that exists, every card in a deck). The result is safe
 * to hand to `replaceAll`; a refusal says what is wrong and where.
 */
export function parseBackup(text: string): ParsedBackup {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, error: NOT_A_BACKUP };
  }
  if (!isRecord(json) || json.app !== "hanzi-writer") return { ok: false, error: NOT_A_BACKUP };
  if (typeof json.format === "number" && json.format > BACKUP_FORMAT) {
    return {
      ok: false,
      error: `This backup is from a newer version of the app (format ${json.format}). Update the app, then import it again.`,
    };
  }
  try {
    if (json.format !== 1 && json.format !== BACKUP_FORMAT)
      throw new Invalid(`format ${String(json.format)} isn't one this app reads`);
    const exportedAt = date(json.exportedAt, "exportedAt");
    const cards = list(json.cards, "cards", readCard);
    const reviewLogs = list(json.reviewLogs, "reviewLogs", readReviewLog);
    const backup: Backup = {
      app: "hanzi-writer",
      format: BACKUP_FORMAT,
      exportedAt,
      decks: list(json.decks, "decks", readDeck),
      cards,
      deckCards: list(json.deckCards, "deckCards", readDeckCard),
      reviewLogs,
      charStats:
        json.format === 1
          ? charStatsFromReviews(cards, reviewLogs, exportedAt)
          : list(json.charStats, "charStats", readCharStat),
      settings: readSettings(json.settings, "settings"),
    };
    checkIntegrity(backup);
    return { ok: true, backup, summary: summarizeBackup(backup) };
  } catch (e) {
    if (!(e instanceof Invalid)) throw e;
    return { ok: false, error: `This file isn't a valid backup: ${e.message}.` };
  }
}

function checkIntegrity(b: Backup): void {
  const deckIds = unique(b.decks, "decks", (d) => d.id, "id");
  // Deck and card ids share one map below; a clash would mix up their scripts.
  b.cards.forEach((c, i) => {
    if (deckIds.has(c.id)) throw new Invalid(`cards[${i}]: id ${c.id} is also a deck's`);
  });
  const cardIds = unique(b.cards, "cards", (c) => c.id, "id");
  unique(b.reviewLogs, "reviewLogs", (l) => l.id, "id");
  unique(b.charStats, "charStats", charStatKey, "character");
  const keys = new Map<string, number>();
  b.cards.forEach((c, i) => {
    const j = keys.get(c.key);
    if (j !== undefined) {
      throw new Invalid(`cards[${i}] (${c.hanzi}) is the same word, script and reading as cards[${j}]`);
    }
    keys.set(c.key, i);
  });
  const linked = new Set<string>();
  unique(b.deckCards, "deckCards", (l) => `${l.deckId}|${l.cardId}`, "link");
  const scriptOf = new Map<string, string>([...b.decks, ...b.cards].map((r) => [r.id, r.script]));
  b.deckCards.forEach((l, i) => {
    if (!deckIds.has(l.deckId)) throw new Invalid(`deckCards[${i}]: deck ${l.deckId} is missing`);
    if (!cardIds.has(l.cardId)) throw new Invalid(`deckCards[${i}]: card ${l.cardId} is missing`);
    if (scriptOf.get(l.deckId) !== scriptOf.get(l.cardId)) {
      throw new Invalid(`deckCards[${i}]: the card's script isn't its deck's`);
    }
    linked.add(l.cardId);
  });
  b.cards.forEach((c, i) => {
    if (!linked.has(c.id)) throw new Invalid(`cards[${i}] (${c.hanzi}) is in no deck`);
  });
  b.reviewLogs.forEach((l, i) => {
    if (!cardIds.has(l.cardId)) throw new Invalid(`reviewLogs[${i}]: card ${l.cardId} is missing`);
  });
}

function unique<T>(rows: T[], path: string, id: (row: T) => string, what: string): Set<string> {
  const seen = new Set<string>();
  rows.forEach((row, i) => {
    const v = id(row);
    if (seen.has(v)) throw new Invalid(`${path}[${i}]: ${what} ${v} appears twice`);
    seen.add(v);
  });
  return seen;
}

// Record readers: each returns a clean record with only the known fields, or throws Invalid
// naming the field. Every date in the file is read by `date`, so none stays a string.

function readDeck(v: unknown, path: string): Deck {
  const r = record(v, path);
  const kind = oneOf(r.kind, `${path}.kind`, ["hsk", "custom"] as const);
  const deck: Deck = {
    id: text(r.id, `${path}.id`),
    name: text(r.name, `${path}.name`),
    kind,
    script: oneOf(r.script, `${path}.script`, ["simplified", "traditional"] as const),
    promptMode: oneOf(
      r.promptMode,
      `${path}.promptMode`,
      PROMPT_MODES.map((m) => m.mode),
    ),
    newPerDay: number(r.newPerDay, `${path}.newPerDay`),
    active: bool(r.active, `${path}.active`),
    createdAt: date(r.createdAt, `${path}.createdAt`),
  };
  // Home and activateHskDeck find an HSK deck by its id (hskDeckId), so the id must be its own,
  // and no custom deck may hold one.
  const hskIds = HSK_LEVELS.map((n) => hskDeckId(n, deck.script));
  if (kind === "hsk") {
    deck.hskLevel = oneOf(r.hskLevel, `${path}.hskLevel`, HSK_LEVELS);
    const id = hskDeckId(deck.hskLevel, deck.script);
    if (deck.id !== id)
      throw new Invalid(`${path}: an HSK ${deck.hskLevel} ${deck.script} deck must have id ${id}`);
  } else if (hskIds.includes(deck.id)) {
    throw new Invalid(`${path}: a custom deck can't have an HSK deck's id (${deck.id})`);
  }
  const errors = Object.values(deckSettingsErrors(deck));
  if (errors.length) throw new Invalid(`${path} (${deck.name}): ${errors.join(", ")}`);
  return deck;
}

function readCard(v: unknown, path: string): Card {
  const r = record(v, path);
  const script = oneOf(r.script, `${path}.script`, ["simplified", "traditional"] as const);
  const hanzi = text(r.hanzi, `${path}.hanzi`);
  const pinyin = text(r.pinyin, `${path}.pinyin`, { blank: true });
  return {
    id: text(r.id, `${path}.id`),
    // Recomputed, not trusted: the key is derived from the word (spec decision #56).
    key: cardKey(script, hanzi, pinyin),
    script,
    hanzi,
    pinyin,
    english: text(r.english, `${path}.english`, { blank: true }),
    contextNote: text(r.contextNote, `${path}.contextNote`, { blank: true }),
    fsrs: readFsrs(r.fsrs, `${path}.fsrs`),
    introducedAt: r.introducedAt === null ? null : date(r.introducedAt, `${path}.introducedAt`),
    createdAt: date(r.createdAt, `${path}.createdAt`),
  };
}

function readDeckCard(v: unknown, path: string): DeckCard {
  const r = record(v, path);
  return { deckId: text(r.deckId, `${path}.deckId`), cardId: text(r.cardId, `${path}.cardId`) };
}

const GRADES = ["again", "hard", "good", "easy"] as const;

function readReviewLog(v: unknown, path: string): ReviewLog {
  const r = record(v, path);
  return {
    id: text(r.id, `${path}.id`),
    cardId: text(r.cardId, `${path}.cardId`),
    reviewedAt: date(r.reviewedAt, `${path}.reviewedAt`),
    proposedGrade: oneOf(r.proposedGrade, `${path}.proposedGrade`, GRADES),
    finalGrade: oneOf(r.finalGrade, `${path}.finalGrade`, GRADES),
    overridden: bool(r.overridden, `${path}.overridden`),
    mistakes: list(r.mistakes, `${path}.mistakes`, mistakeCount),
    hinted: bool(r.hinted, `${path}.hinted`),
    before: readFsrs(r.before, `${path}.before`),
  };
}

function readCharStat(v: unknown, path: string): CharStat {
  const r = record(v, path);
  const char = text(r.char, `${path}.char`);
  if (charactersOf(char).length !== 1) throw new Invalid(`${path}.char is not one character`);
  return {
    script: oneOf(r.script, `${path}.script`, ["simplified", "traditional"] as const),
    char,
    events: list(r.events, `${path}.events`, date),
  };
}

/** ts-fsrs's Card, field by field (its dates are `due` and the optional `last_review`). */
function readFsrs(v: unknown, path: string): FsrsCard {
  const r = record(v, path);
  const card: FsrsCard = {
    due: date(r.due, `${path}.due`),
    stability: number(r.stability, `${path}.stability`),
    difficulty: number(r.difficulty, `${path}.difficulty`),
    elapsed_days: number(r.elapsed_days, `${path}.elapsed_days`),
    scheduled_days: number(r.scheduled_days, `${path}.scheduled_days`),
    learning_steps: number(r.learning_steps, `${path}.learning_steps`),
    reps: count(r.reps, `${path}.reps`),
    lapses: count(r.lapses, `${path}.lapses`),
    state: oneOf(r.state, `${path}.state`, [0, 1, 2, 3] as const),
  };
  if (r.last_review !== undefined) card.last_review = date(r.last_review, `${path}.last_review`);
  return card;
}

function readSettings(v: unknown, path: string): Settings {
  const r = record(v, path);
  return {
    strictness: oneOf(r.strictness, `${path}.strictness`, STRICTNESS_LEVELS),
    // Added without a new format: a file from before has none, and an app from before ignores it.
    writingMode:
      r.writingMode === undefined
        ? DEFAULT_SETTINGS.writingMode
        : oneOf(r.writingMode, `${path}.writingMode`, WRITING_MODES),
    // The same way (spec 02): a file without it imports as On.
    autoplay: r.autoplay === undefined ? DEFAULT_SETTINGS.autoplay : bool(r.autoplay, `${path}.autoplay`),
    lastExportAt: r.lastExportAt === null ? null : date(r.lastExportAt, `${path}.lastExportAt`),
  };
}

// Field readers.

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function record(v: unknown, path: string): Record<string, unknown> {
  if (!isRecord(v)) throw new Invalid(`${path} is missing or not an object`);
  return v;
}

function list<T>(v: unknown, path: string, read: (item: unknown, path: string) => T): T[] {
  if (!Array.isArray(v)) throw new Invalid(`${path} is missing or not a list`);
  return v.map((item, i) => read(item, `${path}[${i}]`));
}

function text(v: unknown, path: string, { blank = false } = {}): string {
  if (typeof v !== "string" || (!blank && !v)) throw new Invalid(`${path} is missing or not text`);
  return v;
}

function number(v: unknown, path: string): number {
  if (typeof v !== "number" || !Number.isFinite(v)) throw new Invalid(`${path} is not a number`);
  return v;
}

function count(v: unknown, path: string): number {
  const n = number(v, path);
  if (!Number.isInteger(n) || n < 0) throw new Invalid(`${path} is not a whole number, 0 or more`);
  return n;
}

/** Far more than anyone makes on one character; character stats hold one date per mistake. */
const MAX_MISTAKES = 10_000;

function mistakeCount(v: unknown, path: string): number {
  const n = count(v, path);
  if (n > MAX_MISTAKES) throw new Invalid(`${path} is over ${MAX_MISTAKES}`);
  return n;
}

function bool(v: unknown, path: string): boolean {
  if (typeof v !== "boolean") throw new Invalid(`${path} is not true or false`);
  return v;
}

function oneOf<T extends string | number>(v: unknown, path: string, values: readonly T[]): T {
  if (!values.includes(v as T)) throw new Invalid(`${path} is not one of ${values.join(", ")}`);
  return v as T;
}

/** An ISO date as JSON.stringify writes it (`2026-12-13T15:00:00.000Z`). */
const ISO_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

function date(v: unknown, path: string): Date {
  const d = typeof v === "string" && ISO_DATE.test(v) ? new Date(v) : null;
  if (!d || Number.isNaN(d.getTime())) throw new Invalid(`${path} is not a date`);
  return d;
}
