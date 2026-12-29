import { fsrs, Rating, State, type Card as FsrsCard, type Grade as FsrsGrade } from "ts-fsrs";
import type { Grade } from "./grade.ts";

const scheduler = fsrs();

const RATING: Record<Grade, FsrsGrade> = {
  again: Rating.Again,
  hard: Rating.Hard,
  good: Rating.Good,
  easy: Rating.Easy,
};

/** A card's schedule after a review at `now` with this grade. Both what is saved and what is promised. */
export function schedule(card: FsrsCard, now: Date, grade: Grade): FsrsCard {
  return scheduler.next(card, now, RATING[grade]).card;
}

/**
 * When a word graded so comes back: "today", "4 days" or "1.3 years". A word still being learned
 * comes back within minutes, usually in the same session (LEARN_AHEAD_MS), so it says "today"; a
 * learned one is due from the start of its study day, so whole days are exact.
 */
export function comesBack(card: FsrsCard, now: Date, grade: Grade): string {
  const { state, scheduled_days: days } = schedule(card, now, grade);
  if (state !== State.Review) return "today";
  if (days >= 365) return `${(days / 365).toFixed(1)} years`;
  return `${days} ${days === 1 ? "day" : "days"}`;
}
