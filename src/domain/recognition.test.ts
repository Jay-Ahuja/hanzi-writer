import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { hskCharacters } from "../../scripts/lib/precache.ts";
import { HSK_LEVELS, type HskWord } from "./hsk.ts";
import { createRecognizer, inkFromMedians, type Ink, type Point, type Recognizer } from "./recognition.ts";
import { toleranceFor } from "./settings.ts";

// Ink here is made from Make Me a Hanzi medians, wobbled, moved and joined: it proves the rules,
// not the accuracy on real handwriting (measured by hand: spec decision #80).
const strokeDir = dirname(createRequire(import.meta.url).resolve("hanzi-writer-data/package.json"));
const template = (char: string): Ink =>
  inkFromMedians(
    (JSON.parse(readFileSync(join(strokeDir, `${char}.json`), "utf8")) as { medians: Point[][] }).medians,
  );

const CHARS = "老师学生你好中国谢大太天夫犬人入八土士未末己已日目木本反友板极爱我们是不了在有这一二三十口田";
const HSK = hskCharacters(
  HSK_LEVELS.map(
    (n) =>
      JSON.parse(
        readFileSync(resolve(import.meta.dirname, `../../public/data/hsk-${n}.json`), "utf8"),
      ) as HskWord[],
  ),
);
let recognizer: Recognizer;
beforeAll(() => {
  recognizer = createRecognizer();
  for (const c of CHARS) recognizer.add(c, template(c));
});

/** The template as a hand might write it: each stroke moved a little, every point wobbled (repeatable). */
function written(char: string, wobble = 40, seed = 1): Ink {
  let s = seed;
  const rnd = () => ((s = (s * 48271) % 2147483647) / 2147483647 - 0.5) * wobble;
  return template(char).map((stroke) => {
    const [dx, dy] = [rnd(), rnd()];
    return stroke.map(([x, y]): Point => [x + dx + rnd() / 3, y + dy + rnd() / 3]);
  });
}

const normal = toleranceFor("normal");
const matches = (ink: Ink, char: string, tolerance = normal) => recognizer.matches(ink, char, tolerance);

describe("inkFromMedians", () => {
  it("turns y (up, in stroke data) into y down, as on screen", () => {
    expect(inkFromMedians([[[10, 900], [20, 0]]])).toEqual([[[10, 0], [20, 900]]]); // prettier-ignore
  });
});

describe("matches", () => {
  it("accepts every character written with a wobbly hand, and not as another character of the list", () => {
    const chars = [...CHARS];
    const refused = chars.filter((c, i) => !matches(written(c, 40, i + 1), c));
    const mistaken = chars.filter((c, i) => matches(written(c, 40, i + 1), chars[(i + 5) % chars.length]));
    expect({ refused, mistaken }).toEqual({ refused: [], mistaken: [] });
  });

  it("ignores where on the grid and how big it is written", () => {
    const small = written("好").map((s) => s.map(([x, y]): Point => [x * 0.2 + 300, y * 0.2 + 40]));
    expect(matches(small, "好")).toBe(true);
    expect(matches(small, "你")).toBe(false);
  });

  it("ignores stroke order", () => {
    expect(matches(written("国").toReversed(), "国")).toBe(true);
    expect(matches(written("老").toReversed(), "老")).toBe(true);
  });

  it("accepts strokes joined without lifting the pen", () => {
    const [a, b, ...rest] = written("师");
    expect(matches([[...a, ...b], ...rest], "师")).toBe(true);
  });

  it.each([
    ["大", "太"],
    ["太", "大"],
    ["大", "犬"],
    ["天", "夫"],
    ["人", "入"],
    ["土", "士"],
    ["未", "末"],
    ["日", "目"],
    ["木", "本"],
  ])("%s is not accepted as its look-alike %s", (wrote, wanted) => {
    expect(matches(written(wrote, 20), wrote)).toBe(true);
    expect(matches(written(wrote, 20), wanted)).toBe(false);
  });

  it("among every HSK character, as in the app: refuses one with any one stroke missing, and accepts it whole", () => {
    const everyHsk = createRecognizer();
    for (const c of HSK) everyHsk.add(c, template(c));
    const chars = [...CHARS].filter((c) => template(c).length > 2);
    const ink = (c: string, i: number) => written(c, 20, i + 1);
    const passed = chars.flatMap((c, i) =>
      ink(c, i).flatMap((_, k) =>
        everyHsk.matches(
          ink(c, i).filter((_, j) => j !== k),
          c,
          normal,
        )
          ? [`${c} without ${k}`]
          : [],
      ),
    );
    expect(chars.filter((c, i) => !everyHsk.matches(ink(c, i), c, normal))).toEqual([]);
    expect(passed).toEqual([]);
  }, 30_000); // about 300 checks among 4,081 characters: a few seconds

  it("refuses a character with a whole part missing", () => {
    expect(matches(written("好").slice(0, 3), "好")).toBe(false); // only 女
    expect(matches(written("国").slice(0, 2), "国")).toBe(false);
  });

  it.each([
    ["不", 3],
    ["好", 4],
    ["天", 3],
  ])("refuses %s with stroke %i missing, though nothing else fits better", (char, missing) => {
    const ink = template(char).filter((_, i) => i !== missing);
    const { cost, bestOther } = recognizer.measure(ink, char);
    expect(cost).toBeLessThan(Math.min(bestOther, normal.maxCost)); // only the missing stroke refuses it
    expect(matches(ink, char)).toBe(false);
    expect(matches(template(char), char)).toBe(true);
  });

  it("refuses a scribble, even when nothing else is close", () => {
    const scribble: Ink = [
      [[0, 0], [300, 280], [20, 260], [290, 10], [150, 300], [140, 0], [0, 150], [300, 140]], // prettier-ignore
      [[50, 50], [250, 60], [60, 200], [240, 220]], // prettier-ignore
    ];
    for (const c of CHARS) expect(matches(scribble, c, toleranceFor("lenient")), c).toBe(false);
  });

  it("refuses no ink, and a single dot", () => {
    for (const c of ["一", "人", "国"]) {
      expect(matches([], c)).toBe(false);
      expect(matches([[]], c)).toBe(false);
      expect(matches([[[10, 10]]], c)).toBe(false);
    }
  });

  it("keeps a dot (a tap) as part of a character", () => {
    const [a, b, c] = written("大", 20);
    // 太's last stroke as a tap: one point where the dot goes.
    const dot = template("太")[3];
    expect(matches([a, b, c, [dot[Math.floor(dot.length / 2)]]], "太")).toBe(true);
  });

  it("a lenient match can be refused on strict", () => {
    const rough = CHARS.split("").flatMap((c, i) =>
      [1, 2, 3].map((n) => [c, written(c, 320, i * 3 + n)] as const),
    );
    const accepted = (s: "strict" | "normal" | "lenient") =>
      rough.filter(([c, ink]) => matches(ink, c, toleranceFor(s))).length;
    expect(accepted("strict")).toBeLessThan(accepted("normal"));
    expect(accepted("normal")).toBeLessThan(accepted("lenient"));
  });

  it("knows only the characters added, and says so rather than guessing", () => {
    expect(recognizer.has("老")).toBe(true);
    expect(recognizer.has("龘")).toBe(false);
    expect(() => matches(written("老"), "龘")).toThrow(/龘/);
  });
});
