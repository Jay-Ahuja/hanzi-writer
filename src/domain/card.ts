import { createEmptyCard } from "ts-fsrs";
import type { Card, Script } from "../db/db.ts";
import { pinyinKey } from "./pinyin.ts";

/**
 * A card's identity (glossary: one word in one script with one reading):
 * `script|hanzi|pinyinKey(pinyin)`, so readings that differ only in spacing, case, apostrophes or
 * hyphens are one card (spec decision #56). The card keeps its pinyin as written, for display.
 */
export function cardKey(script: Script, hanzi: string, pinyin: string): string {
  return `${script}|${hanzi}|${pinyinKey(pinyin)}`;
}

/** The characters of a word, by code point (so a character outside the BMP stays whole). */
export function charactersOf(hanzi: string): string[] {
  return Array.from(hanzi);
}

export type CardFields = Pick<Card, "script" | "hanzi" | "pinyin" | "english" | "contextNote">;

/**
 * A new word: never introduced, FSRS state New, due at `due` (default `now`). New words are
 * ordered by due time, so a list's order is kept by staggering `due`.
 */
export function newCard(fields: CardFields, now: Date, due: Date = now): Card {
  return {
    ...fields,
    id: crypto.randomUUID(),
    key: cardKey(fields.script, fields.hanzi, fields.pinyin),
    fsrs: createEmptyCard(due),
    introducedAt: null,
    createdAt: now,
  };
}
