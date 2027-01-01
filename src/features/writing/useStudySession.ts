import { useCallback, useEffect, useRef, useState } from "react";
import type { HanziDb, ReviewLog, Settings } from "../../db/db.ts";
import { loadDueQueue, nextNewWords } from "../../db/queue.ts";
import { updateCardText } from "../../db/cards.ts";
import { getSettings } from "../../db/settings.ts";
import { DEFAULT_SETTINGS } from "../../domain/settings.ts";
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
  /** `more`: the ids of the next set of new words, to learn on asking (AC55); none when no new word is left. */
  | { kind: "done"; summary: Summary; more: string[] }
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
 * the grade the learner confirms. `startWithMore`: begin with the next set of new words, though the
 * day's are done (AC55).
 */
export function useStudySession(db: HanziDb, deckId: string | undefined, startWithMore: boolean) {
  const [state, setState] = useState<SessionState>({ kind: "loading" });
  const [notice, setNotice] = useState<Notice | null>(null);
  const [lastReview, setLastReview] = useState<LastReview | null>(null);
  // The writing mode and strictness (AC20, AC32) and whether words are said by themselves (AC42); read
  // once per session, before its first word.
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  // Reviews saved and words skipped so far (src/domain/session.ts). A ref, not state: it is read
  // by loadNext right after it changes, and nothing renders it directly.
  const progress = useRef(emptyProgress());
  // New words asked for beyond the day's (AC55). Set by learnMore and at the start, never cleared: a
  // learned one is no longer new, so the queue drops it. Set twice (a double tap), it is the same set.
  const extra = useRef<ReadonlySet<string>>(new Set());
  // Set while a grade is being saved or a review undone; a second tap meanwhile does nothing.
  // Cleared when that one call finishes, success or failure.
  const busy = useRef(false);
  // Counts screen changes. Bumped by show() and by each load as it starts; never reset. A load
  // shows its word only if the count is still the one it started with, so a load that finishes
  // after an Undo, a grade or a later load is dropped (the Undo race, architecture review
  // 2026-12-13 #4). Two loads at once: only the later one shows. After unmount React ignores it.
  const generation = useRef(0);

  /** Change the screen now; any load still running is dropped. */
  const show = useCallback((next: SessionState) => {
    generation.current++;
    setState(next);
  }, []);

  /** Load the next word (or the session's end, or the error) and show it, unless the screen moved on. */
  const loadNext = useCallback(async () => {
    const mine = ++generation.current;
    let next: SessionState;
    try {
      const p = progress.current;
      const now = new Date();
      const queue = await loadDueQueue(db, now, {
        skip: p.skipped,
        learnAheadMs: LEARN_AHEAD_MS,
        deckId,
        extra: extra.current,
      });
      const first = queue.at(0);
      next = first
        ? { kind: "writing", current: first, ...place(p, queue.length) }
        : {
            kind: "done",
            summary: summary(p),
            more: await nextNewWords(db, now, { deckId, skip: p.skipped }),
          };
    } catch (e) {
      next = { kind: "error", message: message(e) };
    }
    if (generation.current === mine) setState(next);
  }, [db, deckId]);

  useEffect(() => {
    progress.current = emptyProgress();
    // Settings first, so the first word is written with them. If they can't be read, the load
    // after them fails on the same database and shows the error.
    void getSettings(db)
      .then(setSettings)
      .then(async () => {
        if (startWithMore) extra.current = new Set(await nextNewWords(db, new Date(), { deckId }));
      })
      .catch(() => {})
      .then(loadNext);
  }, [db, deckId, startWithMore, loadNext]);

  /** Go on with these new words, though the day's are done: the `more` of the session's end (AC55). */
  const learnMore = useCallback(
    async (ids: readonly string[]) => {
      extra.current = new Set(ids);
      await loadNext();
    },
    [loadNext],
  );

  /** The learner finished every character of the word: show its result screen. */
  const finishWord = useCallback(
    (word: OnScreen, characters: CharacterResult[]) => {
      show({ ...word, kind: "result", characters, proposed: proposeGrade(characters), saving: false });
    },
    [show],
  );

  /** Save the word on the result screen with the grade the learner chose, then load the next. */
  const confirmGrade = useCallback(
    async (result: ResultState, grade: Grade) => {
      if (busy.current) return;
      busy.current = true;
      const { card } = result.current;
      show({ ...result, saving: true });
      try {
        const log = await saveReview(db, card.id, result.characters, new Date(), grade);
        progress.current = recordSaved(progress.current, card, grade);
        setLastReview({ log, result: { ...result, saving: false } });
        setNotice({ kind: "saved", text: `${card.hanzi}: ${GRADE_LABEL[grade]}` });
      } catch (e) {
        setNotice({
          kind: "error",
          text: `Couldn't save your review of ${card.hanzi}. Nothing was graded; choose a grade to try again. (${message(e)})`,
        });
        show({ ...result, saving: false });
        return;
      } finally {
        busy.current = false;
      }
      await loadNext();
    },
    [db, loadNext, show],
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
    show(result);
  }, [db, lastReview, show]);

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
      // A patch of the result screen, not a screen change: no show(). Bumping the count here would
      // drop the load a grade started meanwhile and leave the session stuck on that result screen.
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
      await loadNext();
    },
    [loadNext],
  );

  // Undo is offered on the next word and at session end, not on a result screen.
  const canUndo = lastReview !== null && (state.kind === "writing" || state.kind === "done");

  return {
    state,
    notice,
    canUndo,
    writing: settings,
    autoplay: settings.autoplay,
    finishWord,
    confirmGrade,
    undo,
    skipWord,
    editCardText,
    learnMore,
  };
}
