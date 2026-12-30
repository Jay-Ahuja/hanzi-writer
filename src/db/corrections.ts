import { cardKey, newCard } from "../domain/card.ts";
import { CORRECTIONS, type Correction } from "../domain/corrections.ts";
import { hskDeckId, hskNewWordDue } from "../domain/hsk.ts";
import type { Card, HanziDb, Script } from "./db.ts";

/**
 * Put the corrected readings (`CORRECTIONS`) on the cards of HSK decks added before, since a card keeps
 * its own copy of the list's text (spec 01 #92). Runs when the app opens and after a backup is imported;
 * once everything is corrected it finds nothing to do. One transaction: all or nothing.
 *
 * - The card keeps its id, schedule and reviews. Its English and note change with the reading, unless
 *   the learner edited them.
 * - Only in the HSK decks with the mistake. When another deck has the card too, that deck keeps it as it
 *   is, since the other reading can be right there (脏 zàng, organ, in a custom deck; 结果 jiēguǒ in
 *   HSK 7–9), and the HSK deck gets the right word as a new one.
 * - When the right reading is already a card (from a custom deck), the HSK deck gets that card as it is,
 *   and the two are merged (`replaceWith`).
 * - When the traditional characters change too (臟 → 髒), a card already written stays, unless another deck
 *   keeps it: its progress is in writing those characters.
 *
 * Returns how many words it corrected.
 */
export async function correctCards(
  db: HanziDb,
  corrections: readonly Correction[] = CORRECTIONS,
): Promise<number> {
  return db.transaction("rw", ["cards", "deckCards", "reviewLogs"], async () => {
    const mistakes = corrections.flatMap((c) => [mistakeIn(c, "simplified"), mistakeIn(c, "traditional")]);
    const found = await db.cards
      .where("key")
      .anyOf(mistakes.map((m) => m.key))
      .toArray();
    const cards = new Map(found.map((card) => [card.key, card]));
    let corrected = 0;
    for (const { c, key, hanzi, deckId } of mistakes) {
      const card = cards.get(key);
      if (!card || !(await db.deckCards.get({ deckId, cardId: card.id }))) continue;
      const wrongIn = mistakes.filter((m) => m.key === key).map((m) => m.deckId);
      const links = await db.deckCards.where("cardId").equals(card.id).toArray();
      const shared = links.some((l) => !wrongIn.includes(l.deckId));
      if (hanzi !== card.hanzi && card.introducedAt && !shared) continue;

      const word = { script: card.script, hanzi, pinyin: c.now.p };
      const rightKey = cardKey(word.script, word.hanzi, word.pinyin);
      const right = await db.cards.where("key").equals(rightKey).first();
      if (right?.id === card.id) continue; // corrected a moment ago, for another level's deck
      if (right) {
        await replaceWith(db, right, card, deckId);
      } else if (shared) {
        // The list's text, not the card's: that belongs to the other deck's word.
        const text = { english: c.now.e ?? card.english, contextNote: c.now.n ?? card.contextNote };
        // Its place among the new words, or first in its level if the card there was already written.
        const due = card.introducedAt ? hskNewWordDue(c.level, 0) : card.fsrs.due;
        const added = newCard({ ...word, ...text }, card.createdAt, due);
        await db.cards.add(added);
        await replaceWith(db, added, card, deckId);
      } else {
        await db.cards.update(card.id, {
          ...word,
          key: rightKey,
          english: card.english === c.was.e ? c.now.e : card.english,
          contextNote: card.contextNote === c.was.n ? c.now.n : card.contextNote,
        });
      }
      corrected++;
    }
    return corrected;
  });
}

/** Where a correction's mistake is, in one script: the old card's key, its deck, and the right characters. */
function mistakeIn(c: Correction, script: Script) {
  const t = c.t ?? c.s;
  const [was, hanzi] = script === "simplified" ? [c.s, c.s] : [c.was.t ?? t, t];
  return { c, key: cardKey(script, was, c.was.p), hanzi, deckId: hskDeckId(c.level, script) };
}

/**
 * Put `right` in the HSK deck in place of `wrong`, the same word with the wrong reading. If no other deck
 * has `wrong`, its reviews move to `right`, so the stats keep them, and it goes; `right` takes its
 * schedule when it has none of its own.
 */
async function replaceWith(db: HanziDb, right: Card, wrong: Card, deckId: string): Promise<void> {
  await db.deckCards.where({ deckId, cardId: wrong.id }).delete();
  await db.deckCards.put({ deckId, cardId: right.id });
  if (await db.deckCards.where("cardId").equals(wrong.id).count()) return;
  await db.reviewLogs.where("cardId").equals(wrong.id).modify({ cardId: right.id });
  if (!right.introducedAt && wrong.introducedAt)
    await db.cards.update(right.id, { fsrs: wrong.fsrs, introducedAt: wrong.introducedAt });
  await db.cards.delete(wrong.id);
}

/**
 * Correct the cards when the database first opens, before anything reads it. If that fails the app still
 * opens, with the cards as they were, and tries again next time. Call it before the database is first used.
 */
export function correctOnOpen(db: HanziDb): void {
  db.on("ready", async (opening) => {
    try {
      await correctCards(opening as HanziDb);
    } catch (e) {
      console.error("Couldn't correct the readings of old cards", e);
    }
  });
}
