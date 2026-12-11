/**
 * The steps for one character of a word (glossary: new-word intro). A new word's characters are
 * each watched (stroke-order animation), traced over their outline, then written from memory;
 * a learned word's only from memory. Only the from-memory step counts towards the grade.
 */
export type IntroStep = "watch" | "trace" | "write";

export function firstStep(isNew: boolean): IntroStep {
  return isNew ? "watch" : "write";
}

/** The step after `step` for the same character, or null once it is written from memory. */
export function nextStep(step: IntroStep): IntroStep | null {
  return step === "watch" ? "trace" : step === "trace" ? "write" : null;
}
