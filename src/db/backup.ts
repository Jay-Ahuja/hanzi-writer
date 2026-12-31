import { BACKUP_FORMAT, type Backup } from "../domain/backup.ts";
import { updateHskDecks } from "./hskUpdates.ts";
import type { HanziDb } from "./db.ts";
import { getSettings } from "./settings.ts";

/**
 * Everything in the database as one backup, read in one transaction. The settings carry
 * `lastExportAt: now`, since this is the export: a device that imports the file was backed up then.
 */
export async function readBackup(db: HanziDb, now: Date): Promise<Backup> {
  return db.transaction("r", db.tables, async () => ({
    app: "hanzi-writer" as const,
    format: BACKUP_FORMAT,
    exportedAt: now,
    decks: await db.decks.toArray(),
    cards: await db.cards.toArray(),
    deckCards: await db.deckCards.toArray(),
    reviewLogs: await db.reviewLogs.toArray(),
    charStats: await db.charStats.toArray(),
    settings: { ...(await getSettings(db)), lastExportAt: now },
  }));
}

/**
 * Replace all data with a backup (from `parseBackup`), in one transaction over every table:
 * either everything is replaced or, if any write fails, nothing changes (spec Flow 5). Cards from an
 * older backup get the corrected readings and missing words (`updateHskDecks`).
 */
export async function replaceAll(db: HanziDb, backup: Backup): Promise<void> {
  await db.transaction("rw", db.tables, async () => {
    await Promise.all(db.tables.map((t) => t.clear()));
    await db.decks.bulkAdd(backup.decks);
    await db.cards.bulkAdd(backup.cards);
    await db.deckCards.bulkAdd(backup.deckCards);
    await db.reviewLogs.bulkAdd(backup.reviewLogs);
    await db.charStats.bulkAdd(backup.charStats);
    await db.settings.put({ ...backup.settings, id: "settings" });
    await updateHskDecks(db);
  });
}
