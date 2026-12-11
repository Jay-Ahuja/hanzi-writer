/** A grade saved for a review. Easy is only reached by override. */
export type Grade = "again" | "hard" | "good" | "easy";

/** What happened while writing one character of a word. */
export interface CharacterAttempt {
  mistakes: number;
  hinted: boolean;
}

/**
 * The proposed grade for a word: any hint or reveal → Again; mistakes without hints → Hard;
 * otherwise Good. The worst character decides (spec decision #14).
 */
export function proposeGrade(characters: readonly CharacterAttempt[]): Grade {
  if (characters.length === 0) throw new Error("Cannot grade a word with no characters");
  if (characters.some((c) => c.hinted)) return "again";
  if (characters.some((c) => c.mistakes > 0)) return "hard";
  return "good";
}
