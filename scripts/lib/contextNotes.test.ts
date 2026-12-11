import { describe, expect, it } from "vitest";
import type { HskWord } from "../../src/domain/hsk.ts";
import { importReplies, noteKey, noteProblem, parseReply, promptChunks, senseKeys } from "./contextNotes.ts";

const w = (s: string, p: string, e: string, t: string | null = s): HskWord => ({ s, t, p, e });
const HUI = w("会", "huì", "can; to be able to; meeting", "會");
const NENG = w("能", "néng", "can; to be able to; energy");
const KEYI = w("可以", "kěyǐ", "can; may; possible");
const SHU = w("书", "shū", "book; letter", "書");

describe("senseKeys", () => {
  it("splits on ';', drops 'to ' and asides in brackets, lowercases", () => {
    expect(senseKeys("To be able to; (coll.) father; can (permission)")).toEqual([
      "be able to",
      "father",
      "can",
    ]);
  });
});

describe("noteProblem (spec decision #61: a prompt never shows the answer)", () => {
  it("accepts a short plain-English note", () => {
    expect(noteProblem("(learned skill)")).toBeNull();
    expect(noteProblem("(café, résumé)")).toBeNull();
  });

  it("rejects a blank or long note, Chinese characters in either script, pinyin and brackets", () => {
    expect(noteProblem("")).toMatch(/empty/);
    expect(noteProblem("(" + "x".repeat(60) + ")")).toMatch(/long/);
    expect(noteProblem("(not 能)")).toMatch(/Chinese/);
    expect(noteProblem("(as in 會議)")).toMatch(/Chinese/);
    expect(noteProblem("(read huì)")).toMatch(/pinyin/);
    expect(noteProblem("(skill, huì)")).toMatch(/pinyin/);
    expect(noteProblem("(not hui4)")).toMatch(/pinyin/);
    expect(noteProblem("(lu:3 reading)")).toMatch(/pinyin/);
    expect(noteProblem("(see [hui4])")).toMatch(/bracket/);
  });
});

describe("promptChunks", () => {
  it("asks only for words without a note, once per key, with the words whose English overlaps", () => {
    const chunks = promptChunks([HUI, NENG, KEYI, SHU, HUI], { [noteKey(SHU)]: "(reading matter)" }, 10);
    expect(chunks).toHaveLength(1);
    const text = chunks[0];
    expect(text.match(/^会\|huì — /gm)).toHaveLength(1);
    expect(text).not.toMatch(/^书\|/m);
    const hui = text.split("\n").find((l) => l.startsWith("会|huì"))!;
    expect(hui).toContain("能 (can; to be able to; energy)");
    expect(hui).toContain("可以 (can; may; possible)");
    expect(text).toMatch(/Never write Chinese characters or pinyin/);
  });

  it("splits the words into chunks of the given size, keeping overlapping words together", () => {
    const chunks = promptChunks([HUI, SHU, NENG, KEYI], {}, 3);
    expect(chunks).toHaveLength(2);
    const keys = (c: string) => [...c.matchAll(/^(\S+\|\S+) — /gm)].map((m) => m[1]);
    expect(keys(chunks[0])).toEqual(["会|huì", "能|néng", "可以|kěyǐ"]);
    expect(keys(chunks[1])).toEqual(["书|shū"]);
  });

  it("is empty when every word has a note", () => {
    expect(promptChunks([SHU], { [noteKey(SHU)]: "(reading matter)" }, 10)).toEqual([]);
  });
});

describe("parseReply", () => {
  it("reads the JSON object from a reply, inside a code block or not", () => {
    expect(parseReply('Here you go:\n```json\n{"会|huì": "learned skill"}\n```\nDone.')).toEqual({
      "会|huì": "learned skill",
    });
    expect(parseReply('{"书|shū": "reading matter"}')).toEqual({ "书|shū": "reading matter" });
  });

  it("fails with a clear message when there is no JSON object or a note isn't text", () => {
    expect(() => parseReply("Sorry, I can't help")).toThrow(/No JSON object/);
    expect(() => parseReply("{not json}")).toThrow(/not valid JSON/);
    expect(() => parseReply('{"书|shū": 3}')).toThrow(/书\|shū/);
  });
});

describe("importReplies", () => {
  it("adds valid notes in brackets, keeps existing ones, and reports rejected and unknown keys", () => {
    const result = importReplies([HUI, NENG, SHU], { [noteKey(SHU)]: "(reading matter)" }, [
      { "会|huì": "learned skill", "能|néng": "not 会", "猫|māo": "pet", "书|shū": "(something else)" },
    ]);
    expect(result.notes).toEqual({ "会|huì": "(learned skill)", "书|shū": "(something else)" });
    expect(result.added).toBe(1);
    expect(result.replaced).toBe(1);
    expect(result.rejected).toEqual([["能|néng", expect.stringMatching(/Chinese/), "not 会"]]);
    expect(result.unknown).toEqual(["猫|māo"]);
    expect(result.missing).toEqual(["能|néng"]);
  });

  it("matches a key whose pinyin came back decomposed (NFD) from the chat", () => {
    const result = importReplies([HUI], {}, [{ ["会|huì".normalize("NFD")]: "learned skill" }]);
    expect(result.notes).toEqual({ "会|huì": "(learned skill)" });
    expect(result.unknown).toEqual([]);
  });

  it("returns notes sorted by key, so the committed file diffs cleanly", () => {
    const { notes } = importReplies([SHU, HUI], {}, [
      { "书|shū": "reading matter", "会|huì": "learned skill" },
    ]);
    expect(Object.keys(notes)).toEqual(["书|shū", "会|huì"].sort());
  });
});
