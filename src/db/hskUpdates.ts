import { ADDED_WORDS, type AddedWord, MISSING_TRADITIONAL } from "../domain/addedWords.ts";
import { cardKey, newCard } from "../domain/card.ts";
import { CORRECTIONS, type Correction } from "../domain/corrections.ts";
import { hskDeckId, hskNewWordDue } from "../domain/hsk.ts";
import type { Card, HanziDb, Script } from "./db.ts";
import { putWords, type WordToAdd } from "./decks.ts";

/**
 * Put the corrected readings (`CORRECTIONS`) on the cards of HSK decks added before, since a card keeps
 * its own copy of the list's text (spec 01 #92). Runs when the app opens and after a backup is imported;
 * once everything is corrected it changes nothing. One transaction: all or nothing.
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
 * - A second reading (行 háng, where the list had xíng twice; spec 01 #93) is another word, not the card's
 *   right reading. A card the learner has written or edited stays in the deck as it is, and the second
 *   reading joins it as a new word.
 *
 * - Where only the English was wrong (干 gàn, "tree trunk"; spec 01 #94), the card gets the right text in every
 *   deck, unless it was edited.
 *
 * Returns how many words it corrected.
 */
export async function correctCards(
  db: HanziDb,
  corrections: readonly Correction[] = CORRECTIONS,
): Promise<number> {
  return db.transaction("rw", ["cards", "deckCards", "reviewLogs"], async () => {
    const mistakes = corrections
      .flatMap((c) => [mistakeIn(c, "simplified"), mistakeIn(c, "traditional")])
      // Not where only the other script was wrong.
      .filter(({ c, key, rightKey }) => key !== rightKey || c.now.e || c.now.p !== c.was.p);
    const found = await db.cards
      .where("key")
      .anyOf(mistakes.map((m) => m.key))
      .toArray();
    const cards = new Map(found.map((card) => [card.key, card]));
    let corrected = 0;
    for (const { c, key, rightKey, hanzi, deckId } of mistakes) {
      const card = cards.get(key);
      if (!card || !(await db.deckCards.get({ deckId, cardId: card.id }))) continue;
      const wrongIn = mistakes.filter((m) => m.key === key).map((m) => m.deckId);
      const links = await db.deckCards.where("cardId").equals(card.id).toArray();
      const shared = links.some((l) => !wrongIn.includes(l.deckId));
      const word = { script: card.script, hanzi, pinyin: c.now.p };
      const right = await db.cards.where("key").equals(rightKey).first();
      if (key === rightKey) {
        // The same word and characters: only its text was wrong.
        if (await correctText(db, card, c)) corrected++;
        continue;
      }
      if (right?.id === card.id) continue; // corrected a moment ago, for another level's deck
      // Where the list has the word: the old card's place among the level's new words, or first in the
      // level if that card was already written or came from another deck.
      const [first, next] = [hskNewWordDue(c.level, 0), hskNewWordDue(c.level + 1, 0)];
      const ownPlace = !card.introducedAt && card.fsrs.due >= first && card.fsrs.due < next;
      const due = ownPlace ? card.fsrs.due : first;
      if (c.secondReading && !shared && (card.introducedAt || isEdited(card, c))) {
        if (right && (await db.deckCards.get({ deckId, cardId: right.id }))) continue;
        const text = { english: c.now.e ?? "", contextNote: c.now.n ?? "" };
        await putWords(db, deckId, [{ ...word, ...text, due }], card.createdAt);
      } else if (hanzi !== card.hanzi && card.introducedAt && !shared) {
        continue;
      } else if (right) {
        await replaceWith(db, right, card, deckId);
      } else if (shared) {
        // The list's text, not the card's: that belongs to the other deck's word.
        const text = { english: c.now.e ?? card.english, contextNote: c.now.n ?? card.contextNote };
        const added = newCard({ ...word, ...text }, card.createdAt, due);
        await db.cards.add(added);
        await replaceWith(db, added, card, deckId);
      } else {
        await db.cards.update(card.id, {
          ...word,
          key: rightKey,
          english: card.english === c.was.e ? c.now.e : card.english,
          contextNote: c.secondReading || card.contextNote === c.was.n ? (c.now.n ?? "") : card.contextNote,
        });
      }
      corrected++;
    }
    return corrected;
  });
}

