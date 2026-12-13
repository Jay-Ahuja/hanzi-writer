import { describe, expect, it } from "vitest";
import { backupFileName } from "./backup.ts";
import { deckSettingsErrors } from "./deck.ts";

describe("backupFileName", () => {
  it("is dated by the device's local day (Flow 5)", () => {
    // Tests run in America/New_York: 03:00 UTC on the 14th is still the 13th there.
    expect(backupFileName(new Date("2026-12-14T03:00:00Z"))).toBe("hanzi-writer-backup-2026-12-13.json");
    expect(backupFileName(new Date(2027, 0, 5, 12))).toBe("hanzi-writer-backup-2027-01-05.json");
  });
});

describe("deckSettingsErrors", () => {
  it("accepts a name and a whole number of new words, 0 included", () => {
    expect(deckSettingsErrors({ name: "Food", newPerDay: 0 })).toEqual({});
    expect(deckSettingsErrors({})).toEqual({});
  });

  it("refuses a blank name and new words per day that isn't a whole number, 0 or more", () => {
    expect(deckSettingsErrors({ name: "  " }).name).toBe("A deck needs a name");
    for (const n of [-1, 1.5, Number.NaN]) {
      expect(deckSettingsErrors({ newPerDay: n }).newPerDay).toBe(
        "New words per day must be a whole number, 0 or more",
      );
    }
  });
});
