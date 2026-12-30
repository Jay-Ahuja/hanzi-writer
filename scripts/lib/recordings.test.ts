import { describe, expect, it } from "vitest";
import type { HskWord } from "../../src/domain/hsk.ts";
import {
  chooseClips,
  packClips,
  PACK_BYTES,
  syllableOfFile,
  wordOfFile,
  type ClipChoice,
} from "./recordings.ts";

const hsk = (s: string, p: string, t: string | null = s): HskWord => ({ s, t, p, e: "x" });
const CEDICT = [
  "# a comment",
  "老師 老师 [lao3 shi1] /teacher/",
  "便宜 便宜 [bian4 yi2] /convenient/",
  "便宜 便宜 [pian2 yi5] /cheap/",
  "小心 小心 [xiao3 xin1] /to be careful/",
  "高漲 高涨 [gao1 zhang3] /to surge up/",
  "水 水 [Shui3] /surname Shui/",
  "水 水 [shui3] /water/",
  "發車 发车 [fa1 che1] /to depart/",
  "髮車 发车 [fa1 che1] /made up: a second traditional form/",
  "長 长 [chang2] /long/",
  "長 长 [zhang3] /chief/",
  "的 的 [de5] /of/",
  "的 的 [di2] /really and truly/",
  "的 的 [di4] /aim/",
];
const nameOf = (c: ClipChoice) => ("word" in c ? c.word : `syllable ${c.syllable}`);
const keysOf = (words: string[], levels: HskWord[][] = [], options?: Parameters<typeof chooseClips>[3]) =>
  Object.fromEntries(chooseClips(words, levels, CEDICT, options).clips.map((c) => [nameOf(c), c.keys]));

describe("wordOfFile", () => {
  it("reads the word from a file name, dropping invisible characters", () => {
    expect(wordOfFile("cmn-老师.mp3")).toBe("老师");
    expect(wordOfFile("cmn-聚会\u200b.mp3")).toBe("聚会");
  });

  it("leaves out patterns and other files", () => {
    expect(wordOfFile("cmn-一_也_.mp3")).toBeUndefined();
    expect(wordOfFile("README.md")).toBeUndefined();
  });
});

describe("chooseClips", () => {
  it("gives a word with one reading its recording, in both scripts", () => {
    expect(keysOf(["老师"])).toEqual({ 老师: ["老师|lǎoshī", "老師|lǎoshī"] });
    expect(keysOf(["发车"])).toEqual({ 发车: ["发车|fāchē", "發車|fāchē", "髮車|fāchē"] });
  });

  it("gives none to a word with several readings, and reports it (AC37)", () => {
    const { clips, ambiguous } = chooseClips(["便宜", "老师"], [], CEDICT);
    expect(clips.map(nameOf)).toEqual(["老师"]);
    expect(ambiguous).toEqual(["便宜"]);
  });

  it("counts a proper noun written with a capital as the same reading", () => {
    expect(keysOf(["水"])).toEqual({ 水: ["水|shuǐ"] });
  });

  it("takes a neutral tone in one list and a full tone in the other as one reading", () => {
    expect(keysOf(["小心"], [[hsk("小心", "xiǎoxin")]])).toEqual({ 小心: ["小心|xiǎoxin", "小心|xiǎoxīn"] });
  });

  it("gives none when the lists disagree on a full tone", () => {
    const { clips, ambiguous } = chooseClips(["高涨"], [[hsk("高涨", "gāozhàng", "高漲")]], CEDICT);
    expect(clips).toEqual([]);
    expect(ambiguous).toEqual(["高涨"]);
  });

  it("gives none where the neutral tone makes another word (用人 yòngren, a servant; yòngrén, to employ)", () => {
    const lines = ["用人 用人 [yong4 ren2] /servant/to employ sb/"];
    const { clips, ambiguous } = chooseClips(["用人"], [[hsk("用人", "yòngren")]], lines);
    expect(clips).toEqual([]);
    expect(ambiguous).toEqual(["用人"]);
  });

  it("uses HSK words CC-CEDICT lacks, with no traditional key when there is none", () => {
    expect(keysOf(["甲乙"], [[hsk("甲乙", "jiǎyǐ", null)]])).toEqual({ 甲乙: ["甲乙|jiǎyǐ"] });
  });

  it("leaves out and reports recordings of words in neither list", () => {
    const { clips, unknown } = chooseClips(["像棋"], [], CEDICT);
    expect(clips).toEqual([]);
    expect(unknown).toEqual(["像棋"]);
  });

  it("puts HSK words first, in level and list order, then the dictionary's, so words learned together share packs", () => {
    const levels = [[hsk("水", "shuǐ")], [hsk("小心", "xiǎoxīn")]];
    const { clips } = chooseClips(["发车", "小心", "老师", "水"], levels, CEDICT);
    expect(clips.map(nameOf)).toEqual(["水", "小心", "老师", "发车"]);
  });
});