/** Put the corrected pinyin, English and note on a card where the learner hasn't edited them. */
async function correctText(db: HanziDb, card: Card, { was, now }: Correction): Promise<boolean> {
  const text = {
    pinyin: card.pinyin === was.p ? now.p : card.pinyin,
    english: card.english === was.e ? now.e : card.english,
    contextNote: card.contextNote === was.n ? now.n : card.contextNote,
  };
  if (text.pinyin === card.pinyin && text.english === card.english && text.contextNote === card.contextNote)
    return false;
  await db.cards.update(card.id, text);
  return true;
}

/** Whether the learner changed the card's text. Cards from before the notes shipped have none. */
function isEdited(card: Card, { was }: Correction): boolean {
  return card.english !== was.e || (card.contextNote !== "" && card.contextNote !== was.n);
}

/** Where a correction's mistake is, in one script: the old card's key, the right one, its deck, and the right characters. */
function mistakeIn(c: Correction, script: Script) {
  const t = c.t ?? c.s;
  const [was, hanzi] = script === "simplified" ? [c.s, c.s] : [c.was.t ?? t, t];
  return {
    c,
    key: cardKey(script, was, c.was.p),
    rightKey: cardKey(script, hanzi, c.now.p),
    hanzi,
    deckId: hskDeckId(c.level, script),
  };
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
 * Put the words the lists lacked (`ADDED_WORDS`) in the HSK decks added before, as new words at their
 * place in the list (spec 01 #93). A word that is already a card, from a custom deck, is linked and keeps
 * its progress. An HSK deck's words can't be removed, so one that lacks a word never had it. Returns how
 * many words it put in decks.
 */
export async function addMissingWords(
  db: HanziDb,
  words: readonly AddedWord[] = [...ADDED_WORDS, ...MISSING_TRADITIONAL],
): Promise<number> {
  return db.transaction("rw", ["decks", "cards", "deckCards"], async () => {
    let added = 0;
    for (const deck of await db.decks.where("kind").equals("hsk").toArray()) {
      const missing: WordToAdd[] = [];
      for (const { level, at, script, word } of words) {
        const hanzi = deck.script === "simplified" ? word.s : word.t;
        if (level !== deck.hskLevel || (script && script !== deck.script) || !hanzi) continue;
        const card = await db.cards
          .where("key")
          .equals(cardKey(deck.script, hanzi, word.p))
          .first();
        if (card && (await db.deckCards.get({ deckId: deck.id, cardId: card.id }))) continue;
        missing.push({
          script: deck.script,
          hanzi,
          pinyin: word.p,
          english: word.e,
          contextNote: word.n ?? "",
          due: hskNewWordDue(level, at),
        });
      }
      if (!missing.length) continue;
      const result = await putWords(db, deck.id, missing, deck.createdAt);
      added += result.added + result.linked;
    }
    return added;
  });
}

/**
 * Bring the HSK decks added before up to the lists as shipped now: readings corrected (`correctCards`),
 * missing words added (`addMissingWords`). All or nothing.
 */
export async function updateHskDecks(db: HanziDb): Promise<void> {
  await db.transaction("rw", ["decks", "cards", "deckCards", "reviewLogs"], async () => {
    await correctCards(db);
    await addMissingWords(db);
  });
}

/**
 * Update the HSK decks when the database first opens, before anything reads it. If that fails the app
 * still opens, with the decks as they were, and tries again next time. Call it before the database is
 * first used.
 */
export function updateOnOpen(db: HanziDb): void {
  db.on("ready", async (opening) => {
    try {
      await updateHskDecks(opening as HanziDb);
    } catch (e) {
      console.error("Couldn't update the HSK decks added before", e);
    }
  });
}
