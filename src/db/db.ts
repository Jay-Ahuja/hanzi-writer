import { Dexie, type EntityTable } from "dexie";

/** Name of the app's IndexedDB database. */
export const DB_NAME = "hanzi-writer";

export type Script = "simplified" | "traditional";
export type PromptMode = "english+pinyin" | "english" | "pinyin";

export interface Deck {
  id: string;
  name: string;
  kind: "hsk" | "custom";
  hskLevel?: number;
  script: Script;
  promptMode: PromptMode;
  newPerDay: number;
  active: boolean;
  createdAt: Date;
}

export interface Card {
  id: string;
  /** `script|hanzi|pinyin`, unique. */
  key: string;
  script: Script;
  hanzi: string;
  pinyin: string;
  english: string;
  contextNote: string;
  introducedAt: Date | null;
  createdAt: Date;
}

export interface DeckCard {
  deckId: string;
  cardId: string;
}

export type HanziDb = Dexie & {
  decks: EntityTable<Deck, "id">;
  cards: EntityTable<Card, "id">;
  deckCards: EntityTable<DeckCard>;
};

/** Open (and, on first use, create) the database. Schema changes go in a new `version()`. */
export function createDb(name: string = DB_NAME): HanziDb {
  const db = new Dexie(name) as HanziDb;
  db.version(1).stores({
    decks: "id, kind, active",
    cards: "id, &key",
    deckCards: "[deckId+cardId], deckId, cardId",
  });
  return db;
}

export function newId(): string {
  return crypto.randomUUID();
}
