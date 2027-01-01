import { ADDED_WORDS } from "../../src/domain/addedWords.ts";
import { CORRECTIONS } from "../../src/domain/corrections.ts";
import type { HskWord } from "../../src/domain/hsk.ts";
import type { Overrides } from "./hskData.ts";

// Words with English the sources get wrong or don't have. Keyed by the list's simplified|pinyin; checked
// by hand. Add to it when a build report or a learner finds one. A wrong reading goes in CORRECTIONS
// (src/domain/corrections.ts) instead, so that cards already made are corrected too (便宜 was fixed before
// the app had any users).
export const OVERRIDES: Overrides = {
  "便宜|biànyí": { p: "piányi", e: "cheap; inexpensive" },
  "干吗|gànmá": { e: "why?; what for?; what are you doing?" },
  "老头儿|lǎotóur": { e: "old man; father; husband (informal)" },
  "体检|tǐjiǎn": { e: "physical examination; health check-up" },
  "无可厚非|wúkě-hòufēi": { e: "not deserving criticism; understandable" },
  "下功夫|xià gōngfu": { e: "to put in time and effort; to work hard at" },
  "效仿|xiàofǎng": { e: "to imitate; to follow the example of" },
  "抑扬顿挫|yìyáng-dùncuò": { e: "rising and falling cadence (of speech or music)" },
  // Senses that showed the word's own characters are dropped (spec decision #61); these words
  // lost their main meaning with them, so the English is written by hand.
  "蒙|méng": { e: "to cover; to drape over" }, // was 濛's: drizzle
  "岁|suì": { t: "歲" }, // the list's 嵗 and 竪 have no stroke data
  "竖|shù": { t: "豎" },
  "逊色|xùnsè": { e: "inferior; to compare unfavourably" },
  "辞典|cídiǎn": { e: "dictionary" },
  "高考|gāokǎo": { e: "college entrance exam" },
  "相机|xiàngjī": { e: "camera; at the opportune moment" },
  "理科|lǐkē": { e: "the sciences (as opposed to the humanities)" },
  "元宵节|Yuánxiāojié": { e: "Lantern Festival (15th of the first lunar month)" },
  "美|měi": { e: "beautiful; pretty; USA (short form)" },
  "茅台|Máotái": { e: "Maotai (liquor); Maotai town in Guizhou" },
  "字典|zìdiǎn": { e: "character dictionary; dictionary" },
};

/** Every fix for one level's list: `OVERRIDES`, and the readings corrected in that level. */
export function overridesFor(level: number): Overrides {
  const corrected = CORRECTIONS.filter((c) => c.level === level).map(({ s, t = s, was, now }) => [
    `${s}|${was.p}`,
    { p: now.p, ...(now.e && { e: now.e }), ...(was.t && { t }) },
  ]);
  return { ...OVERRIDES, ...Object.fromEntries(corrected) };
}

/** A level's list with the words the source leaves out (`ADDED_WORDS`), each at its place. */
export function withAddedWords(level: number, words: readonly HskWord[]): HskWord[] {
  const all = [...words];
  for (const added of ADDED_WORDS) if (added.level === level) all.splice(added.at, 0, added.word);
  return all;
}

/**
 * Words as traditional decks had them before their characters were corrected (剛纔, now 剛才). A card
 * already written keeps the old ones (`correctCards`), so the offline strokes and the recordings do too.
 */
export const FORMER_WORDS: readonly HskWord[] = CORRECTIONS.flatMap(({ s, was }) =>
  was.t ? [{ s, t: was.t, p: was.p, e: was.e ?? "" }] : [],
);
