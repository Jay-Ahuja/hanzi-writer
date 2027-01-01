import { useEffect, useRef, useState } from "react";
import { Icon } from "../../components/Icon.tsx";
import { Meter } from "../../components/Meter.tsx";
import { useDisclosure } from "../../components/useDisclosure.ts";
import type { HanziDb, PromptMode, Script } from "../../db/db.ts";
import type { DeckRow } from "../../db/queue.ts";
import { hskDeckId } from "../../domain/hsk.ts";
import { PROMPT_MODES } from "../../domain/prompt.ts";
import { learnMoreLabel } from "../writing/moreWords.ts";
import { DeckCover } from "./DeckCover.tsx";
import { Hero, NextWord } from "./Hero.tsx";
import { HskLibrary } from "./HskLibrary.tsx";
import { isInstalled } from "./installed.ts";
import { useHome } from "./useHome.ts";

/** On the grid before there are any decks: "write". */
const FIRST_RUN_CHARACTER = "写";

const count = (n: number) => n.toLocaleString("en");
const words = (n: number) => `${count(n)} ${n === 1 ? "word" : "words"}`;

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
  /** Study every active deck or one; `more` starts with the next set of new words, past the day's (AC55). */
  onStudy(options?: { deckId?: string; more?: boolean }): void;
  /** Practise the learned words of every active deck or of one (AC56). */
  onPractise(deckId?: string): void;
  onNewDeck(): void;
  onEditDeck(deckId: string): void;
  onSettings(): void;
}

