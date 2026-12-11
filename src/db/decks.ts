import { newCard, type CardFields } from "../domain/card.ts";
import type { Card, Deck, HanziDb, PromptMode } from "./db.ts";

/** A word to put in a deck; a new card is due at `due` (default: now). */
export type WordToAdd = CardFields & { due?: Date };

/**
 * `added`: new cards made. `linked`: existing cards (from other decks) now also in this deck,
 * with their progress. A word already in this deck counts as neither.
 */
export interface AddResult {
  added: number;
  linked: number;
}

const DECK_TABLES = ["decks", "cards", "deckCards"] as const;
const ALL_TABLES = ["decks", "cards", "deckCards", "reviewLogs"] as const;

/** Save a new deck with its words, in one transaction. Fails, saving nothing, if the id is taken. */
export async function createDeck(
  db: HanziDb,
  deck: Deck,
  words: readonly WordToAdd[],
  now: Date = new Date(),
): Promise<AddResult> {
  return db.transaction("rw", DECK_TABLES, async () => {
    await db.decks.add(deck);
    return putWords(db, deck.id, words, now);
  });
}

/**
 * Put words in an existing deck, in one transaction. Each word becomes a new card, or is linked to
 * the card that already has its key, which keeps its progress, English and note. A key repeated
 * in `words` keeps its first entry.
 */
export async function addWords(
  db: HanziDb,
  deckId: string,
  words: readonly WordToAdd[],
  now: Date = new Date(),
): Promise<AddResult> {
  return db.transaction("rw", DECK_TABLES, async () => {
    await customDeck(db, deckId, "get words added");
    return putWords(db, deckId, words, now);
  });
}

/**
 * Take cards out of a custom deck. A card no other deck has is deleted, with its review logs. An id
 * that isn't in this deck is ignored.
 */
export async function removeWords(db: HanziDb, deckId: string, cardIds: readonly string[]): Promise<void> {
  await db.transaction("rw", ALL_TABLES, async () => {
    await customDeck(db, deckId, "have words removed");
    // A fresh collection for each query: Dexie's compound anyOf, read once, then deletes only one row.
    const links = () =>
      db.deckCards.where("[deckId+cardId]").anyOf(cardIds.map((cardId) => [deckId, cardId]));
    const removed = (await links().toArray()).map((dc) => dc.cardId);
    await links().delete();
    await deleteOrphans(db, removed);
  });
}

/**
 * Delete a custom deck. Its cards that no other deck has go too, with their review logs. HSK decks
 * can't be deleted (turn them off instead).
 */
export async function deleteDeck(db: HanziDb, deckId: string): Promise<void> {
  await db.transaction("rw", ALL_TABLES, async () => {
    await customDeck(db, deckId, "be deleted");
    const links = db.deckCards.where("deckId").equals(deckId);
    const cardIds = (await links.toArray()).map((dc) => dc.cardId);
    await links.delete();
    await deleteOrphans(db, cardIds);
    await db.decks.delete(deckId);
  });
}

/** A card in a deck; `shared` when another deck has it too, so it keeps its progress if this deck goes. */
export interface DeckWord {
  card: Card;
  shared: boolean;
}

/** A deck's cards, oldest first (ties by hanzi), each saying whether another deck has it too. */
export async function deckWords(db: HanziDb, deckId: string): Promise<DeckWord[]> {
  return db.transaction("r", DECK_TABLES, async () => {
    await existingDeck(db, deckId);
    const ids = (await db.deckCards.where("deckId").equals(deckId).toArray()).map((dc) => dc.cardId);
    const cards = (await db.cards.bulkGet(ids)).filter((c) => c !== undefined);
    const shared = new Set(
      (await db.deckCards.where("cardId").anyOf(ids).toArray())
        .filter((dc) => dc.deckId !== deckId)
        .map((dc) => dc.cardId),
    );
    return cards
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || (a.hanzi < b.hanzi ? -1 : 1))
      .map((card) => ({ card, shared: shared.has(card.id) }));
  });
}

