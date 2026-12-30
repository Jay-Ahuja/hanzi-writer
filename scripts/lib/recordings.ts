// Pure transforms for `npm run data:audio` (scripts/build-audio.mts): which audio-cmn recording says
// which word (spec 02, "Which clip a card gets"), and packing the clips. No I/O here.
import { createHash } from "node:crypto";
import { charactersOf } from "../../src/domain/card.ts";
import type { HskWord } from "../../src/domain/hsk.ts";
import { fromNumbered, pinyinKey, syllables, toneless } from "../../src/domain/pinyin.ts";
import { recordingKey, type RecordingIndex } from "../../src/domain/recording.ts";
import { parseCedict } from "./cedict.ts";

/** Small enough to load while a word is being written (spec 02: under 100 KB each). */
export const PACK_BYTES = 96 * 1024;

/** The word a file says ("cmn-老师.mp3"), or undefined for patterns ("cmn-一_也_.mp3") and other files. */
export function wordOfFile(name: string): string | undefined {
  // Two names hold invisible characters.
  const word = /^cmn-(.+)\.mp3$/.exec(name)?.[1].replace(/\p{C}/gu, "").normalize("NFC");
  return word && /^\p{Script=Han}+$/u.test(word) ? word : undefined;
}

/**
 * The pinyin a syllable recording says ("cmn-chang2.mp3" → cháng, "cmn-lv4.mp3" → lǜ), or undefined for
 * anything but one plain syllable: audio-cmn also has "cmn-_lvan1.mp3" and "cmn-jv4.mp3", left out.
 * Neutral tones (tone 5) are left out too: that set, a5 to bing5 only, holds more than the syllable
 * (cmn-ba5.mp3 is in French, heard by the user on 2026-12-25).
 */
export function syllableOfFile(name: string): string | undefined {
  const numbered = /^cmn-([a-z]+[1-4])\.mp3$/.exec(name)?.[1];
  const pinyin = numbered && fromNumbered(numbered);
  return pinyin && syllables(pinyin, 1) ? pinyin : undefined;
}

/** Every `recordingKey` the recording is right for, in both scripts; and which recording it is. */
export type ClipChoice =
  /** A word's own recording: simplified, as audio-cmn names it. */
  | { word: string; keys: string[] }
  /** A syllable recording, by its pinyin. */
  | { syllable: string; keys: string[] };

/**
 * What a person has heard ambiguous recordings say (`scripts/data/checked-readings.json`, written with
 * the page `npm run data:audio` leaves in .data-cache/listen.html): by word, each reading it says, as the lists spell it. An empty
 * list: heard, and none fits.
 */
export type CheckedReadings = Record<string, string[]>;

/** A recording only a person can tell the reading of (spec 02, rule 3). */
export interface ToCheck {
  word: string;
  /** Every reading the lists give it, HSK's first. */
  readings: string[];
  /** In an HSK list, so worth listening to first. */
  hsk: boolean;
}

/**
 * Words whose neutral-tone form is another word or sense, not another spelling (用人 yòngren, a
 * servant; yòngrén, to employ people). CC-CEDICT gives them one full-tone entry, so the lists can't
 * show it. Picked by hand from the 135 recorded words `sameReading`
 * pairs up (spec 02 #16), plus 合计, which the computer voice would say (#32).
 */
export const NEUTRAL_IS_ANOTHER_WORD = new Set(
  "用人 兄弟 花费 配合 人性 风光 过年 运动 来往 开发 劳动 大大 自然 实在 口头 方向 想法 男人 刑法 废物 合计".split(
    " ",
  ),
);

/** One reading written two ways: the same syllables, whose tones differ only where one is neutral. */
export function sameReading(a: string, b: string, length: number): boolean {
  const [x, y] = [syllables(a, length), syllables(b, length)];
  if (!x || !y) return false;
  return x.every(
    (s, i) =>
      toneless(s.text) === toneless(y[i].text) && (s.tone === y[i].tone || s.tone === 5 || y[i].tone === 5),
  );
}

