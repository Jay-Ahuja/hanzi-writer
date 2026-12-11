import type { Script } from "../db/db.ts";
import { pinyinKey } from "./pinyin.ts";

/**
 * One CC-CEDICT reading as shipped in public/data/cedict/<shard>.json (built by
 * scripts/build-data.mts): simplified, pinyin with tone marks (split-ready, see `repairPinyin`),
 * English, and traditional when it differs from simplified.
 */
export type DictionaryRow = [string, string, string] | [string, string, string, string];

/** How many files the dictionary is split into (spec decision #57). */
export const DICTIONARY_SHARDS = 64;

/** The shard that holds every word starting with this word's first character. */
export function dictionaryShard(hanzi: string): number {
  return (hanzi.codePointAt(0) ?? 0) % DICTIONARY_SHARDS;
}

/** One dictionary reading of a word: a card it could become. */
export interface Reading {
  pinyin: string;
  english: string;
}

const isProperNoun = (pinyin: string) => /^\p{Lu}/u.test(pinyin);

/**
 * The readings of `hanzi` in a script, from the rows of its shard: common readings first, then
 * proper nouns (CC-CEDICT capitalises them: "Shuǐ", Shui ethnic group), each in dictionary order.
 * Rows that are the same card (same `pinyinKey`, e.g. "shuǐ" and "Shuǐ") are merged: the first
 * pinyin, English joined in that order.
 */
export function readingsOf(rows: readonly DictionaryRow[], hanzi: string, script: Script): Reading[] {
  const matching = rows.filter(([s, , , t = s]) => (script === "simplified" ? s : t) === hanzi);
  const ordered = [
    ...matching.filter((r) => !isProperNoun(r[1])),
    ...matching.filter((r) => isProperNoun(r[1])),
  ];
  const byKey = new Map<string, Reading>();
  for (const [, pinyin, english] of ordered) {
    const key = pinyinKey(pinyin);
    const seen = byKey.get(key);
    if (seen) seen.english = [...new Set([...seen.english.split("; "), ...english.split("; ")])].join("; ");
    else byKey.set(key, { pinyin, english });
  }
  return [...byKey.values()];
}
