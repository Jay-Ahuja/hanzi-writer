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

/**
 * The readings of `hanzi` in a script, from the rows of its shard, in dictionary order. Rows that
 * are the same card (same `pinyinKey`, e.g. "le" and "Le") are merged: the first pinyin, English
 * joined.
 */
export function readingsOf(rows: readonly DictionaryRow[], hanzi: string, script: Script): Reading[] {
  const byKey = new Map<string, Reading>();
  for (const [s, pinyin, english, t = s] of rows) {
    if ((script === "simplified" ? s : t) !== hanzi) continue;
    const key = pinyinKey(pinyin);
    const seen = byKey.get(key);
    if (seen) seen.english = [...new Set([...seen.english.split("; "), ...english.split("; ")])].join("; ");
    else byKey.set(key, { pinyin, english });
  }
  return [...byKey.values()];
}
