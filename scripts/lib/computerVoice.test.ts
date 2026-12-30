import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { charactersOf } from "../../src/domain/card.ts";
import { HSK_LEVELS, type HskWord } from "../../src/domain/hsk.ts";
import { DICTIONARY_SHARDS, type DictionaryRow } from "../../src/domain/dictionary.ts";
import { syllables, toneless } from "../../src/domain/pinyin.ts";
import type { RecordingIndex } from "../../src/domain/recording.ts";
import { spoken, spokenTones, voicedClips, wordsToSay, wordSyllables } from "./computerVoice.ts";

describe("spokenTones", () => {
  const said = (hanzi: string, pinyin: string) =>
    spokenTones(
      hanzi,
      syllables(pinyin, charactersOf(hanzi).length)!.map((s) => s.tone),
    ).join("");
  it.each([
    ["你好", "nǐhǎo", "23"],
    ["水产品", "shuǐchǎnpǐn", "223"],
    ["姐姐", "jiějie", "35"], // the same character twice keeps it
    ["手里", "shǒuli", "25"], // 里 lost its tone, but still counts as a third
    ["椅子", "yǐzi", "35"],
    ["不客气", "bù kèqì", "244"],
    ["不同", "bùtóng", "42"],
    ["对不起", "duìbuqǐ", "453"],
    ["一共", "yīgòng", "24"],
    ["一起", "yīqǐ", "43"],
    ["一点点", "yīdiǎndiǎn", "423"],
    ["一个劲儿", "yīgejìnr", "2545"],
    ["唯一", "wéiyī", "21"], // at the end
    ["第一线", "dìyīxiàn", "414"], // it ranks
    ["独一无二", "dúyī-wú'èr", "2124"],
    ["不一会儿", "bù yīhuǐr", "4435"],
    ["有朝一日", "yǒuzhāo-yīrì", "3124"],
  ])("%s %s is said %s", (hanzi, pinyin, tones) => {
    expect(said(hanzi, pinyin)).toBe(tones);
  });
});

describe("spoken", () => {
  it.each([
    ["你好", "nǐhǎo", "ni2 hao3"],
    ["便宜", "piányi", "pian2 yi5"],
    ["便宜", "biànyí", "bian4 yi2"],
    ["中国", "Zhōngguó", "zhong1 guo2"],
    ["女婿", "nǚxu", "nv3 xu5"],
    ["哪儿", "nǎr", "na3 +儿"], // 儿 colours the syllable before it
    ["模特儿", "mótèr", "mo2 te4 +儿"],
    ["孤儿", "gūér", "gu1 er2"], // a syllable of its own, though the list leaves out the apostrophe
    ["女儿", "nǚér", "nv3 er2"],
    ["平安", "píngān", "ping2 an1"],
    ["反而", "fǎnér", "fan3 er2"],
    ["独一无二", "dúyī-wúèr", "du2 yi1 wu2 er4"],
  ])("%s %s sounds like %s", (hanzi, pinyin, sound) => {
    const { syllables: said, tones, erhua } = spoken(hanzi, pinyin);
    expect([...said.map((s, i) => s + tones[i]), ...(erhua ? ["+儿"] : [])].join(" ")).toBe(sound);
  });

  const words = HSK_LEVELS.flatMap(
    (n) => JSON.parse(readFileSync(`public/data/hsk-${n}.json`, "utf8")) as HskWord[],
  );

  it("never starts a character that only reads with a vowel first (安, 爱, 儿) on another letter", () => {
    const readings = new Map<string, string[]>();
    for (let n = 0; n < DICTIONARY_SHARDS; n++)
      for (const [s, p] of JSON.parse(
        readFileSync(`public/data/cedict/${n}.json`, "utf8"),
      ) as DictionaryRow[])
        if (charactersOf(s).length === 1) readings.set(s, [...(readings.get(s) ?? []), toneless(p)]);
    const vowelFirst = (c: string) => readings.get(c)?.every((r) => /^[aoe]/.test(r));
    const cut = words.flatMap(({ s, p }) =>
      charactersOf(s).map((c, i) => ({ s, p, c, said: toneless(wordSyllables(s, p)![i]) })),
    );
    const checked = cut.filter(({ c, said }) => vowelFirst(c) && !(c === "儿" && said === "r"));
    expect(checked.length).toBeGreaterThan(100);
    expect(checked.filter(({ said }) => !/^[aoe]/.test(said)).map(({ s, p }) => `${s} ${p}`)).toEqual([]);
  });

  it("splits every HSK word, a syllable for each character but erhua's 儿", () => {
    const wrong = words.filter(({ s, p }) => {
      const { syllables: said, erhua } = spoken(s, p);
      return said.length + Number(erhua) !== charactersOf(s).length || !said.every((x) => /^[a-z]+$/.test(x));
    });
    expect(wrong.map((w) => w.s)).toEqual([]);
  });

  it("refuses pinyin that doesn't fit the characters", () => {
    expect(() => spoken("你好", "nǐ")).toThrow("can't split");
  });
});

