// Pure transforms for `npm run data:build` (scripts/build-data.mts): HSK 3.0 word lists and
// per-character data, from downloaded sources to the app's static JSON. No I/O here.
import { charactersOf } from "../../src/domain/card.ts";
import type { HskWord } from "../../src/domain/hsk.ts";
import { syllables } from "../../src/domain/pinyin.ts";

export type { HskWord };

/** A complete-hsk-vocabulary entry (CC-CEDICT readings for one simplified word), only what we read. */
export interface DictEntry {
  s: string;
  f: { t: string; i: { y: string }; m: string[] }[];
}

/** A row of the HSK list: traditional, simplified, pinyin, meaning (tab-separated). */
export type ListRow = readonly string[];

export interface LevelReport {
  notAWord: string[];
  noStrokes: string[];
  noTraditionalStrokes: string[];
  duplicate: string[];
  englishFallback: string[];
  /** English found only by matching the reading without tones: worth a look. */
  tonelessMatch: string[];
  noEnglish: string[];
  unsplitPinyin: string[];
  /** Override keys that were applied. */
  overridden: string[];
}

/** Corrections for words the sources get wrong, keyed by the list's `simplified|pinyin` (tone digits dropped). */
export type Overrides = Readonly<Record<string, Partial<Pick<HskWord, "p" | "e">>>>;

export function normalizePinyin(p: string): string {
  return p.normalize("NFC").trim().replace(/\s+/g, " ");
}

