import { fsrs, Rating, State, type Grade as FsrsGrade } from "ts-fsrs";
import { proposeGrade, type CharacterResult, type Grade } from "../domain/grade.ts";
import { newId, type Card, type Deck, type HanziDb, type ReviewLog } from "./db.ts";

const scheduler = fsrs();

const RATING: Record<Grade, FsrsGrade> = {
  again: Rating.Again,
  hard: Rating.Hard,
  good: Rating.Good,
  easy: Rating.Easy,
};

/**
 * How far ahead a session pulls a card that is still in a learning step (Again 1 min, Hard 6,
 * Good 10 for a new word), so it comes back before the session ends (spec AC8, Anki-style).
 */
export const LEARN_AHEAD_MS = 20 * 60_000;

/** Due at `now`, or a (re)learning card due within `learnAheadMs` of it. */
function isDue(card: Card, now: Date, learnAheadMs: number): boolean {
  if (card.fsrs.due <= now) return true;
  const learning = card.fsrs.state === State.Learning || card.fsrs.state === State.Relearning;
  return learning && card.fsrs.due.getTime() <= now.getTime() + learnAheadMs;
}

/** Cards that may be due, earliest first: everything due by the end of the learn-ahead window. */
function candidates(db: HanziDb, now: Date, learnAheadMs: number) {
  return db.cards.where("fsrs.due").belowOrEqual(new Date(now.getTime() + learnAheadMs));
}

export interface DueCard {
  card: Card;
  deck: Deck;
}

/**
 * The earliest-due card in an active deck that is due at `now`, with the deck it is studied
 * from. Cards in `skip` (e.g. ones whose stroke data failed to load this session) are left out.
 * A session passes `learnAheadMs` so learning cards due soon come back in it.
 */
export async function nextDueCard(
  db: HanziDb,
  now: Date = new Date(),
  skip: ReadonlySet<string> = new Set(),
  learnAheadMs = 0,
): Promise<DueCard | undefined> {
  const due = await candidates(db, now, learnAheadMs).sortBy("fsrs.due");
  for (const card of due) {
    if (skip.has(card.id) || !isDue(card, now, learnAheadMs)) continue;
    const links = await db.deckCards.where("cardId").equals(card.id).toArray();
    const decks = await db.decks.bulkGet(links.map((l) => l.deckId));
    const deck = decks.find((d) => d?.active);
    if (deck) return { card, deck };
  }
  return undefined;
}

/** How many cards in active decks are due at `now` (see nextDueCard), leaving out `skip`. */
export async function countDue(
  db: HanziDb,
  now: Date = new Date(),
  skip: ReadonlySet<string> = new Set(),
  learnAheadMs = 0,
): Promise<number> {
  const activeDeckIds = new Set((await db.decks.toArray()).filter((d) => d.active).map((d) => d.id));
  const due = await candidates(db, now, learnAheadMs).toArray();
  let count = 0;
  for (const card of due) {
    if (skip.has(card.id) || !isDue(card, now, learnAheadMs)) continue;
    const links = await db.deckCards.where("cardId").equals(card.id).toArray();
    if (links.some((l) => activeDeckIds.has(l.deckId))) count++;
  }
  return count;
}

/**
 * Grade a written word, move its schedule forward with FSRS and log the review. `grade` is the
 * learner's final grade (default: the proposed one); a different one is logged as an override.
 * Card and log are written in one transaction: either both change or neither does.
 */
export async function saveReview(
  db: HanziDb,
  cardId: string,
  characters: readonly CharacterResult[],
  now: Date = new Date(),
  grade: Grade = proposeGrade(characters),
): Promise<ReviewLog> {
  const proposed = proposeGrade(characters);
  return db.transaction("rw", db.cards, db.reviewLogs, async () => {
    const card = await db.cards.get(cardId);
    if (!card) throw new Error(`Card ${cardId} not found`);
    const length = Array.from(card.hanzi).length;
    if (characters.length !== length) {
      throw new Error(`Expected ${length} characters for ${card.hanzi}, got ${characters.length}`);
    }
    const next = scheduler.next(card.fsrs, now, RATING[grade]).card;
    const log: ReviewLog = {
      id: newId(),
      cardId,
      reviewedAt: now,
      proposedGrade: proposed,
      finalGrade: grade,
      overridden: grade !== proposed,
      mistakes: characters.map((c) => c.mistakes),
      hinted: characters.some((c) => c.hinted),
      before: card.fsrs,
    };
    await db.cards.update(cardId, { fsrs: next, introducedAt: card.introducedAt ?? now });
    await db.reviewLogs.add(log);
    return log;
  });
}

/**
 * Undo a review: put the card's FSRS state back as it was before, and delete the log entry.
 * Only the card's latest review can be undone. introducedAt goes back to null when no review
 * of the card is left. One transaction, so a second undo of the same review finds no log and
 * fails without changing anything.
 */
export async function undoReview(db: HanziDb, logId: string): Promise<ReviewLog> {
  return db.transaction("rw", db.cards, db.reviewLogs, async () => {
    const log = await db.reviewLogs.get(logId);
    if (!log) throw new Error(`Review ${logId} not found (already undone?)`);
    const logs = await db.reviewLogs.where("cardId").equals(log.cardId).sortBy("reviewedAt");
    if (logs[logs.length - 1].id !== log.id) throw new Error("Only the card's latest review can be undone");
    const card = await db.cards.get(log.cardId);
    if (!card) throw new Error(`Card ${log.cardId} not found`);
    await db.cards.update(card.id, {
      fsrs: log.before,
      introducedAt: logs.length > 1 ? card.introducedAt : null,
    });
    await db.reviewLogs.delete(log.id);
    return log;
  });
}
