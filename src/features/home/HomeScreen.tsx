import { useEffect, useRef, useState } from "react";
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

interface HomeProps {
  db: HanziDb;
  /** A message from the screen before (e.g. "Saved Food: 3 new words."), shown until the next action. */
  notice?: string;
  onStudy(deckId?: string): void;
  onNewDeck(): void;
  onEditDeck(deckId: string): void;
}

/** Study one deck or all, turn decks on and off, pick each deck's prompt, add HSK and custom decks. */
export function HomeScreen({ db, notice, onStudy, onNewDeck, onEditDeck }: HomeProps) {
  const home = useHome(db);
  const { summary, loadError, actionError, busy, acted } = home;
  // After an action that unmounts the control that started it (Turn off, Turn on, Start HSK 1),
  // focus moves to the control that replaces it, named by its data-focus key.
  const focusNext = useRef<string | null>(null);
  const mainRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const key = focusNext.current;
    if (!key || !summary) return;
    focusNext.current = null;
    mainRef.current?.querySelector<HTMLElement>(`[data-focus="${key}"]`)?.focus();
  }, [summary]);

  async function act(action: Promise<boolean>, focusKey: string) {
    focusNext.current = focusKey;
    if (!(await action)) focusNext.current = null;
  }

  const retry = (
    <button type="button" onClick={() => void home.retry()}>
      Try again
    </button>
  );

  if (loadError && !summary) {
    return (
      <main className="app">
        <h1>Hanzi Writer</h1>
        <p role="alert">Couldn't read your decks: {loadError}</p>
        {retry}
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
    <main className="app home" ref={mainRef}>
      <h1>Hanzi Writer</h1>
      <p role="status" className="notice">
        {busy ?? (acted ? "" : (notice ?? ""))}
      </p>
      {actionError && (
        <p role="alert" className="notice notice-error">
          {actionError}
        </p>
      )}
      {loadError && (
        <div className="study-row">
          <p role="alert" className="notice notice-error">
            Couldn't refresh your decks: {loadError}
          </p>
          {retry}
        </div>
      )}

      {summary.decks.length === 0 ? (
        <section className="first-run" aria-label="Get started">
          <p>Start with HSK 1: about 500 everyday words, 10 new ones a day.</p>
          <div className="add-hsk-row">
            <button
              type="button"
              className="primary"
              aria-disabled={busy !== null}
              onClick={() => void act(home.addHskDeck(1, "simplified"), "study")}
            >
              Start HSK 1
            </button>
            <button type="button" onClick={onNewDeck}>
              New deck
            </button>
          </div>
        </section>
      ) : active.length === 0 ? (
        <p>No decks turned on. Turn one on below to study.</p>
      ) : toDo > 0 ? (
        <div className="study-row">
          <span className="due-count">{counts(summary.due, summary.new)}</span>
          <button type="button" className="primary" data-focus="study" onClick={() => onStudy()}>
            Study
          </button>
        </div>
      ) : (
        <section className="all-done" aria-label="Today">
          <h2>All done for today</h2>
          <p>
            {summary.nextDue ? `Next review: ${formatNextDue(summary.nextDue)}.` : "No reviews scheduled."}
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
              onTurnOff={() => void act(home.setActive(d.id, false), `on-${d.id}`)}
              onEdit={() => onEditDeck(d.id)}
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
                {d.kind === "custom" && (
                  <button type="button" aria-label={`Edit ${d.name}`} onClick={() => onEditDeck(d.id)}>
                    Edit
                  </button>
                )}
                <button
                  type="button"
                  aria-label={`Turn on ${d.name}`}
                  aria-disabled={busy !== null}
                  data-focus={`on-${d.id}`}
                  onClick={() => void act(home.setActive(d.id, true), `off-${d.id}`)}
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
          onTurnOn={(deckId) => void act(home.setActive(deckId, true), `off-${deckId}`)}
        />
      )}
      {summary.decks.length > 0 && (
        <section className="add-hsk" aria-label="Your own decks">
          <h2>Your own decks</h2>
          <p>Paste Chinese words, one per line; pinyin and English fill in from the dictionary.</p>
          <button type="button" onClick={onNewDeck}>
            New deck
          </button>
        </section>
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
  onEdit(): void;
}

function ActiveDeck({ deck, busy, onStudy, onPromptMode, onTurnOff, onEdit }: ActiveDeckProps) {
  const toDo = deck.due + deck.new;
  return (
    <li className="deck">
      <div className="deck-head">
        <button
          type="button"
          className="deck-study"
          aria-label={`Study ${deck.name}`}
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
            onChange={(e) => onPromptMode(e.target.value as PromptMode)}
          >
            {PROMPT_MODES.map((m) => (
              <option key={m.mode} value={m.mode}>
                {m.label}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          aria-label={`Turn off ${deck.name}`}
          aria-disabled={busy}
          data-focus={`off-${deck.id}`}
          onClick={onTurnOff}
        >
          Turn off
        </button>
        {deck.kind === "custom" && (
          <button type="button" aria-label={`Edit ${deck.name}`} onClick={onEdit}>
            Edit
          </button>
        )}
      </div>
    </li>
  );
}

function AddHskDeck({
  decks,
  busy,
  onAdd,
  onTurnOn,
}: {
  decks: readonly DeckRow[];
  busy: boolean;
  onAdd(level: number, script: Script): void;
  /** A deck that already exists is only turned on: no need to fetch its word list again. */
  onTurnOn(deckId: string): void;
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
          onClick={() => {
            if (busy || existing?.active) return;
            if (existing) onTurnOn(existing.id);
            else onAdd(level, script);
          }}
        >
          {existing ? (existing.active ? "Added" : "Turn on") : "Add"}
        </button>
      </div>
    </section>
  );
}
