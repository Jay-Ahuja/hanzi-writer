import { describe, expect, it } from "vitest";
import { buildCharacters, buildLevel, englishFrom, type DictEntry } from "./hskData.ts";

const dict = (s: string, forms: [string, string[]][], t = s): DictEntry => ({
  s,
  f: forms.map(([y, m]) => ({ t, i: { y }, m })),
});

describe("englishFrom", () => {
  it("takes the meanings of the reading whose pinyin matches, ignoring spaces and case", () => {
    const entry = dict("吧", [
      ["bā", ["bar (loanword)"]],
      ["ba", ["(modal particle indicating suggestion or surmise)", "...right?"]],
    ]);
    expect(englishFrom("ba", entry)).toBe("(modal particle indicating suggestion or surmise); ...right?");
    expect(englishFrom("àihào", dict("爱好", [["ài hào", ["to like", "hobby"]]]))).toBe("to like; hobby");
  });

  it("keeps at most three meanings and drops classifiers, variants and surnames", () => {
    const entry = dict("白", [
      ["Bái", ["surname Bai"]],
      ["bái", ["white", "CL:個|个[ge4]", "variant of 白", "snowy", "pure", "bright"]],
    ]);
    expect(englishFrom("bái", entry)).toBe("white; snowy; pure");
  });

  it("falls back to a reading that matches without tones (neutral tone in the HSK list)", () => {
    const entry = dict("白天", [["bái tiān", ["daytime", "Taiwan pr. [bai2 tian5]"]]]);
    expect(englishFrom("báitian", entry)).toBe("daytime");
    expect(englishFrom("cèlüè", dict("策略", [["cè lu:è", ["tactics"]]]))).toBe("tactics");
  });

  it("counts meanings within one item (CC-CEDICT joins related senses with ';')", () => {
    const entry = dict("爱", [["ài", ["to love; to be fond of; to like", "affection"]]]);
    expect(englishFrom("ài", entry)).toBe("to love; to be fond of; to like");
  });

  it("drops senses that show any of the word's characters or point at its erhua base (decision #61)", () => {
    const home = dict("家", [
      ["jiā", ["used in 家伙 and 家俱"]],
      ["jiā", ["home", "family"]],
    ]);
    expect(englishFrom("jiā", home)).toBe("home; family");
    const fun = dict("好玩儿", [["hǎo wán r", ["erhua variant of 好玩", "amusing", "fun"]]]);
    expect(englishFrom("hǎowánr", fun)).toBe("amusing; fun");
    const later = dict(
      "后天",
      [["hòu tiān", ["the day after tomorrow", "life after birth (contrasted with 天)"]]],
      "後天",
    );
    expect(englishFrom("hòutiān", later)).toBe("the day after tomorrow");
    const traditional = dict("个", [["gè", ["see 個", "individual"]]], "個");
    expect(englishFrom("gè", traditional)).toBe("individual");
  });

  it("drops senses and asides that give another reading away (pinyin-only prompts would show it)", () => {
    const entry = dict("起来", [["qǐ lai", ["to stand up", "to get up", "also pr. [qǐ lái]"]]]);
    expect(englishFrom("qǐ lai", entry)).toBe("to stand up; to get up");
    const he = dict("和", [["hé", ["(joining two nouns) and", "with (Taiwan pr. [hàn])"]]]);
    expect(englishFrom("hé", he)).toBe("(joining two nouns) and; with");
    const xue = dict("血", [["xuè", ["blood", "colloquial pr. [xiě]"]]]);
    expect(englishFrom("xuè", xue)).toBe("blood");
    const waimian = dict("外面", [["wàimian", ["outside (also pr. [wài mian] for this sense)", "surface"]]]);
    expect(englishFrom("wàimian", waimian)).toBe("outside; surface");
    const jue = dict("嚼", [["jué", ["to chew", "also pr. [jue2]"]]]);
    expect(englishFrom("jué", jue)).toBe("to chew");
    const brackets = dict("方括号", [["fāng kuò hào", ["square brackets [ ]"]]]);
    expect(englishFrom("fāng kuò hào", brackets)).toBe("square brackets [ ]");
  });

  it("is undefined when no reading matches or the entry is missing", () => {
    expect(englishFrom("hēi", dict("白", [["bái", ["white"]]]))).toBeUndefined();
    expect(englishFrom("bái", undefined)).toBeUndefined();
  });
});

