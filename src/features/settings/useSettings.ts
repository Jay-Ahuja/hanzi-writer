import { useCallback, useEffect, useState } from "react";
import type { HanziDb, Settings } from "../../db/db.ts";
import { getSettings, updateSettings } from "../../db/settings.ts";

function message(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** The settings screen's data: the saved settings, and saving a change (null on success, or a message). */
export function useSettings(db: HanziDb) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(
    () =>
      getSettings(db).then(
        (s) => {
          setSettings(s);
          setLoadError(null);
        },
        (e: unknown) => setLoadError(message(e)),
      ),
    [db],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const change = useCallback(
    async (c: Partial<Settings>): Promise<string | null> => {
      try {
        setSettings(await updateSettings(db, c));
        return null;
      } catch (e) {
        return message(e);
      }
    },
    [db],
  );

  return { settings, loadError, retry: load, change };
}
