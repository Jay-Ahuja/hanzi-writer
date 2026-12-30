// Pure transforms for `npm run data:build` (scripts/build-data.mts): HSK 3.0 word lists and
// per-character data, from downloaded sources to the app's static JSON. No I/O here.
import { charactersOf } from "../../src/domain/card.ts";
import type { HskWord } from "../../src/domain/hsk.ts";
import { normalizePinyin, pinyinKey, repairPinyin, syllables, toneless } from "../../src/domain/pinyin.ts";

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
  /** Words with no context note (`simplified pinyin`). */
  noNote: string[];
  /** Override keys that were applied. */
  overridden: string[];
}

/** Context notes by `simplified|pinyin`, the pinyin as shipped (scripts/data/context-notes.json). */
export type ContextNotes = Readonly<Record<string, string>>;

/** Fixes for words the sources get wrong, keyed by the list's `simplified|pinyin` (tone digits dropped). */
export type Overrides = Readonly<Record<string, Partial<Pick<HskWord, "p" | "e" | "t">>>>;

const HAN = /^\p{Script=Han}+$/u;
const UNWANTED = /^(CL:|variant of|old variant of|surname |abbr\. for|see |Taiwan pr\.)/i;
const MAX_MEANINGS = 3;

// "single man (erhua form of 光棍)": a sense that names the word an erhua variant comes from.
const ERHUA_MENTION = /erhua (?:variant|form) of/;
// A reading in square brackets ("[qǐ lái]", "[jue2]"), not literal brackets ("square brackets [ ]").
export const BRACKETED_READING = /\[[^\]]*\p{L}[^\]]*\]/u;
// "(Taiwan pr. [hàn])", "(also pr. [wài mian] for this sense)": an aside naming another reading.
// Dropped from the sense; a sense still naming one ("also pr. [qǐ lái]") is dropped whole, since
// it shows pinyin in an English-only prompt.
const BRACKETED_ASIDE = /\s*\([^()]*\[[^\]]*\p{L}[^\]]*\][^()]*\)/gu;

/**
 * CC-CEDICT senses for one reading as one English line: senses split on ";", classifiers,
 * variants and surnames dropped, at most three. With the word's forms (simplified, traditional),
 * a sense that contains any of their characters or names an erhua base is dropped too: a prompt
 * must not show the answer (spec decision #61).
 */
export function joinMeanings(meanings: readonly string[], word: readonly string[] = []): string {
  const chars = word.flatMap((w) => charactersOf(w));
  const showsAnswer = (m: string) => ERHUA_MENTION.test(m) || chars.some((c) => m.includes(c));
  const senses = meanings.flatMap((m) => m.split(/;\s*/)).map((m) => m.replace(BRACKETED_ASIDE, "").trim());
  const kept = [
    ...new Set(senses.filter((m) => m && !UNWANTED.test(m) && !showsAnswer(m) && !BRACKETED_READING.test(m))),
  ];
  return kept.slice(0, MAX_MEANINGS).join("; ");
}

/** English from the CC-CEDICT readings whose pinyin matches (spaces and case ignored), else matching without tones. */
export function englishFrom(pinyin: string, entry: DictEntry | undefined): string | undefined {
  return englishMatch(pinyin, entry)?.english;
}

function englishMatch(pinyin: string, entry: DictEntry | undefined) {
  const forms = entry?.f ?? [];
  for (const key of [pinyinKey, toneless]) {
    const matching = forms.filter((f) => key(f.i.y) === key(pinyin));
    const english = joinMeanings(
      matching.flatMap((f) => f.m),
      [entry?.s ?? "", ...matching.map((f) => f.t)],
    );
    if (english) return { english, toneless: key === toneless };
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
  notes: ContextNotes = {},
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
    noNote: [],
    overridden: [],
  };
  const words: HskWord[] = [];
  const seen = new Set<string>();
  const seenTraditional = new Set<string>();
  const allStrokes = (w: string) => charactersOf(w).every(hasStrokes);
  for (const [trad, simp, rawPinyin, meaning = ""] of rows) {
    const s = simp.trim();
    const overrideKey = `${s}|${normalizePinyin(rawPinyin.replace(/\d/g, ""))}`;
    const fix = overrides[overrideKey] ?? {};
    const t = fix.t ?? trad.trim();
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
      e = joinMeanings(meaning.split(/,\s*/), [s, t]);
      report.englishFallback.push(s);
    }
    if (!e) {
      report.noEnglish.push(key);
      continue;
    }
    if (!syllables(p, charactersOf(s).length)) report.unsplitPinyin.push(key);
    const traditionalOk = allStrokes(t);
    if (!traditionalOk) report.noTraditionalStrokes.push(t);
    const n = notes[`${s}|${p}`];
    if (!n) report.noNote.push(key);
    words.push({ s, t: traditionalOk ? t : null, p, e, ...(n ? { n } : {}) });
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