const matchKey = (p: string) =>
  p
    .normalize("NFC")
    .toLowerCase()
    .replace(/u:/g, "ü")
    .replace(/[\s'’-]/g, "");

/** Without tone marks, ü kept apart from u: for matching a neutral tone the list marks differently. */
const tonelessKey = (p: string) =>
  matchKey(p)
    .replace(/ü/g, "v")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

const VOWEL_START = /^[aoeāáǎàōóǒòēéěè]/i;

/**
 * Pinyin as the app needs it (see `syllables`): the tone digit some lists put on erhua dropped
 * ("yīhuìr5"), and apostrophes added before a, o, e syllables inside a word where the list left
 * them out ("bǎoān" → "bǎo'ān"), the fewest that let it split into `count` syllables. Unchanged
 * (digits dropped) when nothing works.
 */
export function repairPinyin(pinyin: string, count: number): string {
  const p = normalizePinyin(pinyin.replace(/\d/g, ""));
  if (syllables(p, count)) return p;
  const chars = Array.from(p);
  const spots = chars
    .map((_, i) => i)
    .filter((i) => i > 0 && /\p{L}/u.test(chars[i - 1]) && VOWEL_START.test(chars[i]));
  const withApostrophes = (at: readonly number[]) =>
    chars.map((c, i) => (at.includes(i) ? `'${c}` : c)).join("");
  // Subsets of the candidate spots, fewest first (words have only a few).
  let subsets: number[][] = [[]];
  for (let size = 1; size <= Math.min(3, spots.length); size++) {
    subsets = subsets.flatMap((sub) => spots.filter((s) => s > (sub.at(-1) ?? -1)).map((s) => [...sub, s]));
    const found = subsets.map(withApostrophes).find((candidate) => syllables(candidate, count));
    if (found) return found;
  }
  return p;
}

const HAN = /^\p{Script=Han}+$/u;
const UNWANTED = /^(CL:|variant of|old variant of|surname |abbr\. for|see |Taiwan pr\.)/i;
const MAX_MEANINGS = 3;

function joinMeanings(meanings: readonly string[]): string {
  const senses = meanings.flatMap((m) => m.split(/;\s*/)).map((m) => m.trim());
  const kept = [...new Set(senses.filter((m) => m && !UNWANTED.test(m)))];
  return kept.slice(0, MAX_MEANINGS).join("; ");
}

/** English from the CC-CEDICT readings whose pinyin matches (spaces and case ignored), else matching without tones. */
export function englishFrom(pinyin: string, entry: DictEntry | undefined): string | undefined {
  return englishMatch(pinyin, entry)?.english;
}

function englishMatch(pinyin: string, entry: DictEntry | undefined) {
  const forms = entry?.f ?? [];
  for (const key of [matchKey, tonelessKey]) {
    const meanings = forms.filter((f) => key(f.i.y) === key(pinyin)).flatMap((f) => f.m);
    const english = joinMeanings(meanings);
    if (english) return { english, toneless: key === tonelessKey };
  }
  return undefined;
}

/**
 * One HSK level: rows from the official list, English from CC-CEDICT where a reading matches
 * (else the list's own meaning). Leaves out patterns such as "…极了", words with a character
 * lacking stroke data, and repeated simplified+pinyin pairs; the report lists each.
 */
export function buildLevel(
  rows: readonly ListRow[],
  dictionary: ReadonlyMap<string, DictEntry>,
  hasStrokes: (char: string) => boolean,
  overrides: Overrides = {},
): { words: HskWord[]; report: LevelReport } {
  const report: LevelReport = {
    notAWord: [],
    noStrokes: [],
    noTraditionalStrokes: [],
    duplicate: [],
    englishFallback: [],
    tonelessMatch: [],
    noEnglish: [],
    unsplitPinyin: [],
    overridden: [],
  };
  const words: HskWord[] = [];
  const seen = new Set<string>();
  const seenTraditional = new Set<string>();
  const allStrokes = (w: string) => charactersOf(w).every(hasStrokes);
  for (const [trad, simp, rawPinyin, meaning = ""] of rows) {
    const s = simp.trim();
    const t = trad.trim();
    const overrideKey = `${s}|${normalizePinyin(rawPinyin.replace(/\d/g, ""))}`;
    const fix = overrides[overrideKey] ?? {};
    if (overrides[overrideKey]) report.overridden.push(overrideKey);
    const p = repairPinyin(fix.p ?? rawPinyin, charactersOf(s).length);
    if (!HAN.test(s) || !HAN.test(t)) {
      report.notAWord.push(s);
      continue;
    }
    if (!allStrokes(s)) {
      report.noStrokes.push(s);
      continue;
    }
    const key = `${s} ${p}`;
    if (seen.has(key)) {
      report.duplicate.push(key);
      continue;
    }
    const traditionalKey = `${t} ${p}`;
    if (seenTraditional.has(traditionalKey)) {
      report.duplicate.push(`${traditionalKey} (traditional)`);
      continue;
    }
    seen.add(key);
    seenTraditional.add(traditionalKey);
    const match = fix.e ? undefined : englishMatch(p, dictionary.get(s));
    let e = fix.e ?? match?.english;
    if (match?.toneless) report.tonelessMatch.push(key);
    if (!e) {
      e = joinMeanings(meaning.split(/,\s*/));
      report.englishFallback.push(s);
    }
    if (!e) {
      report.noEnglish.push(key);
      continue;
    }
    if (!syllables(p, charactersOf(s).length)) report.unsplitPinyin.push(key);
    const traditionalOk = allStrokes(t);
    if (!traditionalOk) report.noTraditionalStrokes.push(t);
    words.push({ s, t: traditionalOk ? t : null, p, e });
  }
  return { words, report };
}

/** Per-character breakdown: [pinyin (readings joined), meaning, radical], keyed by character. */
export type CharacterTable = Record<string, [string, string, string]>;

/** From Make Me a Hanzi's dictionary.txt (one JSON object per line), characters with stroke data. */
export function buildCharacters(
  lines: readonly string[],
  hasStrokes: (char: string) => boolean,
): CharacterTable {
  const table: CharacterTable = {};
  for (const line of lines) {
    if (!line.trim()) continue;
    const c = JSON.parse(line) as {
      character: string;
      definition?: string;
      pinyin?: string[];
      radical?: string;
    };
    if (!hasStrokes(c.character)) continue;
    table[c.character] = [(c.pinyin ?? []).join(", "), c.definition ?? "", c.radical ?? ""];
  }
  return table;
}
