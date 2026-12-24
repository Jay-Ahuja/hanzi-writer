import { dueForecast, reviewStats, type ForecastDay, type ReviewStats } from "../domain/stats.ts";
import { Dexie } from "dexie";
import type { HanziDb } from "./db.ts";

export interface DeckStats {
  id: string;
  name: string;
  words: number;
  /** Words reviewed at least once. */
  learned: number;
}

export interface Stats extends ReviewStats {
  /** Every deck, turned off or on, ordered by id as on home. */
  decks: DeckStats[];
  /** Learned words due in active decks, each once, per study day. */
  forecast: ForecastDay[];
}

/** Everything the stats screen shows (spec Flow 7, AC23), read in one transaction. */
export async function loadStats(db: HanziDb, now: Date): Promise<Stats> {
  return db.transaction("r", ["cards", "deckCards", "decks", "reviewLogs"], async () => {
    // introducedAt is set by a card's first review; a new word's null leaves it out of the index.
    const learned = new Map(
      (await db.cards.where("introducedAt").above(Dexie.minKey).toArray()).map((c) => [c.id, c.fsrs.due]),
    );
    const decks = (await db.decks.toArray()).sort((a, b) => (a.id < b.id ? -1 : 1));
    const counts = new Map(decks.map((d) => [d.id, { words: 0, learned: 0 }]));
    const active = new Set(decks.filter((d) => d.active).map((d) => d.id));
    const inActive = new Set<string>();
    for (const link of await db.deckCards.toArray()) {
      const count = counts.get(link.deckId);
      if (!count) continue;
      count.words++;
      if (!learned.has(link.cardId)) continue;
      count.learned++;
      if (active.has(link.deckId)) inActive.add(link.cardId);
    }
    const due = [...inActive].map((id) => learned.get(id)!);
    return {
      ...reviewStats(await db.reviewLogs.toArray(), now),
      decks: decks.map((d) => ({ id: d.id, name: d.name, ...counts.get(d.id)! })),
      forecast: dueForecast(due, now),
    };
  });
}
