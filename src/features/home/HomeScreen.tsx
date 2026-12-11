import { useState } from "react";
import type { HanziDb, PromptMode, Script } from "../../db/db.ts";
import type { DeckRow } from "../../db/queue.ts";
import { HSK_LEVELS, hskDeckId, hskLevelName } from "../../domain/hsk.ts";
import { PROMPT_MODES } from "../../domain/prompt.ts";
import { useHome } from "./useHome.ts";

const counts = (due: number, fresh: number) => `${due} due · ${fresh} new`;
const words = (n: number) => `${n} ${n === 1 ? "word" : "words"}`;

function formatNextDue(d: Date): string {
  return d.toLocaleString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Study one deck or all, turn decks on and off, pick each deck's prompt, add HSK decks. */
export function HomeScreen({ db, onStudy }: { db: HanziDb; onStudy(deckId?: string): void }) {
  const home = useHome(db);
  const { summary, loadError, actionError, busy } = home;

  if (loadError) {
    return (
      <main className="app">
        <h1>Hanzi Writer</h1>
        <p role="alert">Couldn't read your decks: {loadError}</p>
      </main>
    );
  }
  if (!summary) {
    return (
      <main className="app">
        <h1>Hanzi Writer</h1>
        <p aria-busy="true">Loading…</p>
      </main>
    );
  }

  const active = summary.decks.filter((d) => d.active);
  const inactive = summary.decks.filter((d) => !d.active);
  const toDo = summary.due + summary.new;

  return (
    <main className="app home">
      <h1>Hanzi Writer</h1>
      <p role="status" className="notice">
        {busy ?? ""}
      </p>
      {actionError && (
        <p role="alert" className="notice notice-error">
          {actionError}
        </p>
      )}

      {summary.decks.length === 0 ? (
        <section className="first-run" aria-label="Get started">
          <p>Start with HSK 1: about 500 everyday words, 10 new ones a day.</p>
          <button
            type="button"
            className="primary"
            aria-disabled={busy !== null}
            onClick={() => void home.addHskDeck(1, "simplified")}
          >
            Start HSK 1
          </button>
        </section>
      ) : active.length === 0 ? (
        <p>No decks turned on. Turn one on below to study.</p>
      ) : toDo > 0 ? (
        <div className="study-row">
          <span className="due-count">{counts(summary.due, summary.new)}</span>
          <button type="button" className="primary" onClick={() => onStudy()}>
            Study
          </button>
        </div>
      ) : (
        <section className="all-done" aria-label="Today">
          <h2>All done for today</h2>
          <p>
            {summary.nextDue
              ? `Next review: ${formatNextDue(summary.nextDue)}.`
              : "No reviews scheduled yet. New words come tomorrow."}
          </p>
        </section>
      )}

      {active.length > 0 && (
        <ul className="decks" aria-label="Decks">
          {active.map((d) => (
            <ActiveDeck
              key={d.id}
              deck={d}
              busy={busy !== null}
              onStudy={() => onStudy(d.id)}
              onPromptMode={(mode) => void home.changePromptMode(d.id, mode)}
              onTurnOff={() => void home.setActive(d.id, false)}
            />
          ))}
        </ul>
      )}

      {inactive.length > 0 && (
        <>
          <h2>Turned off</h2>
          <ul className="decks" aria-label="Turned-off decks">
            {inactive.map((d) => (
              <li key={d.id} className="deck">
                <span className="deck-name">{d.name}</span>
                <span className="deck-count">{words(d.wordCount)}</span>
                <button
                  type="button"
                  aria-label={`Turn on ${d.name}`}
                  aria-disabled={busy !== null}
                  onClick={() => void home.setActive(d.id, true)}
                >
                  Turn on
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {summary.decks.length > 0 && (
        <AddHskDeck
          decks={summary.decks}
          busy={busy !== null}
          onAdd={(level, script) => void home.addHskDeck(level, script)}
        />
      )}
    </main>
  );
}

interface ActiveDeckProps {
  deck: DeckRow;
  busy: boolean;
  onStudy(): void;
  onPromptMode(mode: PromptMode): void;
  onTurnOff(): void;
}

function ActiveDeck({ deck, busy, onStudy, onPromptMode, onTurnOff }: ActiveDeckProps) {
  const toDo = deck.due + deck.new;
  return (
    <li className="deck">
      <div className="deck-head">
        <button
          type="button"
          className="deck-study"
          aria-disabled={toDo === 0}
          onClick={() => toDo > 0 && onStudy()}
        >
          <span className="deck-name">{deck.name}</span>
        </button>
        <span className="deck-count">
          {counts(deck.due, deck.new)} · {words(deck.wordCount)}
        </span>
      </div>
      <div className="deck-settings">
        <label>
          Prompt{" "}
          <select
            aria-label={`Prompt for ${deck.name}`}
            value={deck.promptMode}
            disabled={busy}
            onChange={(e) => onPromptMode(e.target.value as PromptMode)}
          >
            {PROMPT_MODES.map((m) => (
              <option key={m.mode} value={m.mode}>
                {m.label}
              </option>
            ))}
          </select>
        </label>
        <button type="button" aria-label={`Turn off ${deck.name}`} aria-disabled={busy} onClick={onTurnOff}>
          Turn off
        </button>
      </div>
    </li>
  );
}

function AddHskDeck({
  decks,
  busy,
  onAdd,
}: {
  decks: readonly DeckRow[];
  busy: boolean;
  onAdd(level: number, script: Script): void;
}) {
  const [level, setLevel] = useState(1);
  const [script, setScript] = useState<Script>("simplified");
  const existing = decks.find((d) => d.id === hskDeckId(level, script));
  return (
    <section className="add-hsk" aria-label="Add an HSK deck">
      <h2>Add an HSK deck</h2>
      <div className="add-hsk-row">
        <label>
          Level{" "}
          <select value={level} onChange={(e) => setLevel(Number(e.target.value))}>
            {HSK_LEVELS.map((l) => (
              <option key={l} value={l}>
                {hskLevelName(l)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Script{" "}
          <select value={script} onChange={(e) => setScript(e.target.value as Script)}>
            <option value="simplified">Simplified</option>
            <option value="traditional">Traditional</option>
          </select>
        </label>
        <button
          type="button"
          aria-disabled={busy || existing?.active === true}
          onClick={() => !busy && !existing?.active && onAdd(level, script)}
        >
          {existing ? (existing.active ? "Added" : "Turn on") : "Add"}
        </button>
      </div>
    </section>
  );
}
