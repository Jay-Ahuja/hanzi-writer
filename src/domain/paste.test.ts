import { describe, expect, it } from "vitest";
import type { Reading } from "./dictionary.ts";
import { draftWords, parsePaste, rejectionMessage, toWords, type WordDraft } from "./paste.ts";

const DICT: Record<string, Reading[]> = {
  老师: [{ pinyin: "lǎo shī", english: "teacher" }],
  行: [
    { pinyin: "xíng", english: "to walk" },
    { pinyin: "háng", english: "row" },
  ],
  好: [{ pinyin: "hǎo", english: "good" }],
};
const lookup = (h: string) => DICT[h] ?? [];
const noStrokes = new Set(["𠀾"]);
const hasStrokes = (c: string) => !noStrokes.has(c);

describe("parsePaste", () => {
  it("trims each line, skips blank ones and keeps the words in order", () => {
    expect(parsePaste("  老师 \n\n行\r\n好\t")).toEqual({ words: ["老师", "行", "好"], rejected: [] });
  });

  it("rejects Latin text, punctuation, spaces inside a line, words over 8 characters and repeats", () => {
    const { words, rejected } = parsePaste(
      "hello\n老师。\n老 师\n一二三四五六七八九\n一二三四五六七八\n老师\n老师",
    );
    expect(words).toEqual(["一二三四五六七八", "老师"]);
    expect(rejected).toEqual([
      { line: "hello", reason: "not-chinese" },
      { line: "老师。", reason: "not-chinese" },
      { line: "老 师", reason: "not-chinese" },
      { line: "一二三四五六七八九", reason: "too-long" },
      { line: "老师", reason: "duplicate" },
    ]);
  });

  it("gives nothing for an empty paste", () => {
    expect(parsePaste(" \n \n")).toEqual({ words: [], rejected: [] });
  });
});

describe("draftWords", () => {
  it("fills a found word's reading, chosen; a multi-reading word's readings, none chosen", () => {
    const { drafts } = draftWords(["老师", "行"], lookup, hasStrokes, () => false, "simplified");
    expect(drafts).toEqual([
      {
        hanzi: "老师",
        manual: false,
        readings: [{ pinyin: "lǎo shī", english: "teacher", contextNote: "", chosen: true }],
      },
      {
        hanzi: "行",
        manual: false,
        readings: [
          { pinyin: "xíng", english: "to walk", contextNote: "", chosen: false },
          { pinyin: "háng", english: "row", contextNote: "", chosen: false },
        ],
      },
    ]);
  });

  it("leaves a word the dictionary lacks for the learner to fill in by hand", () => {
    const { drafts } = draftWords(["猫猫"], lookup, hasStrokes, () => false, "simplified");
    expect(drafts).toEqual([
      { hanzi: "猫猫", manual: true, readings: [{ pinyin: "", english: "", contextNote: "", chosen: true }] },
    ]);
  });

  it("rejects a word with a character that has no stroke data, naming it, before looking it up", () => {
    const { drafts, rejected } = draftWords(["好𠀾", "好"], lookup, hasStrokes, () => false, "simplified");
    expect(drafts.map((d) => d.hanzi)).toEqual(["好"]);
    expect(rejected).toEqual([{ line: "好𠀾", reason: "no-strokes", chars: ["𠀾"] }]);
  });
});

describe("draftWords in the other script", () => {
  it("rejects a word the dictionary has only in the other script, instead of drafting it by hand", () => {
    const other = (h: string) => h === "学习";
    const { drafts, rejected } = draftWords(["学习", "猫猫"], lookup, hasStrokes, other, "traditional");
    expect(drafts.map((d) => [d.hanzi, d.manual])).toEqual([["猫猫", true]]);
    expect(rejected).toEqual([{ line: "学习", reason: "other-script", deckScript: "traditional" }]);
  });

  it("uses the deck's own script first when a word is written the same in both", () => {
    const { drafts } = draftWords(["老师"], lookup, hasStrokes, () => true, "simplified");
    expect(drafts.map((d) => d.manual)).toEqual([false]);
  });
});

describe("rejectionMessage", () => {
  it("says why in plain words", () => {
    expect(rejectionMessage({ line: "x", reason: "not-chinese" })).toBe("Not Chinese characters only");
    expect(rejectionMessage({ line: "x", reason: "too-long" })).toBe("Longer than 8 characters: not a word");
    expect(rejectionMessage({ line: "x", reason: "duplicate" })).toBe("Already in this list");
    expect(rejectionMessage({ line: "x", reason: "no-strokes", chars: ["𠀾", "𠀿"] })).toBe(
      "No stroke data for 𠀾, 𠀿, so it can't be written",
    );
    expect(rejectionMessage({ line: "学习", reason: "other-script", deckScript: "traditional" })).toBe(
      "Simplified characters: this deck is traditional",
    );
    expect(rejectionMessage({ line: "學習", reason: "other-script", deckScript: "simplified" })).toBe(
      "Traditional characters: this deck is simplified",
    );
  });
});

