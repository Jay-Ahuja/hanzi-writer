import { useEffect, useRef, useState } from "react";
import { Icon } from "../../components/Icon.tsx";
import { Mascot } from "../../components/Mascot.tsx";
import { Meter } from "../../components/Meter.tsx";
import type { HanziDb, PromptMode, Script } from "../../db/db.ts";
import type { DeckRow } from "../../db/queue.ts";
import { HSK_LEVELS, hskDeckId, hskLevelName } from "../../domain/hsk.ts";
import { PROMPT_MODES } from "../../domain/prompt.ts";
import { DeckPath } from "./DeckPath.tsx";
import { isInstalled } from "./installed.ts";
import { useHome } from "./useHome.ts";

/** How many unit colours index.css has (`.unit[data-colour]`). */
const UNIT_COLOURS = 6;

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
  /** The data-focus key of the control to focus once decks load (coming back from another screen). */
  focus?: string;
  onStudy(deckId?: string): void;
  onNewDeck(): void;
  onEditDeck(deckId: string): void;
  onSettings(): void;
}

/** Study one deck or all, turn decks on and off, pick each deck's prompt, add HSK and custom decks. */
export function HomeScreen({ db, notice, focus, onStudy, onNewDeck, onEditDeck, onSettings }: HomeProps) {
  const home = useHome(db);
  const { summary, stats, exportReminder, loadError, actionError, busy, acted } = home;
  const [installed] = useState(isInstalled);
  // After an action that unmounts the control that started it (Turn off, Turn on, Start HSK 1),
  // or on coming back from another screen (`focus`), focus moves to the control named by its
  // data-focus key.
  const focusNext = useRef<string | null>(focus ?? null);
  const mainRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const key = focusNext.current;
    if (!key || !summary) return;
    focusNext.current = null;
    // The tabs are outside <main>. A key with no control ("heading", after a save or delete)
    // focuses the heading.
    (
      document.querySelector<HTMLElement>(`[data-focus="${key}"]`) ??
      mainRef.current?.querySelector<HTMLElement>("h1")
    )?.focus();
  }, [summary]);

  // Every view keeps the status line second in <main>, so it is one live region from the first
  // render: the notice arrives as a change once decks load and is announced.
  const status = (
    <p role="status" className="notice">
      {busy ?? (acted || !summary ? "" : (notice ?? ""))}
    </p>
  );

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
      <main className="app" ref={mainRef}>
        <h1 tabIndex={-1}>Hanzi Writer</h1>
        {status}
        <p role="alert">Couldn't read your decks: {loadError}</p>
        {retry}
      </main>
    );
  }
  if (!summary) {
    return (
      <main className="app" ref={mainRef}>
        <h1 tabIndex={-1}>Hanzi Writer</h1>
        {status}
        <p aria-busy="true">Loading…</p>
      </main>
    );
  }

  const active = summary.decks.filter((d) => d.active);
  const inactive = summary.decks.filter((d) => !d.active);
  const toDo = summary.due + summary.new;

  return (
    <main className="app home" ref={mainRef}>
      <header className="home-header">
        <h1 tabIndex={-1} className="wordmark">
          Hanzi Writer
        </h1>
        {stats && summary.decks.length > 0 && (
          <ul className="chips" aria-label="Your progress">
            <li className="chip chip-streak">
              <Icon name="flame" />
              {stats.streak} <span className="visually-hidden">day streak</span>
            </li>
            <li className="chip chip-today">
              <Icon name="bolt" />
              {stats.today} <span className="visually-hidden">reviewed today</span>
            </li>
          </ul>
        )}
      </header>
      {status}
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
          <Mascot mood="cheer" />
          <p className="bubble">Start with HSK 1: about 500 everyday words, 10 new ones a day.</p>
          <div className="stacked-actions">
            <button
              type="button"
              className="primary"
              aria-disabled={busy !== null}
              onClick={() => void act(home.addHskDeck(1, "simplified"), "study")}
            >
              Start HSK 1
            </button>
            <button type="button" data-focus="new-deck" onClick={onNewDeck}>
              New deck
            </button>
          </div>
        </section>
      ) : active.length === 0 ? (
        <div className="mascot-says">
          <Mascot mood="sleep" />
          <p className="bubble">No decks turned on. Turn one on below to study.</p>
        </div>
      ) : toDo > 0 ? (
        <div className="today">
          <span className="due-count">{counts(summary.due, summary.new)}</span>
          <button type="button" className="primary" data-focus="study" onClick={() => onStudy()}>
            Study
          </button>
        </div>
      ) : (
        <section className="all-done mascot-says" aria-label="Today">
          <Mascot mood="sleep" />
          <div className="bubble">
            <h2>All done for today</h2>
            <p>
              {summary.nextDue ? `Next review: ${formatNextDue(summary.nextDue)}.` : "No reviews scheduled."}
            </p>
          </div>
        </section>
      )}

      {active.length > 0 && (
        <ul className="units" aria-label="Decks">
          {active.map((d, i) => (
            <ActiveDeck
              key={d.id}
              deck={d}
              place={i}
              learned={stats?.decks.find((s) => s.id === d.id)?.learned ?? 0}
              busy={busy !== null}
              onStudy={() => onStudy(d.id)}
              onPromptMode={(mode) => void home.changePromptMode(d.id, mode)}
              onTurnOff={() => void act(home.setActive(d.id, false), `on-${d.id}`)}
              onEdit={() => onEditDeck(d.id)}
            />
          ))}
        </ul>
      )}

      {summary.decks.length > 0 && (exportReminder || !installed) && (
        <Reminders exportReminder={exportReminder} installed={installed} onBackUp={onSettings} />
      )}

      {inactive.length > 0 && (
        <>
          <h2>Turned off</h2>
          <ul className="decks" aria-label="Turned-off decks">
            {inactive.map((d) => (
              <li key={d.id} className="deck">
                <span className="deck-name">{d.name}</span>
                <span className="deck-count">{words(d.wordCount)}</span>
                <div className="deck-actions">
                  {d.kind === "custom" && (
                    <button
                      type="button"
                      aria-label={`Edit ${d.name}`}
                      data-focus={`edit-${d.id}`}
                      onClick={() => onEditDeck(d.id)}
                    >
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
                </div>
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
          <button type="button" data-focus="new-deck" onClick={onNewDeck}>
            New deck
          </button>
        </section>
      )}
    </main>
  );
}

/** Against storage eviction (spec): install to the home screen, and export a backup now and then. */
function Reminders({
  exportReminder,
  installed,
  onBackUp,
}: {
  exportReminder: "never" | "old" | null;
  installed: boolean;
  onBackUp(): void;
}) {
  return (
    <div className="reminders">
      {!installed && (
        <p className="reminder">
          Add Hanzi Writer to your home screen (in Safari: Share, then Add to Home Screen), or the browser may
          clear your progress.
        </p>
      )}
      {exportReminder && (
        <section className="reminder study-row" aria-label="Backup reminder">
          <p>
            {exportReminder === "never"
              ? "You haven't backed up your progress yet."
              : "Your last backup is over a week old."}
          </p>
          <button type="button" onClick={onBackUp}>
            Back up now
          </button>
        </section>
      )}
    </div>
  );
}

interface ActiveDeckProps {
  deck: DeckRow;
  /** Its place among the active decks: picks its colour, and the first one gets the mascot. */
  place: number;
  /** Its words reviewed at least once. */
  learned: number;
  busy: boolean;
  onStudy(): void;
  onPromptMode(mode: PromptMode): void;
  onTurnOff(): void;
  onEdit(): void;
}

/** One deck as a unit: its banner, the path through its words, and its settings. */
function ActiveDeck({
  deck,
  place,
  learned,
  busy,
  onStudy,
  onPromptMode,
  onTurnOff,
  onEdit,
}: ActiveDeckProps) {
  const toDo = deck.due + deck.new;
  return (
    <li className="unit" data-colour={place % UNIT_COLOURS}>
      <div className="unit-banner">
        <span className="deck-name">{deck.name}</span>
        <span className="deck-count">
          {counts(deck.due, deck.new)} · {words(deck.wordCount)}
        </span>
        <Meter value={learned} max={deck.wordCount} />
        <span className="unit-learned">{learned} learned</span>
      </div>
      <DeckPath
        name={deck.name}
        words={deck.wordCount}
        learned={learned}
        ready={toDo > 0}
        mascot={place === 0}
        onStudy={onStudy}
      />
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
        <div className="deck-actions">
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
            <button
              type="button"
              aria-label={`Edit ${deck.name}`}
              data-focus={`edit-${deck.id}`}
              onClick={onEdit}
            >
              Edit
            </button>
          )}
        </div>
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
