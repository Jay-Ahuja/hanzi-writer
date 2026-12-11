import { dueQueue, type DueCard } from "../domain/queue.ts";
import type { Deck, HanziDb } from "./db.ts";

export interface QueueOptions {
  /** Cards the session has set aside. */
  skip?: ReadonlySet<string>;
  /** A session passes LEARN_AHEAD_MS; home passes nothing. */
  learnAheadMs?: number;
}

export type DeckRow = Deck & { wordCount: number };

export interface HomeSummary {
  /** Every deck, ordered by id, with how many cards it holds. */
  decks: DeckRow[];
  /** Cards due now in active decks (no learn-ahead). */
  due: number;
}

/**
 * The cards to study at `now` (see dueQueue). Reads the candidate cards by due index, their deck
 * links in one query and the decks once, whatever the number of due cards.
 */
export async function loadDueQueue(db: HanziDb, now: Date, opts: QueueOptions = {}): Promise<DueCard[]> {
  const learnAheadMs = opts.learnAheadMs ?? 0;
  // Table names, not objects: deckCards' EntityTable has no key type, which transaction() rejects.
  return db.transaction("r", ["cards", "deckCards", "decks"], async () => {
    const cards = await db.cards
      .where("fsrs.due")
      .belowOrEqual(new Date(now.getTime() + learnAheadMs))
      .toArray();
    const links = await db.deckCards
      .where("cardId")
      .anyOf(cards.map((c) => c.id))
      .toArray();
    const decks = await db.decks.toArray();
    return dueQueue({ cards, links, decks, now, skip: opts.skip, learnAheadMs });
  });
}

/** What home shows: decks with word counts, and how many cards are due now. */
export async function homeSummary(db: HanziDb, now: Date): Promise<HomeSummary> {
  const all = await db.decks.orderBy("id").toArray();
  const decks = await Promise.all(
    all.map(async (d) => ({ ...d, wordCount: await db.deckCards.where("deckId").equals(d.id).count() })),
  );
  const due = (await loadDueQueue(db, now)).length;
  return { decks, due };
}
