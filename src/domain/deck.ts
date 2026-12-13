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

/** What's wrong with a deck's name or new words per day, by field; empty when both can be saved. */
export function deckSettingsErrors(s: Partial<Pick<Deck, "name" | "newPerDay">>): {
  name?: string;
  newPerDay?: string;
} {
  const errors: { name?: string; newPerDay?: string } = {};
  if (s.name !== undefined && !s.name.trim()) errors.name = "A deck needs a name";
  if (s.newPerDay !== undefined && !(Number.isInteger(s.newPerDay) && s.newPerDay >= 0)) {
    errors.newPerDay = "New words per day must be a whole number, 0 or more";
  }
  return errors;
}
