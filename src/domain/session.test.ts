import { describe, expect, it } from "vitest";
import {
  emptyProgress,
  place,
  recordSaved,
  recordSkipped,
  recordUndo,
  summary,
  type SessionProgress,
} from "./session.ts";

/** The words of cards a, b and c; a and b share 学. */
const WORDS: Record<string, string> = { a: "学生", b: "同学", c: "好𠀾" };

const run = (...steps: ((p: SessionProgress) => SessionProgress)[]) =>
  steps.reduce((p, f) => f(p), emptyProgress());
const saved = (cardId: string, grade: "again" | "hard" | "good" | "easy") => (p: SessionProgress) =>
  recordSaved(p, { id: cardId, hanzi: WORDS[cardId] ?? cardId }, grade);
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
    expect(summary(emptyProgress())).toEqual({
      words: 0,
      reviews: 0,
      again: 0,
      characters: [],
      cardIds: [],
    });
  });

  it("counts a word once in words, every review, and reviews graded Again", () => {
    const p = run(saved("a", "again"), saved("b", "hard"), saved("a", "good"));
    expect(summary(p)).toMatchObject({ words: 2, reviews: 3, again: 1 });
  });

  it("leaves skipped words out", () => {
    expect(summary(run(saved("a", "good"), skipped("b")))).toEqual({
      words: 1,
      reviews: 1,
      again: 0,
      characters: ["学", "生"],
      cardIds: ["a"],
    });
  });
});

describe("summary's characters", () => {
  it("are each character written, once, in the order first written", () => {
    const p = run(saved("a", "again"), saved("b", "good"), saved("a", "good"), saved("c", "easy"));
    expect(summary(p).characters).toEqual(["学", "生", "同", "好", "𠀾"]);
  });

  it("lose an undone word's, unless another word has them", () => {
    const p = run(saved("a", "good"), saved("b", "good"), undone("a"));
    expect(summary(p).characters).toEqual(["同", "学"]);
  });
});

describe("summary's card ids", () => {
  it("are each word's once, without an undone one", () => {
    const p = run(
      saved("a", "again"),
      saved("b", "good"),
      saved("a", "good"),
      saved("c", "easy"),
      undone("c"),
    );
    expect(summary(p).cardIds).toEqual(["a", "b"]);
  });
});

describe("recordUndo", () => {
  it("takes back only the card's latest review, so the summary and position step back", () => {
    const p = run(saved("a", "again"), saved("b", "good"), saved("a", "hard"), undone("a"));
    expect(p.saved).toEqual([
      { cardId: "a", hanzi: "学生", grade: "again" },
      { cardId: "b", hanzi: "同学", grade: "good" },
    ]);
    expect(summary(p)).toMatchObject({ words: 2, reviews: 2, again: 1 });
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
    const after = recordSkipped(recordSaved(start, { id: "a", hanzi: "学生" }, "good"), "b");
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
