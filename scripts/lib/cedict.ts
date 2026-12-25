// Pure transform for `npm run data:build`: CC-CEDICT (MDBG's cedict_ts.u8) to the add-words
// screen's dictionary, split into shards by first character (spec decision #57). No I/O here.
import { charactersOf } from "../../src/domain/card.ts";
import { DICTIONARY_SHARDS, dictionaryShard, type DictionaryRow } from "../../src/domain/dictionary.ts";
import { MAX_WORD_LENGTH } from "../../src/domain/paste.ts";
import { fromNumbered, pinyinKey, repairPinyin } from "../../src/domain/pinyin.ts";
import { joinMeanings } from "./hskData.ts";

// "Traditional Simplified [pin1 yin1] /sense/sense/"
const LINE = /^(\S+) (\S+) \[([^\]]*)\] \/(.*)\/\s*$/;
const HAN = /^\p{Script=Han}+$/u;
// A cross-reference: "會水|会水[hui4 shui3]" or "水性[shui3 xing4]" (traditional|simplified[pinyin]).
const REFERENCE = /(?:[^\s|[\]():,]+\|)?([^\s|[\]():,]*\p{Script=Han}[^\s|[\]():,]*)\[[^\]]*\]/gu;
// "erhua variant of 一點|一点[yi1 dian3]": the whole sense points at another reading.
const ERHUA = /^erhua (?:variant|form) of (?:[^\s|[]+\|)?([^\s|[]+)\[([^\]]+)\]$/;

/** One CC-CEDICT line: traditional, simplified, numbered pinyin ("lao3 shi1") and senses. */
export interface Entry {
  t: string;
  s: string;
  numbered: string;
  senses: string[];
}

const entryKey = (s: string, pinyin: string) => `${s}|${pinyinKey(fromNumbered(pinyin))}`;

/**
 * English a prompt can show: cross-references as the simplified word without pinyin, an erhua
 * variant given the English of the word it varies, and no sense that contains any of the word's
 * characters (it would show the answer, spec decision #61). Empty when nothing is left.
 */
function englishOf(entry: Entry, byKey: ReadonlyMap<string, Entry>, resolve = true): string {
  const senses = entry.senses.flatMap((sense) => {
    const erhua = ERHUA.exec(sense);
    if (erhua) {
      const target = resolve ? byKey.get(entryKey(erhua[1], erhua[2])) : undefined;
      return target ? [englishOf(target, byKey, false)] : [];
    }
    return [sense.replace(REFERENCE, "$1")];
  });
  return joinMeanings(senses, [entry.s, entry.t]);
}

/** Every entry of the CC-CEDICT file, comments and unreadable lines left out. */
export function parseCedict(lines: readonly string[]): Entry[] {
  const entries: Entry[] = [];
  for (const line of lines) {
    if (line.startsWith("#")) continue;
    const m = LINE.exec(line);
    if (!m) continue;
    const [, t, s, numbered, senses] = m;
    entries.push({ t, s, numbered, senses: senses.split("/") });
  }
  return entries;
}

/**
 * Every usable reading, filed under the shard of its simplified first character and, when that
 * differs, of its traditional one too. Left out: comments, words that aren't pure hanzi or are
 * longer than a word can be, readings with no English left (only "surname …", "variant of …", or
 * senses that show the word), and words whose characters lack stroke data in both scripts.
 */
export function buildDictionary(
  lines: readonly string[],
  hasStrokes: (char: string) => boolean,
): DictionaryRow[][] {
  const entries = parseCedict(lines);
  const byKey = new Map<string, Entry>();
  for (const e of entries) if (!byKey.has(entryKey(e.s, e.numbered))) byKey.set(entryKey(e.s, e.numbered), e);

  const shards: DictionaryRow[][] = Array.from({ length: DICTIONARY_SHARDS }, () => []);
  for (const entry of entries) {
    const { t, s, numbered } = entry;
    const chars = charactersOf(s);
    if (!HAN.test(s) || !HAN.test(t) || chars.length > MAX_WORD_LENGTH) continue;
    if (!chars.every(hasStrokes) && !charactersOf(t).every(hasStrokes)) continue;
    const english = englishOf(entry, byKey);
    if (!english) continue;
    // CC-CEDICT spaces erhua ("dian3 r5"); syllables() reads it only joined on ("diǎnr").
    const pinyin = repairPinyin(fromNumbered(numbered).replace(/ r(?= |$)/gi, "r"), chars.length);
    const row: DictionaryRow = t === s ? [s, pinyin, english] : [s, pinyin, english, t];
    for (const shard of new Set([dictionaryShard(s), dictionaryShard(t)])) shards[shard].push(row);
  }
  return shards;
}
