import type { Deck } from "../db/db.ts";

/** New words a deck introduces per study day unless the learner changes it. */
export const DEFAULT_NEW_PER_DAY = 10;

/**
 * A new deck, not yet saved: a fresh id, English and pinyin prompts, the default new-per-day
 * limit and active, unless `fields` says otherwise.
 */
export function newDeck(fields: Pick<Deck, "name" | "kind" | "script"> & Partial<Deck>, now: Date): Deck {
  return {
    ...fields,
    id: fields.id ?? crypto.randomUUID(),
    promptMode: fields.promptMode ?? "english+pinyin",
    newPerDay: fields.newPerDay ?? DEFAULT_NEW_PER_DAY,
    active: fields.active ?? true,
    createdAt: fields.createdAt ?? now,
  };
}
