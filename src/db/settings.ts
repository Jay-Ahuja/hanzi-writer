import { DEFAULT_SETTINGS, STRICTNESS_LEVELS } from "../domain/settings.ts";
import type { HanziDb, Settings } from "./db.ts";

const ID = "settings";

function withDefaults(row: Partial<Settings> | undefined): Settings {
  return {
    strictness: row?.strictness ?? DEFAULT_SETTINGS.strictness,
    lastExportAt: row?.lastExportAt ?? DEFAULT_SETTINGS.lastExportAt,
  };
}

/** The learner's settings; the defaults for anything never saved. */
export async function getSettings(db: HanziDb): Promise<Settings> {
  return withDefaults(await db.settings.get(ID));
}

/**
 * Change some settings and return all of them. Read and write share one transaction, so two
 * changes at once both land. An unknown strictness is refused and nothing changes.
 */
export async function updateSettings(db: HanziDb, change: Partial<Settings>): Promise<Settings> {
  if (change.strictness !== undefined && !STRICTNESS_LEVELS.includes(change.strictness)) {
    throw new Error(`Unknown strictness: ${String(change.strictness)}`);
  }
  return db.transaction("rw", db.settings, async () => {
    const next = { ...withDefaults(await db.settings.get(ID)), ...change };
    await db.settings.put({ ...next, id: ID });
    return next;
  });
}
