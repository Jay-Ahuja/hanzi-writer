import { describe, expect, it } from "vitest";
import { PROMPT_MODES, promptParts } from "./prompt.ts";

describe("promptParts (AC12)", () => {
  it("english+pinyin shows both, english only English (with its note), pinyin only pinyin", () => {
    expect(promptParts("english+pinyin")).toEqual({ english: true, pinyin: true });
    expect(promptParts("english")).toEqual({ english: true, pinyin: false });
    expect(promptParts("pinyin")).toEqual({ english: false, pinyin: true });
  });

  it("lists every mode with a label, default first", () => {
    expect(PROMPT_MODES.map((m) => m.mode)).toEqual(["english+pinyin", "english", "pinyin"]);
    expect(PROMPT_MODES.every((m) => m.label.length > 0)).toBe(true);
  });
});
