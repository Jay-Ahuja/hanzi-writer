import { useCallback, useEffect, useState } from "react";
import type { HanziDb } from "../../db/db.ts";
import { loadStats, type Stats } from "../../db/stats.ts";

export type StatsState =
  { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; stats: Stats };

/**
 * The stats as of opening the screen. `retry` loads again; it is offered only once a load has
 * failed, so two loads never run at once.
 */
export function useStats(db: HanziDb): { state: StatsState; retry(): void } {
  const [state, setState] = useState<StatsState>({ kind: "loading" });
  const load = useCallback(
    () =>
      loadStats(db, new Date()).then(
        (stats) => setState({ kind: "ready", stats }),
        (e: unknown) => setState({ kind: "error", message: e instanceof Error ? e.message : String(e) }),
      ),
    [db],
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
