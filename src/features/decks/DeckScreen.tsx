import { useEffect, useRef, useState, type ReactNode } from "react";
import { CardTextForm } from "../../components/CardTextForm.tsx";
import { ConfirmRow } from "../../components/ConfirmRow.tsx";
import { Icon } from "../../components/Icon.tsx";
import { ScreenHeader } from "../../components/ScreenHeader.tsx";
import { useDisclosure } from "../../components/useDisclosure.ts";
import type { Deck, HanziDb, PromptMode } from "../../db/db.ts";
import type { DeckWord } from "../../db/decks.ts";
import { cardKey, type CardText } from "../../domain/card.ts";
import { PROMPT_MODES } from "../../domain/prompt.ts";
import { addedMessage, newPerDayError } from "./messages.ts";
import { useDeckEditor } from "./useDeckEditor.ts";
import { usePasteDrafts } from "./usePasteDrafts.ts";
import { WordPaste } from "./WordPaste.tsx";

const WORDS_HEADING = "deck-words-heading";
const countWords = (n: number) => `${n} ${n === 1 ? "word" : "words"}`;

/**
 * Edit a custom deck (Flow 4): its words, with its settings behind one row, and adding words and
 * deleting the deck at the foot of the screen.
 */
export function DeckScreen({
  db,
  deckId,
  onDone,
}: {
  db: HanziDb;
  deckId: string;
  onDone(notice?: string): void;
}) {
  const editor = useDeckEditor(db, deckId);
  const { deck, words, loadError, actionError } = editor;
  const [status, setStatus] = useState("");
  // Focus the deck's heading once it has loaded (the screen opened from home's Edit).
  const headingRef = useRef<HTMLHeadingElement>(null);
  const loaded = deck !== null;
  useEffect(() => {
    if (loaded) headingRef.current?.focus();
  }, [loaded]);

  if (!deck) {
    return (
      <main className="app">
        <ScreenHeader title="Deck" onBack={() => onDone()} />
        {loadError ? (
          <>
            <p role="alert">Couldn't read this deck: {loadError}</p>
            <div className="study-row">
              <button type="button" onClick={() => void editor.retry()}>
                Try again
              </button>
            </div>
          </>
        ) : (
          <p aria-busy="true">Loading…</p>
        )}
      </main>
    );
  }

  return (
    <main className="app deck-editor">
      <ScreenHeader title={deck.name} headingRef={headingRef} onBack={() => onDone()} />
      <p role="status" className="notice">
        {status}
      </p>
      {actionError && (
        <p role="alert" className="notice notice-error">
          {actionError}
        </p>
      )}
      {loadError && (
        <div className="study-row">
          <p role="alert" className="notice notice-error">
            Couldn't refresh this deck: {loadError}
          </p>
          <button type="button" onClick={() => void editor.retry()}>
            Try again
          </button>
        </div>
      )}

      <Settings
        key={deck.id}
        deck={deck}
        busy={editor.busy}
        onSave={async (change) => {
          setStatus("");
          if (!(await editor.saveSettings(change))) return false;
          setStatus("Saved.");
          return true;
        }}
      />

      <div className="list-heading">
        <h2 id={WORDS_HEADING} tabIndex={-1}>
          Words
        </h2>
        <span>
          {words.filter((w) => w.card.introducedAt !== null).length} of {words.length} learned
        </span>
      </div>
      <WordList words={words} busy={editor.busy} onRemove={editor.remove} onEditText={editor.editText} />
      <AddWords deck={deck} words={words} busy={editor.busy} add={editor.add} onStatus={setStatus}>
        <DeleteDeck
          deck={deck}
          words={words}
          busy={editor.busy}
          onDelete={async () => {
            if (await editor.destroy()) onDone(`Deleted ${deck.name}.`);
          }}
        />
      </AddWords>
    </main>
  );
}

function Settings({
  deck,
  busy,
  onSave,
}: {
  deck: Deck;
  busy: boolean;
  /** Resolves whether it was saved. */
  onSave(change: { name: string; promptMode: PromptMode; newPerDay: number }): Promise<boolean>;
}) {
  const { open, toggle, close, openerRef, panelRef, onKeyDown } = useDisclosure<HTMLDivElement>();
  const mode = PROMPT_MODES.find((m) => m.mode === deck.promptMode)?.label;
  return (
    <section aria-label="Deck settings">
      <button type="button" className="row-button" ref={openerRef} aria-expanded={open} onClick={toggle}>
        <span className="row-text">
          <strong>Deck settings</strong>{" "}
          <span>
            {mode}, {deck.newPerDay} new {deck.newPerDay === 1 ? "word" : "words"} per day
          </span>
        </span>
        <Icon name={open ? "down" : "forward"} />
      </button>
      {open && (
        <div ref={panelRef} onKeyDown={onKeyDown}>
          <SettingsForm
            deck={deck}
            busy={busy}
            onSave={async (change) => {
              if (await onSave(change)) close();
            }}
          />
        </div>
      )}
    </section>
  );
}