describe("wordsToSay", () => {
  const word = (s: string, p: string, t: string | null = s): HskWord => ({ s, t, p, e: "x" });

  it("lists the words with no recording, once each, with a key for both scripts", () => {
    const levels = [
      [word("老师", "lǎoshī", "老師"), word("唱歌", "chàng gē")],
      [word("中国", "Zhōngguó", "中國")],
    ];
    expect(wordsToSay(levels, new Set(["老师|lǎoshī", "老師|lǎoshī"])).toSay).toEqual([
      {
        key: "唱歌|chànggē",
        keys: ["唱歌|chànggē"],
        hanzi: "唱歌",
        light: false,
        syllables: ["chang", "ge"],
        tones: [4, 1],
        erhua: false,
      },
      {
        key: "中国|zhōngguó",
        keys: ["中国|zhōngguó", "中國|zhōngguó"],
        hanzi: "中国",
        light: false,
        syllables: ["zhong", "guo"],
        tones: [1, 2],
        erhua: false,
      },
    ]);
    expect(wordsToSay([[word("唱歌", "chàng gē")], [word("唱歌", "chànggē")]], new Set()).toSay).toHaveLength(
      1,
    );
  });

  it("asks for a neutral tone to be heard only where a full one makes another word", () => {
    const levels = [
      [word("东西", "dōngxi"), word("地方", "dìfang"), word("运动", "yùndong"), word("运动", "yùndòng")],
    ];
    const dictionary = new Map([
      ["东西", ["dōng xī", "dōng xi"]],
      ["地方", ["dì fāng"]], // one word, spelled two ways
      ["运动", ["yùn dòng"]], // two, though CC-CEDICT gives one (NEUTRAL_IS_ANOTHER_WORD)
    ]);
    expect(wordsToSay(levels, new Set(), { dictionary }).toSay.map((w) => w.light)).toEqual([
      true,
      false,
      true,
      false,
    ]);
  });

  it("keeps two readings of a word apart, and leaves out a missing traditional form", () => {
    const levels = [[word("便宜", "piányi"), word("便宜", "biànyí", null)]];
    expect(wordsToSay(levels, new Set()).toSay.map((w) => w.keys)).toEqual([
      ["便宜|piányi"],
      ["便宜|biànyí"],
    ]);
  });

  it("leaves out words CC-CEDICT reads another way, and clips a person rejected", () => {
    const levels = [
      [word("肚子", "dǔzi"), word("一言一行", "yīyányìxíng"), word("唱歌", "chànggē"), word("歌", "gē")],
    ];
    const dictionary = new Map([
      ["肚子", ["dù zi"]],
      ["一言一行", ["yī yán yī xíng"]], // the same once spoken
    ]);
    const { toSay, unsure } = wordsToSay(levels, new Set(), { dictionary, rejected: ["歌|gē"] });
    expect(toSay.map((w) => w.hanzi)).toEqual(["一言一行", "唱歌"]);
    expect(unsure).toEqual(["肚子|dǔzi"]);
  });

  it("says a word CC-CEDICT reads another way when the HSK website agrees with the list", () => {
    const dictionary = new Map([["下载", ["xià zǎi"]]]);
    const { toSay, unsure } = wordsToSay([[word("下载", "xiàzài")]], new Set(), { dictionary });
    expect(toSay.map((w) => w.key)).toEqual(["下载|xiàzài"]);
    expect(unsure).toEqual([]);
  });
});

describe("voicedClips", () => {
  const { toSay } = wordsToSay(
    [["一", "二", "三", "四"].map((s, i) => ({ s, t: s, p: ["yī", "èr", "sān", "sì"][i], e: "x" }))],
    new Set(),
  );
  const earlier = {
    index: {
      packs: ["p.bin"],
      clips: { "一|yī": [0, 0, 1], "二|èr": [0, 1, 2], "三|sān": [0, 3, 1] },
    } as RecordingIndex,
    files: new Map([["p.bin", new Uint8Array([1, 2, 2, 3])]]),
  };

  it("packs a new clip before the shipped one, keeps a shipped one of the voice's, and never takes a person's", () => {
    const made = (key: string) => (key === "一|yī" ? new Uint8Array([9]) : undefined);
    const clips = voicedClips(toSay, made, new Set(["一|yī", "二|èr"]), earlier);
    expect(clips.map((c) => [c.key, [...c.bytes]])).toEqual([
      ["一|yī", [9]],
      ["二|èr", [2, 2]],
    ]);
    expect(voicedClips(toSay, made, new Set()).map((c) => c.key)).toEqual(["一|yī"]);
  });
});
