import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, exportReminderDue, leniencyFor, STRICTNESS_LEVELS } from "./settings.ts";

describe("leniencyFor (AC20)", () => {
  it("passes Hanzi Writer's own tolerance for normal, less for strict and more for lenient", () => {
    expect(leniencyFor("normal")).toBe(1);
    expect(leniencyFor("strict")).toBeLessThan(1);
    expect(leniencyFor("lenient")).toBeGreaterThan(1);
  });

  it("never passes 0, which Hanzi Writer would read as its default (options.leniency || 1)", () => {
    for (const s of STRICTNESS_LEVELS) expect(leniencyFor(s)).toBeGreaterThan(0);
  });
});

describe("DEFAULT_SETTINGS", () => {
  it("starts on normal strictness, freehand writing, words said automatically and never exported", () => {
    expect(DEFAULT_SETTINGS).toEqual({
      strictness: "normal",
      writingMode: "freehand",
      autoplay: true,
      lastExportAt: null,
    });
  });
});

describe("exportReminderDue (spec: storage eviction)", () => {
  const now = new Date("2026-12-13T12:00:00Z");
  const daysAgo = (d: number) => new Date(now.getTime() - d * 24 * 60 * 60 * 1000);

  it("reminds when there are reviews and no export yet", () => {
    expect(exportReminderDue({ lastExportAt: null, hasReviews: true }, now)).toBe("never");
  });

  it("reminds when the last export is more than 7 days old, not at 7 days", () => {
    expect(exportReminderDue({ lastExportAt: daysAgo(7), hasReviews: true }, now)).toBeNull();
    expect(exportReminderDue({ lastExportAt: daysAgo(7.01), hasReviews: true }, now)).toBe("old");
  });

  it("reminds when the last export is in the future (a clock that was ahead), not stays silent", () => {
    expect(exportReminderDue({ lastExportAt: daysAgo(-3), hasReviews: true }, now)).toBe("old");
  });

  it("doesn't remind with nothing learned yet, or after a recent export", () => {
    expect(exportReminderDue({ lastExportAt: null, hasReviews: false }, now)).toBeNull();
    expect(exportReminderDue({ lastExportAt: daysAgo(1), hasReviews: true }, now)).toBeNull();
  });
});
