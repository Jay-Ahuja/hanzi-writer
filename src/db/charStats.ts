import { charactersOf } from "../domain/card.ts";
import {
  charStatKey,
  weakCharacters,
  withoutReview,
  withReview,
  type WeakCharacter,
} from "../domain/charStats.ts";
import type { CharacterResult } from "../domain/grade.ts";
import type { Card, CharStat, HanziDb } from "./db.ts";

/** Change the dates of each character of a word in turn; a character left with none has no row. */
async function changeWord(
  db: HanziDb,
  card: Pick<Card, "script" | "hanzi">,
  change: (events: Date[], index: number) => Date[],
): Promise<void> {
  const chars = charactersOf(card.hanzi);
  const keys = [...new Set(chars)].map((char): [CharStat["script"], string] => [card.script, char]);
  const before = (await db.charStats.bulkGet(keys)).filter((s) => s !== undefined);
  const events = new Map(before.map((s) => [charStatKey(s), s.events]));
  chars.forEach((char, i) => {
    const key = charStatKey({ script: card.script, char });
    events.set(key, change(events.get(key) ?? [], i));
  });
  const after = keys.map(([script, char]) => ({
    script,
    char,
    events: events.get(charStatKey({ script, char })) ?? [],
  }));
  await db.charStats.bulkPut(after.filter((s) => s.events.length > 0));
  await db.charStats.bulkDelete(
    after.filter((s) => s.events.length === 0).map((s): [CharStat["script"], string] => [s.script, s.char]),
  );
}

/** Record a review's mistakes and hints per character. Call inside the transaction that saves the review. */
export function recordCharacters(
  db: HanziDb,
  card: Pick<Card, "script" | "hanzi">,
  characters: readonly CharacterResult[],
  at: Date,
): Promise<void> {
  return changeWord(db, card, (events, i) => withReview(events, characters[i], at));
}

/** Take back what the review at `at` recorded. Call inside the transaction that undoes the review. */
export function unrecordCharacters(
  db: HanziDb,
  card: Pick<Card, "script" | "hanzi">,
  at: Date,
): Promise<void> {
  return changeWord(db, card, (events) => withoutReview(events, at));
}

/** The weak characters at `now`, weakest first (AC22). */
export async function loadWeakCharacters(db: HanziDb, now: Date): Promise<WeakCharacter[]> {
  return weakCharacters(await db.charStats.toArray(), now);
}
