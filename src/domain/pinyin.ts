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
  for (const run of pinyin.normalize("NFC").split(/[\s'’-]+/)) {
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
