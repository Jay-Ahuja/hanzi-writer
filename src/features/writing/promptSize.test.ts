import { describe, expect, it } from "vitest";
import { promptSize } from "./promptSize.ts";

describe("promptSize", () => {
  it("steps down after 50 and after 120 characters", () => {
    expect([50, 51, 120, 121].map((n) => promptSize("x".repeat(n)))).toEqual([
      undefined,
      "prompt-long",
      "prompt-long",
      "prompt-longest",
    ]);
  });
});
