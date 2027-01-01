import { Dexie } from "dexie";
import { State } from "ts-fsrs";
import { chooseNewWords, dueQueue, nextWords, type DueCard, type QueueInput } from "../domain/queue.ts";
import { studyDay } from "../domain/studyDay.ts";
import type { Card, Deck, HanziDb } from "./db.ts";
import { byAge } from "./decks.ts";

export interface QueueOptions {
  /** Cards the session has set aside. */
  skip?: ReadonlySet<string>;
  /** A session passes LEARN_AHEAD_MS; home passes nothing. */
  learnAheadMs?: number;
  /** Study only this deck. */
  deckId?: string;
  /** New words the learner asked for beyond the day's, from `nextNewWords`. */
  extra?: ReadonlySet<string>;
}

export type DeckRow = Deck & {
  wordCount: number;
  /** The first word of a custom deck's word list, for its cover; null for an empty or HSK deck. */
  firstWord: string | null;
  /** Reviews due today (no learn-ahead); 0 for an inactive deck. */
  due: number;
  /** New words this deck can still introduce today; 0 for an inactive deck. */
  new: number;
  /** The size of this deck's next set of new words, whatever its limit (AC55); 0 for an inactive deck. */
  more: number;
};

export interface HomeSummary {
  /** Every deck, ordered by id, with its word count and today's counts. */
  decks: DeckRow[];
  /** Reviews due today in active decks, each card once (no learn-ahead). */
  due: number;
  /** New words left for today across active decks, each card once. */
  new: number;
  /** The size of the next set of new words, whatever the decks' limits (AC55). */
  more: number;
  /** The first of those new words, for home to show; null when none are left today. */
  nextNew: Card | null;
  /** When the next review in an active deck comes due, if any (for "All done for today"). */
  nextDue: Date | null;
}

const LEARNED = [State.Learning, State.Review, State.Relearning];

/**
 * Everything the queue needs, read in one transaction. Learned cards are read up to the end of
 * the study day (or the learn-ahead window); new cards only as keys, in list order, so their
 * number doesn't matter; links for the active decks in one query.
 */
async function readQueueInput(db: HanziDb, now: Date, learnAheadMs: number) {
  const day = studyDay(now);
  const until = new Date(Math.max(day.end.getTime(), now.getTime() + learnAheadMs));
  const byStateDue = db.cards.where("[fsrs.state+fsrs.due]");
  const learned = (
    await Promise.all(
      LEARNED.map((s) => byStateDue.between([s, Dexie.minKey], [s, until], true, true).toArray()),
    )
  ).flat();
  const newIds = (await byStateDue
    .between([State.New, Dexie.minKey], [State.New, now], true, true)
    .primaryKeys()) as string[];
  const introducedToday = new Set(
    (await db.cards.where("introducedAt").aboveOrEqual(day.start).primaryKeys()) as string[],
  );
  const decks = await db.decks.toArray();
  const links = await db.deckCards
    .where("deckId")
    .anyOf(decks.filter((d) => d.active).map((d) => d.id))
    .toArray();
  return { learned, newIds, introducedToday, decks, links };
}

/**
 * The cards to study at `now` (see dueQueue): due reviews, then today's new words, then learning
 * cards in the learn-ahead window. Reads only the new cards it chooses.
 */
export async function loadDueQueue(db: HanziDb, now: Date, opts: QueueOptions = {}): Promise<DueCard[]> {
  const learnAheadMs = opts.learnAheadMs ?? 0;
  // Table names, not objects: deckCards' EntityTable has no key type, which transaction() rejects.
  return db.transaction("r", ["cards", "deckCards", "decks"], async () => {
    const { learned, newIds, ...rest } = await readQueueInput(db, now, learnAheadMs);
    const input: Omit<QueueInput, "cards"> = {
      ...rest,
      now,
      skip: opts.skip,
      learnAheadMs,
      deckId: opts.deckId,
      extra: opts.extra,
    };
    const chosen = chooseNewWords({ ...input, ids: newIds });
    const fresh = (await db.cards.bulkGet(chosen.map((c) => c.id))).filter((c): c is Card => c !== undefined);
    return dueQueue({ ...input, cards: [...learned, ...fresh] });
  });
}

/** The ids of the next set of new words, for a learner who asks for more than the day's (see nextWords). */
export async function nextNewWords(
  db: HanziDb,
  now: Date,
  opts: Pick<QueueOptions, "deckId" | "skip"> = {},
): Promise<string[]> {
  return db.transaction("r", ["cards", "deckCards", "decks"], async () => {
    const { newIds, links, decks } = await readQueueInput(db, now, 0);
    return nextWords({ ids: newIds, links, decks, ...opts });
  });
}

/** What home shows: decks with word counts and today's due and new counts, the next new word and the next due time. */
export async function homeSummary(db: HanziDb, now: Date): Promise<HomeSummary> {
  return db.transaction("r", ["cards", "deckCards", "decks"], async () => {
    const { learned, newIds, ...input } = await readQueueInput(db, now, 0);
    const newWords = (deckId?: string) => chooseNewWords({ ...input, ids: newIds, deckId });
    const more = (deckId?: string) => nextWords({ ...input, ids: newIds, deckId }).length;
    const dueCount = (deckId?: string) => dueQueue({ ...input, now, cards: learned, deckId }).length;
    const decks = await Promise.all(
      input.decks
        .sort((a, b) => (a.id < b.id ? -1 : 1))
        .map(async (d) => ({
          ...d,
          wordCount: await db.deckCards.where("deckId").equals(d.id).count(),
          firstWord: d.kind === "custom" ? await firstWord(db, d.id) : null,
          ...(d.active
            ? { due: dueCount(d.id), new: newWords(d.id).length, more: more(d.id) }
            : { due: 0, new: 0, more: 0 }),
        })),
    );
    const fresh = newWords();
    return {
      decks,
      due: dueCount(),
      new: fresh.length,
      more: more(),
      nextNew: (fresh.length > 0 && (await db.cards.get(fresh[0].id))) || null,
      nextDue: await nextDue(db, now, input),
    };
  });
}

async function firstWord(db: HanziDb, deckId: string): Promise<string | null> {
  const links = await db.deckCards.where("deckId").equals(deckId).toArray();
  const cards = await db.cards.bulkGet(links.map((l) => l.cardId));
  return cards.filter((c) => c !== undefined).sort(byAge)[0]?.hanzi ?? null;
}

/** The earliest due time after `now` of a learned card in an active deck. */
async function nextDue(
  db: HanziDb,
  now: Date,
  { links }: { links: readonly { cardId: string }[] },
): Promise<Date | null> {
  const inActive = new Set(links.map((l) => l.cardId));
  const firsts = await Promise.all(
    LEARNED.map((s) =>
      db.cards
        .where("[fsrs.state+fsrs.due]")
        .between([s, now], [s, Dexie.maxKey], false, true)
        .filter((c) => inActive.has(c.id))
        .first(),
    ),
  );
  const dues = firsts.filter((c): c is Card => c !== undefined).map((c) => c.fsrs.due.getTime());
  return dues.length ? new Date(Math.min(...dues)) : null;
}
