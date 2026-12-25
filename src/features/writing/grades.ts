import { proposeGrade, type CharacterResult, type Grade } from "../../domain/grade.ts";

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

/** Why a word's proposed grade is what it is: "2 mistakes, so Hard is proposed." */
export function whyProposed(characters: readonly CharacterResult[]): string {
  const proposed = proposeGrade(characters);
  const mistakes = characters.reduce((n, c) => n + c.mistakes, 0);
  const reason =
    proposed === "again"
      ? "You needed a hint"
      : describeResult({ mistakes, hinted: false }).replace(/^n/, "N");
  return `${reason}, so ${GRADE_LABEL[proposed]} is proposed.`;
}