describe("buildLevel", () => {
  const strokes = new Set(Array.from("老师師爸好吗嗎"));
  const hasStrokes = (c: string) => strokes.has(c);

  it("builds words with both scripts, official pinyin and English", () => {
    const { words } = buildLevel(
      [["老師", "老师", "lǎoshī", "teacher (fallback)"]],
      new Map([["老师", dict("老师", [["lǎo shī", ["teacher"]]], "老師")]]),
      hasStrokes,
    );
    expect(words).toEqual([{ s: "老师", t: "老師", p: "lǎoshī", e: "teacher" }]);
  });

  it("adds each word's context note, keyed by simplified|shipped pinyin, and reports words without one", () => {
    const { words, report } = buildLevel(
      [
        ["老師", "老师", "lǎoshī", "teacher"],
        ["爸爸", "爸爸", "bàba", "dad"],
      ],
      new Map([["老师", dict("老师", [["lǎo shī", ["teacher"]]], "老師")]]),
      hasStrokes,
      {},
      { "老师|lǎoshī": "(at school)", "老师|lǎo shī": "(wrong key)" },
    );
    expect(words.map((w) => [w.s, w.n])).toEqual([
      ["老师", "(at school)"],
      ["爸爸", undefined],
    ]);
    expect(report.noNote).toEqual(["爸爸 bàba"]);
  });

  it("falls back to the list's own meaning (first three items) when no reading matches", () => {
    const { words, report } = buildLevel(
      [["爸爸", "爸爸", "bàba", "old man, father, papa, daddy, CL:個|个[ge4]"]],
      new Map(),
      hasStrokes,
    );
    expect(words[0].e).toBe("old man; father; papa");
    expect(report.englishFallback).toEqual(["爸爸"]);
  });

  it("drops patterns, words without stroke data and duplicates, and reports each", () => {
    const { words, report } = buildLevel(
      [
        ["…極了", "…极了", "…jíle", "extremely"],
        ["蛋", "蛋", "dàn", "egg"],
        ["好", "好", "hǎo", "good"],
        ["好", "好", "hǎo", "good again"],
        ["好", "好", "hào", "to like"],
      ],
      new Map(),
      hasStrokes,
    );
    expect(words.map((w) => `${w.s} ${w.p}`)).toEqual(["好 hǎo", "好 hào"]);
    expect(report.notAWord).toEqual(["…极了"]);
    expect(report.noStrokes).toEqual(["蛋"]);
    expect(report.duplicate).toEqual(["好 hǎo"]);
  });

  it("leaves a word out of the traditional deck only, when its traditional form lacks stroke data", () => {
    const { words, report } = buildLevel([["媽", "妈", "mā", "mum"]], new Map(), (c) => c === "妈");
    expect(words).toEqual([{ s: "妈", t: null, p: "mā", e: "mum" }]);
    expect(report.noTraditionalStrokes).toEqual(["媽"]);
  });

  it("repairs the pinyin it ships", () => {
    const { words } = buildLevel([["好", "好", "hǎor5", "good"]], new Map(), hasStrokes);
    expect(words[0].p).toBe("hǎor");
  });

  it("drops a word with no English from either source, and reports it", () => {
    const { words, report } = buildLevel([["好", "好", "hǎo", ""]], new Map(), hasStrokes);
    expect(words).toEqual([]);
    expect(report.noEnglish).toEqual(["好 hǎo"]);
  });

  it("applies overrides for words the sources get wrong, keyed by the list's simplified|pinyin", () => {
    const rows = [["好", "好", "hào", "to like"]];
    const overrides = { "好|hào": { p: "hǎo", e: "good" } };
    const { words, report } = buildLevel(rows, new Map(), hasStrokes, overrides);
    expect(words).toEqual([{ s: "好", t: "好", p: "hǎo", e: "good" }]);
    expect(report.overridden).toEqual(["好|hào"]);
  });

  it("applies an override's traditional characters, when the wrong reading is written with others", () => {
    const { words } = buildLevel([["師", "师", "hào", "x"]], new Map(), hasStrokes, {
      "师|hào": { p: "hǎo", e: "good", t: "好" },
    });
    expect(words).toEqual([{ s: "师", t: "好", p: "hǎo", e: "good" }]);
  });

  it("drops a second word with the same traditional form and pinyin (one card key per script)", () => {
    const { words, report } = buildLevel(
      [
        ["師", "师", "shī", "teacher"],
        ["師", "爸", "shī", "teacher again"],
      ],
      new Map(),
      hasStrokes,
    );
    expect(words.map((w) => w.s)).toEqual(["师"]);
    expect(report.duplicate).toEqual(["師 shī (traditional)"]);
  });

  it("reports English found only by matching without tones, for checking", () => {
    const entry = dict("白天", [["bái tiān", ["daytime"]]]);
    const { report } = buildLevel(
      [["白天", "白天", "báitian", "day"]],
      new Map([["白天", entry]]),
      () => true,
    );
    expect(report.tonelessMatch).toEqual(["白天 báitian"]);
  });

  it("reports pinyin that doesn't split into one syllable per character (no tone colours)", () => {
    const { report } = buildLevel([["嗎", "吗", "maxyz", "question particle"]], new Map(), hasStrokes);
    expect(report.unsplitPinyin).toEqual(["吗 maxyz"]);
  });
});

describe("buildCharacters", () => {
  it("keeps pinyin, meaning and radical for characters with stroke data", () => {
    const lines = [
      JSON.stringify({ character: "師", definition: "teacher, master", pinyin: ["shī"], radical: "巾" }),
      JSON.stringify({ character: "⺀", definition: "ice", pinyin: [], radical: "⺀" }),
      JSON.stringify({ character: "蛋", definition: "egg", pinyin: ["dàn"], radical: "虫" }),
      JSON.stringify({ character: "行", pinyin: ["xíng", "háng"], radical: "行" }),
      "",
    ];
    const chars = buildCharacters(lines, (c) => c !== "蛋");
    expect(chars).toEqual({
      師: ["shī", "teacher, master", "巾"],
      "⺀": ["", "ice", "⺀"],
      行: ["xíng, háng", "", "行"],
    });
  });
});