/** Study one deck or all, turn decks on and off, pick each deck's prompt, add HSK and custom decks. */
export function HomeScreen({
  db,
  notice,
  focus,
  onStudy,
  onPractise,
  onNewDeck,
  onEditDeck,
  onSettings,
}: HomeProps) {
  const home = useHome(db);
  const { summary, stats, exportReminder, loadError, actionError, busy, adding, acted } = home;
  const [installed] = useState(isInstalled);
  /** The script of the HSK levels on the shelf; kept while the learner adds decks. */
  const [script, setScript] = useState<Script>("simplified");
  // After an action that unmounts the control that started it (Turn off, Turn on, adding an HSK deck),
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

  // The button pressed may be far down the page from the message.
  const errorsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (actionError || loadError) errorsRef.current?.scrollIntoView({ block: "center" });
  }, [actionError, loadError]);

  // Every view keeps the status line second in <main>, so it is one live region from the first
  // render: the notice arrives as a change once decks load and is announced.
  // What it says while busy is for screen readers: shown, it would push the page down under the finger,
  // and the button pressed already looks busy.
  const status = (
    <p role="status" className={busy ? "visually-hidden" : "notice"}>
      {busy ?? (acted || !summary ? "" : (notice ?? ""))}
    </p>
  );

  async function act(action: Promise<boolean>, focusKey: string) {
    // A second tap while an action runs does nothing: the first one's focus target stays.
    if (busy !== null) return;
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
      <main className="app home" ref={mainRef}>
        <header className="band hero">
          <h1 tabIndex={-1} className="wordmark">
            Morning Ink
          </h1>
        </header>
        {status}
        <p role="alert">Couldn't read your decks: {loadError}</p>
        {retry}
      </main>
    );
  }
  if (!summary) {
    return (
      <main className="app home" ref={mainRef}>
        <header className="band hero">
          <h1 tabIndex={-1} className="wordmark">
            Morning Ink
          </h1>
        </header>
        {status}
        <p aria-busy="true">Loading…</p>
      </main>
    );
  }

  const active = summary.decks.filter((d) => d.active);
  const inactive = summary.decks.filter((d) => !d.active);
  const toDo = summary.due + summary.new;
  const streak = stats?.streak ?? 0;
  /** A deck's words reviewed at least once; null if that couldn't be read. */
  const learnedIn = (deckId: string) => stats?.decks.find((s) => s.id === deckId)?.learned ?? null;
  const canPractise = active.some((d) => (learnedIn(d.id) ?? 0) > 0);

  return (
    <main className="app home" ref={mainRef}>
      {summary.decks.length === 0 ? (
        <Hero
          streak={0}
          hanzi={FIRST_RUN_CHARACTER}
          action={
            <div className="stacked-actions">
              <button
                type="button"
                className="primary"
                aria-disabled={busy !== null}
                onClick={() => void act(home.addHskDeck(1, "simplified"), "study")}
              >
                {adding ? busy : "Start HSK 1"}
              </button>
              <button type="button" className="quiet" data-focus="new-deck" onClick={onNewDeck}>
                New deck
              </button>
            </div>
          }
        >
          <p className="hero-english">Start with HSK 1: about 500 everyday words, 10 new ones a day.</p>
        </Hero>
      ) : active.length === 0 ? (
        <Hero streak={streak} hanzi={null}>
          <p className="hero-english">No decks turned on. Turn one on below to study.</p>
        </Hero>
      ) : toDo > 0 ? (
        <Hero
          streak={streak}
          hanzi={summary.nextNew?.hanzi ?? null}
          action={
            <>
              <button type="button" className="primary wide" data-focus="study" onClick={() => onStudy()}>
                Start writing
              </button>
              <ul className="today" aria-label="Today">
                <li>
                  <strong>{summary.due}</strong> to review
                </li>
                <li>
                  <strong>{summary.new}</strong> new today
                </li>
              </ul>
            </>
          }
        >
          {summary.nextNew ? (
            <NextWord word={summary.nextNew} />
          ) : (
            <p className="hero-english">
              {summary.due === 1 ? "One word to review today." : `${summary.due} words to review today.`}
            </p>
          )}
        </Hero>
      ) : (
        <Hero
          streak={streak}
          hanzi={null}
          action={
            (summary.more > 0 || canPractise) && (
              <div className="stacked-actions">
                {summary.more > 0 && (
                  <button type="button" className="primary" onClick={() => onStudy({ more: true })}>
                    {learnMoreLabel(summary.more)}
                  </button>
                )}
                {canPractise && (
                  <button
                    type="button"
                    className={summary.more > 0 ? undefined : "primary"}
                    onClick={() => onPractise()}
                  >
                    Practise recent words
                  </button>
                )}
              </div>
            )
          }
        >
          <h2>All done for today</h2>
          <p>
            {summary.nextDue ? `Next review: ${formatNextDue(summary.nextDue)}.` : "No reviews scheduled."}
          </p>
        </Hero>
      )}
      {status}
      {(actionError || loadError) && (
        <div className="errors" ref={errorsRef}>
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
        </div>
      )}

      {summary.decks.length > 0 && (
        <>
          <h2>Your decks</h2>
          <div className="deck-grid">
            {active.length > 0 && (
              <ul className="decks" aria-label="Decks">
                {active.map((d) => (
                  <ActiveDeck
                    key={d.id}
                    deck={d}
                    learned={learnedIn(d.id)}
                    busy={busy !== null}
                    onStudy={(more) => onStudy({ deckId: d.id, more })}
                    onPractise={() => onPractise(d.id)}
                    onPromptMode={(mode) => void home.changePromptMode(d.id, mode)}
                    onTurnOff={() => void act(home.setActive(d.id, false), `on-${d.id}`)}
                    onEdit={() => onEditDeck(d.id)}
                  />
                ))}
              </ul>
            )}
            <button
              type="button"
              className="new-deck"
              aria-label="New deck"
              data-focus="new-deck"
              onClick={onNewDeck}
            >
              <Icon name="plus" />
              New deck
              <span>Paste your own Chinese words</span>
            </button>
          </div>
        </>
      )}

      {summary.decks.length > 0 && (exportReminder || !installed) && (
        <Reminders exportReminder={exportReminder} installed={installed} onBackUp={onSettings} />
      )}

      {inactive.length > 0 && (
        <>
          <h2>Turned off</h2>
          <ul className="decks-off" aria-label="Turned-off decks">
            {inactive.map((d) => (
              <li key={d.id}>
                <DeckCover deck={d} />
                <span className="deck-line">
                  {words(d.wordCount)}
                  {d.kind === "custom" && (
                    <button
                      type="button"
                      className="link-button"
                      aria-label={`Edit ${d.name}`}
                      data-focus={`deck-${d.id}`}
                      onClick={() => onEditDeck(d.id)}
                    >
                      Edit
                    </button>
                  )}
                </span>
                <button
                  type="button"
                  aria-label={`Turn on ${d.name}`}
                  aria-disabled={busy !== null}
                  data-focus={`on-${d.id}`}
                  onClick={() => void act(home.setActive(d.id, true), `deck-${d.id}`)}
                >
                  Turn on
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      <HskLibrary
        title={summary.decks.length === 0 ? "Or pick a level" : "HSK library"}
        script={script}
        deckIds={new Set(summary.decks.map((d) => d.id))}
        busy={busy !== null}
        adding={adding}
        onScript={setScript}
        onAdd={(level) =>
          void act(
            home.addHskDeck(level, script),
            summary.decks.length === 0 ? "study" : `deck-${hskDeckId(level, script)}`,
          )
        }
      />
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
          Add Morning Ink to your home screen (in Safari: Share, then Add to Home Screen), or the browser may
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
  /** Its words reviewed at least once; null if that couldn't be read. */
  learned: number | null;
  busy: boolean;
  /** `more`: start with the next set of new words, the day's being done. */
  onStudy(more: boolean): void;
  onPractise(): void;
  onPromptMode(mode: PromptMode): void;
  onTurnOff(): void;
  onEdit(): void;
}

/**
 * One deck as a book: press its cover to study only that deck; its options open below its row. Done
 * for today, its cover goes on to more new words (AC55) or, with none left, practises (AC56).
 */
function ActiveDeck({
  deck,
  learned,
  busy,
  onStudy,
  onPractise,
  onPromptMode,
  onTurnOff,
  onEdit,
}: ActiveDeckProps) {
  const { open, toggle, openerRef, panelRef, onKeyDown } = useDisclosure<HTMLDivElement>();
  const toDo = deck.due + deck.new;
  const canPractise = learned !== null && learned > 0;
  const press =
    toDo > 0
      ? { badge: `${toDo} today`, start: () => onStudy(false) }
      : deck.more > 0
        ? { badge: "Learn more", start: () => onStudy(true) }
        : canPractise
          ? { badge: "Practise", start: onPractise }
          : null; // no words in it
  return (
    <li>
      <div className="deck">
        <button type="button" className="book" aria-disabled={!press} onClick={() => press?.start()}>
          <span className="visually-hidden">{press && toDo === 0 ? "Done today: " : "Study "}</span>
          <DeckCover deck={deck}>
            <span className="visually-hidden"> </span>
            <span className={toDo > 0 ? "cover-badge" : "cover-badge cover-badge-done"}>
              {press?.badge ?? "Done today"}
            </span>
          </DeckCover>
        </button>
        <div className="deck-line">
          <span>
            {learned === null
              ? words(deck.wordCount)
              : `${count(learned)} of ${count(deck.wordCount)} learned`}
          </span>
          <button
            type="button"
            className="icon-button"
            ref={openerRef}
            aria-label={`Options for ${deck.name}`}
            aria-expanded={open}
            data-focus={`deck-${deck.id}`}
            onClick={toggle}
          >
            <Icon name="more" />
          </button>
        </div>
        {learned !== null && <Meter value={learned} max={deck.wordCount} />}
      </div>
      {open && (
        <div className="deck-options" ref={panelRef} onKeyDown={onKeyDown}>
          <h3>{deck.name}</h3>
          <label className="field">
            Prompt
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
            {canPractise && (
              <button type="button" aria-label={`Practise ${deck.name}`} onClick={onPractise}>
                Practise
              </button>
            )}
            {deck.kind === "custom" && (
              <button type="button" aria-label={`Edit ${deck.name}`} onClick={onEdit}>
                Edit
              </button>
            )}
            <button
              type="button"
              aria-label={`Turn off ${deck.name}`}
              aria-disabled={busy}
              onClick={onTurnOff}
            >
              Turn off
            </button>
          </div>
        </div>
      )}
    </li>
  );
}
