// Pure transform for `npm run data:build`: CC-CEDICT (MDBG's cedict_ts.u8) to the add-words
// screen's dictionary, split into shards by first character (spec decision #57). No I/O here.
import { charactersOf } from "../../src/domain/card.ts";
import { DICTIONARY_SHARDS, dictionaryShard, type DictionaryRow } from "../../src/domain/dictionary.ts";
import { MAX_WORD_LENGTH } from "../../src/domain/paste.ts";
import { fromNumbered, repairPinyin } from "../../src/domain/pinyin.ts";
import { joinMeanings } from "./hskData.ts";

// "Traditional Simplified [pin1 yin1] /sense/sense/"
const LINE = /^(\S+) (\S+) \[([^\]]*)\] \/(.*)\/\s*$/;
const HAN = /^\p{Script=Han}+$/u;

/**
 * Every usable reading, filed under the shard of its simplified first character and, when that
 * differs, of its traditional one too. Left out: comments, words that aren't pure hanzi or are
 * longer than a word can be, readings with no English left (only "surname …", "variant of …"),
 * and words whose characters lack stroke data in both scripts.
 */
export function buildDictionary(
  lines: readonly string[],
  hasStrokes: (char: string) => boolean,
): DictionaryRow[][] {
  const shards: DictionaryRow[][] = Array.from({ length: DICTIONARY_SHARDS }, () => []);
  for (const line of lines) {
    if (line.startsWith("#")) continue;
    const m = LINE.exec(line);
    if (!m) continue;
    const [, t, s, numbered, senses] = m;
    const chars = charactersOf(s);
    if (!HAN.test(s) || !HAN.test(t) || chars.length > MAX_WORD_LENGTH) continue;
    if (!chars.every(hasStrokes) && !charactersOf(t).every(hasStrokes)) continue;
    const english = joinMeanings(senses.split("/"));
    if (!english) continue;
    // CC-CEDICT spaces erhua ("dian3 r5"); syllables() reads it only joined on ("diǎnr").
    const pinyin = repairPinyin(fromNumbered(numbered).replace(/ r(?= |$)/gi, "r"), chars.length);
    const row: DictionaryRow = t === s ? [s, pinyin, english] : [s, pinyin, english, t];
    const at = new Set([dictionaryShard(s), dictionaryShard(t)]);
    for (const shard of at) shards[shard].push(row);
  }
  return shards;
}
