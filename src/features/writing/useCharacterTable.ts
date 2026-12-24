import { useCallback, useEffect, useState } from "react";
import { loadCharacterTable, type CharacterTable } from "../../data/characters.ts";

export type CharacterTableState =
  { kind: "loading" } | { kind: "ready"; table: CharacterTable } | { kind: "error"; retry(): void };

/**
 * The character table for the result screen's breakdown, loaded once per page. `retry` is offered
 * only once a load has failed, so two loads never run at once.
 */
export function useCharacterTable(): CharacterTableState {
  const [state, setState] = useState<
    { kind: "loading" | "error" } | { kind: "ready"; table: CharacterTable }
  >({
    kind: "loading",
  });
  const load = useCallback(
    () =>
      loadCharacterTable().then(
        (table) => setState({ kind: "ready", table }),
        () => setState({ kind: "error" }),
      ),
    [],
  );
  useEffect(() => {
    void load();
  }, [load]);
  const retry = useCallback(() => {
    setState({ kind: "loading" });
    void load();
  }, [load]);
  if (state.kind === "ready") return state;
  return state.kind === "error" ? { kind: "error", retry } : { kind: "loading" };
}
