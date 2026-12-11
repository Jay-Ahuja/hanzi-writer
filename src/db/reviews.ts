import { fsrs, Rating, type Grade as FsrsGrade } from "ts-fsrs";
import { proposeGrade, type CharacterResult, type Grade } from "../domain/grade.ts";
import { newId, type Card, type Deck, type HanziDb, type ReviewLog } from "./db.ts";

const scheduler = fsrs();

const RATING: Record<Grade, FsrsGrade> = {
  again: Rating.Again,
  hard: Rating.Hard,
  good: Rating.Good,
  easy: Rating.Easy,
};

export interface DueCard {
  card: Card;
  deck: Deck;
}

/**
 * The earliest-due card in an active deck that is due at `now`, with the deck it is studied
 * from. Cards in `skip` (e.g. ones whose stroke data failed to load this session) are left out.
 */
export async function nextDueCard(
  db: HanziDb,
  now: Date = new Date(),
  skip: ReadonlySet<string> = new Set(),
): Promise<DueCard | undefined> {
  const due = await db.cards.where("fsrs.due").belowOrEqual(now).sortBy("fsrs.due");
  for (const card of due) {
    if (skip.has(card.id)) continue;
    const links = await db.deckCards.where("cardId").equals(card.id).toArray();
    const decks = await db.decks.bulkGet(links.map((l) => l.deckId));
    const deck = decks.find((d) => d?.active);
    if (deck) return { card, deck };
  }
  return undefined;
}

/** How many cards in active decks are due at `now`, leaving out the cards in `skip`. */
export async function countDue(
  db: HanziDb,
  now: Date = new Date(),
  skip: ReadonlySet<string> = new Set(),
): Promise<number> {
  const activeDeckIds = new Set((await db.decks.toArray()).filter((d) => d.active).map((d) => d.id));
  const due = await db.cards.where("fsrs.due").belowOrEqual(now).primaryKeys();
  let count = 0;
  for (const cardId of due) {
    if (skip.has(cardId)) continue;
    const links = await db.deckCards.where("cardId").equals(cardId).toArray();
    if (links.some((l) => activeDeckIds.has(l.deckId))) count++;
  }
  return count;
}

/**
 * Grade a written word with its proposed grade, move its schedule forward with FSRS and log
 * the review. Card and log are written in one transaction: either both change or neither does.
 */
export async function saveReview(
  db: HanziDb,
  cardId: string,
  characters: readonly CharacterResult[],
  now: Date = new Date(),
): Promise<ReviewLog> {
  const grade = proposeGrade(characters);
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
      proposedGrade: grade,
      finalGrade: grade,
      overridden: false,
      mistakes: characters.map((c) => c.mistakes),
      hinted: characters.some((c) => c.hinted),
      before: card.fsrs,
    };
    await db.cards.update(cardId, { fsrs: next, introducedAt: card.introducedAt ?? now });
    await db.reviewLogs.add(log);
    return log;
  });
}