describe("syllableOfFile", () => {
  it("reads a syllable recording's pinyin, with ü written v", () => {
    expect(syllableOfFile("cmn-chang2.mp3")).toBe("cháng");
    expect(syllableOfFile("cmn-lv4.mp3")).toBe("lǜ");
  });

  it("leaves out the neutral-tone set, which says more than the syllable", () => {
    // audio-cmn's tone5 files run up to four times as long as the others, and the user heard French
    // in cmn-ba5.mp3 (2026-12-25, played for 吧 ba). Tones 1–4 are 2.6–6.3 KB each, like one syllable.
    for (const name of ["cmn-ba5.mp3", "cmn-a5.mp3", "cmn-bing5.mp3"])
      expect(syllableOfFile(name), name).toBeUndefined();
    expect(syllableOfFile("cmn-ba4.mp3")).toBe("bà");
  });

  it("leaves out names that aren't one plain syllable", () => {
    // audio-cmn's own oddities: an underscore before some, and jv for ju.
    for (const name of ["cmn-_lvan1.mp3", "cmn-jv4.mp3", "cmn-chang.mp3", "cmn-老师.mp3", "README.md"])
      expect(syllableOfFile(name), name).toBeUndefined();
  });
});

describe("chooseClips: syllables and the checked list (spec 02, rules 2 and 3)", () => {
  const syllables = ["cháng", "zhǎng", "dí", "dì", "lǎo"];

  it("gives each reading of a character with several readings its own syllable, in both scripts, whether or not the word has a recording (AC37)", () => {
    expect(keysOf([], [], { syllables })).toEqual({
      "syllable cháng": ["长|cháng", "長|cháng"],
      "syllable zhǎng": ["长|zhǎng", "長|zhǎng"],
      // 的 de: no syllable recording.
      "syllable dí": ["的|dí"],
      "syllable dì": ["的|dì"],
    });
  });

  it("gives a character with one reading its syllable only when HSK teaches it and it has no recording", () => {
    const lines = ["老 老 [lao3] /old/"];
    const options = { syllables: ["lǎo"] };
    const inHsk = [[hsk("老", "lǎo")]];
    const names = (words: string[], levels: HskWord[][]) =>
      chooseClips(words, levels, lines, options).clips.map(nameOf);
    expect(names([], inHsk)).toEqual(["syllable lǎo"]);
    expect(names(["老"], inHsk)).toEqual(["老"]);
    expect(names([], [])).toEqual([]);
  });

  it("gives an ambiguous word's recording only to the readings a person ticked (AC37)", () => {
    const options = { syllables: ["dí"] };
    expect(keysOf(["便宜", "的"], [], options)).toEqual({ "syllable dí": ["的|dí"] });
    const checked = { 便宜: ["pián yi"], 的: ["de"], 长: [] };
    expect(keysOf(["便宜", "的", "长"], [], { ...options, checked })).toEqual({
      "syllable dí": ["的|dí"],
      便宜: ["便宜|piányi"],
      的: ["的|de"],
    });
  });

  it("puts word recordings first, then syllables, then checked words", () => {
    const { clips } = chooseClips(["的", "老师", "长", "便宜"], [], CEDICT, {
      syllables,
      checked: { 便宜: ["piányi"] },
    });
    expect(clips.map(nameOf)).toEqual([
      "老师",
      "syllable cháng",
      "syllable zhǎng",
      "syllable dí",
      "syllable dì",
      "便宜",
    ]);
  });

  it("refuses a checked reading the word doesn't have, or a word with no recording", () => {
    expect(() => chooseClips(["便宜"], [], CEDICT, { checked: { 便宜: ["biànyi"] } })).toThrow(
      /便宜.*biànyi/,
    );
    expect(() => chooseClips([], [], CEDICT, { checked: { 便宜: ["piányi"] } })).toThrow(/便宜/);
  });

  it("lists the recordings a person must listen to: ambiguous words, and characters with a reading no syllable has", () => {
    const { toCheck } = chooseClips(["便宜", "的", "长", "老师"], [[hsk("便宜", "piányi")]], CEDICT, {
      syllables,
    });
    expect(toCheck).toEqual([
      { word: "便宜", readings: ["piányi", "biànyí"], hsk: true },
      { word: "的", readings: ["de", "dí", "dì"], hsk: false },
    ]);
  });
});

