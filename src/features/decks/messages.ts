import type { AddResult } from "../../db/decks.ts";

const words = (n: number) => `${n} new ${n === 1 ? "word" : "words"}`;

/** "3 new words, 1 already in another deck (progress kept)." */
export function addedMessage({ added, linked }: AddResult): string {
  const parts = [];
  if (added || !linked) parts.push(words(added));
  if (linked) parts.push(`${linked} already in another deck (progress kept)`);
  return `${parts.join(", ")}.`;
}

/** Why a typed new-words-per-day isn't allowed, or null. */
export function newPerDayError(text: string): string | null {
  const n = Number(text);
  return text.trim() !== "" && Number.isInteger(n) && n >= 0
    ? null
    : "New words per day must be a whole number, 0 or more";
}
