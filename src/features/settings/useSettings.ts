import { useCallback, useEffect, useState } from "react";
import type { HanziDb, Settings } from "../../db/db.ts";
import { readBackup, replaceAll } from "../../db/backup.ts";
import { getSettings, updateSettings } from "../../db/settings.ts";
import {
  backupFileName,
  backupToJson,
  parseBackup,
  type Backup,
  type ParsedBackup,
} from "../../domain/backup.ts";
import { downloadText } from "./download.ts";

function message(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/**
 * The settings screen's data and actions: the saved settings, saving a change (resolves null, or
 * a message), exporting and importing a backup (these throw when they fail).
 */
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

  /**
   * Download a backup of everything and record when. Throws if the backup can't be read (nothing
   * downloaded); `recorded` is false when the file was saved but the time couldn't be.
   */
  const exportBackup = useCallback(async (): Promise<{ fileName: string; recorded: boolean }> => {
    const now = new Date();
    const backup = await readBackup(db, now);
    const fileName = backupFileName(now);
    downloadText(backupToJson(backup), fileName);
    try {
      setSettings(await updateSettings(db, { lastExportAt: now }));
      return { fileName, recorded: true };
    } catch {
      return { fileName, recorded: false };
    }
  }, [db]);

  /** Read a chosen file as a backup: what it holds, or why it can't be imported. */
  const readFile = useCallback(
    async (file: File): Promise<ParsedBackup> => parseBackup(await file.text()),
    [],
  );

  /** Replace all data with a checked backup; throws, changing nothing, if it can't be saved. */
  const importBackup = useCallback((backup: Backup) => replaceAll(db, backup), [db]);

  return { settings, loadError, retry: load, change, exportBackup, readFile, importBackup };
}
