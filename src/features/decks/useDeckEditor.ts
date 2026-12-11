import { useCallback, useEffect, useRef, useState } from "react";
import type { Deck, HanziDb } from "../../db/db.ts";
import {
  addWords,
  deckWords,
  deleteDeck,
  removeWords,
  updateDeck,
  type AddResult,
  type DeckChange,
  type DeckWord,
} from "../../db/decks.ts";
import { updateCardText } from "../../db/cards.ts";
import type { CardFields, CardText } from "../../domain/card.ts";

function message(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/**
 * One custom deck's data (the deck and its words, re-read after every change) and its actions.
 *
 * One action at a time: `running` is set when an action starts and cleared when it ends, success
 * or failure; an action asked for meanwhile (a double tap) resolves null and does nothing. A
 * failed action sets `actionError` and keeps what is on screen.
 */
export function useDeckEditor(db: HanziDb, deckId: string) {
  const [deck, setDeck] = useState<Deck | null>(null);
  const [words, setWords] = useState<DeckWord[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const mounted = useRef(true);

  const reload = useCallback(
    () =>
      Promise.all([db.decks.get(deckId), deckWords(db, deckId)]).then(
        ([d, w]) => {
          if (!mounted.current) return;
          setDeck(d ?? null);
          setWords(w);
          setLoadError(null);
        },
        (e: unknown) => mounted.current && setLoadError(message(e)),
      ),
    [db, deckId],
  );

  useEffect(() => {
    mounted.current = true;
    void reload();
    return () => {
      mounted.current = false;
    };
  }, [reload]);

  /** Run one action; resolves its result, or null when it failed or another was running. */
  const run = useCallback(
    async <T>(failure: string, action: () => Promise<T>, then = true): Promise<T | null> => {
      if (running.current) return null;
      running.current = true;
      setBusy(true);
      setActionError(null);
      let result: T | null = null;
      try {
        result = await action();
      } catch (e) {
        if (mounted.current) setActionError(`${failure} (${message(e)})`);
      }
      try {
        if (then) await reload(); // reload never rejects: it sets loadError
      } finally {
        // Released only after the re-read, so the next tap sees this action's result on screen.
        running.current = false;
        if (mounted.current) setBusy(false);
      }
      return result;
    },
    [reload],
  );

  const saveSettings = useCallback(
    (change: DeckChange) =>
      run("Couldn't save the settings.", async () => {
        await updateDeck(db, deckId, change);
        return true;
      }),
    [db, deckId, run],
  );

  const add = useCallback(
    (fields: readonly CardFields[]): Promise<AddResult | null> =>
      run("Couldn't add the words. Try again.", () => addWords(db, deckId, fields)),
    [db, deckId, run],
  );

  const remove = useCallback(
    (cardId: string) =>
      run("Couldn't remove the word. Try again.", async () => {
        await removeWords(db, deckId, [cardId]);
        return true;
      }),
    [db, deckId, run],
  );

  /**
   * Save a word's English and note (AC25). Resolves null once saved and re-read, or a message for
   * the edit form (which shows it in place of the page's error line). One action at a time, as above.
   */
  const editText = useCallback(
    async (cardId: string, text: CardText): Promise<string | null> => {
      if (running.current) return "Another change is still saving. Try again.";
      running.current = true;
      setBusy(true);
      try {
        try {
          await updateCardText(db, cardId, text);
        } catch (e) {
          return `Couldn't save the English and note. Try again. (${message(e)})`;
        }
        await reload();
        return null;
      } finally {
        running.current = false;
        if (mounted.current) setBusy(false);
      }
    },
    [db, reload],
  );

  const destroy = useCallback(
    () =>
      run(
        "Couldn't delete the deck. Try again.",
        async () => {
          await deleteDeck(db, deckId);
          return true;
        },
        false,
      ),
    [db, deckId, run],
  );

  return {
    deck,
    words,
    loadError,
    actionError,
    busy,
    retry: reload,
    saveSettings,
    add,
    remove,
    editText,
    destroy,
  };
}
