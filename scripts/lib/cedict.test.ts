import { describe, expect, it } from "vitest";
import { DICTIONARY_SHARDS, dictionaryShard } from "../../src/domain/dictionary.ts";
import { buildDictionary } from "./cedict.ts";

const LINES = [
  "# CC-CEDICT",
  "#! version=1",
  "老師 老师 [lao3 shi1] /teacher/CL:個|个[ge4],位[wei4]/",
  "女兒 女儿 [nu:3 er2] /daughter/",
  "北京 北京 [Bei3 jing1] /Beijing municipality/",
  "行 行 [xing2] /to walk; to go/capable/all right; OK!/will do/",
  "行 行 [hang2] /row; line/",
  "王 王 [Wang2] /surname Wang/",
  "3C 3C [san1 C] /consumer electronics/",
  "一二三四五六七八 一二三四五六七八 [yi1 er4 san1 si4 wu3 liu4 qi1 ba1] /eight/",
  "一二三四五六七八九 一二三四五六七八九 [yi1 er4 san1 si4 wu3 liu4 qi1 ba1 jiu3] /nine/",
  "西安 西安 [Xi1 an1] /Xi'an/",
  "一點兒 一点儿 [yi1 dian3 r5] /a little/",
  "",
];
const strokes = new Set(Array.from("一點点兒老師师女兒儿北京行王西安一二三四五六七八九"));
const all = () => buildDictionary(LINES, (c) => strokes.has(c)).flat();

describe("buildDictionary", () => {
  it("keeps one row per reading: simplified, tone-marked pinyin, English, and traditional when it differs", () => {
    expect(all()).toContainEqual(["老师", "lǎo shī", "teacher", "老師"]);
    expect(all()).toContainEqual(["女儿", "nǚ ér", "daughter", "女兒"]);
    expect(all()).toContainEqual(["北京", "Běi jīng", "Beijing municipality"]);
    expect(all()).toContainEqual(["行", "háng", "row; line"]);
  });

  it("joins at most three senses, without classifiers", () => {
    expect(all()).toContainEqual(["行", "xíng", "to walk; to go; capable"]);
  });

  it("keeps CC-CEDICT's spaces between syllables, so a vowel-initial syllable stays apart", () => {
    expect(all()).toContainEqual(["西安", "Xī ān", "Xi'an"]);
  });

  it("writes erhua's r on the syllable before it, as the HSK lists do, so the word splits", () => {
    expect(all()).toContainEqual(["一点儿", "yī diǎnr", "a little", "一點兒"]);
  });

  it("leaves out comments, non-hanzi words, words over 8 characters and readings with no English left", () => {
    const words = all().map((r) => r[0]);
    expect(words).not.toContain("3C");
    expect(words).not.toContain("王"); // only "surname Wang"
    expect(words).toContain("一二三四五六七八");
    expect(words).not.toContain("一二三四五六七八九");
    expect(words.some((w) => w.startsWith("#"))).toBe(false);
  });

  it("leaves out words with a character that has no stroke data in either script", () => {
    const rows = buildDictionary(LINES, (c) => strokes.has(c) && c !== "师").flat();
    // 老師 still has every traditional stroke file, so it stays (a traditional deck can use it).
    expect(rows).toContainEqual(["老师", "lǎo shī", "teacher", "老師"]);
    const none = buildDictionary(LINES, (c) => strokes.has(c) && c !== "老").flat();
    expect(none.map((r) => r[0])).not.toContain("老师");
  });

  it("files each row under the shard of its simplified and of its traditional first character", () => {
    const shards = buildDictionary(LINES, (c) => strokes.has(c));
    expect(shards).toHaveLength(DICTIONARY_SHARDS);
    const row = ["女儿", "nǚ ér", "daughter", "女兒"];
    expect(shards[dictionaryShard("女儿")]).toContainEqual(row);
    expect(shards[dictionaryShard("女兒")]).toContainEqual(row);
    expect(shards.flat().filter((r) => r[0] === "女儿")).toHaveLength(1); // same first character: once
  });
});
