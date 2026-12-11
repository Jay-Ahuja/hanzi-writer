import { cardTextErrors, type CardText } from "../domain/card.ts";
import type { HanziDb } from "./db.ts";

/**
 * Change a card's English and context note (AC25). Saved trimmed; refused, changing nothing, when
 * `cardTextErrors` finds a problem or the card is gone. The card's next prompt shows the new text,
 * in every deck that has it.
 */
export async function updateCardText(db: HanziDb, cardId: string, text: CardText): Promise<void> {
  const clean = { english: text.english.trim(), contextNote: text.contextNote.trim() };
  await db.transaction("rw", db.cards, async () => {
    const card = await db.cards.get(cardId);
    if (!card) throw new Error(`Card ${cardId} not found`);
    const errors = Object.values(cardTextErrors(card.hanzi, clean));
    if (errors.length) throw new Error(errors.join(". "));
    await db.cards.update(cardId, clean);
  });
}
