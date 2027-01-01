import { State } from "ts-fsrs";
import type { Card, Deck, DeckCard } from "../db/db.ts";
import { studyDay } from "./studyDay.ts";

/**
 * How far ahead a session pulls a card that is still in a learning step (Again 1 min, Hard 6,
 * Good 10 for a new word), so it comes back before the session ends (spec AC8, Anki-style).
 */
export const LEARN_AHEAD_MS = 20 * 60_000;

/** How many new words the learner gets at a time beyond the day's (AC55). */
export const MORE_WORDS = 10;

/** A card to study, with the deck it is studied from. */
export interface DueCard {
  card: Card;
  deck: Deck;
  /** A new word: never introduced, so it uses one of its decks' new-per-day slots. */
  isNew: boolean;
}

export interface QueueInput {
  /** Candidate cards; any not due at `now` are left out. New cards are taken in due order. */
  cards: readonly Card[];
  /** Deck links for (at least) the candidate cards and the cards in `introducedToday`. */
  links: readonly DeckCard[];
  decks: readonly Deck[];
  now: Date;
  /** Cards first reviewed this study day; each uses a new-per-day slot in every active deck it is in. */
  introducedToday?: ReadonlySet<string>;
  /** Study only this deck (cards are studied from it). Default: every active deck. */
  deckId?: string;
  /** Cards the session has set aside (e.g. stroke data failed to load). */
  skip?: ReadonlySet<string>;
  /** New words the learner asked for beyond the day's (`nextWords`): taken whatever the decks' limits. */
  extra?: ReadonlySet<string>;
  /** A session passes LEARN_AHEAD_MS so learning cards due soon come back in it; home passes nothing. */
  learnAheadMs?: number;
  /** Hour the study day starts (default 4). */
  dayStartHour?: number;
}

const byDue = (a: DueCard, b: DueCard) =>
  a.card.fsrs.due.getTime() - b.card.fsrs.due.getTime() || (a.card.id < b.card.id ? -1 : 1);

/** Every active deck each card is in, sorted by deck id. */
export function activeDecksOf(links: readonly DeckCard[], decks: readonly Deck[]): Map<string, Deck[]> {
  const activeDecks = new Map(decks.filter((d) => d.active).map((d) => [d.id, d]));
  const decksOf = new Map<string, Deck[]>();
  for (const l of links) {
    const d = activeDecks.get(l.deckId);
    if (!d) continue;
    const list = decksOf.get(l.cardId) ?? [];
    if (!list.includes(d)) list.push(d);
    decksOf.set(l.cardId, list);
  }
  for (const list of decksOf.values()) list.sort((a, b) => (a.id < b.id ? -1 : 1));
  return decksOf;
}

/** The deck a card is studied from: `deckId` when studying one deck, else its first active deck. */
export function studyDeck(
  decksOf: Map<string, Deck[]>,
  cardId: string,
  deckId: string | undefined,
): Deck | undefined {
  const list = decksOf.get(cardId);
  return deckId ? list?.find((d) => d.id === deckId) : list?.[0];
}

export type NewWordInput = Pick<
  QueueInput,
  "links" | "decks" | "introducedToday" | "deckId" | "skip" | "extra"
> & {
  /** Ids of new cards due now, in list order (due time, then id). */
  ids: readonly string[];
};

/**
 * The new words to introduce, in list order, each with the deck it is studied from (AC10). A word
 * is taken while every active deck it is in has a new-per-day slot left, and then uses a slot in
 * each, so no deck ever goes over its limit and a shared word is listed once. Words already
 * introduced this study day use their slots first. `extra` words are taken even when a deck is full,
 * and use slots too. Works on ids, so the caller can read only the cards it picks.
 */
export function chooseNewWords({
  ids,
  links,
  decks,
  introducedToday = new Set(),
  deckId,
  skip,
  extra,
}: NewWordInput): { id: string; deck: Deck }[] {
  const decksOf = activeDecksOf(links, decks);
  const used = new Map<string, number>();
  const takeSlots = (list: readonly Deck[]) => list.forEach((d) => used.set(d.id, (used.get(d.id) ?? 0) + 1));
  for (const id of introducedToday) takeSlots(decksOf.get(id) ?? []);
  const chosen: { id: string; deck: Deck }[] = [];
  for (const id of ids) {
    const deck = skip?.has(id) ? undefined : studyDeck(decksOf, id, deckId);
    if (!deck) continue;
    const list = decksOf.get(id)!;
    if (extra?.has(id) || list.every((d) => (used.get(d.id) ?? 0) < d.newPerDay)) {
      takeSlots(list);
      chosen.push({ id, deck });
    }
  }
  return chosen;
}

/**
 * The next set of new words, in list order, whatever was introduced today: what the learner gets on
 * asking for more once the day's are done (AC55). A deck set to 0 new words a day gives some only
 * when it is itself the deck studied.
 */
export function nextWords({
  ids,
  links,
  decks,
  deckId,
  skip,
}: Omit<NewWordInput, "introducedToday" | "extra">): string[] {
  const decksOf = activeDecksOf(links, decks);
  const next: string[] = [];
  for (const id of ids) {
    if (next.length === MORE_WORDS) break;
    if (skip?.has(id) || !studyDeck(decksOf, id, deckId)) continue;
    if (deckId || decksOf.get(id)!.every((d) => d.newPerDay > 0)) next.push(id);
  }
  return next;
}

/**
 * The cards to study now, in three groups (spec decision #38):
 *
 * 1. due: review cards due before the end of the study day (AC9), and learning cards due now;
 * 2. new words due now, as chosen by chooseNewWords (each deck's new-per-day limit, AC10, and the
 *    `extra` words asked for beyond it, AC55);
 * 3. learning cards due within `learnAheadMs`, so they come back after the others.
 *
 * Groups 1 and 3 are earliest due first (ties by card id). Only cards in an active deck count; a
 * card in several is studied from the first by deck id, or from `deckId` when studying one deck.
 */
export function dueQueue({
  cards,
  links,
  decks,
  now,
  introducedToday,
  deckId,
  skip,
  extra,
  learnAheadMs = 0,
  dayStartHour,
}: QueueInput): DueCard[] {
  const day = studyDay(now, dayStartHour);
  const decksOf = activeDecksOf(links, decks);
  const due: DueCard[] = [];
  const fresh: DueCard[] = [];
  const ahead: DueCard[] = [];
  for (const card of cards) {
    if (skip?.has(card.id)) continue;
    const deck = studyDeck(decksOf, card.id, deckId);
    if (!deck) continue;
    const { state, due: dueAt } = card.fsrs;
    const entry = { card, deck, isNew: state === State.New };
    if (state === State.New) {
      if (dueAt <= now) fresh.push(entry);
    } else if (state === State.Review) {
      if (dueAt < day.end) due.push(entry);
    } else if (dueAt <= now) {
      due.push(entry);
    } else if (dueAt.getTime() <= now.getTime() + learnAheadMs) {
      ahead.push(entry);
    }
  }
  const byId = new Map(fresh.map((e) => [e.card.id, e]));
  const ids = fresh.sort(byDue).map((e) => e.card.id);
  const introduce = chooseNewWords({ ids, links, decks, introducedToday, deckId, extra }).map((c) =>
    byId.get(c.id)!,
  );
  return [...due.sort(byDue), ...introduce, ...ahead.sort(byDue)];
}
