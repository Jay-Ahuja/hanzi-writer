import { Dexie } from "dexie";
import { activeDecksOf, studyDeck, type DueCard } from "../domain/queue.ts";
import type { Card, HanziDb } from "./db.ts";

/** Words in one practice, at most: the ones reviewed last. */
export const PRACTICE_WORDS = 20;

export interface PracticeOptions {
  /** Only this deck's words. */
  deckId?: string;
  /** Only these cards (the words of a session). */
  cardIds?: readonly string[];
}

const lastReviewed = (c: Card) => (c.fsrs.last_review ?? c.introducedAt!).getTime();

/**
 * The words to practise (AC56): learned words of active decks, the PRACTICE_WORDS reviewed last, the
 * longest ago first, so a word written a moment ago doesn't open the practice. Each comes with the
 * deck it is studied from, for its prompt.
 */
export async function loadPracticeWords(
  db: HanziDb,
  { deckId, cardIds }: PracticeOptions = {},
): Promise<DueCard[]> {
  return db.transaction("r", ["cards", "deckCards", "decks"], async () => {
    const decks = await db.decks.toArray();
    const links = await db.deckCards
      .where("deckId")
      .anyOf(decks.filter((d) => d.active).map((d) => d.id))
      .toArray();
    const decksOf = activeDecksOf(links, decks);
    // introducedAt is set by a card's first review; a new word's null leaves it out of the index.
    const cards = cardIds
      ? (await db.cards.bulkGet([...cardIds])).filter((c): c is Card => !!c?.introducedAt)
      : await db.cards.where("introducedAt").above(Dexie.minKey).toArray();
    return cards
      .flatMap((card) => {
        const deck = studyDeck(decksOf, card.id, deckId);
        return deck ? [{ card, deck, isNew: false }] : [];
      })
      .sort(
        (a, b) =>
          lastReviewed(a.card) - lastReviewed(b.card) ||
          a.card.fsrs.due.getTime() - b.card.fsrs.due.getTime(),
      )
      .slice(-PRACTICE_WORDS);
  });
}
