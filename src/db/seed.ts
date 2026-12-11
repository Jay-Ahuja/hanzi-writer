import { createEmptyCard } from "ts-fsrs";
import { newId, type Card, type Deck, type HanziDb } from "./db.ts";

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

/** Replace all data with one small simplified deck of HSK 1 words, every one due now. */
export async function seed(db: HanziDb, now: Date = new Date()): Promise<void> {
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
  const cards: Card[] = SAMPLE_WORDS.map((w, i) => ({
    ...w,
    id: newId(),
    key: `${deck.script}|${w.hanzi}|${w.pinyin}`,
    script: deck.script,
    fsrs: createEmptyCard(new Date(now.getTime() - (SAMPLE_WORDS.length - i) * 1000)),
    introducedAt: null,
    createdAt: now,
  }));
  await db.transaction("rw", db.tables, async () => {
    await Promise.all(db.tables.map((t) => t.clear()));
    await db.decks.add(deck);
    await db.cards.bulkAdd(cards);
    await db.deckCards.bulkAdd(cards.map((c) => ({ deckId: deck.id, cardId: c.id })));
  });
}
