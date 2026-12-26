import { pinyinKey } from "./pinyin.ts";

/**
 * public/data/audio/index.json (built by scripts/build-audio.mts): which recording says which word.
 * Clips are cut out of packs, since the host limits the number of files (spec 02 #11).
 */
export interface RecordingIndex {
  /** Pack file names in public/data/audio/, each named after its content, so a changed pack is a new URL. */
  packs: string[];
  /** By `recordingKey`: the pack's position in `packs`, then the clip's first byte and length in it. */
  clips: Record<string, [pack: number, start: number, length: number]>;
}

/** A word in one reading, in either script: a recording only ever plays for the reading it says (AC37). */
export function recordingKey(hanzi: string, pinyin: string): string {
  return `${hanzi}|${pinyinKey(pinyin)}`;
}

/** The characters of a `recordingKey`: what the device voice says when there is no recording. */
export function hanziOf(key: string): string {
  return key.slice(0, key.indexOf("|"));
}
