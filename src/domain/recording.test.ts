import { describe, expect, it } from "vitest";
import { hanziOf, recordingKey } from "./recording.ts";

describe("recordingKey", () => {
  it("keys a word by its characters and reading, ignoring spacing and case", () => {
    expect(recordingKey("便宜", "pián yi")).toBe("便宜|piányi");
    expect(recordingKey("长", "Cháng")).toBe(recordingKey("长", "cháng"));
    expect(recordingKey("长", "cháng")).not.toBe(recordingKey("长", "zhǎng"));
  });
});

describe("hanziOf", () => {
  it("gives back the characters a key was made from, for the device voice to say", () => {
    expect(hanziOf(recordingKey("老師", "lǎoshī"))).toBe("老師");
  });
});
