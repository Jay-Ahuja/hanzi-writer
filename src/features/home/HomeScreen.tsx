import { useEffect, useState } from "react";
import type { HanziDb } from "../../db/db.ts";
import { homeSummary, type HomeSummary } from "../../db/queue.ts";

export function HomeScreen({ db, onStudy }: { db: HanziDb; onStudy(): void }) {
  const [data, setData] = useState<HomeSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    homeSummary(db, new Date())
      .then((summary) => {
        if (!cancelled) setData(summary);
      })
      .catch((e: unknown) => {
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
            <span className="due-count">
              {data.due + data.new > 0 ? `${data.due} due, ${data.new} new` : "Nothing due"}
            </span>
            {data.due + data.new > 0 && (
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
