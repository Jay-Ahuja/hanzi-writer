import { describe, expect, it } from "vitest";
import { deckPath, pathOffset } from "./path.ts";

const shape = (words: number, learned: number) => {
  const { steps, end } = deckPath(words, learned);
  return { steps: steps.map((s) => `${s.index}:${s.kind}`), end };
};

describe("deckPath", () => {
  it("starts on the first step with nothing learned", () => {
    expect(shape(500, 0)).toEqual({ steps: ["0:current", "1:ahead", "2:ahead"], end: false });
  });

  it("moves on once a step's five words are learned", () => {
    expect(shape(500, 4).steps[0]).toBe("0:current");
    expect(shape(500, 5).steps).toEqual(["0:done", "1:current", "2:ahead", "3:ahead"]);
  });

  it("shows the end only when nothing is left out before it", () => {
    expect(shape(20, 0).end).toBe(false); // step 3 isn't drawn
    expect(shape(20, 5)).toEqual({ steps: ["0:done", "1:current", "2:ahead", "3:ahead"], end: true });
  });

  it("keeps a finished deck on its last step", () => {
    expect(shape(7, 7)).toEqual({ steps: ["0:done", "1:current"], end: true });
  });

  it("gives an empty deck one step", () => {
    expect(shape(0, 0)).toEqual({ steps: ["0:current"], end: true });
  });
});

it("pathOffset winds, and repeats for long paths", () => {
  expect(pathOffset(0)).toBe(0);
  expect(pathOffset(2)).toBeLessThan(0);
  expect(pathOffset(6)).toBeGreaterThan(0);
  expect(pathOffset(99)).toBe(pathOffset(3));
});
