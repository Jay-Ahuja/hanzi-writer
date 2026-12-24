import { useCallback, useEffect, useState } from "react";
import { characterInfo, loadCharacterTable, type CharacterInfo } from "../../data/characters.ts";
import { loadWeakCharacters } from "../../db/charStats.ts";
import type { HanziDb } from "../../db/db.ts";
import { getSettings } from "../../db/settings.ts";
import type { WeakCharacter } from "../../domain/charStats.ts";
import { leniencyFor } from "../../domain/settings.ts";

/** A weak character with its own meaning and pinyin, which practice prompts with. */
export type WeakRow = WeakCharacter & Pick<CharacterInfo, "pinyin" | "meaning">;

export type WeakState =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | {
      kind: "ready";
      rows: WeakRow[];
      /** Hanzi Writer's stroke tolerance, for practice. */ leniency: number;
    };

/**
 * The weak characters, weakest first, with what practice needs. `retry` loads
 * again; it is offered only once a load has failed, so two loads never run at once.
 */
export function useWeakCharacters(db: HanziDb): { state: WeakState; retry(): void } {
  const [state, setState] = useState<WeakState>({ kind: "loading" });

  const load = useCallback(
    () =>
      Promise.all([loadWeakCharacters(db, new Date()), loadCharacterTable(), getSettings(db)]).then(
        ([weak, table, settings]) => {
          const rows = weak.map((w) => {
            const info = characterInfo(table, w.char);
            return { ...w, pinyin: info?.pinyin ?? "", meaning: info?.meaning ?? "" };
          });
          setState({ kind: "ready", rows, leniency: leniencyFor(settings.strictness) });
        },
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
