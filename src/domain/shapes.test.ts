import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { hskCharacters } from "../../scripts/lib/precache.ts";
import { HSK_LEVELS, type HskWord } from "./hsk.ts";
import { createRecognizer, type Point } from "./recognition.ts";
import { toleranceFor } from "./settings.ts";
import { fromShape, toShape } from "./shapes.ts";

describe("toShape and fromShape", () => {
  it("round a character's medians to a coarser grid, y down, and back to strokes", () => {
    const shape = toShape([[[0, 900], [803, 97]], [[400, 500]]]); // prettier-ignore
    expect(shape).toEqual([[0, 0, 100, 100], [50, 50]]); // prettier-ignore
    expect(fromShape(shape)).toEqual([[[0, 0], [100, 100]], [[50, 50]]]); // prettier-ignore
  });

  it("keep enough detail to tell every HSK character from the others (a sample, on the real data)", () => {
    const data = resolve(import.meta.dirname, "../../public/data");
    const strokeDir = dirname(createRequire(import.meta.url).resolve("hanzi-writer-data/package.json"));
    const chars = hskCharacters(
      HSK_LEVELS.map((n) => JSON.parse(readFileSync(join(data, `hsk-${n}.json`), "utf8")) as HskWord[]),
    );
    const medians = (c: string) =>
      (JSON.parse(readFileSync(join(strokeDir, `${c}.json`), "utf8")) as { medians: Point[][] }).medians;
    const recognizer = createRecognizer();
    for (const c of chars) recognizer.add(c, fromShape(toShape(medians(c))));
    const strict = toleranceFor("strict");
    const sample = chars.filter((_, i) => i % 100 === 0);
    const wrong = sample.filter((c, i) => {
      const ink = medians(c).map((s) => s.map(([x, y]): Point => [x, -y]));
      const other = sample[(i + 1) % sample.length];
      return !recognizer.matches(ink, c, strict) || recognizer.matches(ink, other, strict);
    });
    expect(sample.length).toBeGreaterThan(30);
    expect(wrong).toEqual([]);
  }, 30_000); // it learns every HSK character: about 1 s, more on a busy machine
});