describe("packClips", () => {
  const clip = (word: string, bytes: number, fill: number) => ({
    keys: [`${word}|a`, `${word}|b`],
    bytes: new Uint8Array(bytes).fill(fill),
  });

  it("cuts back out exactly the bytes that went in, for every key", () => {
    const clips = [clip("一", 40_000, 1), clip("二", 50_000, 2), clip("三", 30_000, 3)];
    const { index, files } = packClips(clips);
    expect(index.packs).toHaveLength(2);
    for (const { keys, bytes } of clips) {
      for (const key of keys) {
        const [pack, start, length] = index.clips[key];
        expect(files.get(index.packs[pack])!.slice(start, start + length)).toEqual(bytes);
      }
    }
  });

  it("keeps every pack within PACK_BYTES", () => {
    const { files } = packClips(Array.from({ length: 100 }, (_, i) => clip(String(i), 7_000, i)));
    expect(files.size).toBeGreaterThan(5);
    for (const bytes of files.values()) expect(bytes.length).toBeLessThanOrEqual(PACK_BYTES);
  });

  it("names a pack after its content: a changed clip renames only its own pack", () => {
    const before = packClips([clip("一", 90_000, 1), clip("二", 90_000, 2)]).index.packs;
    const after = packClips([clip("一", 90_000, 1), clip("二", 90_000, 9)]).index.packs;
    expect(after[0]).toBe(before[0]);
    expect(after[1]).not.toBe(before[1]);
  });

  it("packs the same bytes once, for every key that uses them", () => {
    const { index, files } = packClips([
      clip("一", 10, 1),
      { keys: ["壹|a"], bytes: new Uint8Array(10).fill(1) },
    ]);
    expect(index.clips["壹|a"]).toEqual(index.clips["一|a"]);
    expect([...files.values()].map((b) => b.length)).toEqual([10]);
  });

  it("keeps the first clip when two claim one key", () => {
    const { index } = packClips([clip("一", 10, 1), clip("一", 20, 2)]);
    expect(index.clips["一|a"]).toEqual([0, 0, 10]);
  });
});

describe("packClips after an earlier build", () => {
  const clip = (word: string, bytes: number, fill: number) => ({
    keys: [`${word}|a`],
    bytes: new Uint8Array(bytes).fill(fill),
  });
  const earlier = packClips([clip("一", 60_000, 1), clip("二", 60_000, 2), clip("三", 20_000, 3)]);

  it("keeps every earlier pack as it was, and puts new clips in new packs", () => {
    const { index, files } = packClips(
      [clip("零", 10_000, 9), clip("一", 60_000, 1), clip("二", 60_000, 2), clip("三", 20_000, 3)],
      earlier,
    );
    expect(index.packs.slice(0, 2)).toEqual(earlier.index.packs);
    for (const word of ["一", "二", "三"]) {
      const [pack, start, length] = index.clips[`${word}|a`];
      expect([index.packs[pack], start, length], word).toEqual([
        earlier.index.packs[earlier.index.clips[`${word}|a`][0]],
        ...earlier.index.clips[`${word}|a`].slice(1),
      ]);
    }
    // The last earlier pack had room, but is never changed.
    const [pack, start] = index.clips["零|a"];
    expect([pack, start]).toEqual([2, 0]);
    expect(files.get(index.packs[2])).toEqual(new Uint8Array(10_000).fill(9));
  });

  it("gives an earlier clip new keys where it is, and drops the keys of a clip no longer chosen", () => {
    const { index, files } = packClips(
      [{ keys: ["一|a", "壹|a"], bytes: new Uint8Array(60_000).fill(1) }, clip("三", 20_000, 3)],
      earlier,
    );
    expect(index.clips["壹|a"]).toEqual(index.clips["一|a"]);
    expect(index.clips["二|a"]).toBeUndefined();
    // Both earlier packs still hold a clip in use.
    expect(index.packs).toEqual(earlier.index.packs);
    expect([...files.keys()]).toEqual(earlier.index.packs);
  });

  it("leaves out an earlier pack no clip uses any more", () => {
    const { index } = packClips([clip("三", 20_000, 3)], earlier);
    expect(index.packs).toEqual([earlier.index.packs[1]]);
    expect(index.clips["三|a"]).toEqual([0, ...earlier.index.clips["三|a"].slice(1)]);
  });

  it("builds the same index again from its own output", () => {
    const clips = [clip("一", 60_000, 1), clip("二", 60_000, 2), clip("三", 20_000, 3)];
    expect(packClips(clips, earlier).index).toEqual(earlier.index);
  });
});
