import { useCallback, useRef, useState } from "react";
import { lookUpWords } from "../../data/dictionary.ts";
import type { Script } from "../../db/db.ts";
import type { CardFields } from "../../domain/card.ts";
import {
  parsePaste,
  toWords,
  type DraftError,
  type ReadingDraft,
  type Rejection,
  type WordDraft,
} from "../../domain/paste.ts";

function message(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/**
 * Pasted words for a deck in `script`: the text, its drafts after Look up, rejected lines, and
 * the errors that stop saving.
 *
 * Saving is refused while the text differs from the text last looked up (`lookedUp`), so the
 * words saved are always the words on screen. Only the latest lookup counts: `generation` is bumped by every Look up, `resetDrafts` (the
 * script changed) and `clear`, and a lookup that finishes after a later bump is dropped, so a
 * slow answer for the old script or the old text never lands. Looking up again keeps the drafts
 * (and edits) of words still pasted. A failed lookup keeps the text and the drafts already shown.
 */
export function usePasteDrafts(script: Script) {
  const [text, setText] = useState("");
  const [drafts, setDrafts] = useState<WordDraft[]>([]);
  const [rejected, setRejected] = useState<Rejection[]>([]);
  const [errors, setErrors] = useState<DraftError[]>([]);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [looking, setLooking] = useState(false);
  /** The text the drafts came from: saving needs the text on screen to be what was looked up. */
  const [lookedUp, setLookedUp] = useState("");
  const generation = useRef(0);

  const lookUp = useCallback(async () => {
    const mine = ++generation.current;
    setLooking(true);
    setLookupError(null);
    const parsed = parsePaste(text);
    try {
      const found = await lookUpWords(parsed.words, script);
      if (generation.current !== mine) return;
      setLookedUp(text);
      setDrafts((old) => found.drafts.map((d) => old.find((o) => o.hanzi === d.hanzi) ?? d));
      setRejected([...parsed.rejected, ...found.rejected]);
      setErrors([]);
    } catch (e) {
      if (generation.current !== mine) return;
      setLookupError(`Couldn't look the words up (${message(e)}). Check your connection and try again.`);
    } finally {
      if (generation.current === mine) setLooking(false);
    }
  }, [text, script]);

  const editReading = useCallback((word: number, reading: number, change: Partial<ReadingDraft>) => {
    setDrafts((ds) =>
      ds.map((d, w) =>
        w !== word
          ? d
          : { ...d, readings: d.readings.map((r, i) => (i === reading ? { ...r, ...change } : r)) },
      ),
    );
  }, []);

  /** The words to save, or null after showing what stops saving. */
  const validate = useCallback((): CardFields[] | null => {
    if (text.trim() !== lookedUp.trim()) {
      setErrors([{ field: "words", message: "Press Look up to check these words before saving" }]);
      return null;
    }
    const result = toWords(drafts, script);
    setErrors(result.errors);
    return result.errors.length ? null : result.words;
  }, [drafts, script, text, lookedUp]);

  /** Forget looked-up words (the script changed), keeping the text to look up again. */
  const resetDrafts = useCallback(() => {
    generation.current++;
    setLooking(false);
    setLookupError(null);
    setLookedUp("");
    setDrafts([]);
    setRejected([]);
    setErrors([]);
  }, []);

  const clear = useCallback(() => {
    generation.current++;
    setLooking(false);
    setLookupError(null);
    setLookedUp("");
    setText("");
    setDrafts([]);
    setRejected([]);
    setErrors([]);
  }, []);

  return {
    script,
    text,
    setText,
    drafts,
    rejected,
    errors,
    lookupError,
    looking,
    lookUp,
    editReading,
    validate,
    resetDrafts,
    clear,
  };
}

export type PasteDrafts = ReturnType<typeof usePasteDrafts>;
