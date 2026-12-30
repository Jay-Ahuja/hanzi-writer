// The HSK words that audio-cmn has no recording of, for the computer voice to say (spec 02 #32), and how
// each should sound. The voice reads characters, not pinyin, so computer-voice.py checks every clip's
// syllables and tones against these. Pure.
import { charactersOf } from "../../src/domain/card.ts";
import type { HskWord } from "../../src/domain/hsk.ts";
import { pinyinKey, syllables, toneless, toneOf, type Tone } from "../../src/domain/pinyin.ts";
import { recordingKey, type RecordingIndex } from "../../src/domain/recording.ts";
import { NEUTRAL_IS_ANOTHER_WORD, sameReading } from "./recordings.ts";

/**
 * Words where 一 keeps its own tone though the usual rule would change it: it counts or ranks
 * (一流, first-rate) or closes a phrase of its own (独一 + 无二).
 */
const YI_UNCHANGED = new Set("一流 一线 第一线 第一手 一把手 一卡通 独一无二 举一反三".split(" "));

/** Characters read in the third tone that still raise a third tone before them once they lose their own (手里, 想法). */
const NEUTRAL_THIRD = /[里手法姐]/;

/**
 * The tones as spoken, from the tones as written: 一 is said yí before a fourth tone and yì before the
 * others, 不 is bú before a fourth, and a third tone before another third becomes a second (nǐhǎo →
 * níhǎo). Dictionaries write none of these. A tone the list already wrote changed stays.
 */
export function spokenTones(hanzi: string, tones: readonly Tone[]): Tone[] {
  const chars = charactersOf(hanzi);
  const said = tones.map((tone, i): Tone => {
    const next = tones[i + 1];
    if (next === undefined) return tone;
    if (chars[i] === "一" && tone === 1 && !YI_UNCHANGED.has(hanzi))
      return next === 4 || chars[i + 1] === "个" ? 2 : 4; // 个 is a fourth tone, said lightly
    if (chars[i] === "不" && tone === 4) return next === 4 ? 2 : 4;
    return tone;
  });
  return said.map((tone, i) => {
    const doubled = chars[i] === chars[i + 1]; // 姐姐 jiějie keeps its third tone
    const third = said[i + 1] === 3 || (said[i + 1] === 5 && !doubled && NEUTRAL_THIRD.test(chars[i + 1]));
    return tone === 3 && third ? 2 : tone;
  });
}

/** How many tone marks a syllable carries. Two mean two syllables run together. */
const marks = (syllable: string) =>
  [...syllable.normalize("NFD")].filter((c) => /[\u0304\u0301\u030C\u0300]/.test(c)).length;

/** Characters read with a vowel first (ān, ài, ér): an n or g before one ends the syllable before it. */
const VOWEL_FIRST = /[安案按岸暗爱碍哀额娥鹅饿恶奥傲澳袄欧偶恩儿而二耳尔饵]/;

/**
 * A word's syllables. Where the list leaves out an apostrophe, `syllables` can cut in the wrong place,
 * and the cut moves back: "píngān" (平安) comes as pín + gān, and "gūér" (孤儿) as gūé + r, since it
 * takes the r for erhua.
 */
export function wordSyllables(hanzi: string, pinyin: string): string[] | undefined {
  const chars = charactersOf(hanzi);
  const pieces = syllables(pinyin, chars.length)?.map((s) => s.text);
  pieces?.forEach((text, i) => {
    if (i === 0) return;
    const before = pieces[i - 1];
    if (toneless(text) === "r" && marks(before) === 2) {
      pieces[i - 1] = before.slice(0, -1);
      pieces[i] = before.slice(-1) + text;
    } else if (/^[ng]/.test(text) && VOWEL_FIRST.test(chars[i])) {
      pieces[i - 1] = before + text[0];
      pieces[i] = text.slice(1);
    }
  });
  return pieces;
}

/** An HSK word for the computer voice to say. */
export interface ToSay extends Spoken {
  /** Its `recordingKey` in simplified characters. */
  key: string;
  /** Its key in both scripts: they sound the same. */
  keys: string[];
  hanzi: string;
  /** Whether its neutral tone must be heard: said in full, it is another word (东西 dōngxi, a thing; dōngxī, east and west). */
  light: boolean;
}

/** How a word sounds: what the checks in computer-voice.py listen for. */
export interface Spoken {
  /** Its syllables without tones, ü written v, and without the r of erhua. */
  syllables: string[];
  /** `spokenTones`, one for each syllable. */
  tones: Tone[];
  /** Whether it ends in a 儿 that only colours the syllable before it. */
  erhua: boolean;
}

