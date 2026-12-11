import { describe, expect, it } from "vitest";
import { proposeGrade } from "./grade.ts";

const clean = { mistakes: 0, hinted: false };

describe("proposeGrade", () => {
  it("is Good when no character had a mistake or a hint", () => {
    expect(proposeGrade([clean, clean])).toBe("good");
  });

  it("is Hard when a character had mistakes but no hints", () => {
    expect(proposeGrade([clean, { mistakes: 2, hinted: false }])).toBe("hard");
  });

  it("is Again when any character was hinted, even without mistakes", () => {
    expect(proposeGrade([clean, { mistakes: 0, hinted: true }])).toBe("again");
  });

  it("lets the worst character decide", () => {
    expect(proposeGrade([{ mistakes: 3, hinted: false }, { mistakes: 0, hinted: true }, clean])).toBe(
      "again",
    );
    expect(proposeGrade([{ mistakes: 1, hinted: false }, clean, clean])).toBe("hard");
  });

  it("rejects a word with no characters", () => {
    expect(() => proposeGrade([])).toThrow(/no characters/);
  });
});
