import { describe, expect, it } from "vitest";
import { whyProposed } from "./grades.ts";

const clean = { mistakes: 0, hinted: false };

describe("whyProposed", () => {
  it("gives the reason for each proposed grade, adding up the word's mistakes", () => {
    expect(whyProposed([clean, clean])).toBe("No mistakes, so Good is proposed.");
    expect(whyProposed([{ mistakes: 1, hinted: false }, clean])).toBe("1 mistake, so Hard is proposed.");
    expect(
      whyProposed([
        { mistakes: 1, hinted: false },
        { mistakes: 2, hinted: false },
      ]),
    ).toBe("3 mistakes, so Hard is proposed.");
    expect(whyProposed([{ mistakes: 3, hinted: true }, clean])).toBe(
      "You needed a hint, so Again is proposed.",
    );
  });
});
