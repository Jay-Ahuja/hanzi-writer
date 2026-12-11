import { useEffect, useId, useRef, useState, type RefObject } from "react";
import { cardTextErrors, type CardText, type CardTextErrors } from "../domain/card.ts";

/**
 * Inline form to edit a saved card's English and context note (AC25). Takes focus (English) when
 * it opens; Escape or Cancel closes it and gives focus back to `opener`, as does a save that
 * worked. A field that fails `cardTextErrors` is marked and focused; a save that fails keeps the
 * form open with what was typed and a message, so Save can be pressed again.
 */
export function CardTextForm({
  hanzi,
  initial,
  opener,
  onSave,
  onClose,
}: {
  hanzi: string;
  initial: CardText;
  opener: RefObject<HTMLElement | null>;
  /** Resolves null once saved, or a message saying why it wasn't. */
  onSave(text: CardText): Promise<string | null>;
  onClose(): void;
}) {
  const [english, setEnglish] = useState(initial.english);
  const [contextNote, setContextNote] = useState(initial.contextNote);
  const [errors, setErrors] = useState<CardTextErrors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  // Set while a save is running: a second Save, Cancel or Escape meanwhile does nothing (a cancel
  // couldn't stop the save). Cleared when it fails; on success the form closes.
  const saving = useRef(false);
  const [savingShown, setSavingShown] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const englishRef = useRef<HTMLInputElement>(null);
  const id = useId();

  useEffect(() => englishRef.current?.focus(), []);
  useEffect(() => {
    if (attempt) formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [attempt]);

  const close = () => {
    if (saving.current) return;
    onClose();
    opener.current?.focus();
  };

  async function save() {
    if (saving.current) return;
    const text = { english, contextNote };
    const found = cardTextErrors(hanzi, text);
    setErrors(found);
    if (Object.keys(found).length) {
      setAttempt((n) => n + 1);
      return;
    }
    saving.current = true;
    setSavingShown(true);
    setFailure(null);
    const problem = await onSave(text);
    saving.current = false;
    if (problem === null) {
      close();
      return;
    }
    setSavingShown(false);
    setFailure(problem);
  }

  const field = (key: keyof CardText) => ({
    "aria-invalid": errors[key] ? true : undefined,
    "aria-describedby": errors[key] ? `${id}-${key}` : undefined,
  });

  return (
    <form
      ref={formRef}
      noValidate
      className="card-text-form"
      aria-label={`Edit ${hanzi}`}
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          close();
        }
      }}
    >
      <label className="field">
        English
        <input
          ref={englishRef}
          value={english}
          onChange={(e) => setEnglish(e.target.value)}
          {...field("english")}
        />
      </label>
      {errors.english && (
        <p id={`${id}-english`} className="field-error">
          {errors.english}
        </p>
      )}
      <label className="field">
        Context note
        <input
          value={contextNote}
          onChange={(e) => setContextNote(e.target.value)}
          {...field("contextNote")}
        />
      </label>
      {errors.contextNote && (
        <p id={`${id}-contextNote`} className="field-error">
          {errors.contextNote}
        </p>
      )}
      {failure && (
        <p role="alert" className="notice notice-error">
          {failure}
        </p>
      )}
      <div className="study-row">
        <button type="submit" className="primary" aria-disabled={savingShown}>
          {savingShown ? "Saving…" : "Save"}
        </button>
        <button type="button" onClick={close}>
          Cancel
        </button>
      </div>
    </form>
  );
}