/** Starts from the saved settings each time it opens; what wasn't saved is dropped on closing. */
function SettingsForm({
  deck,
  busy,
  onSave,
}: {
  deck: Deck;
  busy: boolean;
  onSave(change: { name: string; promptMode: PromptMode; newPerDay: number }): Promise<void>;
}) {
  const [name, setName] = useState(deck.name);
  const [promptMode, setPromptMode] = useState(deck.promptMode);
  const [newPerDay, setNewPerDay] = useState(String(deck.newPerDay));
  const [nameError, setNameError] = useState<string | null>(null);
  const [perDayError, setPerDayError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (attempt) formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [attempt]);

  return (
    <form
      ref={formRef}
      noValidate
      aria-label="Settings"
      onSubmit={(e) => {
        e.preventDefault();
        if (busy) return;
        const nameMsg = name.trim() ? null : "A deck needs a name";
        const perDayMsg = newPerDayError(newPerDay);
        setNameError(nameMsg);
        setPerDayError(perDayMsg);
        if (nameMsg || perDayMsg) {
          setAttempt((n) => n + 1);
          return;
        }
        void onSave({ name: name.trim(), promptMode, newPerDay: Number(newPerDay) });
      }}
    >
      <label className="field">
        Name
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          aria-invalid={nameError ? true : undefined}
          aria-describedby={nameError ? "name-error" : undefined}
        />
      </label>
      {nameError && (
        <p id="name-error" className="field-error">
          {nameError}
        </p>
      )}
      <div className="deck-settings">
        <label className="field field-wide">
          Prompt
          <select value={promptMode} onChange={(e) => setPromptMode(e.target.value as PromptMode)}>
            {PROMPT_MODES.map((m) => (
              <option key={m.mode} value={m.mode}>
                {m.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          New words per day
          <input
            className="per-day"
            type="number"
            min={0}
            step={1}
            inputMode="numeric"
            value={newPerDay}
            onChange={(e) => setNewPerDay(e.target.value)}
            aria-invalid={perDayError ? true : undefined}
            aria-describedby={perDayError ? "per-day-error" : undefined}
          />
        </label>
      </div>
      {perDayError && (
        <p id="per-day-error" className="field-error">
          {perDayError}
        </p>
      )}
      <div className="study-row">
        <span className="note">Script: {deck.script}</span>
        <button type="submit" className="primary" aria-disabled={busy}>
          Save settings
        </button>
      </div>
    </form>
  );
}

function WordList({
  words,
  busy,
  onRemove,
  onEditText,
}: {
  words: readonly DeckWord[];
  busy: boolean;
  onRemove(cardId: string): Promise<unknown>;
  onEditText(cardId: string, text: CardText): Promise<string | null>;
}) {
  const [confirming, setConfirming] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  if (!words.length) return <p>No words yet. Add some below.</p>;
  return (
    <ul className="decks word-list" aria-label="Words in this deck">
      {words.map((w) => (
        <WordRow
          key={w.card.id}
          word={w}
          busy={busy}
          confirming={confirming === w.card.id}
          onConfirming={(open) => setConfirming(open ? w.card.id : null)}
          editing={editing === w.card.id}
          onEditing={(open) => setEditing(open ? w.card.id : null)}
          onEditText={(text) => onEditText(w.card.id, text)}
          onRemove={async () => {
            if (await onRemove(w.card.id)) {
              setConfirming(null);
              // The row is gone: focus the list's heading rather than losing focus to the page.
              document.getElementById(WORDS_HEADING)?.focus();
            }
          }}
        />
      ))}
    </ul>
  );
}

function WordRow({
  word: { card, shared },
  busy,
  confirming,
  onConfirming,
  onRemove,
  editing,
  onEditing,
  onEditText,
}: {
  word: DeckWord;
  busy: boolean;
  confirming: boolean;
  onConfirming(open: boolean): void;
  onRemove(): Promise<void>;
  editing: boolean;
  onEditing(open: boolean): void;
  onEditText(text: CardText): Promise<string | null>;
}) {
  const opener = useRef<HTMLButtonElement>(null);
  const editOpener = useRef<HTMLButtonElement>(null);
  return (
    <li className="deck">
      <span className="word-hanzi" lang="zh">
        {card.hanzi}
      </span>
      <span className="row-text">
        <strong>{card.pinyin}</strong>{" "}
        <span>
          {card.english}
          {card.contextNote && ` ${card.contextNote}`}
          {shared && " · also in another deck"}
        </span>
      </span>
      <div className="deck-actions">
        <button
          type="button"
          ref={editOpener}
          aria-label={`Edit ${card.hanzi}`}
          aria-expanded={editing}
          onClick={() => onEditing(true)}
        >
          Edit
        </button>
        <button
          type="button"
          ref={opener}
          aria-label={`Remove ${card.hanzi}`}
          aria-expanded={confirming}
          onClick={() => onConfirming(true)}
        >
          Remove
        </button>
      </div>
      {confirming && (
        <ConfirmRow
          question={`Remove ${card.hanzi}?`}
          confirmLabel="Remove"
          opener={opener}
          busy={busy}
          onConfirm={() => void onRemove()}
          onCancel={() => onConfirming(false)}
        >
          {shared ? "It stays, with its progress, in its other deck." : "Its progress will be deleted."}
        </ConfirmRow>
      )}
      {editing && (
        <CardTextForm
          hanzi={card.hanzi}
          initial={card}
          opener={editOpener}
          onSave={onEditText}
          onClose={() => onEditing(false)}
        />
      )}
    </li>
  );
}

/**
 * The foot of the screen: Add words, beside `children` (Delete deck). It opens the form, whose
 * own Cancel and Add words then take the foot's place. Closing keeps what was pasted.
 */
function AddWords({
  deck,
  words,
  busy,
  add,
  onStatus,
  children,
}: {
  deck: Deck;
  words: readonly DeckWord[];
  busy: boolean;
  add: ReturnType<typeof useDeckEditor>["add"];
  onStatus(status: string): void;
  children: ReactNode;
}) {
  const paste = usePasteDrafts(deck.script);
  const { open, toggle, close, openerRef, panelRef: formRef, onKeyDown } = useDisclosure<HTMLFormElement>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (attempt) formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [attempt, formRef]);

  if (!open) {
    return (
      <div className="screen-footer">
        {children}
        <button type="button" className="primary" ref={openerRef} aria-expanded={false} onClick={toggle}>
          Add words
        </button>
      </div>
    );
  }
  return (
    <form
      ref={formRef}
      noValidate
      aria-label="Add words"
      className="add-words"
      onKeyDown={onKeyDown}
      onSubmit={(e) => {
        e.preventDefault();
        if (busy) return;
        const fields = paste.validate();
        if (!fields) {
          setAttempt((n) => n + 1);
          return;
        }
        const inDeck = new Set(words.map((w) => w.card.key));
        const already = new Set(
          fields.map((f) => cardKey(f.script, f.hanzi, f.pinyin)).filter((k) => inDeck.has(k)),
        ).size;
        onStatus("");
        void add(fields).then((result) => {
          if (!result) return;
          paste.clear();
          const note = already ? ` ${already} ${already === 1 ? "was" : "were"} already in this deck.` : "";
          onStatus(`Added ${addedMessage(result)}${note}`);
          close();
        });
      }}
    >
      <h2>Add words</h2>
      <WordPaste paste={paste} />
      <div className="screen-footer">
        <button type="button" onClick={close}>
          Cancel
        </button>
        <button type="submit" className="primary" aria-disabled={busy}>
          Add words
        </button>
      </div>
    </form>
  );
}

function DeleteDeck({
  deck,
  words,
  busy,
  onDelete,
}: {
  deck: Deck;
  words: readonly DeckWord[];
  busy: boolean;
  onDelete(): Promise<void>;
}) {
  const [confirming, setConfirming] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const shared = words.filter((w) => w.shared).length;
  const lost = words.length - shared;
  return (
    <>
      {confirming && (
        <ConfirmRow
          question={`Delete ${deck.name}?`}
          confirmLabel="Delete deck"
          opener={opener}
          busy={busy}
          onConfirm={() => void onDelete()}
          onCancel={() => setConfirming(false)}
        >
          {`${countWords(lost)} will lose ${lost === 1 ? "its" : "their"} progress.`}
          {shared > 0 &&
            ` ${countWords(shared)} ${shared === 1 ? "is" : "are"} also in another deck and ${shared === 1 ? "keeps it" : "keep it"}.`}
        </ConfirmRow>
      )}
      <button
        type="button"
        ref={opener}
        className="danger"
        aria-expanded={confirming}
        onClick={() => setConfirming(true)}
      >
        Delete deck
      </button>
    </>
  );
}
