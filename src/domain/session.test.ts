import { describe, expect, it } from "vitest";
import type { Grade } from "./grade.ts";
import {
  emptyProgress,
  inARow,
  place,
  recordSaved,
  recordSkipped,
  recordUndo,
  summary,
  type SessionProgress,
} from "./session.ts";

const run = (...steps: ((p: SessionProgress) => SessionProgress)[]) =>
  steps.reduce((p, f) => f(p), emptyProgress());
const saved = (cardId: string, grade: "again" | "hard" | "good" | "easy") => (p: SessionProgress) =>
  recordSaved(p, cardId, grade);
const skipped = (cardId: string) => (p: SessionProgress) => recordSkipped(p, cardId);
const undone = (cardId: string) => (p: SessionProgress) => recordUndo(p, cardId);

describe("place", () => {
  it("is word 1 of the queue at the start", () => {
    expect(place(emptyProgress(), 5)).toEqual({ position: 1, total: 5 });
  });

  it("counts saved and skipped words as seen, so position and total move on together", () => {
    const p = run(saved("a", "good"), skipped("b"));
    expect(place(p, 3)).toEqual({ position: 3, total: 5 });
  });

  it("gives a word back in a learning step a new position, growing the total", () => {
    // 2 words; a, graded Again, came back and was saved again; one more word to go: 4 positions.
    const p = run(saved("a", "again"), saved("b", "good"), saved("a", "good"));
    expect(place(p, 1)).toEqual({ position: 4, total: 4 });
  });

  it("counts a word skipped twice once", () => {
    expect(place(run(skipped("a"), skipped("a")), 1)).toEqual({ position: 2, total: 2 });
  });
});

describe("summary", () => {
  it("is all zero for an empty session", () => {
    expect(summary(emptyProgress())).toEqual({ words: 0, reviews: 0, again: 0 });
  });

  it("counts a word once in words, every review, and reviews graded Again", () => {
    const p = run(saved("a", "again"), saved("b", "hard"), saved("a", "good"));
    expect(summary(p)).toEqual({ words: 2, reviews: 3, again: 1 });
  });

  it("leaves skipped words out", () => {
    expect(summary(run(saved("a", "good"), skipped("b")))).toEqual({ words: 1, reviews: 1, again: 0 });
  });
});

describe("recordUndo", () => {
  it("takes back only the card's latest review, so the summary and position step back", () => {
    const p = run(saved("a", "again"), saved("b", "good"), saved("a", "hard"), undone("a"));
    expect(p.saved).toEqual([
      { cardId: "a", grade: "again" },
      { cardId: "b", grade: "good" },
    ]);
    expect(summary(p)).toEqual({ words: 2, reviews: 2, again: 1 });
    expect(place(p, 1)).toEqual({ position: 3, total: 3 });
  });

  it("changes nothing for a card with no saved review", () => {
    const before = run(saved("a", "good"), saved("b", "hard"));
    expect(recordUndo(before, "zzz")).toEqual(before);
  });
});

describe("progress is immutable", () => {
  it("returns new progress and leaves the old one as it was", () => {
    const start = emptyProgress();
    const after = recordSkipped(recordSaved(start, "a", "good"), "b");
    expect(start.saved).toEqual([]);
    expect(start.skipped.size).toBe(0);
    expect(after.saved).toHaveLength(1);
    expect(after.skipped.has("b")).toBe(true);
    expect(recordUndo(after, "a").saved).toHaveLength(0);
    expect(after.saved).toHaveLength(1);
  });

  it("starts each session empty, not sharing state with an earlier one", () => {
    const first = emptyProgress();
    recordSkipped(first, "a");
    expect(emptyProgress().skipped.size).toBe(0);
    expect(emptyProgress()).not.toBe(first);
  });
});

describe("inARow", () => {
  const graded = (...grades: Grade[]) =>
    grades.reduce((p, g, i) => recordSaved(p, `c${i}`, g), emptyProgress());

  it("counts the latest reviews graded better than Again", () => {
    expect(inARow(emptyProgress())).toBe(0);
    expect(inARow(graded("good", "hard", "easy"))).toBe(3);
    expect(inARow(graded("good", "again", "good", "good"))).toBe(2);
    expect(inARow(graded("good", "again"))).toBe(0);
  });

  it("goes back with Undo", () => {
    expect(inARow(recordUndo(graded("good", "good"), "c1"))).toBe(1);
  });
});
