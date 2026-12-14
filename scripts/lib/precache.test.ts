import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { HSK_LEVELS, type HskWord } from "../../src/domain/hsk.ts";
import { hskStrokeFiles } from "./precache.ts";

describe("hskStrokeFiles", () => {
  const word = (s: string, t: string | null): HskWord => ({ s, t, p: "", e: "" });

  it("lists each character of both scripts once, as the URL the app fetches", () => {
    const files = hskStrokeFiles([[word("老师", "老師"), word("学生", "學生")], [word("老", "老")]]);
    expect(files).toEqual(
      ["老", "师", "師", "学", "生", "學"].map((c) => `strokes/${encodeURIComponent(c)}.json`),
    );
  });

  it("leaves out a word's missing traditional form", () => {
    expect(hskStrokeFiles([[word("猫", null)]])).toEqual([`strokes/${encodeURIComponent("猫")}.json`]);
  });

  // On the shipped lists: what the service worker precaches (AC19).
  const data = resolve(import.meta.dirname, "../../public/data");
  const levels = HSK_LEVELS.map(
    (n) => JSON.parse(readFileSync(join(data, `hsk-${n}.json`), "utf8")) as HskWord[],
  );
  const files = hskStrokeFiles(levels);
  const strokeDir = dirname(createRequire(import.meta.url).resolve("hanzi-writer-data/package.json"));

  it("covers every character of every shipped HSK word, a few thousand files", () => {
    expect(files.length).toBeGreaterThan(3000);
    expect(files.length).toBeLessThan(6000);
    expect(files).toContain(`strokes/${encodeURIComponent("師")}.json`);
  });

  it("names only stroke files that exist", () => {
    const missing = files.filter(
      (f) => !existsSync(join(strokeDir, `${decodeURIComponent(f.slice("strokes/".length))}`)),
    );
    expect(missing).toEqual([]);
  });
});
