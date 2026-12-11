import { State } from "ts-fsrs";
import type { Card, Deck, DeckCard } from "../db/db.ts";

/**
 * How far ahead a session pulls a card that is still in a learning step (Again 1 min, Hard 6,
 * Good 10 for a new word), so it comes back before the session ends (spec AC8, Anki-style).
 */
export const LEARN_AHEAD_MS = 20 * 60_000;

/** A card to study, with the deck it is studied from. */
export interface DueCard {
  card: Card;
  deck: Deck;
}

export interface QueueInput {
  /** Candidate cards; any not due at `now` are left out. */
  cards: readonly Card[];
  /** Deck links for (at least) the candidate cards. */
  links: readonly DeckCard[];
  decks: readonly Deck[];
  now: Date;
  /** Cards the session has set aside (e.g. stroke data failed to load). */
  skip?: ReadonlySet<string>;
  /** A session passes LEARN_AHEAD_MS so learning cards due soon come back in it; home passes nothing. */
  learnAheadMs?: number;
}

/** Due at `now`, or a (re)learning card due within `learnAheadMs` of it. */
export function isDue(card: Card, now: Date, learnAheadMs: number): boolean {
  if (card.fsrs.due <= now) return true;
  const learning = card.fsrs.state === State.Learning || card.fsrs.state === State.Relearning;
  return learning && card.fsrs.due.getTime() <= now.getTime() + learnAheadMs;
}

/**
 * The cards to study now, earliest due first (ties by card id). Only cards in an active deck
 * count; a card in several active decks is listed once, from the first by deck id.
 */
export function dueQueue({ cards, links, decks, now, skip, learnAheadMs = 0 }: QueueInput): DueCard[] {
  const activeDecks = new Map(decks.filter((d) => d.active).map((d) => [d.id, d]));
  const deckOf = new Map<string, Deck>();
  for (const l of links) {
    const d = activeDecks.get(l.deckId);
    const current = deckOf.get(l.cardId);
    if (d && (!current || d.id < current.id)) deckOf.set(l.cardId, d);
  }
  const queue: DueCard[] = [];
  for (const card of cards) {
    const deck = deckOf.get(card.id);
    if (deck && !skip?.has(card.id) && isDue(card, now, learnAheadMs)) queue.push({ card, deck });
  }
  return queue.sort(
    (a, b) => a.card.fsrs.due.getTime() - b.card.fsrs.due.getTime() || (a.card.id < b.card.id ? -1 : 1),
  );
}
