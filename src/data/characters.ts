/** What the result screen's breakdown shows for one character. */
export interface CharacterInfo {
  /** Citation pinyin with tone mark. */
  pinyin: string;
  meaning: string;
  radical: string;
}

// Stand-in for the seed characters only, until milestone 3's data pipeline builds per-character
// data (meaning, pinyin, radical, decomposition) for every HSK character.
const SAMPLE: Record<string, CharacterInfo> = {
  老: { pinyin: "lǎo", meaning: "old", radical: "老" },
  师: { pinyin: "shī", meaning: "teacher, master", radical: "巾" },
  学: { pinyin: "xué", meaning: "study, learn", radical: "子" },
  生: { pinyin: "shēng", meaning: "be born, life", radical: "生" },
  你: { pinyin: "nǐ", meaning: "you", radical: "亻" },
  好: { pinyin: "hǎo", meaning: "good, well", radical: "女" },
  中: { pinyin: "zhōng", meaning: "middle, centre", radical: "丨" },
  国: { pinyin: "guó", meaning: "country", radical: "囗" },
  谢: { pinyin: "xiè", meaning: "thank", radical: "讠" },
};

/** Breakdown data for one character, or undefined when the app has none for it. */
export function characterInfo(char: string): CharacterInfo | undefined {
  return SAMPLE[char];
}
