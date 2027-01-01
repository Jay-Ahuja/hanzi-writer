import type { Card } from "../db/db.ts";
import { charactersOf } from "./card.ts";
import type { Grade } from "./grade.ts";

/** The session summary shown when nothing is left. */
export interface Summary {
  /** Different words reviewed. */
  words: number;
  /** Reviews saved, counting a word once per time it came up. */
  reviews: number;
  /** Reviews graded Again. */
  again: number;
  /** Every character of those words once, in the order first written. */
  characters: string[];
  /** The ids of those words' cards, each once, to practise them (AC56). */
  cardIds: string[];
}

/**
 * What a session has done so far: reviews saved (card and grade, in order) and words skipped
 * (stroke data failed to load). Immutable: each `record…` returns new progress.
 */
export interface SessionProgress {
  readonly saved: readonly { cardId: string; hanzi: string; grade: Grade }[];
  readonly skipped: ReadonlySet<string>;
}

export function emptyProgress(): SessionProgress {
  return { saved: [], skipped: new Set() };
}

export function recordSaved(
  p: SessionProgress,
  { id, hanzi }: Pick<Card, "id" | "hanzi">,
  grade: Grade,
): SessionProgress {
  return { ...p, saved: [...p.saved, { cardId: id, hanzi, grade }] };
}

/** Take back the card's latest saved review (Undo). No saved review of the card: unchanged. */
export function recordUndo(p: SessionProgress, cardId: string): SessionProgress {
  const i = p.saved.findLastIndex((s) => s.cardId === cardId);
  if (i < 0) return p;
  return { ...p, saved: [...p.saved.slice(0, i), ...p.saved.slice(i + 1)] };
}

export function recordSkipped(p: SessionProgress, cardId: string): SessionProgress {
  return { ...p, skipped: new Set(p.skipped).add(cardId) };
}

/**
 * Where the next word sits: words seen so far (saved or skipped) plus the queue still to go,
 * which includes the next word. A word that comes back in a learning step gets a new position,
 * so the total is recounted on every load.
 */
export function place(p: SessionProgress, queueLength: number): { position: number; total: number } {
  const seen = p.saved.length + p.skipped.size;
  return { position: seen + 1, total: seen + queueLength };
}

export function summary(p: SessionProgress): Summary {
  const cardIds = [...new Set(p.saved.map((s) => s.cardId))];
  return {
    words: cardIds.length,
    reviews: p.saved.length,
    again: p.saved.filter((s) => s.grade === "again").length,
    characters: [...new Set(p.saved.flatMap((s) => charactersOf(s.hanzi)))],
    cardIds,
  };
}
