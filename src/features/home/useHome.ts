import { useCallback, useEffect, useRef, useState } from "react";
import { loadHskWords } from "../../data/hsk.ts";
import type { HanziDb, PromptMode, Script } from "../../db/db.ts";
import { setDeckActive, setPromptMode } from "../../db/decks.ts";
import { activateHskDeck } from "../../db/hsk.ts";
import { homeSummary, type HomeSummary } from "../../db/queue.ts";
import { exportStatus } from "../../db/settings.ts";
import { loadStats, type Stats } from "../../db/stats.ts";
import { exportReminderDue } from "../../domain/settings.ts";
import { hskDeckId, hskLevelName } from "../../domain/hsk.ts";

function message(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/**
 * Home's data: the summary, re-read after every change, and the deck actions.
 *
 * One action at a time: `running` is set when an action starts and cleared when it ends, success
 * or failure; an action asked for meanwhile (a double tap) does nothing. A failed re-read keeps
 * the summary already on screen and sets `loadError`; `retry` reads again.
 */
export function useHome(db: HanziDb) {
  const [summary, setSummary] = useState<HomeSummary | null>(null);
  /** Remind the learner to export (spec: storage eviction): never backed up, or over a week ago. */
  const [exportReminder, setExportReminder] = useState<"never" | "old" | null>(null);
  /** Streak, reviews today and words learned per deck; null if they can't be read (home still works). */
  const [stats, setStats] = useState<Stats | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  /** The id of the HSK deck being added, while it is. */
  const [adding, setAdding] = useState<string | null>(null);
  /** Set by the first action, so the notice the screen opened with stops showing. */
  const [acted, setActed] = useState(false);
  const running = useRef(false);
  const mounted = useRef(true);

  const reload = useCallback(
    () =>
      Promise.all([
        homeSummary(db, new Date()),
        exportStatus(db),
        loadStats(db, new Date()).catch(() => null),
      ]).then(
        ([s, e, st]) => {
          if (!mounted.current) return;
          setSummary(s);
          setStats(st);
          setExportReminder(exportReminderDue(e, new Date()));
          setLoadError(null);
        },
        (e: unknown) => mounted.current && setLoadError(message(e)),
      ),
    [db],
  );

  useEffect(() => {
    mounted.current = true;
    void reload();
    return () => {
      mounted.current = false;
    };
  }, [reload]);

  /** Run one deck action (`addingId`: the deck it adds); resolves true when it succeeded. */
  const run = useCallback(
    async (
      label: string,
      failure: string,
      action: () => Promise<unknown>,
      addingId: string | null = null,
    ): Promise<boolean> => {
      if (running.current) return false;
      running.current = true;
      setActed(true);
      setBusy(label);
      setAdding(addingId);
      setActionError(null);
      let ok = true;
      try {
        await action();
      } catch (e) {
        ok = false;
        if (mounted.current) setActionError(`${failure} (${message(e)})`);
      } finally {
        running.current = false;
        if (mounted.current) {
          setBusy(null);
          setAdding(null);
        }
      }
      await reload();
      return ok;
    },
    [reload],
  );

  const addHskDeck = useCallback(
    (level: number, script: Script) =>
      run(
        `Adding ${hskLevelName(level)}…`,
        `Couldn't add ${hskLevelName(level)}. Try again.`,
        async () => activateHskDeck(db, level, script, await loadHskWords(level)),
        hskDeckId(level, script),
      ),
    [db, run],
  );

  const setActive = useCallback(
    (deckId: string, active: boolean) =>
      run("Saving…", "Couldn't change the deck.", () => setDeckActive(db, deckId, active)),
    [db, run],
  );

  const changePromptMode = useCallback(
    (deckId: string, mode: PromptMode) =>
      run("Saving…", "Couldn't change the prompt.", () => setPromptMode(db, deckId, mode)),
    [db, run],
  );

  return {
    summary,
    stats,
    exportReminder,
    loadError,
    actionError,
    busy,
    adding,
    acted,
    retry: reload,
    addHskDeck,
    setActive,
    changePromptMode,
  };
}
