import { newDeck } from "../domain/deck.ts";
import { hskDeckId, hskDeckName, hskNewWordDue, type HskWord } from "../domain/hsk.ts";
import type { Deck, HanziDb, Script } from "./db.ts";
import { createDeck } from "./decks.ts";

/**
 * Turn on the built-in deck for an HSK level in one script. The first time, this creates the
 * deck and its words in one transaction: each word becomes a new card, or is linked to the card
 * that already has its key (script|hanzi|pinyin), which keeps its progress. Words whose
 * traditional form has no stroke data are not in the traditional deck. After that it only sets
 * the deck active. Two calls at once: IndexedDB runs the transactions one after the other, so
 * the second finds the deck and only activates it.
 */
export async function activateHskDeck(
  db: HanziDb,
  level: number,
  script: Script,
  words: readonly HskWord[],
  now: Date = new Date(),
): Promise<Deck> {
  const id = hskDeckId(level, script);
  return db.transaction("rw", ["decks", "cards", "deckCards"], async () => {
    const existing = await db.decks.get(id);
    if (existing) {
      await db.decks.update(id, { active: true });
      return { ...existing, active: true };
    }
    const deck = newDeck({ id, name: hskDeckName(level, script), kind: "hsk", hskLevel: level, script }, now);
    const toAdd = words.flatMap((w, i) => {
      const hanzi = script === "simplified" ? w.s : w.t;
      const due = hskNewWordDue(level, i);
      return hanzi ? [{ script, hanzi, pinyin: w.p, english: w.e, contextNote: "", due }] : [];
    });
    await createDeck(db, deck, toAdd, now);
    return deck;
  });
}
