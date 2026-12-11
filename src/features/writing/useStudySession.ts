import { useCallback, useEffect, useRef, useState } from "react";
import type { HanziDb } from "../../db/db.ts";
import { countDue, nextDueCard, saveReview, type DueCard } from "../../db/reviews.ts";
import type { CharacterResult, Grade } from "../../domain/grade.ts";

export type SessionState =
  | { kind: "loading" }
  | { kind: "writing"; current: DueCard; position: number; total: number; saving: SaveState }
  | { kind: "done"; reviewed: number }
  | { kind: "error"; message: string };

/** Saving the written word: idle while writing, then saving, or failed (learner can try again). */
export type SaveState = "idle" | "saving" | "failed";

export interface Notice {
  kind: "saved" | "error";
  text: string;
}

const GRADE_LABEL: Record<Grade, string> = { again: "Again", hard: "Hard", good: "Good", easy: "Easy" };

function message(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** One study session: due cards one at a time, each graded and saved as soon as it is written. */
export function useStudySession(db: HanziDb) {
  const [state, setState] = useState<SessionState>({ kind: "loading" });
  const [notice, setNotice] = useState<Notice | null>(null);
  // Reviews saved and words skipped so far. A word that comes due again (FSRS learning step)
  // gets a new position, so the total is recounted on every load: done so far + still due.
  const progress = useRef({ reviewed: 0, skip: new Set<string>() });

  const loadNext = useCallback(async () => {
    const p = progress.current;
    const now = new Date();
    const next = await nextDueCard(db, now, p.skip);
    if (!next) {
      setState({ kind: "done", reviewed: p.reviewed });
      return;
    }
    const seen = p.reviewed + p.skip.size;
    const remaining = await countDue(db, now, p.skip);
    setState({ kind: "writing", current: next, position: seen + 1, total: seen + remaining, saving: "idle" });
  }, [db]);

  const setSaving = (saving: SaveState) => setState((s) => (s.kind === "writing" ? { ...s, saving } : s));

  useEffect(() => {
    let cancelled = false;
    (async () => {
      progress.current = { reviewed: 0, skip: new Set() };
      if (!cancelled) await loadNext();
    })().catch((e: unknown) => {
      if (!cancelled) setState({ kind: "error", message: message(e) });
    });
    return () => {
      cancelled = true;
    };
  }, [db, loadNext]);

  /** The learner finished every character of the current word (or retries a failed save). */
  const finishWord = useCallback(
    async (current: DueCard, characters: CharacterResult[]) => {
      setSaving("saving");
      try {
        const log = await saveReview(db, current.card.id, characters);
        progress.current.reviewed++;
        setNotice({ kind: "saved", text: `${current.card.hanzi}: ${GRADE_LABEL[log.finalGrade]}` });
      } catch (e) {
        setNotice({
          kind: "error",
          text: `Couldn't save your review of ${current.card.hanzi}. Nothing was graded. (${message(e)})`,
        });
        setSaving("failed");
        return;
      }
      await loadNext().catch((e: unknown) => setState({ kind: "error", message: message(e) }));
    },
    [db, loadNext],
  );

  /** A character's stroke data didn't load: skip the word without grading it. */
  const skipWord = useCallback(
    async (current: DueCard, char: string) => {
      progress.current.skip.add(current.card.id);
      setNotice({
        kind: "error",
        text: `Couldn't load the strokes for ${char}. Skipped ${current.card.hanzi}, not graded.`,
      });
      await loadNext().catch((e: unknown) => setState({ kind: "error", message: message(e) }));
    },
    [loadNext],
  );

  return { state, notice, finishWord, skipWord };
}
