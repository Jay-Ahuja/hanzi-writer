import type { Grade } from "../../domain/grade.ts";

/** The four grades, in button order. */
export const GRADES: readonly Grade[] = ["again", "hard", "good", "easy"];

export const GRADE_LABEL: Record<Grade, string> = {
  again: "Again",
  hard: "Hard",
  good: "Good",
  easy: "Easy",
};
