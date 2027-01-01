import { PRACTICE_WORDS } from "../../db/practice.ts";

/** The button that starts the next set of new words, `n` of them (AC55). */
export const learnMoreLabel = (n: number) => `Learn ${n} more ${n === 1 ? "word" : "words"}`;

/** The button that practises the `n` words of the session that just ended (AC56). */
export function practiseLabel(n: number): string {
  if (n > PRACTICE_WORDS) return `Practise the last ${PRACTICE_WORDS} words`;
  return n === 1 ? "Practise this word" : "Practise these words";
}
