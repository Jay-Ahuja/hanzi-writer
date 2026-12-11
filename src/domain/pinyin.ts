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

// One toneless syllable (ü written as u once marks are stripped). Loose on purpose: it checks
// shape, not every initial+final pairing.
const SYLLABLE =
  /^(?:zh|ch|sh|[bpmfdtnlgkhjqxrzcsyw])?(?:iang|iong|uang|ueng|ang|eng|ong|ian|iao|uai|uan|ai|ei|ao|ou|an|en|er|ia|ie|iu|in|ing|ua|uo|ui|un|ue|a|o|e|i|u)$/i;

const bare = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const startsWithVowel = (s: string) => /^[aoe]/i.test(bare(s));

/**
 * Every way to split one run of letters into `count` syllables. Only the first may start with
 * a, o or e: inside a run, such a syllable would need an apostrophe before it.
 */
function splits(letters: string[], count: number, first = true): string[][] {
  if (count === 0) return letters.length === 0 ? [[]] : [];
  const out: string[][] = [];
  for (let end = 1; end <= letters.length; end++) {
    const head = letters.slice(0, end).join("");
    if (!SYLLABLE.test(bare(head)) || (!first && startsWithVowel(head))) continue;
    for (const rest of splits(letters.slice(end), count - 1, false)) out.push([head, ...rest]);
  }
  return out;
}

/**
 * Split a word's pinyin into exactly `count` syllables (one per character), each with its tone.
 * Spaces and apostrophes are fixed boundaries; inside a run no syllable after the first starts
 * with a, o or e ("dāngāo" → dān gāo). Undefined when the pinyin can't be split that way.
 */
export function syllables(pinyin: string, count: number): Syllable[] | undefined {
  const runs = pinyin
    .normalize("NFC")
    .split(/[\s'’-]+/)
    .filter(Boolean)
    .map((r) => Array.from(r));
  // Distribute `count` syllables over the runs, trying every split of each run; first fit wins.
  const walk = (i: number, left: number): string[] | undefined => {
    if (i === runs.length) return left === 0 ? [] : undefined;
    for (let k = 1; k <= left; k++) {
      for (const split of splits(runs[i], k)) {
        const rest = walk(i + 1, left - k);
        if (rest) return [...split, ...rest];
      }
    }
    return undefined;
  };
  return walk(0, count)?.map((text) => ({ text, tone: toneOf(text) }));
}
