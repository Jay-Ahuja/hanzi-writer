import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, leniencyFor, STRICTNESS_LEVELS } from "./settings.ts";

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
  it("starts on normal strictness and never exported", () => {
    expect(DEFAULT_SETTINGS).toEqual({ strictness: "normal", lastExportAt: null });
  });
});
