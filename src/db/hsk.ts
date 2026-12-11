import { newCard } from "../domain/card.ts";
import { hskDeckId, hskDeckName, hskNewWordDue, type HskWord } from "../domain/hsk.ts";
import type { Card, Deck, HanziDb, Script } from "./db.ts";

const DEFAULT_NEW_PER_DAY = 10;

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
    const deck: Deck = {
      id,
      name: hskDeckName(level, script),
      kind: "hsk",
      hskLevel: level,
      script,
      promptMode: "english+pinyin",
      newPerDay: DEFAULT_NEW_PER_DAY,
      active: true,
      createdAt: now,
    };
    const wanted = words.flatMap((w, i) => {
      const hanzi = script === "simplified" ? w.s : w.t;
      return hanzi ? [{ fields: { script, hanzi, pinyin: w.p, english: w.e, contextNote: "" }, i }] : [];
    });
    const fresh = wanted.map(({ fields, i }) => newCard(fields, now, hskNewWordDue(level, i)));
    const found = await db.cards
      .where("key")
      .anyOf(fresh.map((c) => c.key))
      .toArray();
    const byKey = new Map<string, Card>(found.map((c) => [c.key, c]));
    const toAdd = fresh.filter((c) => !byKey.has(c.key));
    for (const c of toAdd) byKey.set(c.key, c);
    await db.decks.add(deck);
    await db.cards.bulkAdd(toAdd);
    const cardIds = [...new Set(fresh.map((c) => byKey.get(c.key)!.id))];
    await db.deckCards.bulkPut(cardIds.map((cardId) => ({ deckId: id, cardId })));
    return deck;
  });
}

/** Include a deck in Study and due counts, or leave it out. Its cards and progress stay. */
export async function setDeckActive(db: HanziDb, deckId: string, active: boolean): Promise<void> {
  const changed = await db.decks.update(deckId, { active });
  if (!changed && !(await db.decks.get(deckId))) throw new Error(`Deck ${deckId} not found`);
}
