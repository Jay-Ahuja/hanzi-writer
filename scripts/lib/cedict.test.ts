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
  "一點 一点 [yi1 dian3] /a bit; a little bit/one o'clock (abbr. for 一點鍾|一点钟[yi1 dian3 zhong1])/",
  "教師 教师 [jiao4 shi1] /teacher/(cf. 老師|老师[lao3 shi1])/",
  "教員 教员 [jiao4 yuan2] /teacher/(cf. 老師|老师[lao3 shi1])/",
  "好好兒 好好儿 [hao3 hao1 r5] /erhua variant of 好好[hao3 hao3]/",
  "好好 好好 [hao3 hao3] /well; carefully/",
  "光棍兒 光棍儿 [guang1 gun4 r5] /bachelor; single man (erhua form of 光棍[guang1 gun4])/",
  "點兒 点儿 [dian3 r5] /erhua variant of 點|点[dian3]/",
  "水 水 [shui3] /water/to swim (used mostly in 會水|会水[hui4 shui3] and 水性[shui3 xing4])/",
  "行 行 [heng2] /used in 道行[dao4 heng2]/",
  "",
];
const strokes = new Set(Array.from("員员一點点兒好水道教光棍老師师女兒儿北京行王西安一二三四五六七八九"));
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

  it("writes cross-references as the simplified word, without numbered pinyin", () => {
    expect(all()).toContainEqual(["教员", "jiào yuán", "teacher; (cf. 老师)", "教員"]);
  });

  it("leaves out a sense that shows any of the word's characters (spec decision #61)", () => {
    // 老师 shares 师 with 教师; 一点钟 contains 一点.
    expect(all()).toContainEqual(["教师", "jiào shī", "teacher", "教師"]);
    expect(all()).toContainEqual(["一点", "yī diǎn", "a bit; a little bit", "一點"]);
  });

  it("gives an erhua variant the English of the word it varies, or leaves it out when that is unknown", () => {
    expect(all()).toContainEqual(["好好儿", "hǎo hāor", "well; carefully", "好好兒"]);
    expect(all().map((r) => r[0])).not.toContain("点儿"); // 点 dian3 isn't in these lines
    // A sense that only mentions the variant ("single man (erhua form of 光棍)") is left out.
    expect(all()).toContainEqual(["光棍儿", "guāng gùnr", "bachelor", "光棍兒"]);
  });

  it("never gives English that shows the word itself; a reading left with none is left out", () => {
    expect(all()).toContainEqual(["水", "shuǐ", "water"]);
    expect(
      all()
        .filter((r) => r[0] === "行")
        .map((r) => r[1]),
    ).not.toContain("héng");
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
