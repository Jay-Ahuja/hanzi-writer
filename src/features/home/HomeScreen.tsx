import { useEffect, useState } from "react";
import type { Deck, HanziDb } from "../../db/db.ts";
import { countDue } from "../../db/reviews.ts";

type DeckRow = Deck & { wordCount: number };

interface HomeData {
  decks: DeckRow[];
  due: number;
}

export function HomeScreen({ db, onStudy }: { db: HanziDb; onStudy(): void }) {
  const [data, setData] = useState<HomeData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const all = await db.decks.orderBy("id").toArray();
      const decks = await Promise.all(
        all.map(async (d) => ({ ...d, wordCount: await db.deckCards.where("deckId").equals(d.id).count() })),
      );
      const due = await countDue(db);
      if (!cancelled) setData({ decks, due });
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
      ) : data === null ? (
        <p aria-busy="true">Loading…</p>
      ) : data.decks.length === 0 ? (
        <p>No decks yet.</p>
      ) : (
        <>
          <div className="study-row">
            <span className="due-count">{data.due > 0 ? `${data.due} due` : "Nothing due"}</span>
            {data.due > 0 && (
              <button type="button" className="primary" onClick={onStudy}>
                Study
              </button>
            )}
          </div>
          <ul className="decks" data-testid="deck-list">
            {data.decks.map((d) => (
              <li key={d.id}>
                <span className="deck-name">{d.name}</span>{" "}
                <span className="deck-count">
                  {d.wordCount} {d.wordCount === 1 ? "word" : "words"}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </main>
  );
}
