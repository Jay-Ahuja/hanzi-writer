import { describe, expect, it } from "vitest";
import { DICTIONARY_SHARDS, dictionaryShard, readingsOf, type DictionaryRow } from "./dictionary.ts";

const ROWS: DictionaryRow[] = [
  ["行", "xíng", "to walk; to go; capable"],
  ["行", "háng", "row; line"],
  ["老师", "lǎo shī", "teacher", "老師"],
  ["北京", "Běi jīng", "Beijing"],
  ["了", "le", "(completed action marker)"],
  ["了", "liǎo", "to finish"],
  ["了", "Le", "particle (proper)"],
  ["发", "fā", "to send out", "發"],
  ["发", "fà", "hair", "髮"],
];

describe("dictionaryShard", () => {
  it("picks a shard from the first character, the same for any word that starts with it", () => {
    expect(dictionaryShard("老师")).toBe(dictionaryShard("老"));
    expect(dictionaryShard("老")).toBe("老".codePointAt(0)! % DICTIONARY_SHARDS);
    // A character outside the BMP counts as one code point.
    expect(dictionaryShard("𠀾")).toBe(0x2003e % DICTIONARY_SHARDS);
  });
});

describe("readingsOf", () => {
  it("lists every reading of a simplified word, in dictionary order", () => {
    expect(readingsOf(ROWS, "行", "simplified")).toEqual([
      { pinyin: "xíng", english: "to walk; to go; capable" },
      { pinyin: "háng", english: "row; line" },
    ]);
  });

  it("finds a traditional word by its traditional form only", () => {
    expect(readingsOf(ROWS, "老師", "traditional")).toEqual([{ pinyin: "lǎo shī", english: "teacher" }]);
    expect(readingsOf(ROWS, "老师", "traditional")).toEqual([]);
    expect(readingsOf(ROWS, "老師", "simplified")).toEqual([]);
    expect(readingsOf(ROWS, "北京", "traditional")).toEqual([{ pinyin: "Běi jīng", english: "Beijing" }]);
    expect(readingsOf(ROWS, "髮", "traditional")).toEqual([{ pinyin: "fà", english: "hair" }]);
  });

  it("merges readings that are the same card (case and spacing ignored), keeping the first pinyin", () => {
    expect(readingsOf(ROWS, "了", "simplified")).toEqual([
      { pinyin: "le", english: "(completed action marker); particle (proper)" },
      { pinyin: "liǎo", english: "to finish" },
    ]);
  });

  it("prefers the common (lowercase) reading's pinyin and English when a proper noun comes first", () => {
    const rows: DictionaryRow[] = [
      ["水", "Shuǐ", "Shui ethnic group"],
      ["水", "shuǐ", "water"],
    ];
    expect(readingsOf(rows, "水", "simplified")).toEqual([
      { pinyin: "shuǐ", english: "water; Shui ethnic group" },
    ]);
  });

  it("finds nothing for a word that isn't there", () => {
    expect(readingsOf(ROWS, "猫", "simplified")).toEqual([]);
  });
});
