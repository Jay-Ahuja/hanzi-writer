import type { Script } from "../db/db.ts";

/** One HSK word as shipped in public/data/hsk-<level>.json (built by scripts/build-data.mts). */
export interface HskWord {
  /** Simplified. */
  s: string;
  /** Traditional, or null when it lacks stroke data (then it's not in the traditional deck). */
  t: string | null;
  /** Official HSK pinyin, tone marks, syllables joined as in the list ("lǎoshī", "bù kèqì"). */
  p: string;
  /** English. */
  e: string;
  /** Context note shown after the English, e.g. "(learned skill)"; absent when the word has none. */
  n?: string;
}

/** Built-in levels. 7 holds levels 7–9, which the HSK 3.0 standard lists together. */
export const HSK_LEVELS = [1, 2, 3, 4, 5, 6, 7] as const;

export function hskLevelName(level: number): string {
  return level === 7 ? "HSK 7–9" : `HSK ${level}`;
}

export function hskDeckName(level: number, script: Script): string {
  return `${hskLevelName(level)} · ${script}`;
}

/** Fixed per level and script, so activating twice finds the same deck. */
export function hskDeckId(level: number, script: Script): string {
  return `hsk-${level}-${script}`;
}

/**
 * When an HSK word becomes due as a new word: fixed by level and list position, all in the past,
 * so new words come in level then list order whenever each deck was activated.
 */
export function hskNewWordDue(level: number, index: number): Date {
  return new Date(Date.UTC(2000, 0, level, 0, 0, 0, 0) + index);
}
