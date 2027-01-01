// Invariants of the data the app ships (public/data/, written by `npm run data:build`). Generated
// data is code: these run on the committed files, so a bad build can't reach the learner unseen.
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { cardKey, charactersOf } from "../../src/domain/card.ts";
import { ADDED_WORDS, MISSING_TRADITIONAL } from "../../src/domain/addedWords.ts";
import { CORRECTIONS } from "../../src/domain/corrections.ts";
import { DICTIONARY_SHARDS, dictionaryShard, type DictionaryRow } from "../../src/domain/dictionary.ts";
import { HSK_LEVELS, hskCover, hskWordCount, type HskWord } from "../../src/domain/hsk.ts";
import { syllables } from "../../src/domain/pinyin.ts";
import { noteKey, noteProblem } from "./contextNotes.ts";
import { BRACKETED_READING, type CharacterTable, type ContextNotes } from "./hskData.ts";
import { OVERRIDES } from "./hskOverrides.ts";

const DATA = resolve(import.meta.dirname, "../../public/data");
const read = <T>(name: string): T => JSON.parse(readFileSync(join(DATA, name), "utf8")) as T;
const levels = HSK_LEVELS.map((n) => ({ n, words: read<HskWord[]>(`hsk-${n}.json`) }));
const strokeDir = dirname(createRequire(import.meta.url).resolve("hanzi-writer-data/package.json"));
const hasStrokes = (c: string) => existsSync(join(strokeDir, `${c}.json`));
// Spec decision #61: a prompt's English never contains a character of the word, in either script.
const showsAnswer = (english: string, s: string, t: string) =>
  [...charactersOf(s), ...charactersOf(t)].some((c) => english.includes(c));

describe.each(levels)("hsk-$n.json", ({ n, words }) => {
  it.each(["simplified", "traditional"] as const)(
    "has the word count and cover character home shows for its %s deck",
    (script) => {
      const inDeck = words.filter((w) => script === "simplified" || w.t);
      const hanzi = (w: HskWord) => (script === "simplified" ? w.s : w.t!);
      expect(hskWordCount(n, script)).toBe(new Set(inDeck.map((w) => cardKey(script, hanzi(w), w.p))).size);
      expect(inDeck.map(hanzi)).toContain(hskCover(n, script));
    },
  );

  it("has words", () => {
    expect(words.length).toBeGreaterThan(100);
  });

  it("gives every word simplified hanzi, pinyin and English (no blank prompt)", () => {
    const blank = words.filter((w) => !w.s.trim() || !w.p.trim() || !w.e.trim());
    expect(blank).toEqual([]);
  });

  it("never shows any of the word's characters in its English (spec decision #61)", () => {
    expect(words.filter((w) => showsAnswer(w.e, w.s, w.t ?? w.s)).map((w) => `${w.s}: ${w.e}`)).toEqual([]);
  });

  it('never names a reading in its English ("also pr. [qǐ lái]" shows pinyin in English-only mode)', () => {
    expect(words.filter((w) => BRACKETED_READING.test(w.e)).map((w) => `${w.s}: ${w.e}`)).toEqual([]);
  });

  it("splits every pinyin into one syllable per character (tone colours)", () => {
    const unsplit = words
      .filter((w) => !syllables(w.p, charactersOf(w.s).length))
      .map((w) => `${w.s} ${w.p}`);
    expect(unsplit).toEqual([]);
  });

  it("has stroke data for every character of every word it ships, in both scripts", () => {
    const missing = words
      .flatMap((w) => [...charactersOf(w.s), ...charactersOf(w.t ?? "")])
      .filter((c) => !hasStrokes(c));
    expect([...new Set(missing)]).toEqual([]);
  });

  it("has one word per card key in each script", () => {
    for (const script of ["simplified", "traditional"] as const) {
      const keys = words.flatMap((w) => {
        const hanzi = script === "simplified" ? w.s : w.t;
        return hanzi ? [cardKey(script, hanzi, w.p)] : [];
      });
      const repeated = keys.filter((k, i) => keys.indexOf(k) !== i);
      expect(repeated, script).toEqual([]);
    }
  });
});

describe("context notes", () => {
  const notes = JSON.parse(
    readFileSync(resolve(import.meta.dirname, "../data/context-notes.json"), "utf8"),
  ) as ContextNotes;
  const shipped = levels.flatMap(({ words }) => words);

  it("give every HSK word a note (spec decision #62, AC25)", () => {
    expect(shipped.filter((w) => !w.n?.trim()).map((w) => `${w.s} ${w.p}`)).toEqual([]);
  });

  it("ship only notes that pass the checks: short, no Chinese characters or pinyin (decision #61)", () => {
    const bad = shipped.filter((w) => w.n !== undefined && noteProblem(w.n)).map((w) => `${w.s}: ${w.n}`);
    expect(bad).toEqual([]);
    expect(shipped.filter((w) => w.n !== undefined && showsAnswer(w.n, w.s, w.t ?? w.s))).toEqual([]);
  });

  it("are all in the shipped data, each on the word it was written for", () => {
    const shippedNotes = new Map(shipped.map((w) => [noteKey(w), w.n]));
    const wrong = Object.entries(notes).filter(([key, note]) => shippedNotes.get(key) !== note);
    expect(wrong.map(([key]) => key)).toEqual([]);
  });
});