/**
 * Which recording says which word (spec 02, "Which clip a card gets"), in this order:
 * 1. a word's own recording, when the HSK lists and CC-CEDICT give it a single reading. The lists often
 *    write one reading two ways (HSK xiǎoxin, CC-CEDICT xiǎoxīn); both then get the clip, unless the
 *    neutral tone makes another word. A word with several readings, or one the lists disagree on, is
 *    `ambiguous` and gets none here. HSK words come first, in list order, so words learned together share packs;
 * 2. for a character with several readings, or an HSK one with no recording of its own, the syllable
 *    recording of each reading there is one for;
 * 3. an ambiguous word's own recording, for the readings a person heard it say (`checked`). What is
 *    left for a person to hear is `toCheck`.
 */
export function chooseClips(
  words: readonly string[],
  levels: readonly (readonly HskWord[])[],
  cedictLines: readonly string[],
  { syllables = [], checked = {} }: { syllables?: readonly string[]; checked?: CheckedReadings } = {},
): { clips: ClipChoice[]; ambiguous: string[]; unknown: string[]; toCheck: ToCheck[] } {
  interface Known {
    hsk: Set<string>;
    cedict: Set<string>;
    forms: Set<string>;
  }
  const known = new Map<string, Known>();
  const add = (list: "hsk" | "cedict", s: string, t: string | null, pinyin: string) => {
    let word = known.get(s);
    if (!word) known.set(s, (word = { hsk: new Set(), cedict: new Set(), forms: new Set([s]) }));
    word[list].add(pinyinKey(pinyin));
    if (t) word.forms.add(t);
  };
  for (const w of levels.flat()) add("hsk", w.s, w.t, w.p);
  for (const e of parseCedict(cedictLines)) add("cedict", e.s, e.t, fromNumbered(e.numbered));

  const recorded = new Set(words);
  const said = new Set(syllables.map(pinyinKey));
  const readingsOf = ({ hsk, cedict }: Known) => [...new Set([...hsk, ...cedict])];
  const keysOf = ({ forms }: Known, readings: readonly string[]) =>
    [...forms].flatMap((f) => readings.map((r) => recordingKey(f, r)));

  const clips: ClipChoice[] = [];
  const bySyllable: ClipChoice[] = [];
  const ambiguous: string[] = [];
  const toCheck: ToCheck[] = [];
  // `known` is in HSK order, then CC-CEDICT's.
  for (const [word, entry] of known) {
    const readings = readingsOf(entry);
    const { hsk, cedict } = entry;
    const single =
      readings.length === 1 ||
      (hsk.size === 1 &&
        cedict.size === 1 &&
        !NEUTRAL_IS_ANOTHER_WORD.has(word) &&
        sameReading(readings[0], readings[1], charactersOf(word).length));
    const isCharacter = charactersOf(word).length === 1;
    // A character with one reading needs its syllable only when it has no recording of its own; beyond
    // the HSK lists that would add thousands of keys to the index for characters nobody studies.
    if (isCharacter && (!single || (!recorded.has(word) && hsk.size)))
      for (const r of readings.filter((r) => said.has(r)))
        bySyllable.push({ syllable: r, keys: keysOf(entry, [r]) });
    if (!recorded.has(word)) continue;
    if (single) {
      clips.push({ word, keys: keysOf(entry, readings) });
      continue;
    }
    ambiguous.push(word);
    if (!isCharacter || readings.some((r) => !said.has(r)))
      toCheck.push({ word, readings, hsk: hsk.size > 0 });
  }

  const byPerson: ClipChoice[] = [];
  for (const [word, heard] of Object.entries(checked)) {
    const entry = known.get(word);
    if (!entry || !recorded.has(word))
      throw new Error(`checked-readings.json: ${word} has no recording in audio-cmn's HSK folder`);
    const readings = readingsOf(entry);
    const wrong = heard.filter((r) => !readings.includes(pinyinKey(r)));
    if (wrong.length)
      throw new Error(
        `checked-readings.json: ${word} is never read ${wrong.join(", ")} (${readings.join(", ")})`,
      );
    if (heard.length) byPerson.push({ word, keys: keysOf(entry, heard.map(pinyinKey)) });
  }
  return {
    clips: [...clips, ...bySyllable, ...byPerson],
    ambiguous,
    unknown: [...recorded].filter((w) => !known.has(w)),
    toCheck,
  };
}

