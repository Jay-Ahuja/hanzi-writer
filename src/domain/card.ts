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

/** A card's prompt text, as the learner edits it (AC25). */
export type CardText = Pick<Card, "english" | "contextNote">;

/** What's wrong with each field of edited prompt text, by field; empty when it can be saved. */
export type CardTextErrors = Partial<Record<keyof CardText, string>>;

/**
 * Checks edited English and note: English can't be empty, and neither may contain a character
 * of the word, or the prompt would show the answer (spec decision #61). Call with trimmed or raw
 * text; blanks are judged after trimming.
 */
export function cardTextErrors(hanzi: string, { english, contextNote }: CardText): CardTextErrors {
  const chars = [...new Set(charactersOf(hanzi))];
  const shown = (text: string) => chars.some((c) => text.includes(c));
  const list = chars.join(" or ");
  const errors: CardTextErrors = {};
  if (!english.trim()) errors.english = "English can't be empty";
  else if (shown(english)) errors.english = `English can't contain ${list}: it would show the answer`;
  if (shown(contextNote)) errors.contextNote = `The note can't contain ${list}: it would show the answer`;
  return errors;
}
