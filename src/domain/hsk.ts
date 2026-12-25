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

/** Per level: words in its simplified and traditional deck, and the character on each one's cover (a word of that level). */
const HSK_DECKS: Record<number, Record<Script, readonly [words: number, cover: string]>> = {
  1: { simplified: [497, "书"], traditional: [495, "書"] },
  2: { simplified: [763, "船"], traditional: [763, "船"] },
  3: { simplified: [965, "城"], traditional: [963, "城"] },
  4: { simplified: [993, "梦"], traditional: [993, "夢"] },
  5: { simplified: [1067, "舞"], traditional: [1067, "舞"] },
  6: { simplified: [1134, "塔"], traditional: [1134, "塔"] },
  7: { simplified: [5615, "鹿"], traditional: [5614, "鹿"] },
};

/** How many words a level's deck has, known before its word list is downloaded. */
export function hskWordCount(level: number, script: Script): number {
  return HSK_DECKS[level][script][0];
}

export function hskCover(level: number, script: Script): string {
  return HSK_DECKS[level][script][1];
}
