import { DEFAULT_SETTINGS, STRICTNESS_LEVELS, WRITING_MODES, type ExportStatus } from "../domain/settings.ts";
import type { HanziDb, Settings } from "./db.ts";

const ID = "settings";

function withDefaults(row: Partial<Settings> | undefined): Settings {
  return {
    strictness: row?.strictness ?? DEFAULT_SETTINGS.strictness,
    writingMode: row?.writingMode ?? DEFAULT_SETTINGS.writingMode,
    lastExportAt: row?.lastExportAt ?? DEFAULT_SETTINGS.lastExportAt,
  };
}

/** The learner's settings; the defaults for anything never saved. */
export async function getSettings(db: HanziDb): Promise<Settings> {
  return withDefaults(await db.settings.get(ID));
}

/**
 * Change some settings and return all of them. Read and write share one transaction, so two
 * changes at once both land. An unknown strictness or writing mode is refused and nothing changes.
 */
export async function updateSettings(db: HanziDb, change: Partial<Settings>): Promise<Settings> {
  if (change.strictness !== undefined && !STRICTNESS_LEVELS.includes(change.strictness)) {
    throw new Error(`Unknown strictness: ${String(change.strictness)}`);
  }
  if (change.writingMode !== undefined && !WRITING_MODES.includes(change.writingMode)) {
    throw new Error(`Unknown writing mode: ${String(change.writingMode)}`);
  }
  return db.transaction("rw", db.settings, async () => {
    const next = { ...withDefaults(await db.settings.get(ID)), ...change };
    await db.settings.put({ ...next, id: ID });
    return next;
  });
}

/** When the last export was, and whether any review is saved (for home's export reminder). */
export async function exportStatus(db: HanziDb): Promise<ExportStatus> {
  return db.transaction("r", db.settings, db.reviewLogs, async () => ({
    lastExportAt: (await getSettings(db)).lastExportAt,
    hasReviews: (await db.reviewLogs.count()) > 0,
  }));
}
