import { describe, expect, it } from "vitest";
import { resultLayout } from "./gridSize.ts";

const PHONE = { width: 390, height: 844 };
const IPAD = { width: 820, height: 1180 };

describe("resultLayout", () => {
  it("puts up to two characters side by side on a phone, and longer words one per row", () => {
    expect(resultLayout(1, PHONE)).toEqual({ columns: true, size: 350 });
    expect(resultLayout(2, PHONE)).toEqual({ columns: true, size: 167 });
    expect(resultLayout(3, PHONE)).toEqual({ columns: false, size: 80 });
  });

  it("puts four side by side on an iPad, and five one per row", () => {
    expect(resultLayout(4, IPAD)).toEqual({ columns: true, size: 138 });
    expect(resultLayout(5, IPAD)).toEqual({ columns: false, size: 80 });
  });

  it("never draws a character larger than the largest writing grid, or too small to read on a short screen", () => {
    expect(resultLayout(1, IPAD).size).toBe(480);
    expect(resultLayout(1, { width: 844, height: 390 }).size).toBe(120);
  });

  it("leaves room for the grades: they float above the window's foot from 672 px wide", () => {
    expect(resultLayout(1, { width: 671, height: 720 }).size).toBe(280);
    expect(resultLayout(1, { width: 672, height: 720 }).size).toBe(264);
  });
});
