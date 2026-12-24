import type { Card, HanziDb, ReviewLog, Script } from "../db/db.ts";
import { reset, seed, type SeedOptions } from "../db/seed.ts";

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
  charStats: { script: Script; char: string; events: string[] }[];
}

/** Hooks e2e tests call through `window.__e2e`. Only bundled in dev and e2e builds. */
export interface E2eHooks {
  seed(options?: SeedOptions): Promise<void>;
  reset(): Promise<void>;
  dump(): Promise<E2eDump>;
  /** Delete a card (by its word) behind the app's back, to make the next save fail. */
  deleteCard(hanzi: string): Promise<void>;
  /** Put back a card removed by deleteCard, unchanged. */
  restoreCard(hanzi: string): Promise<void>;
  /** Give a card (by its word) a context note; built-in notes arrive in milestone 6. */
  setContextNote(hanzi: string, note: string): Promise<void>;
  /** Close the database so every read and write fails, until openDb. */
  closeDb(): Promise<void>;
  openDb(): Promise<void>;
  /**
   * Hold a write lock on one table (resolves once held), so a write to it waits behind the lock
   * while other reads and writes go on; releaseTable lets it through.
   */
  holdTable(table: "reviewLogs" | "settings"): Promise<void>;
  releaseTable(): Promise<void>;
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
    charStats: (await db.charStats.toArray()).map((s) => ({
      ...s,
      events: s.events.map((e) => e.toISOString()),
    })),
  };
}

export async function installTestHooks(db: HanziDb): Promise<void> {
  const deleted = new Map<string, Card>();
  let release: (() => void) | null = null;
  window.__e2e = {
    seed: (options) => seed(db, new Date(), options),
    reset: () => reset(db),
    dump: () => dump(db),
    deleteCard: async (hanzi) => {
      const cards = await db.cards.filter((c) => c.hanzi === hanzi).toArray();
      if (cards.length !== 1) throw new Error(`Expected one card for ${hanzi}, found ${cards.length}`);
      await db.cards.delete(cards[0].id);
      deleted.set(hanzi, cards[0]);
    },
    restoreCard: async (hanzi) => {
      const card = deleted.get(hanzi);
      if (!card) throw new Error(`No deleted card for ${hanzi}`);
      await db.cards.add(card);
      deleted.delete(hanzi);
    },
    closeDb: async () => db.close({ disableAutoOpen: true }),
    openDb: async () => {
      await db.open();
    },
    holdTable: (table) =>
      new Promise<void>((held, failed) => {
        if (release) throw new Error("A table is already held");
        let released = false;
        release = () => {
          released = true;
          release = null;
        };
        // An IndexedDB transaction commits once it has no request pending: keep one going.
        const tx = db.backendDB().transaction(table, "readwrite");
        const store = tx.objectStore(table);
        const spin = () => {
          if (released) return;
          store.count().onsuccess = spin;
        };
        store.count().onsuccess = () => {
          held();
          spin();
        };
        // Failed or aborted (before or after it was held): nothing is held any more.
        tx.onerror = tx.onabort = () => {
          released = true;
          release = null;
          failed(tx.error ?? new Error(`The hold on ${table} was aborted`));
        };
      }),
    releaseTable: async () => {
      if (!release) throw new Error("No table is held");
      release();
    },
    setContextNote: async (hanzi, note) => {
      const n = await db.cards.filter((c) => c.hanzi === hanzi).modify({ contextNote: note });
      if (n !== 1) throw new Error(`Expected one card for ${hanzi}, changed ${n}`);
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
