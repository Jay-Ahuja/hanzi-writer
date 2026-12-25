import { useEffect, useRef, useState } from "react";
import { ScreenHeader } from "../../components/ScreenHeader.tsx";
import type { HanziDb, PromptMode, Script } from "../../db/db.ts";
import { createDeck } from "../../db/decks.ts";
import { DEFAULT_NEW_PER_DAY, newDeck } from "../../domain/deck.ts";
import { PROMPT_MODES } from "../../domain/prompt.ts";
import { addedMessage, newPerDayError } from "./messages.ts";
import { usePasteDrafts } from "./usePasteDrafts.ts";
import { WordPaste } from "./WordPaste.tsx";

/**
 * Make a custom deck (Flow 3): name, script, prompt and new words per day, then pasted words
 * looked up in CC-CEDICT. Saving links words that are already cards in another deck.
 */
export function NewDeckScreen({ db, onDone }: { db: HanziDb; onDone(notice?: string): void }) {
  const [name, setName] = useState("");
  const [script, setScript] = useState<Script>("simplified");
  const [promptMode, setPromptMode] = useState<PromptMode>("english+pinyin");
  const [newPerDay, setNewPerDay] = useState(String(DEFAULT_NEW_PER_DAY));
  const [nameError, setNameError] = useState<string | null>(null);
  const [perDayError, setPerDayError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const paste = usePasteDrafts(script);
  const formRef = useRef<HTMLFormElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headingRef.current?.focus(), []);

  // After a refused save, focus the first field marked wrong.
  useEffect(() => {
    if (attempt) formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [attempt]);

  async function save() {
    if (saving) return;
    const nameMsg = name.trim() ? null : "A deck needs a name";
    const perDayMsg = newPerDayError(newPerDay);
    const words = paste.validate();
    setNameError(nameMsg);
    setPerDayError(perDayMsg);
    setSaveError(null);
    if (nameMsg || perDayMsg || !words) {
      setAttempt((n) => n + 1);
      return;
    }
    setSaving(true);
    try {
      const deck = newDeck(
        { name: name.trim(), kind: "custom", script, promptMode, newPerDay: Number(newPerDay) },
        new Date(),
      );
      const result = await createDeck(db, deck, words);
      onDone(`Saved ${deck.name}: ${addedMessage(result)}`);
    } catch (e) {
      setSaveError(`Couldn't save the deck (${e instanceof Error ? e.message : String(e)}). Try again.`);
      setSaving(false);
    }
  }

  return (
    <main className="app deck-editor">
      <ScreenHeader title="New deck" headingRef={headingRef} onBack={() => onDone()} />
      <form
        ref={formRef}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save();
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
          <label className="field">
            Script
            <select
              value={script}
              onChange={(e) => {
                setScript(e.target.value as Script);
                paste.resetDrafts();
              }}
            >
              <option value="simplified">Simplified</option>
              <option value="traditional">Traditional</option>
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
        </div>
        {perDayError && (
          <p id="per-day-error" className="field-error">
            {perDayError}
          </p>
        )}

        <h2>Words</h2>
        <WordPaste paste={paste} />

        {saveError && (
          <p role="alert" className="notice notice-error">
            {saveError}
          </p>
        )}
        <div className="screen-footer">
          <button type="button" onClick={() => onDone()}>
            Cancel
          </button>
          <button type="submit" className="primary" aria-disabled={saving}>
            Save deck
          </button>
        </div>
      </form>
    </main>
  );
}
