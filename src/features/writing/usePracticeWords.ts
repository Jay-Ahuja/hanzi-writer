import { useCallback, useEffect, useState } from "react";
import type { HanziDb, Settings } from "../../db/db.ts";
import { loadPracticeWords } from "../../db/practice.ts";
import { getSettings } from "../../db/settings.ts";
import type { DueCard } from "../../domain/queue.ts";

export type PracticeState =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; words: DueCard[]; settings: Settings };

/**
 * The words to practise, read once, with the settings they are written with (AC56). `retry` reads
 * again; it is offered only once a load has failed, so two loads never run at once. `cardIds` must
 * keep its identity: a new array reads again.
 */
export function usePracticeWords(
  db: HanziDb,
  deckId: string | undefined,
  cardIds: readonly string[] | undefined,
): { state: PracticeState; retry(): void } {
  const [state, setState] = useState<PracticeState>({ kind: "loading" });

  const load = useCallback(
    () =>
      Promise.all([loadPracticeWords(db, { deckId, cardIds }), getSettings(db)]).then(
        ([words, settings]) => setState({ kind: "ready", words, settings }),
        (e: unknown) => setState({ kind: "error", message: e instanceof Error ? e.message : String(e) }),
      ),
    [db, deckId, cardIds],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const retry = useCallback(() => {
    setState({ kind: "loading" });
    void load();
  }, [load]);

  return { state, retry };
}