describe("characters.json", () => {
  const table = read<CharacterTable>("characters.json");

  it("covers every character of every HSK word", () => {
    const chars = new Set(
      levels.flatMap(({ words }) => words.flatMap((w) => charactersOf(w.s + (w.t ?? "")))),
    );
    expect([...chars].filter((c) => !table[c])).toEqual([]);
  });
});

describe("OVERRIDES", () => {
  it("every correction is in the shipped data (none stale or mistyped)", () => {
    const all = levels.flatMap(({ words }) => words);
    const missing = Object.entries(OVERRIDES).filter(([key, fix]) => {
      const s = key.split("|")[0];
      return !all.some((w) => w.s === s && (!fix.p || w.p === fix.p) && (!fix.e || w.e === fix.e));
    });
    expect(missing.map(([k]) => k)).toEqual([]);
  });
});

describe("CORRECTIONS", () => {
  it("are what each level ships: the right reading, English, note and characters, and not the wrong ones", () => {
    for (const { level, s, t = s, was, now } of CORRECTIONS) {
      const words = levels.find(({ n }) => n === level)!.words.filter((w) => w.s === s);
      const right = words.filter((w) => w.p === now.p);
      expect(right, `${level} ${s}`).toEqual([expect.objectContaining({ t, ...now })]);
      expect(words, `${level} ${s}`).not.toContainEqual(expect.objectContaining({ t, ...was }));
      // A card gets new English or a new note only in place of the old one.
      expect([was.e === undefined, was.n === undefined]).toEqual([now.e === undefined, now.n === undefined]);
    }
  });
});

describe("ADDED_WORDS", () => {
  it("are each at their place in the shipped list, beside the character's other reading", () => {
    for (const { level, at, word } of ADDED_WORDS) {
      const words = levels.find(({ n }) => n === level)!.words;
      expect(words[at], `${level} ${word.s}`).toEqual(word);
      expect(words.filter((w) => w.s === word.s).length, word.s).toBeGreaterThan(1);
    }
  });
});

describe("MISSING_TRADITIONAL", () => {
  it("are each at their place in the shipped list, which now has every word in traditional", () => {
    for (const { level, at, word } of MISSING_TRADITIONAL)
      expect(levels.find(({ n }) => n === level)!.words[at], `${level} ${word.s}`).toEqual(word);
    expect(
      levels
        .flatMap(({ words }) => words)
        .filter((w) => !w.t)
        .map((w) => w.s),
    ).toEqual([]);
  });
});

describe("cedict/<n>.json", () => {
  const shards = Array.from({ length: DICTIONARY_SHARDS }, (_, n) =>
    read<DictionaryRow[]>(`cedict/${n}.json`),
  );
  const rows = shards.flat();

  it("has the whole dictionary, every shard filled", () => {
    expect(rows.length).toBeGreaterThan(100_000);
    expect(shards.filter((s) => s.length === 0)).toEqual([]);
  });

  it("files each row where a lookup by either script looks for it", () => {
    const misfiled = shards.flatMap((rows, n) =>
      rows.filter(([s, , , t = s]) => dictionaryShard(s) !== n && dictionaryShard(t) !== n).map((r) => r[0]),
    );
    expect(misfiled).toEqual([]);
    for (const [s, , , t = s] of shards[dictionaryShard("老师")].filter((r) => r[0] === "老师")) {
      expect(shards[dictionaryShard(t)].some((r) => r[0] === s && (r[3] ?? r[0]) === t)).toBe(true);
    }
  });

  it("gives every reading pinyin and English", () => {
    expect(rows.filter(([s, p, e]) => !s || !p.trim() || !e.trim())).toEqual([]);
  });

  it("never shows a character of the word in its own English, nor numbered pinyin from a cross-reference", () => {
    expect(rows.filter(([s, , e, t = s]) => showsAnswer(e, s, t))).toEqual([]);
    expect(rows.filter(([, , e]) => /\p{Script=Han}\[|erhua (variant|form) of/u.test(e))).toEqual([]);
    expect(rows.filter(([, , e]) => BRACKETED_READING.test(e)).slice(0, 5)).toEqual([]);
  });

  it("splits pinyin into one syllable per character, except vowelless readings (呒 ḿ, 哼 hng) and 儿 r", () => {
    const unsplit = new Set(
      rows.filter(([s, p]) => !syllables(p, charactersOf(s).length)).map(([s, p]) => `${s} ${p}`),
    );
    expect(unsplit.size).toBeLessThan(20);
    // Each has a syllable with no vowel once tone marks are gone (ḿ, hng, r).
    const vowelless = (r: string) =>
      r
        .normalize("NFD")
        .replace(/\p{M}/gu, "")
        .split(" ")
        .slice(1)
        .some((syllable) => !/[aeiouü]/i.test(syllable));
    expect([...unsplit].filter((r) => !vowelless(r))).toEqual([]);
  });

  it("has stroke data for every character of a word in at least one script", () => {
    const missing = rows.filter(
      ([s, , , t = s]) => !charactersOf(s).every(hasStrokes) && !charactersOf(t).every(hasStrokes),
    );
    expect(missing).toEqual([]);
  });

  it("knows the words the add-words flow is tested with", () => {
    const of = (h: string) => shards[dictionaryShard(h)].filter((r) => r[0] === h).map((r) => r[1]);
    expect(of("老师")).toEqual(["lǎo shī"]);
    expect(of("行")).toEqual(expect.arrayContaining(["xíng", "háng"]));
  });
});
