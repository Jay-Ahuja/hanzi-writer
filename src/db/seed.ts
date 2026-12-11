import { newCard } from "../domain/card.ts";
import { createEmptyCard, fsrs, Rating } from "ts-fsrs";
import { newId, type Card, type Deck, type HanziDb, type ReviewLog } from "./db.ts";

export const SAMPLE_DECK_NAME = "HSK 1 sample";

export const SAMPLE_WORDS: Pick<Card, "hanzi" | "pinyin" | "english" | "contextNote">[] = [
  { hanzi: "老师", pinyin: "lǎoshī", english: "teacher", contextNote: "" },
  { hanzi: "学生", pinyin: "xuésheng", english: "student", contextNote: "" },
  { hanzi: "你好", pinyin: "nǐ hǎo", english: "hello", contextNote: "" },
  { hanzi: "中国", pinyin: "Zhōngguó", english: "China", contextNote: "" },
  { hanzi: "谢谢", pinyin: "xièxie", english: "thank you", contextNote: "" },
];

/** Empty every table. */
export async function reset(db: HanziDb): Promise<void> {
  await db.transaction("rw", db.tables, async () => {
    await Promise.all(db.tables.map((t) => t.clear()));
  });
}

export interface SeedOptions {
  /**
   * Make every word a learned review (introduced a week ago, one Easy review then) instead of a
   * new word, still due now in list order. Review-flow tests use this to skip the new-word intro.
   */
  reviews?: boolean;
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** The card as if added and learned a week ago (one Easy review), and due again at `due`. */
function learned(card: Card, now: Date, due: Date): { card: Card; log: ReviewLog } {
  const at = new Date(now.getTime() - WEEK_MS);
  const before = createEmptyCard(at);
  const fsrsCard = { ...fsrs().next(before, at, Rating.Easy).card, due };
  const log: ReviewLog = {
    id: newId(),
    cardId: card.id,
    reviewedAt: at,
    proposedGrade: "good",
    finalGrade: "easy",
    overridden: true,
    mistakes: Array.from(card.hanzi, () => 0),
    hinted: false,
    before,
  };
  return { card: { ...card, fsrs: fsrsCard, introducedAt: at, createdAt: at }, log };
}

/**
 * Replace all data with one small simplified deck of HSK 1 words, every one due now: new words,
 * or learned reviews with `{ reviews: true }`.
 */
export async function seed(db: HanziDb, now: Date = new Date(), options: SeedOptions = {}): Promise<void> {
  const deck: Deck = {
    id: newId(),
    name: SAMPLE_DECK_NAME,
    kind: "custom",
    script: "simplified",
    promptMode: "english+pinyin",
    newPerDay: 10,
    active: true,
    createdAt: now,
  };
  // New words, all due now, staggered by a second so they come up in list order.
  const due = (i: number) => new Date(now.getTime() - (SAMPLE_WORDS.length - i) * 1000);
  let cards: Card[] = SAMPLE_WORDS.map((w, i) => newCard({ ...w, script: deck.script }, now, due(i)));
  let logs: ReviewLog[] = [];
  if (options.reviews) {
    const done = cards.map((c, i) => learned(c, now, due(i)));
    cards = done.map((d) => d.card);
    logs = done.map((d) => d.log);
  }
  await db.transaction("rw", db.tables, async () => {
    await Promise.all(db.tables.map((t) => t.clear()));
    await db.decks.add(deck);
    await db.cards.bulkAdd(cards);
    await db.deckCards.bulkAdd(cards.map((c) => ({ deckId: deck.id, cardId: c.id })));
    await db.reviewLogs.bulkAdd(logs);
  });
}
