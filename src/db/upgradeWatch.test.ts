import "fake-indexeddb/auto";
import { Dexie } from "dexie";
import { afterEach, describe, expect, it } from "vitest";
import { createDb, SCHEMA_VERSION, type HanziDb } from "./db.ts";
import { updateSettings } from "./settings.ts";
import { watchForUpgrade } from "./upgradeWatch.ts";

let db: HanziDb;
let newer: Dexie | undefined;

afterEach(async () => {
  newer?.close();
  newer = undefined;
  db.close();
  await Dexie.delete(db.name);
});

/** Another tab running the next version of the app opens the same database. */
async function openNewerVersion(name: string): Promise<Dexie> {
  newer = new Dexie(name);
  newer.version(SCHEMA_VERSION + 1).stores({ settings: "id", later: "id" });
  await newer.open();
  return newer;
}

describe("watchForUpgrade (AC26)", () => {
  it("SCHEMA_VERSION is the version createDb opens", async () => {
    db = createDb(`test-${crypto.randomUUID()}`);
    await db.open();
    expect(db.verno).toBe(SCHEMA_VERSION);
  });

  it("another tab's upgrade marks this one outdated, tells subscribers, and no later write gets in", async () => {
    db = createDb(`test-${crypto.randomUUID()}`);
    const watch = watchForUpgrade(db);
    let told = 0;
    watch.subscribe(() => told++);
    await updateSettings(db, { strictness: "strict" }); // up to date: saves
    expect(watch.outdated()).toBe(false);

    const other = await openNewerVersion(db.name);
    expect(watch.outdated()).toBe(true);
    expect(told).toBe(1);
    await expect(updateSettings(db, { strictness: "lenient" })).rejects.toThrow();
    await expect(updateSettings(db, { strictness: "lenient" })).rejects.toThrow(); // no reopening either
    expect(await other.table("settings").toArray()).toMatchObject([{ strictness: "strict" }]);
  });

  it("a database already upgraded when this tab (re)opens it: outdated, and nothing is written", async () => {
    db = createDb(`test-${crypto.randomUUID()}`);
    const watch = watchForUpgrade(db);
    await updateSettings(db, { strictness: "strict" });
    // The browser dropped this tab's connection (a tab asleep), so it hears no versionchange.
    db.close({ disableAutoOpen: false });
    const other = await openNewerVersion(db.name);
    expect(watch.outdated()).toBe(false);

    await expect(updateSettings(db, { strictness: "lenient" })).rejects.toThrow();
    expect(watch.outdated()).toBe(true);
    await expect(updateSettings(db, { strictness: "lenient" })).rejects.toThrow();
    expect(await other.table("settings").toArray()).toMatchObject([{ strictness: "strict" }]);
  });

  it("another tab's upgrade that then fails still leaves this tab outdated: it saves nothing", async () => {
    db = createDb(`test-${crypto.randomUUID()}`);
    const watch = watchForUpgrade(db);
    await updateSettings(db, { strictness: "strict" });
    const failing = new Dexie(db.name);
    failing
      .version(SCHEMA_VERSION + 1)
      .stores({ settings: "id" })
      .upgrade(() => {
        throw new Error("upgrade failed");
      });
    await expect(failing.open()).rejects.toThrow("upgrade failed");
    failing.close();

    expect(watch.outdated()).toBe(true);
    await expect(updateSettings(db, { strictness: "lenient" })).rejects.toThrow();
  });

  it("Dexie patching the schema (native version 60 to 61) is not an upgrade: this tab keeps saving", async () => {
    db = createDb(`test-${crypto.randomUUID()}`);
    const watch = watchForUpgrade(db);
    await updateSettings(db, { strictness: "strict" });
    // What an older build's Dexie does when it misses an index: seen with Dexie 4.4.7, 2026-12-23.
    await new Promise<void>((done, failed) => {
      const open = indexedDB.open(db.name, SCHEMA_VERSION * 10 + 1);
      open.onerror = () => failed(open.error);
      open.onsuccess = () => {
        open.result.close();
        done();
      };
    });
    expect(watch.outdated()).toBe(false);
    expect((await updateSettings(db, { strictness: "lenient" })).strictness).toBe("lenient");
  });

  it("deleting the database is not an upgrade: this tab isn't outdated and can start again", async () => {
    db = createDb(`test-${crypto.randomUUID()}`);
    const watch = watchForUpgrade(db);
    await updateSettings(db, { strictness: "strict" });
    await Dexie.delete(db.name);
    expect(watch.outdated()).toBe(false);
    expect((await updateSettings(db, {})).strictness).toBe("normal");
  });
});
