import type { Card, CharStat, ReviewLog, Script } from "../db/db.ts";
import { charactersOf } from "./card.ts";
import type { CharacterResult } from "./grade.ts";

const DAY_MS = 24 * 60 * 60 * 1000;

/** How long mistake and hint dates are kept (spec Data: CharStat). */
export const KEEP_DAYS = 90;
/** A character with a mistake or hint this recent is weak (spec decision #23). */
export const WEAK_DAYS = 30;

/** Dates from `days` days before `now` on. */
function since(events: readonly Date[], now: Date, days: number): Date[] {
  const from = now.getTime() - days * DAY_MS;
  return events.filter((e) => e.getTime() >= from);
}

/** A character's dates after a review of it at `at`: one more per mistake and one for a hint. */
export function withReview(events: readonly Date[], result: CharacterResult, at: Date): Date[] {
  const added = Array.from({ length: result.mistakes + (result.hinted ? 1 : 0) }, () => at);
  return since([...events, ...added], at, KEEP_DAYS);
}

/** A character's dates without those of the review at `at` (Undo). */
export function withoutReview(events: readonly Date[], at: Date): Date[] {
  return events.filter((e) => e.getTime() !== at.getTime());
}

/** A character's identity: the same character in the other script is counted apart. */
export function charStatKey({ script, char }: Pick<CharStat, "script" | "char">): string {
  return `${script}|${char}`;
}

/**
 * Character stats worked out from saved reviews, for data from before they were recorded (the
 * version 6 upgrade, format-1 backups). A log says which characters had mistakes, but its `hinted`
 * is for the whole word, so a hint counts only when the word has one character.
 */
export function charStatsFromReviews(
  cards: readonly Pick<Card, "id" | "script" | "hanzi">[],
  logs: readonly Pick<ReviewLog, "cardId" | "reviewedAt" | "mistakes" | "hinted">[],
  now: Date,
): CharStat[] {
  const byId = new Map(cards.map((c) => [c.id, c]));
  const stats = new Map<string, CharStat>();
  for (const log of logs) {
    const card = byId.get(log.cardId);
    if (!card) continue;
    const chars = charactersOf(card.hanzi);
    chars.forEach((char, i) => {
      const stat = { script: card.script, char, events: [] as Date[] };
      const key = charStatKey(stat);
      const result = { mistakes: log.mistakes[i] ?? 0, hinted: log.hinted && chars.length === 1 };
      const events = [
        ...(stats.get(key)?.events ?? []),
        ...since(withReview([], result, log.reviewedAt), now, KEEP_DAYS),
      ];
      if (events.length) stats.set(key, { ...stat, events });
    });
  }
  return [...stats.values()].map((s) => ({
    ...s,
    events: s.events.sort((a, b) => a.getTime() - b.getTime()),
  }));
}

export interface WeakCharacter {
  script: Script;
  char: string;
  /** Mistakes and hints in the last 30 days. */
  count: number;
}

/** Characters with mistakes or hints in the last 30 days, most first; equal counts, latest first (AC22). */
export function weakCharacters(stats: readonly CharStat[], now: Date): WeakCharacter[] {
  return stats
    .map(({ script, char, events }) => {
      const recent = since(events, now, WEAK_DAYS);
      return { script, char, count: recent.length, latest: Math.max(...recent.map((e) => e.getTime())) };
    })
    .filter((w) => w.count > 0)
    .sort((a, b) => b.count - a.count || b.latest - a.latest)
    .map(({ script, char, count }) => ({ script, char, count }));
}
