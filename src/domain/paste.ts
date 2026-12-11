import type { Script } from "../db/db.ts";
import { charactersOf, type CardFields } from "./card.ts";
import type { Reading } from "./dictionary.ts";
import { fromNumbered, repairPinyin, syllables } from "./pinyin.ts";

/** A pasted line longer than this isn't a word (spec: rules and edge cases). */
export const MAX_WORD_LENGTH = 8;

const HAN = /^\p{Script=Han}+$/u;

/** Why a pasted line can't become a word. */
export type Rejection =
  | { line: string; reason: "not-chinese" | "too-long" | "duplicate" }
  | { line: string; reason: "no-strokes"; chars: string[] };

/** One dictionary reading (or a typed one) of a pasted word, as the learner edits it before saving. */
export interface ReadingDraft extends Reading {
  contextNote: string;
  /** Becomes a card when saved. */
  chosen: boolean;
}

/**
 * A pasted word before saving: its dictionary readings, or (`manual`, not in the dictionary) one
 * reading whose pinyin and English the learner types.
 */
export interface WordDraft {
  hanzi: string;
  manual: boolean;
  readings: ReadingDraft[];
}

/** Pasted text as words, one per line: trimmed, blank lines skipped; other lines rejected with a reason. */
export function parsePaste(text: string): { words: string[]; rejected: Rejection[] } {
  const words: string[] = [];
  const rejected: Rejection[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (!HAN.test(line)) rejected.push({ line, reason: "not-chinese" });
    else if (charactersOf(line).length > MAX_WORD_LENGTH) rejected.push({ line, reason: "too-long" });
    else if (words.includes(line)) rejected.push({ line, reason: "duplicate" });
    else words.push(line);
  }
  return { words, rejected };
}

/**
 * Drafts for pasted words: a word with a character lacking stroke data is rejected; otherwise its
 * dictionary readings (one is chosen; of several, none until the learner picks), or a blank
 * reading to fill in by hand when the dictionary lacks it.
 */
export function draftWords(
  words: readonly string[],
  readingsFor: (hanzi: string) => readonly Reading[],
  hasStrokes: (char: string) => boolean,
): { drafts: WordDraft[]; rejected: Rejection[] } {
  const drafts: WordDraft[] = [];
  const rejected: Rejection[] = [];
  for (const hanzi of words) {
    const missing = [...new Set(charactersOf(hanzi).filter((c) => !hasStrokes(c)))];
    if (missing.length) {
      rejected.push({ line: hanzi, reason: "no-strokes", chars: missing });
      continue;
    }
    const found = readingsFor(hanzi);
    drafts.push(
      found.length
        ? {
            hanzi,
            manual: false,
            readings: found.map((r) => ({ ...r, contextNote: "", chosen: found.length === 1 })),
          }
        : { hanzi, manual: true, readings: [{ pinyin: "", english: "", contextNote: "", chosen: true }] },
    );
  }
  return { drafts, rejected };
}

export function rejectionMessage(r: Rejection): string {
  switch (r.reason) {
    case "not-chinese":
      return "Not Chinese characters only";
    case "too-long":
      return `Longer than ${MAX_WORD_LENGTH} characters: not a word`;
    case "duplicate":
      return "Already in this list";
    case "no-strokes":
      return `No stroke data for ${r.chars.join(", ")}, so it can't be written`;
  }
}

/** A problem that stops saving: on one reading's field, on a word's reading choice, or on the list. */
export type DraftError =
  | { word: number; reading: number; field: "pinyin" | "english"; message: string }
  | { word: number; field: "reading"; message: string }
  | { field: "words"; message: string };

/**
 * The words to save from the drafts: one per chosen reading. Typed pinyin may use tone numbers
 * ("mao1mao1") and must split into one syllable per character; a typed word with blank pinyin is
 * left out. Errors when a multi-reading word has no reading chosen, English is blank, or no word
 * is left.
 */
export function toWords(
  drafts: readonly WordDraft[],
  script: Script,
): { words: CardFields[]; errors: DraftError[] } {
  const words: CardFields[] = [];
  const errors: DraftError[] = [];
  drafts.forEach((d, word) => {
    if (!d.manual && d.readings.length > 1 && !d.readings.some((r) => r.chosen)) {
      errors.push({ word, field: "reading", message: `Pick a reading for ${d.hanzi}, or more than one` });
    }
    d.readings.forEach((r, reading) => {
      if (!r.chosen || (d.manual && !r.pinyin.trim())) return;
      const count = charactersOf(d.hanzi).length;
      const pinyin = d.manual ? repairPinyin(fromNumbered(r.pinyin.trim()), count) : r.pinyin;
      const english = r.english.trim();
      let ok = true;
      if (!syllables(pinyin, count)) {
        ok = false;
        errors.push({
          word,
          reading,
          field: "pinyin",
          message: `Pinyin for ${d.hanzi} needs one syllable per character (${count})`,
        });
      }
      if (!english) {
        ok = false;
        errors.push({ word, reading, field: "english", message: `English for ${d.hanzi} can't be blank` });
      }
      if (ok) words.push({ script, hanzi: d.hanzi, pinyin, english, contextNote: r.contextNote.trim() });
    });
  });
  if (!words.length && !errors.length) errors.push({ field: "words", message: "Add at least one word" });
  return { words: errors.length ? [] : words, errors };
}
