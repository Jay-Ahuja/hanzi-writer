import { describe, expect, it } from "vitest";
import { charStatsFromReviews, weakCharacters, withReview, withoutReview } from "./charStats.ts";

const NOW = new Date("2026-12-20T15:00:00Z");
const DAY = 24 * 60 * 60 * 1000;
const ago = (days: number, ms = 0) => new Date(NOW.getTime() - days * DAY + ms);
const ok = { mistakes: 0, hinted: false };

describe("withReview", () => {
  it("adds one date per mistake and one for a hint", () => {
    expect(withReview([ago(3)], { mistakes: 2, hinted: true }, NOW)).toEqual([ago(3), NOW, NOW, NOW]);
    expect(withReview([ago(3)], ok, NOW)).toEqual([ago(3)]);
  });

  it("drops dates more than 90 days before the review, and keeps one exactly 90 days old", () => {
    expect(withReview([ago(90, -1), ago(90), ago(1)], { mistakes: 1, hinted: false }, NOW)).toEqual([
      ago(90),
      ago(1),
      NOW,
    ]);
  });
});

describe("withoutReview", () => {
  it("removes that review's dates only", () => {
    expect(withoutReview([ago(3), NOW, NOW], NOW)).toEqual([ago(3)]);
  });
});

describe("charStatsFromReviews (upgrade and format-1 backups)", () => {
  const cards = [
    { id: "teacher", script: "simplified" as const, hanzi: "老师" },
    { id: "old", script: "simplified" as const, hanzi: "老" },
    { id: "trad", script: "traditional" as const, hanzi: "老師" },
  ];
  const stats = (logs: Parameters<typeof charStatsFromReviews>[1]) => charStatsFromReviews(cards, logs, NOW);

  it("gives each character its mistakes, per script, in date order", () => {
    expect(
      stats([
        { cardId: "old", reviewedAt: ago(1), mistakes: [1], hinted: false },
        { cardId: "teacher", reviewedAt: ago(2), mistakes: [2, 0], hinted: false },
        { cardId: "trad", reviewedAt: ago(3), mistakes: [0, 1], hinted: false },
      ]),
    ).toEqual([
      { script: "simplified", char: "老", events: [ago(2), ago(2), ago(1)] },
      { script: "traditional", char: "師", events: [ago(3)] },
    ]);
  });

  it("counts a hint only for a one-character word: a longer word's log doesn't say which character", () => {
    expect(
      stats([
        { cardId: "old", reviewedAt: ago(1), mistakes: [0], hinted: true },
        { cardId: "teacher", reviewedAt: ago(2), mistakes: [0, 1], hinted: true },
      ]),
    ).toEqual([
      { script: "simplified", char: "老", events: [ago(1)] },
      { script: "simplified", char: "师", events: [ago(2)] },
    ]);
  });

  it("leaves out reviews over 90 days old and reviews of a card that is gone", () => {
    expect(
      stats([
        { cardId: "old", reviewedAt: ago(91), mistakes: [1], hinted: false },
        { cardId: "gone", reviewedAt: ago(1), mistakes: [1], hinted: false },
      ]),
    ).toEqual([]);
  });
});

describe("weakCharacters (AC22)", () => {
  const s = (char: string, events: Date[], script: "simplified" | "traditional" = "simplified") => ({
    script,
    char,
    events,
  });

  it("ranks by mistakes and hints in the last 30 days; older ones don't count", () => {
    const ranked = weakCharacters(
      [
        s("一", [ago(1)]),
        s("二", [ago(29), ago(3), ago(2)]),
        s("三", [ago(60), ago(50), ago(40), ago(31), ago(5), ago(5)]),
        s("四", [ago(30, -1)]), // just over 30 days: not weak any more
        s("五", [ago(30)]), // exactly 30 days still counts
      ],
      NOW,
    );
    expect(ranked.map((w) => [w.char, w.count])).toEqual([
      ["二", 3],
      ["三", 2],
      ["一", 1],
      ["五", 1],
    ]);
  });

  it("with equal counts, the most recent first; the same character in two scripts is two rows", () => {
    const ranked = weakCharacters(
      [s("老", [ago(5)]), s("老", [ago(2)], "traditional"), s("师", [ago(1)])],
      NOW,
    );
    expect(ranked.map((w) => [w.char, w.script])).toEqual([
      ["师", "simplified"],
      ["老", "traditional"],
      ["老", "simplified"],
    ]);
  });

  it("is empty with nothing recorded", () => {
    expect(weakCharacters([], NOW)).toEqual([]);
  });
});
