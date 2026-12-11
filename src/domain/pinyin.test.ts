import { describe, expect, it } from "vitest";
import { syllables, toneOf } from "./pinyin.ts";

describe("toneOf", () => {
  it("reads the tone from the tone mark, 5 for neutral", () => {
    expect(toneOf("mā")).toBe(1);
    expect(toneOf("má")).toBe(2);
    expect(toneOf("mǎ")).toBe(3);
    expect(toneOf("mà")).toBe(4);
    expect(toneOf("ma")).toBe(5);
    expect(toneOf("lǘ")).toBe(2);
    expect(toneOf("Zhōng")).toBe(1);
  });
});

describe("syllables", () => {
  it("splits word pinyin into one syllable per character, with its tone", () => {
    expect(syllables("lǎoshī", 2)).toEqual([
      { text: "lǎo", tone: 3 },
      { text: "shī", tone: 1 },
    ]);
    expect(syllables("xuésheng", 2)).toEqual([
      { text: "xué", tone: 2 },
      { text: "sheng", tone: 5 },
    ]);
    expect(syllables("Zhōngguó", 2)).toEqual([
      { text: "Zhōng", tone: 1 },
      { text: "guó", tone: 2 },
    ]);
    expect(syllables("xièxie", 2)!.map((s) => s.tone)).toEqual([4, 5]);
  });

  it("keeps spaces and apostrophes out of the syllables", () => {
    expect(syllables("nǐ hǎo", 2)!.map((s) => s.text)).toEqual(["nǐ", "hǎo"]);
    expect(syllables("Xī'ān", 2)!.map((s) => s.text)).toEqual(["Xī", "ān"]);
  });

  it("gives a final n or g to the next syllable, since a vowel-initial one needs an apostrophe", () => {
    expect(syllables("dāngāo", 2)!.map((s) => s.text)).toEqual(["dān", "gāo"]);
    expect(syllables("tiān'ānmén", 3)!.map((s) => s.text)).toEqual(["tiān", "ān", "mén"]);
    expect(syllables("Běijīng", 2)!.map((s) => s.text)).toEqual(["Běi", "jīng"]);
  });

  it("splits erhua: a trailing r is the 儿 syllable, neutral tone", () => {
    expect(syllables("nǎr", 2)).toEqual([
      { text: "nǎ", tone: 3 },
      { text: "r", tone: 5 },
    ]);
    expect(syllables("yìdiǎnr", 3)!.map((s) => s.text)).toEqual(["yì", "diǎn", "r"]);
    expect(syllables("yíhuìr", 3)!.map((s) => s.text)).toEqual(["yí", "huì", "r"]);
    expect(syllables("huār", 2)!.map((s) => s.text)).toEqual(["huā", "r"]);
    expect(syllables("ér", 1)!.map((s) => s.text)).toEqual(["ér"]); // 儿 on its own
  });

  it("allows a syllable without an initial only for finals that stand alone (a, o, e …)", () => {
    expect(syllables("jiu", 2)).toBeUndefined(); // not ji + u
    expect(syllables("liúyī", 3)).toBeUndefined(); // not li + ú + yī
    expect(syllables("ài", 1)!.map((s) => s.text)).toEqual(["ài"]);
    expect(syllables("ōu", 1)!.map((s) => s.text)).toEqual(["ōu"]);
  });

  it("stays fast on long input that can't be split", () => {
    const start = performance.now();
    expect(syllables("jiu".repeat(20), 60)).toBeUndefined();
    expect(performance.now() - start).toBeLessThan(200);
  });

  it("returns undefined when the pinyin can't be split into that many syllables", () => {
    expect(syllables("lǎoshī", 3)).toBeUndefined();
    expect(syllables("hello", 1)).toBeUndefined();
    expect(syllables("", 1)).toBeUndefined();
  });
});
