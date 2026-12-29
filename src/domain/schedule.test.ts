import { createEmptyCard, State } from "ts-fsrs";
import { describe, expect, it } from "vitest";
import { comesBack, schedule } from "./schedule.ts";

const NOW = new Date(2026, 11, 28, 15);
const DAY_MS = 24 * 60 * 60 * 1000;
/** Learned: a new word graded Easy, now due. */
const learned = schedule(createEmptyCard(NOW), NOW, "easy");
const LATER = learned.due;

describe("comesBack", () => {
  it("says today for a new word, still being learned, and days once it is learned", () => {
    const fresh = createEmptyCard(NOW);
    expect(comesBack(fresh, NOW, "again")).toBe("today");
    expect(comesBack(fresh, NOW, "good")).toBe("today");
    expect(comesBack(fresh, NOW, "easy")).toBe(`${learned.scheduled_days} days`);
    expect(learned.state).toBe(State.Review);
  });

  it("says today for Again on a learned word, and longer for each better grade, as it will be saved", () => {
    expect(comesBack(learned, LATER, "again")).toBe("today");
    const days = (["hard", "good", "easy"] as const).map((g) => {
      const saved = schedule(learned, LATER, g);
      const n = Math.round((saved.due.getTime() - LATER.getTime()) / DAY_MS);
      expect(comesBack(learned, LATER, g)).toBe(`${n} days`);
      return n;
    });
    expect(days[0]).toBeGreaterThan(1);
    expect(days[1]).toBeGreaterThan(days[0]);
    expect(days[2]).toBeGreaterThan(days[1]);
  });

  it("says 1 day, not 1 days, and years from a year on", () => {
    const at = (stability: number) => ({ ...learned, stability, last_review: NOW, due: NOW });
    expect(comesBack(at(0.1), NOW, "hard")).toBe("1 day");
    const long = comesBack(at(500), new Date(NOW.getTime() + 500 * DAY_MS), "good");
    expect(long).toMatch(/^\d+\.\d years$/);
  });
});
