import { useCallback, useEffect, useRef, useState } from "react";
import type { HanziDb, ReviewLog } from "../../db/db.ts";
import { loadDueQueue } from "../../db/queue.ts";
import { saveReview, undoReview } from "../../db/reviews.ts";
import { LEARN_AHEAD_MS, type DueCard } from "../../domain/queue.ts";
import { proposeGrade, type CharacterResult, type Grade } from "../../domain/grade.ts";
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

export interface Summary {
  /** Different words reviewed. */
  words: number;
  /** Reviews saved, counting a word once per time it came up. */
  reviews: number;
  /** Reviews graded Again. */
  again: number;
}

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
 * One study session: due cards one at a time (learning cards due soon come back in it). Each
 * written word goes to its result screen and is saved with the grade the learner confirms.
 */
export function useStudySession(db: HanziDb) {
  const [state, setState] = useState<SessionState>({ kind: "loading" });
  const [notice, setNotice] = useState<Notice | null>(null);
  const [lastReview, setLastReview] = useState<LastReview | null>(null);
  // Reviews saved (card and grade, in order) and words skipped so far. A word that comes back
  // (learning step) gets a new position, so the total is recounted on every load.
  const progress = useRef({ saved: [] as { cardId: string; grade: Grade }[], skip: new Set<string>() });
  // Set while a grade is being saved or a review undone; a second tap meanwhile does nothing.
  // Cleared when that one call finishes, success or failure.
  const busy = useRef(false);

  const loadNext = useCallback(async () => {
    const p = progress.current;
    const queue = await loadDueQueue(db, new Date(), { skip: p.skip, learnAheadMs: LEARN_AHEAD_MS });
    const next = queue.at(0);
    if (!next) {
      const words = new Set(p.saved.map((s) => s.cardId)).size;
      const again = p.saved.filter((s) => s.grade === "again").length;
      setState({ kind: "done", summary: { words, reviews: p.saved.length, again } });
      return;
    }
    const seen = p.saved.length + p.skip.size;
    setState({ kind: "writing", current: next, position: seen + 1, total: seen + queue.length });
  }, [db]);

  const loadNextOrFail = useCallback(
    () => loadNext().catch((e: unknown) => setState({ kind: "error", message: message(e) })),
    [loadNext],
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      progress.current = { saved: [], skip: new Set() };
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
        progress.current.saved.push({ cardId: card.id, grade });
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
    const saved = progress.current.saved;
    const i = saved.findLastIndex((s) => s.cardId === log.cardId);
    if (i >= 0) saved.splice(i, 1);
    setLastReview(null);
    setNotice({ kind: "saved", text: `Undone: ${result.current.card.hanzi}` });
    setState(result);
  }, [db, lastReview]);

  /** A character's stroke data didn't load: skip the word without grading it. */
  const skipWord = useCallback(
    async (current: DueCard, char: string) => {
      progress.current.skip.add(current.card.id);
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

  return { state, notice, canUndo, finishWord, confirmGrade, undo, skipWord };
}
