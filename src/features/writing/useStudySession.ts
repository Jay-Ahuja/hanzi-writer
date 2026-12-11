import { useCallback, useEffect, useRef, useState } from "react";
import type { HanziDb, ReviewLog } from "../../db/db.ts";
import { loadDueQueue } from "../../db/queue.ts";
import { updateCardText } from "../../db/cards.ts";
import { saveReview, undoReview } from "../../db/reviews.ts";
import type { CardText } from "../../domain/card.ts";
import { LEARN_AHEAD_MS, type DueCard } from "../../domain/queue.ts";
import { proposeGrade, type CharacterResult, type Grade } from "../../domain/grade.ts";
import {
  emptyProgress,
  place,
  recordSaved,
  recordSkipped,
  recordUndo,
  summary,
  type Summary,
} from "../../domain/session.ts";
import { GRADE_LABEL } from "./grades.ts";

/** A word on screen: being written, or written and waiting for its grade. */
interface OnScreen {
  current: DueCard;
  position: number;
  total: number;
}

export type ResultState = OnScreen & {
  kind: "result";
  characters: CharacterResult[];
  proposed: Grade;
  /** True while the chosen grade is being saved. */
  saving: boolean;
};

export type SessionState =
  | { kind: "loading" }
  | (OnScreen & { kind: "writing" })
  | ResultState
  | { kind: "done"; summary: Summary }
  | { kind: "error"; message: string };

export interface Notice {
  kind: "saved" | "error";
  text: string;
}

/** The last saved review, which Undo takes back to its result screen. One level only. */
interface LastReview {
  log: ReviewLog;
  result: ResultState;
}

function message(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/**
 * One study session, of every active deck or only `deckId`: due cards one at a time (learning
 * cards due soon come back in it). Each written word goes to its result screen and is saved with
 * the grade the learner confirms.
 */
export function useStudySession(db: HanziDb, deckId?: string) {
  const [state, setState] = useState<SessionState>({ kind: "loading" });
  const [notice, setNotice] = useState<Notice | null>(null);
  const [lastReview, setLastReview] = useState<LastReview | null>(null);
  // Reviews saved and words skipped so far (src/domain/session.ts). A ref, not state: it is read
  // by loadNext right after it changes, and nothing renders it directly.
  const progress = useRef(emptyProgress());
  // Set while a grade is being saved or a review undone; a second tap meanwhile does nothing.
  // Cleared when that one call finishes, success or failure.
  const busy = useRef(false);

  const loadNext = useCallback(async () => {
    const p = progress.current;
    const queue = await loadDueQueue(db, new Date(), {
      skip: p.skipped,
      learnAheadMs: LEARN_AHEAD_MS,
      deckId,
    });
    const next = queue.at(0);
    if (!next) {
      setState({ kind: "done", summary: summary(p) });
      return;
    }
    setState({ kind: "writing", current: next, ...place(p, queue.length) });
  }, [db, deckId]);

  const loadNextOrFail = useCallback(
    () => loadNext().catch((e: unknown) => setState({ kind: "error", message: message(e) })),
    [loadNext],
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      progress.current = emptyProgress();
      if (!cancelled) await loadNext();
    })().catch((e: unknown) => {
      if (!cancelled) setState({ kind: "error", message: message(e) });
    });
    return () => {
      cancelled = true;
    };
  }, [db, loadNext]);

  /** The learner finished every character of the word: show its result screen. */
  const finishWord = useCallback((word: OnScreen, characters: CharacterResult[]) => {
    setState({ ...word, kind: "result", characters, proposed: proposeGrade(characters), saving: false });
  }, []);

  /** Save the word on the result screen with the grade the learner chose, then load the next. */
  const confirmGrade = useCallback(
    async (result: ResultState, grade: Grade) => {
      if (busy.current) return;
      busy.current = true;
      const { card } = result.current;
      setState({ ...result, saving: true });
      try {
        const log = await saveReview(db, card.id, result.characters, new Date(), grade);
        progress.current = recordSaved(progress.current, card.id, grade);
        setLastReview({ log, result: { ...result, saving: false } });
        setNotice({ kind: "saved", text: `${card.hanzi}: ${GRADE_LABEL[grade]}` });
      } catch (e) {
        setNotice({
          kind: "error",
          text: `Couldn't save your review of ${card.hanzi}. Nothing was graded; choose a grade to try again. (${message(e)})`,
        });
        setState({ ...result, saving: false });
        return;
      } finally {
        busy.current = false;
      }
      await loadNextOrFail();
    },
    [db, loadNextOrFail],
  );

  /** Undo the last saved review and go back to its result screen. */
  const undo = useCallback(async () => {
    if (!lastReview || busy.current) return;
    busy.current = true;
    const { log, result } = lastReview;
    try {
      await undoReview(db, log.id);
    } catch (e) {
      setNotice({
        kind: "error",
        text: `Couldn't undo the review of ${result.current.card.hanzi}. (${message(e)})`,
      });
      return;
    } finally {
      busy.current = false;
    }
    progress.current = recordUndo(progress.current, log.cardId);
    setLastReview(null);
    setNotice({ kind: "saved", text: `Undone: ${result.current.card.hanzi}` });
    setState(result);
  }, [db, lastReview]);

  /**
   * Save new English and note for the word on the result screen (AC25), and show them there.
   * Resolves null once saved, or a message for the edit form; nothing changes then.
   */
  const editCardText = useCallback(
    async (result: ResultState, text: CardText): Promise<string | null> => {
      const { card } = result.current;
      try {
        await updateCardText(db, card.id, text);
      } catch (e) {
        return `Couldn't save the English and note. Try again. (${message(e)})`;
      }
      const edited = { ...card, english: text.english.trim(), contextNote: text.contextNote.trim() };
      setState((s) =>
        s.kind === "result" && s.current.card.id === card.id
          ? { ...s, current: { ...s.current, card: edited } }
          : s,
      );
      setNotice({ kind: "saved", text: `Saved the English and note of ${card.hanzi}` });
      return null;
    },
    [db],
  );

  /** A character's stroke data didn't load: skip the word without grading it. */
  const skipWord = useCallback(
    async (current: DueCard, char: string) => {
      progress.current = recordSkipped(progress.current, current.card.id);
      setNotice({
        kind: "error",
        text: `Couldn't load the strokes for ${char}. Skipped ${current.card.hanzi}, not graded.`,
      });
      await loadNextOrFail();
    },
    [loadNextOrFail],
  );

  // Undo is offered on the next word and at session end, not on a result screen.
  const canUndo = lastReview !== null && (state.kind === "writing" || state.kind === "done");

  return { state, notice, canUndo, finishWord, confirmGrade, undo, skipWord, editCardText };
}
