import { useEffect, useState } from "react";
import { loadCharacterTable, type CharacterTable } from "../../data/characters.ts";

export type CharacterTableState =
  { kind: "loading" } | { kind: "ready"; table: CharacterTable } | { kind: "error" };

/** The character table for the result screen's breakdown, loaded once per page. */
export function useCharacterTable(): CharacterTableState {
  const [state, setState] = useState<CharacterTableState>({ kind: "loading" });
  useEffect(() => {
    let cancelled = false;
    loadCharacterTable().then(
      (table) => !cancelled && setState({ kind: "ready", table }),
      () => !cancelled && setState({ kind: "error" }),
    );
    return () => {
      cancelled = true;
    };
  }, []);
  return state;
}