export type DeckChange = Partial<Pick<Deck, "name" | "promptMode" | "newPerDay" | "active">>;

/**
 * Change a deck's settings. Its cards and progress stay. The name is trimmed and can't be blank;
 * new words per day is a whole number, 0 or more. An HSK deck changes only prompt mode and active.
 */
export async function updateDeck(db: HanziDb, deckId: string, change: DeckChange): Promise<void> {
  const clean = { ...change };
  if (clean.name !== undefined) {
    clean.name = clean.name.trim();
    if (!clean.name) throw new Error("A deck needs a name");
  }
  if (clean.newPerDay !== undefined && !(Number.isInteger(clean.newPerDay) && clean.newPerDay >= 0)) {
    throw new Error(`New words per day must be a whole number, 0 or more (got ${clean.newPerDay})`);
  }
  await db.transaction("rw", db.decks, async () => {
    const deck = await existingDeck(db, deckId);
    if (deck.kind === "hsk" && (clean.name !== undefined || clean.newPerDay !== undefined)) {
      throw new Error(`HSK deck ${deck.name} can't be renamed or change its new words per day`);
    }
    await db.decks.update(deckId, clean);
  });
}

/** Include a deck in Study and due counts, or leave it out. Its cards and progress stay. */
export async function setDeckActive(db: HanziDb, deckId: string, active: boolean): Promise<void> {
  await updateDeck(db, deckId, { active });
}

/** What the deck's prompts show: English and pinyin, English only, or pinyin only. */
export async function setPromptMode(db: HanziDb, deckId: string, promptMode: PromptMode): Promise<void> {
  await updateDeck(db, deckId, { promptMode });
}

async function existingDeck(db: HanziDb, deckId: string): Promise<Deck> {
  const deck = await db.decks.get(deckId);
  if (!deck) throw new Error(`Deck ${deckId} not found`);
  return deck;
}

/** The deck, if it exists and is custom: HSK decks' words are fixed and they can't be deleted. */
async function customDeck(db: HanziDb, deckId: string, action: string): Promise<Deck> {
  const deck = await existingDeck(db, deckId);
  if (deck.kind === "hsk") throw new Error(`HSK deck ${deck.name} can't ${action}`);
  return deck;
}

/** Add-or-link `words` into `deckId`. Call inside a transaction on decks, cards and deckCards. */
async function putWords(
  db: HanziDb,
  deckId: string,
  words: readonly WordToAdd[],
  now: Date,
): Promise<AddResult> {
  const fresh = new Map<string, Card>();
  for (const { due, ...fields } of words) {
    const card = newCard(fields, now, due ?? now);
    if (!fresh.has(card.key)) fresh.set(card.key, card);
  }
  const found = await db.cards
    .where("key")
    .anyOf([...fresh.keys()])
    .toArray();
  const foundKeys = new Set(found.map((c) => c.key));
  const toAdd = [...fresh.values()].filter((c) => !foundKeys.has(c.key));
  const inDeck = new Set(
    (await db.deckCards.where("deckId").equals(deckId).toArray()).map((dc) => dc.cardId),
  );
  const toLink = found.filter((c) => !inDeck.has(c.id));
  await db.cards.bulkAdd(toAdd);
  await db.deckCards.bulkAdd([...toAdd, ...toLink].map((c) => ({ deckId, cardId: c.id })));
  return { added: toAdd.length, linked: toLink.length };
}

/** Delete each of `cardIds` that no deck has any more, with its review logs. */
async function deleteOrphans(db: HanziDb, cardIds: readonly string[]): Promise<void> {
  const stillLinked = new Set(
    (await db.deckCards.where("cardId").anyOf(cardIds).toArray()).map((dc) => dc.cardId),
  );
  const orphans = [...new Set(cardIds)].filter((id) => !stillLinked.has(id));
  await db.reviewLogs.where("cardId").anyOf(orphans).delete();
  await db.cards.bulkDelete(orphans);
}
