import type { CharacterResult, Grade } from "../../domain/grade.ts";

/** The four grades, in button order. */
export const GRADES: readonly Grade[] = ["again", "hard", "good", "easy"];

export const GRADE_LABEL: Record<Grade, string> = {
  again: "Again",
  hard: "Hard",
  good: "Good",
  easy: "Easy",
};

/** What happened to one character, in words: "no mistakes", "2 mistakes", "1 mistake, hint". */
export function describeResult(result: CharacterResult): string {
  const parts: string[] = [];
  if (result.mistakes > 0) parts.push(`${result.mistakes} ${result.mistakes === 1 ? "mistake" : "mistakes"}`);
  if (result.hinted) parts.push("hint");
  return parts.length ? parts.join(", ") : "no mistakes";
}
