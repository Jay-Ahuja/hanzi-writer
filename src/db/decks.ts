import type { HanziDb, PromptMode } from "./db.ts";

/** Include a deck in Study and due counts, or leave it out. Its cards and progress stay. */
export async function setDeckActive(db: HanziDb, deckId: string, active: boolean): Promise<void> {
  await updateDeck(db, deckId, { active });
}

/** What the deck's prompts show: English and pinyin, English only, or pinyin only. */
export async function setPromptMode(db: HanziDb, deckId: string, promptMode: PromptMode): Promise<void> {
  await updateDeck(db, deckId, { promptMode });
}

async function updateDeck(
  db: HanziDb,
  deckId: string,
  change: { active?: boolean; promptMode?: PromptMode },
) {
  await db.transaction("rw", db.decks, async () => {
    if (!(await db.decks.get(deckId))) throw new Error(`Deck ${deckId} not found`);
    await db.decks.update(deckId, change);
  });
}
