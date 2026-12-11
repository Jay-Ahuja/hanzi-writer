import { describe, expect, it } from "vitest";
import {
  fromNumbered,
  normalizePinyin,
  pinyinKey,
  repairPinyin,
  syllables,
  toneless,
  toneOf,
} from "./pinyin.ts";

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

describe("pinyinKey", () => {
  it("ignores spacing, case, apostrophes and hyphens", () => {
    expect(pinyinKey("lǎoshī")).toBe(pinyinKey("lǎo shī"));
    expect(pinyinKey("Xī'ān")).toBe(pinyinKey("xī ān"));
    expect(pinyinKey("Xī’ān")).toBe("xīān");
    expect(pinyinKey("Xī‘ān")).toBe("xīān");
    expect(pinyinKey("Xīʼān")).toBe("xīān");
    expect(pinyinKey("wúkě-hòufēi")).toBe("wúkěhòufēi");
  });

  it("composes tone marks and writes u: as ü", () => {
    expect(pinyinKey("nu\u0308\u030C")).toBe("nǚ");
    expect(pinyinKey("lu:\u0300")).toBe(pinyinKey("lǜ"));
    expect(pinyinKey("nu:3")).toBe("nü3");
  });

  it("keeps tones apart", () => {
    expect(pinyinKey("mǎi")).not.toBe(pinyinKey("mài"));
    expect(pinyinKey("nǚ")).not.toBe(pinyinKey("nǔ"));
  });
});

describe("toneless", () => {
  it("drops tone marks, case and spacing, and keeps ü apart from u", () => {
    expect(toneless("Lǎo shī")).toBe("laoshi");
    expect(toneless("nǚ")).toBe("nv");
    expect(toneless("lǜ")).not.toBe(toneless("lù"));
    expect(toneless("nu:3")).toBe("nv3");
  });
});

describe("fromNumbered", () => {
  it("turns tone digits into tone marks, keeping spacing", () => {
    expect(fromNumbered("lao3 shi1")).toBe("lǎo shī");
    expect(fromNumbered("ma1 ma2 ma3 ma4")).toBe("mā má mǎ mà");
    expect(fromNumbered("lao3shi1")).toBe("lǎoshī");
  });

  it("gives the neutral tone no mark, from 5 or no digit", () => {
    expect(fromNumbered("xie4 xie5")).toBe("xiè xie");
    expect(fromNumbered("xie4 xie")).toBe("xiè xie");
    expect(fromNumbered("yi1 hui4 r5")).toBe("yī huì r");
  });

  it("marks a or e first, then the o of ou, else the last vowel (liú, huì)", () => {
    expect(fromNumbered("hao3")).toBe("hǎo");
    expect(fromNumbered("xue2")).toBe("xué");
    expect(fromNumbered("dou1")).toBe("dōu");
    expect(fromNumbered("liu2")).toBe("liú");
    expect(fromNumbered("hui4")).toBe("huì");
    expect(fromNumbered("er2")).toBe("ér");
    expect(fromNumbered("guo2")).toBe("guó");
  });

  it("writes u: and v as ü", () => {
    expect(fromNumbered("lu:4")).toBe("lǜ");
    expect(fromNumbered("nv3")).toBe("nǚ");
    expect(fromNumbered("lu:e4")).toBe("lüè");
  });

  it("keeps capitals (proper nouns)", () => {
    expect(fromNumbered("Zhong1 guo2")).toBe("Zhōng guó");
    expect(fromNumbered("An1 hui1")).toBe("Ān huī");
  });

  it("marks m or n in syllables without a vowel, so their tones stay apart", () => {
    expect(fromNumbered("m2")).toBe("ḿ");
    expect(fromNumbered("ng2")).toBe("ńg");
    expect(fromNumbered("ng3")).toBe("ňg");
    expect(pinyinKey(fromNumbered("ng3"))).not.toBe(pinyinKey(fromNumbered("ng4")));
    expect(fromNumbered("hm5")).toBe("hm");
  });

  it("reads v as ü only after l or n, leaving other Latin letters alone", () => {
    expect(fromNumbered("lve4")).toBe("lüè");
    expect(fromNumbered("DVD")).toBe("DVD");
    expect(fromNumbered("V ling3")).toBe("V lǐng");
  });

  it("leaves tone-marked pinyin as it is", () => {
    expect(fromNumbered("lǎoshī")).toBe("lǎoshī");
    expect(fromNumbered("nǚ'ér")).toBe("nǚ'ér");
  });

  it("gives output syllables() can split", () => {
    expect(syllables(fromNumbered("lao3 shi1"), 2)!.map((s) => s.tone)).toEqual([3, 1]);
    expect(syllables(fromNumbered("Xi1 an1"), 2)!.map((s) => s.text)).toEqual(["Xī", "ān"]);
  });
});

describe("normalizePinyin", () => {
  it("trims, collapses spaces and composes tone marks", () => {
    expect(normalizePinyin("  huí  qu ")).toBe("huí qu");
    expect(normalizePinyin("nu\u0308")).toBe("nü");
  });
});

describe("repairPinyin", () => {
  it("leaves pinyin that already splits alone", () => {
    expect(repairPinyin("lǎoshī", 2)).toBe("lǎoshī");
    expect(repairPinyin("bù kèqì", 3)).toBe("bù kèqì");
  });

  it("drops a tone digit on erhua", () => {
    expect(repairPinyin("yīhuìr5", 3)).toBe("yīhuìr");
  });

  it("adds the fewest apostrophes before a, o, e syllables that make it split", () => {
    expect(repairPinyin("bǎoān", 2)).toBe("bǎo'ān");
    expect(repairPinyin("bùdéérzhī", 4)).toBe("bùdé'érzhī");
    expect(repairPinyin("jiāotóu-jiēěr", 4)).toBe("jiāotóu-jiē'ěr");
  });

  it("returns the pinyin unchanged (digit dropped) when nothing makes it split", () => {
    expect(repairPinyin("maxyz", 1)).toBe("maxyz");
  });
});
