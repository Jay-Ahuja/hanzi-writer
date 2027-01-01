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
import { FORMER_WORDS } from "./hskOverrides.ts";
import { PACK_BYTES, type CheckedReadings } from "./recordings.ts";

const DATA = resolve(import.meta.dirname, "../../public/data");
const read = <T>(name: string): T => JSON.parse(readFileSync(join(DATA, name), "utf8")) as T;
const { packs, clips } = read<RecordingIndex>("audio/index.json");
const packBytes = packs.map((name) => readFileSync(join(DATA, "audio", name)));
const hsk = HSK_LEVELS.map((n) => read<HskWord[]>(`hsk-${n}.json`));
const checked = JSON.parse(
  readFileSync(resolve(import.meta.dirname, "../data/checked-readings.json"), "utf8"),
) as CheckedReadings;
/** The words the computer voice says (scripts/computer-voice.py): its clips say exactly their key's pinyin. */
const voiced = new Set(
  JSON.parse(readFileSync(resolve(import.meta.dirname, "../data/computer-voiced.json"), "utf8")) as string[],
);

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

  it("cuts every clip out at the start of an MP3, never overlapping another, and wastes little", () => {
    const starts = packs.map(() => new Map<number, number>());
    for (const [pack, start, length] of Object.values(clips)) starts[pack].set(start, length);
    const wrong: string[] = [];
    // Packs only grow (packClips), so a clip no longer chosen leaves its bytes behind, unused.
    let unused = 0;
    starts.forEach((of, pack) => {
      let at = 0;
      for (const [start, length] of [...of].sort((a, b) => a[0] - b[0])) {
        const bytes = packBytes[pack];
        // A clip starts with an MPEG-2 layer III frame header, or (two of them) an ID3 tag.
        const frame = bytes[start] === 0xff && (bytes[start + 1] & 0xfe) === 0xf2;
        const tag = bytes.toString("latin1", start, start + 3) === "ID3";
        if (start < at || !(frame || tag)) wrong.push(`${packs[pack]} at ${start}`);
        unused += start - at;
        at = start + length;
      }
      if (at > packBytes[pack].length) wrong.push(`${packs[pack]} ends at ${at}`);
      unused += packBytes[pack].length - at;
    });
    expect(wrong).toEqual([]);
    // Clips no longer used stay in their packs (packClips): a person's recording replacing a computer
    // voice's leaves about 3 KB, and the 132 waiting to be heard would leave 0.2 MB.
    expect(unused).toBeLessThan(1_000_000);
  });

  it("has a recording for nearly every HSK word, and gives both scripts the same one (AC37, AC51)", () => {
    const words = hsk.flat();
    const recorded = words.filter((w) => clips[recordingKey(w.s, w.p)]);
    expect(recorded.length / words.length).toBeGreaterThan(0.95);
    const byPerson = recorded.filter((w) => !voiced.has(recordingKey(w.s, w.p)));
    expect(byPerson.length / words.length).toBeGreaterThan(0.6);
    const differs = recorded.filter(
      (w) => w.t && String(clips[recordingKey(w.t, w.p)]) !== String(clips[recordingKey(w.s, w.p)]),
    );
    expect(differs.map((w) => w.s)).toEqual([]);
  });

  it("keeps the recording of a traditional card written before its characters were corrected (剛纔)", () => {
    const silent = FORMER_WORDS.filter(
      (w) =>
        clips[recordingKey(w.s, w.p)] &&
        String(clips[recordingKey(w.t!, w.p)]) !== String(clips[recordingKey(w.s, w.p)]),
    );
    expect(silent.map((w) => w.t)).toEqual([]);
    expect(clips[recordingKey("剛纔", "gāngcái")]).toBeDefined();
  });

  it("gives an HSK word the lists give several readings a person's recording only for a reading someone heard, or a character its syllables (AC37)", () => {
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
    const heard = (s: string, p: string) =>
      voiced.has(recordingKey(s, p)) || (checked[s] ?? []).some((r) => pinyinKey(r) === pinyinKey(p));
    const words = severalWays.filter((w) => charactersOf(w.s).length > 1);
    expect(words.filter((w) => clips[recordingKey(w.s, w.p)] && !heard(w.s, w.p)).map((w) => w.s)).toEqual(
      [],
    );

    // A character's readings never share a clip, unless a person heard it say both.
    const characters = severalWays.filter((w) => charactersOf(w.s).length === 1);
    const shared = characters.filter(({ s, p }) =>
      [...inCedict(s), ...inHsk(s)].some(
        (q) =>
          pinyinKey(q) !== pinyinKey(p) &&
          clips[recordingKey(s, q)] &&
          String(clips[recordingKey(s, q)]) === String(clips[recordingKey(s, p)]) &&
          !(heard(s, p) && heard(s, q)),
      ),
    );
    expect(shared.map((w) => w.s)).toEqual([]);
    expect(characters.filter((w) => clips[recordingKey(w.s, w.p)]).length).toBeGreaterThan(200);
    // 长 cháng is the syllable: other characters read cháng with several readings say it too.
    expect(clips[recordingKey("长", "cháng")]).toBeDefined();
    expect(clips[recordingKey("长", "zhǎng")]).toBeDefined();
    expect(clips[recordingKey("长", "cháng")]).not.toEqual(clips[recordingKey("长", "zhǎng")]);
    expect(clips[recordingKey("場", "cháng")]).toEqual(clips[recordingKey("长", "cháng")]);
    expect(clips[recordingKey("長", "zhǎng")]).toEqual(clips[recordingKey("长", "zhǎng")]);

    for (const [hanzi, pinyin] of [
      ["便宜", "piányi"],
      ["东西", "dōngxi"],
      ["高涨", "gāozhàng"],
      ["用人", "yòngren"],
      ["想法", "xiǎngfǎ"], // to think of a way; the HSK word is xiǎngfa, an idea
      ["的", "de"], // no syllable recording of a neutral-tone de
      ["吧", "ba"], // audio-cmn's neutral-tone syllables aren't used: cmn-ba5.mp3 is in French
    ])
      if (!heard(hanzi, pinyin)) expect(clips[recordingKey(hanzi, pinyin)], hanzi).toBeUndefined();
  });

  it("has the sample deck's words, 中国 in the computer voice, but not 你好, which no HSK list has (the e2e tests rely on it)", () => {
    const keys = SAMPLE_WORDS.map((w) => recordingKey(w.hanzi, w.pinyin));
    expect(keys.filter((key) => !clips[key])).toEqual(["你好|nǐhǎo"]);
    expect(keys.filter((key) => voiced.has(key))).toEqual(["中国|zhōngguó"]);
  });

  it("uses the computer voice only for HSK words, each clip for one word (AC51)", () => {
    const inHsk = new Set(hsk.flat().map((w) => recordingKey(w.s, w.p)));
    expect([...voiced].filter((key) => !inHsk.has(key) || !clips[key])).toEqual([]);
    expect(new Set([...voiced].map((key) => String(clips[key]))).size).toBe(voiced.size);
  });
});

it("has a clip for every reading a person heard", () => {
  const missing = Object.entries(checked).flatMap(([word, readings]) =>
    readings.map((r) => recordingKey(word, r)).filter((key) => !clips[key]),
  );
  expect(missing).toEqual([]);
});
