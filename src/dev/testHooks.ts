import type { Card, HanziDb, ReviewLog } from "../db/db.ts";
import { reset, seed } from "../db/seed.ts";

/** A snapshot of saved data, with dates as ISO strings so it survives page.evaluate. */
export interface E2eDump {
  cards: (Omit<Card, "fsrs" | "introducedAt" | "createdAt"> & {
    due: string;
    reps: number;
    introducedAt: string | null;
  })[];
  reviewLogs: (Pick<
    ReviewLog,
    "cardId" | "proposedGrade" | "finalGrade" | "overridden" | "mistakes" | "hinted"
  > & {
    reviewedAt: string;
  })[];
}

/** Hooks e2e tests call through `window.__e2e`. Only bundled in dev and e2e builds. */
export interface E2eHooks {
  seed(): Promise<void>;
  reset(): Promise<void>;
  dump(): Promise<E2eDump>;
  /** Delete a card (by its word) behind the app's back, to make the next save fail. */
  deleteCard(hanzi: string): Promise<void>;
}

declare global {
  interface Window {
    __e2e?: E2eHooks;
  }
}

async function dump(db: HanziDb): Promise<E2eDump> {
  const cards = await db.cards.toArray();
  const logs = await db.reviewLogs.orderBy("reviewedAt").toArray();
  return {
    cards: cards.map(({ fsrs, introducedAt, createdAt: _createdAt, ...rest }) => ({
      ...rest,
      due: fsrs.due.toISOString(),
      reps: fsrs.reps,
      introducedAt: introducedAt?.toISOString() ?? null,
    })),
    reviewLogs: logs.map((l) => ({
      cardId: l.cardId,
      proposedGrade: l.proposedGrade,
      finalGrade: l.finalGrade,
      overridden: l.overridden,
      mistakes: l.mistakes,
      hinted: l.hinted,
      reviewedAt: l.reviewedAt.toISOString(),
    })),
  };
}

export async function installTestHooks(db: HanziDb): Promise<void> {
  window.__e2e = {
    seed: () => seed(db),
    reset: () => reset(db),
    dump: () => dump(db),
    deleteCard: async (hanzi) => {
      const n = await db.cards.filter((c) => c.hanzi === hanzi).delete();
      if (n !== 1) throw new Error(`Expected to delete one card for ${hanzi}, deleted ${n}`);
    },
  };
  // Dev convenience: open /?seed to load sample data.
  const url = new URL(window.location.href);
  if (url.searchParams.has("seed")) {
    await seed(db);
    url.searchParams.delete("seed");
    window.history.replaceState(null, "", url);
  }
}
