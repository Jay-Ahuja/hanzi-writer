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

export interface ClipChoice {
  /** Simplified, as audio-cmn names it. */
  word: string;
  /** Every `recordingKey` the recording is right for, in both scripts. */
  keys: string[];
}

/**
 * Words whose neutral-tone form is another word or sense, not another spelling (用人 yòngren, a
 * servant; yòngrén, to employ people). CC-CEDICT gives them one full-tone entry, so the lists can't
 * show it. Picked by hand from the 135 words `sameReading` pairs up (spec 02 #16).
 */
const NEUTRAL_IS_ANOTHER_WORD = new Set(
  "用人 兄弟 花费 配合 人性 风光 过年 运动 来往 开发 劳动 大大 自然 实在 口头 方向 想法 男人 刑法 废物".split(
    " ",
  ),
);

/** One reading written two ways: the same syllables, whose tones differ only where one is neutral. */
function sameReading(a: string, b: string, length: number): boolean {
  const [x, y] = [syllables(a, length), syllables(b, length)];
  if (!x || !y) return false;
  return x.every(
    (s, i) =>
      toneless(s.text) === toneless(y[i].text) && (s.tone === y[i].tone || s.tone === 5 || y[i].tone === 5),
  );
}

/**
 * The recordings that can be used without anyone listening to them: words with a single reading in
 * the HSK lists and CC-CEDICT. The lists often write one reading two ways (HSK xiǎoxin, CC-CEDICT
 * xiǎoxīn); both then get the clip, unless the neutral tone makes another word. A word with several readings, or one the lists disagree on, is
 * `ambiguous` and gets none. HSK words come first, in list order, so words learned together share packs.
 */
export function chooseClips(
  words: readonly string[],
  levels: readonly (readonly HskWord[])[],
  cedictLines: readonly string[],
): { clips: ClipChoice[]; ambiguous: string[]; unknown: string[] } {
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
  const clips: ClipChoice[] = [];
  const ambiguous: string[] = [];
  // `known` is in HSK order, then CC-CEDICT's.
  for (const [word, { hsk, cedict, forms }] of known) {
    if (!recorded.has(word)) continue;
    const readings = [...new Set([...hsk, ...cedict])];
    const single =
      readings.length === 1 ||
      (hsk.size === 1 &&
        cedict.size === 1 &&
        !NEUTRAL_IS_ANOTHER_WORD.has(word) &&
        sameReading(readings[0], readings[1], charactersOf(word).length));
    if (single)
      clips.push({ word, keys: [...forms].flatMap((f) => readings.map((r) => recordingKey(f, r))) });
    else ambiguous.push(word);
  }
  return { clips, ambiguous, unknown: [...recorded].filter((w) => !known.has(w)) };
}

/** Clips joined into packs in the order given. When two clips claim one key, the first keeps it. */
export function packClips(clips: readonly { keys: readonly string[]; bytes: Uint8Array }[]): {
  index: RecordingIndex;
  files: Map<string, Uint8Array>;
} {
  const packs: Uint8Array[][] = [];
  const index: RecordingIndex = { packs: [], clips: {} };
  let size = Infinity;
  for (const { keys, bytes } of clips) {
    const free = keys.filter((k) => !(k in index.clips));
    if (!free.length) continue;
    if (size + bytes.length > PACK_BYTES) {
      packs.push([]);
      size = 0;
    }
    packs.at(-1)!.push(bytes);
    for (const k of free) index.clips[k] = [packs.length - 1, size, bytes.length];
    size += bytes.length;
  }
  const files = new Map<string, Uint8Array>();
  for (const parts of packs) {
    const bytes = new Uint8Array(Buffer.concat(parts));
    const name = `${createHash("sha256").update(bytes).digest("hex").slice(0, 12)}.bin`;
    index.packs.push(name);
    files.set(name, bytes);
  }
  return { index, files };
}