const draft = (
  hanzi: string,
  readings: Partial<WordDraft["readings"][number]>[],
  manual = false,
): WordDraft => ({
  hanzi,
  manual,
  readings: readings.map((r) => ({ pinyin: "", english: "", contextNote: "", chosen: true, ...r })),
});

describe("toWords", () => {
  it("turns each chosen reading into a word, English and note trimmed; unchosen ones are left out", () => {
    const result = toWords(
      [
        draft("老师", [{ pinyin: "lǎo shī", english: " teacher ", contextNote: " (school) " }]),
        draft("行", [
          { pinyin: "xíng", english: "to walk" },
          { pinyin: "háng", english: "row", chosen: false },
        ]),
        draft("好", [{ pinyin: "hǎo", english: "good", chosen: false }]),
      ],
      "simplified",
    );
    expect(result).toEqual({
      words: [
        {
          script: "simplified",
          hanzi: "老师",
          pinyin: "lǎo shī",
          english: "teacher",
          contextNote: "(school)",
        },
        { script: "simplified", hanzi: "行", pinyin: "xíng", english: "to walk", contextNote: "" },
      ],
      errors: [],
    });
  });

  it("makes a separate word for each reading chosen", () => {
    const result = toWords(
      [
        draft("行", [
          { pinyin: "xíng", english: "a" },
          { pinyin: "háng", english: "b" },
        ]),
      ],
      "traditional",
    );
    expect(result.words.map((w) => w.pinyin)).toEqual(["xíng", "háng"]);
    expect(result.words.every((w) => w.script === "traditional")).toBe(true);
  });

  it("asks for a reading when a word with several has none chosen", () => {
    const result = toWords(
      [
        draft("好", [{ pinyin: "hǎo", english: "good" }]),
        draft("行", [
          { pinyin: "xíng", english: "a", chosen: false },
          { pinyin: "háng", english: "b", chosen: false },
        ]),
      ],
      "simplified",
    );
    expect(result.errors).toEqual([
      { word: 1, field: "reading", message: "Pick a reading for 行, or more than one" },
    ]);
  });

  it("takes typed pinyin with tone numbers for a word the dictionary lacks, and leaves it out when blank", () => {
    const result = toWords(
      [
        draft("猫猫", [{ pinyin: " mao1mao1 ", english: "kitty" }], true),
        draft("西安", [{ pinyin: "Xi1an1", english: "Xi'an" }], true),
        draft("狗狗", [{ pinyin: "  ", english: "" }], true),
      ],
      "simplified",
    );
    expect(result.errors).toEqual([]);
    expect(result.words.map((w) => w.pinyin)).toEqual(["māomāo", "Xī'ān"]);
  });

  it("rejects typed pinyin that doesn't give one syllable per character, and blank English", () => {
    const result = toWords(
      [
        draft("猫猫", [{ pinyin: "gou3", english: "kitty" }], true),
        draft("狗", [{ pinyin: "gou3", english: " " }], true),
        draft("好", [{ pinyin: "hǎo", english: "" }]),
      ],
      "simplified",
    );
    expect(result.errors).toEqual([
      {
        word: 0,
        reading: 0,
        field: "pinyin",
        message: "Pinyin for 猫猫 needs one syllable per character (2)",
      },
      { word: 1, reading: 0, field: "english", message: "English for 狗 can't be blank" },
      { word: 2, reading: 0, field: "english", message: "English for 好 can't be blank" },
    ]);
    expect(result.words).toEqual([]);
  });

  it("saves dictionary pinyin as shipped, even a reading that can't be split (呒 ḿ shows uncoloured)", () => {
    const result = toWords([draft("呒", [{ pinyin: "ḿ", english: "not to have" }])], "simplified");
    expect(result).toEqual({
      words: [{ script: "simplified", hanzi: "呒", pinyin: "ḿ", english: "not to have", contextNote: "" }],
      errors: [],
    });
  });

  it("says a deck needs at least one word when nothing is chosen", () => {
    expect(toWords([], "simplified").errors).toEqual([{ field: "words", message: "Add at least one word" }]);
    expect(
      toWords([draft("好", [{ pinyin: "hǎo", english: "good", chosen: false }])], "simplified").errors,
    ).toEqual([{ field: "words", message: "Add at least one word" }]);
  });
});
