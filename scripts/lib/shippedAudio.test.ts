// Invariants of the recordings the app ships (public/data/audio/, written by `npm run data:audio`),
// checked on the committed files like the word lists (shippedData.test.ts).
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { charactersOf } from "../../src/domain/card.ts";
import { SAMPLE_WORDS } from "../../src/db/seed.ts";
import { DICTIONARY_SHARDS, type DictionaryRow } from "../../src/domain/dictionary.ts";
import { HSK_LEVELS, type HskWord } from "../../src/domain/hsk.ts";
import { pinyinKey, syllables, toneless } from "../../src/domain/pinyin.ts";
import { recordingKey, type RecordingIndex } from "../../src/domain/recording.ts";
import { PACK_BYTES } from "./recordings.ts";

const DATA = resolve(import.meta.dirname, "../../public/data");
const read = <T>(name: string): T => JSON.parse(readFileSync(join(DATA, name), "utf8")) as T;
const { packs, clips } = read<RecordingIndex>("audio/index.json");
const packBytes = packs.map((name) => readFileSync(join(DATA, "audio", name)));
const hsk = HSK_LEVELS.map((n) => read<HskWord[]>(`hsk-${n}.json`));

describe("audio/", () => {
  it("holds exactly the packs the index names, each named after its content", () => {
    const files = readdirSync(join(DATA, "audio")).filter((f) => f !== "index.json");
    expect(files.sort()).toEqual([...packs].sort());
    const misnamed = packs.filter(
      (name, i) => name !== `${createHash("sha256").update(packBytes[i]).digest("hex").slice(0, 12)}.bin`,
    );
    expect(misnamed).toEqual([]);
  });

  it("keeps packs small enough to load while writing, and far from the host's 20,000 files", () => {
    expect(packBytes.filter((b) => b.length > PACK_BYTES)).toEqual([]);
    expect(packs.length).toBeLessThan(1000);
  });

  it("cuts every clip out at the start of an MP3, filling each pack without gaps", () => {
    const starts = packs.map(() => new Map<number, number>());
    for (const [pack, start, length] of Object.values(clips)) starts[pack].set(start, length);
    const wrong: string[] = [];
    starts.forEach((of, pack) => {
      let at = 0;
      for (const [start, length] of [...of].sort((a, b) => a[0] - b[0])) {
        const bytes = packBytes[pack];
        // A clip starts with an MPEG-2 layer III frame header, or (two of them) an ID3 tag.
        const frame = bytes[start] === 0xff && (bytes[start + 1] & 0xfe) === 0xf2;
        const tag = bytes.toString("latin1", start, start + 3) === "ID3";
        if (start !== at || !(frame || tag)) wrong.push(`${packs[pack]} at ${start}`);
        at = start + length;
      }
      if (at !== packBytes[pack].length) wrong.push(`${packs[pack]} ends at ${at}`);
    });
    expect(wrong).toEqual([]);
  });

  it("has a recording for most HSK 1–6 words, and gives both scripts the same one (AC37)", () => {
    const words = hsk.slice(0, 6).flat();
    const recorded = words.filter((w) => clips[recordingKey(w.s, w.p)]);
    expect(recorded.length / words.length).toBeGreaterThan(0.7);
    const differs = recorded.filter(
      (w) => w.t && String(clips[recordingKey(w.t, w.p)]) !== String(clips[recordingKey(w.s, w.p)]),
    );
    expect(differs.map((w) => w.s)).toEqual([]);
  });

  it("has none for an HSK word the lists give several readings, as nobody has checked which it says (AC37)", () => {
    const rows = Array.from({ length: DICTIONARY_SHARDS }, (_, n) =>
      read<DictionaryRow[]>(`cedict/${n}.json`),
    ).flat();
    const collect = (pairs: [string, string][]) => {
      const readings = new Map<string, Set<string>>();
      for (const [s, p] of pairs) readings.set(s, (readings.get(s) ?? new Set()).add(pinyinKey(p)));
      return (s: string) => [...(readings.get(s) ?? [])];
    };
    const inCedict = collect(rows.map(([s, p]) => [s, p]));
    const inHsk = collect(hsk.flat().map((w) => [w.s, w.p]));
    // Between the two lists, only a neutral tone may differ.
    const conflict = (a: string, b: string, s: string) => {
      const [x, y] = [a, b].map((p) => syllables(p, charactersOf(s).length));
      if (!x || !y) return true;
      return x.some(
        ({ text, tone }, i) =>
          toneless(text) !== toneless(y[i].text) || (tone !== y[i].tone && tone !== 5 && y[i].tone !== 5),
      );
    };
    const severalWays = hsk.flat().filter(({ s }) => {
      const [c, h] = [inCedict(s), inHsk(s)];
      return c.length > 1 || h.length > 1 || (c.length === 1 && c[0] !== h[0] && conflict(c[0], h[0], s));
    });
    expect(severalWays.length).toBeGreaterThan(100);
    expect(severalWays.filter((w) => clips[recordingKey(w.s, w.p)]).map((w) => w.s)).toEqual([]);
    for (const [hanzi, pinyin] of [
      ["长", "cháng"],
      ["长", "zhǎng"],
      ["便宜", "piányi"],
      ["东西", "dōngxi"],
      ["高涨", "gāozhàng"],
      ["用人", "yòngren"],
      ["用人", "yòngrén"],
    ])
      expect(clips[recordingKey(hanzi, pinyin)], hanzi).toBeUndefined();
  });

  it("has the sample deck's words but 你好 and 中国, which audio-cmn lacks (the e2e tests rely on it)", () => {
    const recorded = SAMPLE_WORDS.filter((w) => clips[recordingKey(w.hanzi, w.pinyin)]);
    expect(recorded.map((w) => w.hanzi)).toEqual(["老师", "学生", "谢谢"]);
  });
});