/** How a word sounds, by its characters and pinyin. Throws when the pinyin doesn't fit them. */
export function spoken(hanzi: string, pinyin: string): Spoken {
  const pieces = wordSyllables(hanzi, pinyin);
  if (!pieces) throw new Error(`${hanzi}: can't split ${pinyin} into its syllables`);
  const tones = spokenTones(hanzi, pieces.map(toneOf));
  const own = pieces.flatMap((text, i) => (toneless(text) === "r" ? [] : [i]));
  return {
    syllables: own.map((i) => toneless(pieces[i])),
    tones: own.map((i) => tones[i]),
    erhua: toneless(pieces.at(-1)!) === "r",
  };
}

/** Words CC-CEDICT reads another way (下载 xiàzǎi, 献血 xiànxuè) where the HSK website agrees with the list. */
const LIST_IS_RIGHT = new Set("下载 出血 献血 一晃".split(" "));

/**
 * Whether CC-CEDICT knows a word, but not with the list's reading: one of the two is wrong (the list had
 * 肚子 as dǔzi). Then the check would keep only a take that says the list's mistake. Tones are compared
 * as spoken, and a neutral tone fits any.
 */
function disputed(sound: Spoken, hanzi: string, readings: readonly string[]): boolean {
  const others = readings.filter((r) => wordSyllables(hanzi, r)).map((r) => spoken(hanzi, r));
  const agrees = (other: Spoken) =>
    other.syllables.join() === sound.syllables.join() &&
    other.tones.every((tone, i) => tone === sound.tones[i] || tone === 5 || sound.tones[i] === 5);
  return others.length > 0 && !others.some(agrees);
}

/**
 * The HSK words no person's recording says, in list order; one entry for a word two levels teach.
 * `dictionary` gives the readings CC-CEDICT has for a word: words it reads another way are `unsure`,
 * and keep the device voice, as do the keys a person `rejected` the voice's clip for.
 */
export function wordsToSay(
  levels: readonly (readonly HskWord[])[],
  recorded: ReadonlySet<string>,
  {
    dictionary = new Map(),
    rejected = [],
  }: { dictionary?: ReadonlyMap<string, readonly string[]>; rejected?: readonly string[] } = {},
): { toSay: ToSay[]; unsure: string[] } {
  const words = new Map<string, ToSay>();
  const unsure = new Set<string>();
  for (const { s, t, p } of levels.flat()) {
    const key = recordingKey(s, p);
    const keys = [...new Set([key, recordingKey(t ?? s, p)])].filter((k) => !recorded.has(k));
    if (!keys.length || rejected.includes(key)) continue;
    const word = words.get(key);
    if (word) {
      word.keys = [...new Set([...word.keys, ...keys])];
      continue;
    }
    const sound = spoken(s, p);
    const readings = [...new Set((dictionary.get(s) ?? []).map(pinyinKey))];
    if (!LIST_IS_RIGHT.has(s) && disputed(sound, s, readings)) {
      unsure.add(key);
      continue;
    }
    const fuller = readings.some((r) => r !== pinyinKey(p) && sameReading(r, p, charactersOf(s).length));
    const both = readings.includes(pinyinKey(p)) && fuller;
    const light = sound.tones.includes(5) && (both || NEUTRAL_IS_ANOTHER_WORD.has(s));
    words.set(key, { key, keys, hanzi: s, light, ...sound });
  }
  return { toSay: [...words.values()], unsure: [...unsure] };
}

/**
 * The computer voice's clips to pack: the one `made` just now, or else the one the `earlier` build
 * shipped, if the voice said it then (`voiced`) and not a person whose recording is no longer used.
 */
export function voicedClips(
  toSay: readonly ToSay[],
  made: (key: string) => Uint8Array | undefined,
  voiced: ReadonlySet<string>,
  earlier?: { index: RecordingIndex; files: ReadonlyMap<string, Uint8Array> },
): { key: string; keys: string[]; bytes: Uint8Array }[] {
  return toSay.flatMap(({ key, keys }) => {
    const shipped = voiced.has(key) ? earlier?.index.clips[key] : undefined;
    const kept = () => {
      if (!shipped) return undefined;
      const [pack, start, length] = shipped;
      return earlier!.files.get(earlier!.index.packs[pack])!.subarray(start, start + length);
    };
    const bytes = made(key) ?? kept();
    return bytes ? [{ key, keys, bytes }] : [];
  });
}