const hash = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

/**
 * Clips joined into packs in the order given. When two clips claim one key, the first keeps it.
 *
 * With the `earlier` build, packs only grow: a clip that is already in an earlier pack stays where it
 * is, whatever keys it has now, and the rest go in new packs after them, never into an earlier one. So
 * the earlier packs keep their names (a pack is named after its content) and nothing already committed
 * or cached changes. The keys of a clip no longer chosen go, and so does a pack no clip uses any more.
 */
export function packClips(
  clips: readonly { keys: readonly string[]; bytes: Uint8Array }[],
  earlier?: { index: RecordingIndex; files: ReadonlyMap<string, Uint8Array> },
): { index: RecordingIndex; files: Map<string, Uint8Array> } {
  // Where each earlier clip is, by its content.
  const before = new Map<string, [pack: string, start: number, length: number]>();
  for (const [pack, start, length] of Object.values(earlier?.index.clips ?? {})) {
    const name = earlier!.index.packs[pack];
    const bytes = earlier!.files.get(name);
    if (!bytes) throw new Error(`Recordings: the earlier pack ${name} is missing`);
    before.set(hash(bytes.subarray(start, start + length)), [name, start, length]);
  }

  const placed = new Map<string, [pack: string, start: number, length: number]>();
  const fresh: Uint8Array[][] = [];
  const freshPlaces: [key: string, pack: number, start: number, length: number][] = [];
  const packed = new Map<string, [pack: number, start: number]>();
  const freshKeys = new Set<string>();
  let size = Infinity;
  for (const { keys, bytes } of clips) {
    const free = keys.filter((k) => !placed.has(k) && !freshKeys.has(k));
    if (!free.length) continue;
    const content = hash(bytes);
    const old = before.get(content);
    if (old) {
      for (const k of free) placed.set(k, old);
      continue;
    }
    // One syllable recording serves many characters: pack its bytes once.
    let at = packed.get(content);
    if (!at) {
      if (size + bytes.length > PACK_BYTES) {
        fresh.push([]);
        size = 0;
      }
      fresh.at(-1)!.push(bytes);
      packed.set(content, (at = [fresh.length - 1, size]));
      size += bytes.length;
    }
    for (const k of free) {
      freshPlaces.push([k, at[0], at[1], bytes.length]);
      freshKeys.add(k);
    }
  }

  const files = new Map<string, Uint8Array>();
  const used = new Set([...placed.values()].map(([name]) => name));
  for (const name of earlier?.index.packs ?? [])
    if (used.has(name)) files.set(name, earlier!.files.get(name)!);
  const freshNames = fresh.map((parts) => {
    const bytes = new Uint8Array(Buffer.concat(parts));
    const name = `${hash(bytes).slice(0, 12)}.bin`;
    files.set(name, bytes);
    return name;
  });

  const index: RecordingIndex = { packs: [...files.keys()], clips: {} };
  const position = new Map(index.packs.map((name, i) => [name, i]));
  // Keys in the order clips were given, as before.
  const all = new Map<string, [number, number, number]>();
  for (const [k, [name, start, length]] of placed) all.set(k, [position.get(name)!, start, length]);
  for (const [k, pack, start, length] of freshPlaces)
    all.set(k, [position.get(freshNames[pack])!, start, length]);
  for (const { keys } of clips)
    for (const k of keys) if (all.has(k) && !(k in index.clips)) index.clips[k] = all.get(k)!;
  return { index, files };
}
