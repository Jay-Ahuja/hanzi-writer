import { describe, expect, it } from "vitest";
import { firstStep, nextStep } from "./intro.ts";

describe("intro steps", () => {
  it("a new word's character is watched, traced, then written from memory", () => {
    expect(firstStep(true)).toBe("watch");
    expect(nextStep("watch")).toBe("trace");
    expect(nextStep("trace")).toBe("write");
    expect(nextStep("write")).toBeNull();
  });

  it("a learned word's character is only written from memory", () => {
    expect(firstStep(false)).toBe("write");
  });
});
