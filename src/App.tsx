import { useEffect, useState } from "react";
import type { Deck, HanziDb } from "./db/db.ts";

type DeckRow = Deck & { wordCount: number };

export default function App({ db }: { db: HanziDb }) {
  const [decks, setDecks] = useState<DeckRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const all = await db.decks.orderBy("id").toArray();
      const rows = await Promise.all(
        all.map(async (d) => ({ ...d, wordCount: await db.deckCards.where("deckId").equals(d.id).count() })),
      );
      if (!cancelled) setDecks(rows);
    })().catch((e: unknown) => {
      if (!cancelled) setError(e instanceof Error ? e.message : String(e));
    });
    return () => {
      cancelled = true;
    };
  }, [db]);

  return (
    <main className="app">
      <h1>Hanzi Writer</h1>
      {error ? (
        <p role="alert">Couldn't read your decks: {error}</p>
      ) : decks === null ? (
        <p aria-busy="true">Loading…</p>
      ) : decks.length === 0 ? (
        <p>No decks yet.</p>
      ) : (
        <ul className="decks" data-testid="deck-list">
          {decks.map((d) => (
            <li key={d.id}>
              <span className="deck-name">{d.name}</span>{" "}
              <span className="deck-count">
                {d.wordCount} {d.wordCount === 1 ? "word" : "words"}
              </span>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
