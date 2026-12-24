import { fsrs, Rating, type Grade as FsrsGrade } from "ts-fsrs";
import { charactersOf } from "../domain/card.ts";
import { proposeGrade, type CharacterResult, type Grade } from "../domain/grade.ts";
import { recordCharacters, unrecordCharacters } from "./charStats.ts";
import { newId, type HanziDb, type ReviewLog } from "./db.ts";

const scheduler = fsrs();

const RATING: Record<Grade, FsrsGrade> = {
  again: Rating.Again,
  hard: Rating.Hard,
  good: Rating.Good,
  easy: Rating.Easy,
};

/**
 * Grade a written word, move its schedule forward with FSRS and log the review. `grade` is the
 * learner's final grade (default: the proposed one); a different one is logged as an override.
 * Card, log and character stats are written in one transaction: all change or none does.
 */
export async function saveReview(
  db: HanziDb,
  cardId: string,
  characters: readonly CharacterResult[],
  now: Date = new Date(),
  grade: Grade = proposeGrade(characters),
): Promise<ReviewLog> {
  const proposed = proposeGrade(characters);
  return db.transaction("rw", db.cards, db.reviewLogs, db.charStats, async () => {
    const card = await db.cards.get(cardId);
    if (!card) throw new Error(`Card ${cardId} not found`);
    const length = charactersOf(card.hanzi).length;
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
    await recordCharacters(db, card, characters, now);
    return log;
  });
}

/**
 * Undo a review: put the card's FSRS state back as it was before, delete the log entry
 * and take its mistakes and hints out of the character stats.
 * Only the card's latest review can be undone. introducedAt goes back to null when no review
 * of the card is left. One transaction, so a second undo of the same review finds no log and
 * fails without changing anything.
 */
export async function undoReview(db: HanziDb, logId: string): Promise<ReviewLog> {
  return db.transaction("rw", db.cards, db.reviewLogs, db.charStats, async () => {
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
    await unrecordCharacters(db, card, log.reviewedAt);
    return log;
  });
}
