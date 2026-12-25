import { describe, expect, it } from "vitest";
import type { HskWord } from "../../src/domain/hsk.ts";
import { chooseClips, packClips, PACK_BYTES, wordOfFile } from "./recordings.ts";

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
];
const keysOf = (words: string[], levels: HskWord[][] = []) =>
  Object.fromEntries(chooseClips(words, levels, CEDICT).clips.map((c) => [c.word, c.keys]));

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
    expect(clips.map((c) => c.word)).toEqual(["老师"]);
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
    expect(clips.map((c) => c.word)).toEqual(["水", "小心", "老师", "发车"]);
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

  it("keeps the first clip when two claim one key", () => {
    const { index } = packClips([clip("一", 10, 1), clip("一", 20, 2)]);
    expect(index.clips["一|a"]).toEqual([0, 0, 10]);
  });
});
