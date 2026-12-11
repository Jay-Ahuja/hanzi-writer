/** A tone: 1–4, or 5 for the neutral tone. */
export type Tone = 1 | 2 | 3 | 4 | 5;

export interface Syllable {
  /** The syllable as written, tone mark included. */
  text: string;
  tone: Tone;
}

// Combining marks after NFD: macron, acute, caron, grave.
const TONE_MARKS: Record<string, Tone> = { "\u0304": 1, "\u0301": 2, "\u030C": 3, "\u0300": 4 };

/** The tone of one syllable, from its tone mark; 5 (neutral) when it has none. */
export function toneOf(syllable: string): Tone {
  for (const ch of syllable.normalize("NFD")) {
    const tone = TONE_MARKS[ch];
    if (tone) return tone;
  }
  return 5;
}

// One toneless syllable (ü written as u once marks are stripped): an initial and a final, or
// one of the finals that stand alone (y and w spell the others). Loose on purpose: it checks
// shape, not every initial+final pairing.
const SYLLABLE =
  /^(?:(?:zh|ch|sh|[bpmfdtnlgkhjqxrzcsyw])(?:iang|iong|uang|ueng|ang|eng|ong|ian|iao|uai|uan|ai|ei|ao|ou|an|en|er|ia|ie|iu|in|ing|ua|uo|ui|un|ue|a|o|e|i|u)|ang|eng|ai|ao|an|ou|en|er|ei|a|o|e)$/i;

// What separates syllables without being one: spaces, apostrophes (straight, curly, modifier) and hyphens.
const SEPARATORS = /[\s'‘’ʼ-]+/g;

const bare = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const startsWithVowel = (s: string) => /^[aoe]/i.test(bare(s));

/**
 * Split a word's pinyin into exactly `count` syllables (one per character), each with its tone.
 * Spaces and apostrophes are fixed boundaries; inside a run no syllable after the first starts
 * with a, o or e ("dāngāo" → dān gāo), and a trailing r after a syllable is erhua's 儿
 * ("nǎr" → nǎ r). Shorter syllables are tried first. These rules leave at most one way on
 * after a letter or two, so the search stays linear. Undefined when the pinyin can't be split.
 */
export function syllables(pinyin: string, count: number): Syllable[] | undefined {
  const letters: string[] = [];
  const runStarts = new Set<number>();
  for (const run of pinyin.normalize("NFC").split(SEPARATORS)) {
    if (!run) continue;
    runStarts.add(letters.length);
    letters.push(...Array.from(run));
  }
  const runEnd = (pos: number) => {
    let end = pos + 1;
    while (end < letters.length && !runStarts.has(end)) end++;
    return end;
  };
  const walk = (pos: number, left: number): string[] | undefined => {
    if (pos === letters.length) return left === 0 ? [] : undefined;
    if (left === 0) return undefined;
    const first = runStarts.has(pos);
    const limit = runEnd(pos);
    for (let end = pos + 1; end <= limit; end++) {
      const piece = letters.slice(pos, end).join("");
      const erhua = !first && bare(piece).toLowerCase() === "r";
      if (!erhua && !SYLLABLE.test(bare(piece))) continue;
      if (!first && startsWithVowel(piece)) continue;
      const rest = walk(end, left - 1);
      if (rest) return [piece, ...rest];
    }
    return undefined;
  };
  return walk(0, count)?.map((text) => ({ text, tone: toneOf(text) }));
}

/**
 * The canonical form of a reading, for card identity and matching (spec decision #56): NFC,
 * lowercase, u: as ü, without spaces, apostrophes or hyphens. Tones are kept.
 */
export function pinyinKey(pinyin: string): string {
  return pinyin.normalize("NFC").toLowerCase().replace(/u:/g, "ü").normalize("NFC").replace(SEPARATORS, "");
}

/** `pinyinKey` without tone marks, ü written v so it stays apart from u ("nǚ" → "nv"). */
export function toneless(pinyin: string): string {
  return pinyinKey(pinyin)
    .normalize("NFD")
    .replace(/u\u0308/g, "v")
    .replace(/[\u0300-\u036f]/g, "")
    .normalize("NFC");
}

// Combining tone marks by tone number; 5 (neutral) has none.
const MARK_OF_TONE = ["", "\u0304", "\u0301", "\u030C", "\u0300", ""];

/**
 * Where a syllable takes its tone mark: a or e, else the o of ou, else the last vowel; with no
 * vowel (m2, ng2), the m or n, so those readings keep their tones.
 */
function markAt(lower: string): number {
  const ae = lower.search(/[ae]/);
  if (ae >= 0) return ae;
  const ou = lower.indexOf("ou");
  if (ou >= 0) return ou;
  const vowels = [...lower.matchAll(/[iouü]/g)];
  return vowels.at(-1)?.index ?? lower.search(/[mn]/);
}

/**
 * Numbered pinyin (CC-CEDICT's "lao3 shi1", "nu:3") as tone marks ("lǎo shī", "nǚ"), spacing and
 * capitals kept. u: becomes ü, and so does v after l or n (lv4, nv3); 5 or no digit is the neutral tone (no mark). Text already
 * tone-marked passes through unchanged.
 */
export function fromNumbered(pinyin: string): string {
  return pinyin.normalize("NFC").replace(/([a-zü:]+)([1-5]?)/giu, (_, letters: string, digit: string) => {
    const syllable = letters
      .replace(/u:/g, "ü")
      .replace(/U:/g, "Ü")
      .replace(/(?<=[ln])v/gi, (v) => (v === "v" ? "ü" : "Ü"));
    const mark = MARK_OF_TONE[Number(digit || 5)];
    const at = markAt(syllable.toLowerCase());
    if (!mark || at < 0) return syllable;
    return (syllable.slice(0, at + 1) + mark + syllable.slice(at + 1)).normalize("NFC");
  });
}

/** Trimmed, single-spaced, tone marks composed (NFC). */
export function normalizePinyin(pinyin: string): string {
  return pinyin.normalize("NFC").trim().replace(/\s+/g, " ");
}

const VOWEL_START = /^[aoeāáǎàōóǒòēéěè]/i;

/**
 * Pinyin as `syllables` needs it: the tone digit some lists put on erhua dropped ("yīhuìr5"), and
 * apostrophes added before a, o, e syllables inside a word where the list left them out
 * ("bǎoān" → "bǎo'ān"), the fewest that let it split into `count` syllables. Unchanged (digits
 * dropped) when nothing works. Numbered pinyin goes through `fromNumbered` first.
 */
export function repairPinyin(pinyin: string, count: number): string {
  const p = normalizePinyin(pinyin.replace(/\d/g, ""));
  if (syllables(p, count)) return p;
  const chars = Array.from(p);
  const spots = chars
    .map((_, i) => i)
    .filter((i) => i > 0 && /\p{L}/u.test(chars[i - 1]) && VOWEL_START.test(chars[i]));
  const withApostrophes = (at: readonly number[]) =>
    chars.map((c, i) => (at.includes(i) ? `'${c}` : c)).join("");
  // Subsets of the candidate spots, fewest first (words have only a few).
  let subsets: number[][] = [[]];
  for (let size = 1; size <= Math.min(3, spots.length); size++) {
    subsets = subsets.flatMap((sub) => spots.filter((s) => s > (sub.at(-1) ?? -1)).map((s) => [...sub, s]));
    const found = subsets.map(withApostrophes).find((candidate) => syllables(candidate, count));
    if (found) return found;
  }
  return p;
}
