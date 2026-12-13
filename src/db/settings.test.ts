import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDb, type HanziDb } from "./db.ts";
import { seed } from "./seed.ts";
import { exportStatus, getSettings, updateSettings } from "./settings.ts";

let db: HanziDb;

beforeEach(() => {
  db = createDb(`test-${crypto.randomUUID()}`);
});

afterEach(async () => {
  db.close();
  await db.delete();
});

describe("settings", () => {
  it("reads the defaults when nothing was saved", async () => {
    expect(await getSettings(db)).toEqual({ strictness: "normal", lastExportAt: null });
  });

  it("saves a change and keeps the other settings", async () => {
    const at = new Date("2026-12-13T10:00:00Z");
    await updateSettings(db, { lastExportAt: at });
    const saved = await updateSettings(db, { strictness: "lenient" });
    expect(saved).toEqual({ strictness: "lenient", lastExportAt: at });
    expect(await getSettings(db)).toEqual({ strictness: "lenient", lastExportAt: at });
  });

  it("refuses an unknown strictness and changes nothing", async () => {
    await updateSettings(db, { strictness: "strict" });
    await expect(updateSettings(db, { strictness: "loose" as never })).rejects.toThrow(/strictness/i);
    expect((await getSettings(db)).strictness).toBe("strict");
  });

  it("two changes at once both land (one transaction each, read then write)", async () => {
    const at = new Date("2026-12-13T10:00:00Z");
    await Promise.all([
      updateSettings(db, { strictness: "strict" }),
      updateSettings(db, { lastExportAt: at }),
    ]);
    expect(await getSettings(db)).toEqual({ strictness: "strict", lastExportAt: at });
  });
});

describe("exportStatus", () => {
  it("says whether any review is saved, and when the last export was", async () => {
    expect(await exportStatus(db)).toEqual({ lastExportAt: null, hasReviews: false });
    await seed(db, new Date(), { reviews: true });
    const at = new Date("2026-12-13T10:00:00Z");
    await updateSettings(db, { lastExportAt: at });
    expect(await exportStatus(db)).toEqual({ lastExportAt: at, hasReviews: true });
  });
});
