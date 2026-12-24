import { SCHEMA_VERSION, type HanziDb } from "./db.ts";

/**
 * Whether a native database version belongs to a newer build. Native versions are Dexie's times
 * ten; Dexie adds one when it patches a schema, which is not a new build.
 */
const isNewer = (nativeVersion: number) => Math.floor(nativeVersion / 10) > SCHEMA_VERSION;

/** Whether another tab has moved the database on to a newer version of the app. */
export interface UpgradeWatch {
  outdated(): boolean;
  /** Called when this tab becomes outdated; returns how to stop listening. */
  subscribe(listener: () => void): () => void;
}

/**
 * Stop a tab running an older version from saving once a newer one has upgraded the database
 * (AC26, spec decision #71). Left alone, Dexie reopens its connection and saves in the old shape
 * without an error. Two ways to find out: another connection asks to upgrade (`versionchange`),
 * or this tab opens the database and finds it newer (it had no connection when that happened).
 *
 * `outdated` is set by whichever comes first and never cleared: only a reload brings the new
 * version. A second signal changes nothing. From then on every read and write is refused.
 *
 * Call it once, before the database is first used.
 */
export function watchForUpgrade(db: HanziDb): UpgradeWatch {
  let outdated = false;
  const listeners = new Set<() => void>();
  const markOutdated = () => {
    outdated = true;
    for (const listener of listeners) listener();
  };

  db.on("versionchange", (e) => {
    // Deleted (null), or patched within this version: Dexie's own handler closes, then reopens.
    if (!e.newVersion || !isNewer(e.newVersion)) return;
    db.close({ disableAutoOpen: true });
    markOutdated();
    // Skips Dexie's own handler, which would close the database but let it reopen.
    return false;
  });

  // Sticky: runs each time the database opens, before any waiting read or write.
  db.on(
    "ready",
    () => {
      if (!isNewer(db.backendDB().version)) return;
      markOutdated();
      throw new Error("this tab runs an older version of Hanzi Writer");
    },
    true,
  );

  return {
    outdated: () => outdated,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
