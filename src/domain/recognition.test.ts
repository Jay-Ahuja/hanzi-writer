import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { offlineCharacters } from "../../scripts/lib/precache.ts";
import { HSK_LEVELS, type HskWord } from "./hsk.ts";
import { createRecognizer, inkFromMedians, type Ink, type Point, type Recognizer } from "./recognition.ts";
import { toleranceFor } from "./settings.ts";

// Ink here is made from Make Me a Hanzi medians, wobbled, moved and joined: it proves the rules,
// not the accuracy on real handwriting (measured by hand: spec decision #86).
const strokeDir = dirname(createRequire(import.meta.url).resolve("hanzi-writer-data/package.json"));
const template = (char: string): Ink =>
  inkFromMedians(
    (JSON.parse(readFileSync(join(strokeDir, `${char}.json`), "utf8")) as { medians: Point[][] }).medians,
  );

const CHARS = "老师学生你好中国谢大太天夫犬人入八土士未末己已日目木本反友板极爱我们是不了在有这一二三十口田";
const HSK = offlineCharacters(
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

let ofEveryHsk: Recognizer | undefined;
/** Knows all 4,104 HSK characters, as the app does. */
function everyHsk(): Recognizer {
  if (!ofEveryHsk) {
    ofEveryHsk = createRecognizer();
    for (const c of HSK) ofEveryHsk.add(c, template(c));
  }
  return ofEveryHsk;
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

  it("accepts strokes joined without lifting the pen, except on strict: there every stroke is drawn on its own", () => {
    for (const c of "师老国学") {
      const [a, b, ...rest] = written(c, 20);
      for (const level of ["normal", "lenient"] as const) {
        expect(matches([[...a, ...b], ...rest], c, toleranceFor(level)), `${c} ${level}`).toBe(true);
      }
      expect(matches([[...a, ...b], ...rest], c, toleranceFor("strict")), c).toBe(false);
      expect(matches([a, b, ...rest], c, toleranceFor("strict")), c).toBe(true);
    }
  });

  it("accepts joined strokes in another stroke order too", () => {
    const [a, b, ...rest] = written("国", 20);
    expect(matches([...rest.toReversed(), [...a, ...b]], "国")).toBe(true);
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

  it("among every HSK character: a look-alike drawn with its strokes from their other end is still refused", () => {
    const passed = ["未末", "末未", "己已", "已己", "千干", "干千", "拨拔", "拔拨"].flatMap(
      ([wrote, wanted]) => {
        const strokes = written(wrote, 20);
        const flat = (s: Ink[number]) => Math.abs(s.at(-1)![0] - s[0][0]) > Math.abs(s.at(-1)![1] - s[0][1]);
        const ways = {
          all: strokes.map((s) => s.toReversed()),
          "right to left": strokes.map((s) => (flat(s) ? s.toReversed() : s)),
        };
        return Object.entries(ways).flatMap(([way, ink]) => {
          expect(everyHsk().matches(ink, wrote, normal), `${wrote}, ${way}`).toBe(true);
          return everyHsk().matches(ink, wanted, normal) ? [`${wrote} as ${wanted}, ${way}`] : [];
        });
      },
    );
    expect(passed).toEqual([]);
  }, 30_000);

  it("among every HSK character, as in the app: refuses one with any one stroke missing, and accepts it whole", () => {
    const chars = [...CHARS].filter((c) => template(c).length > 1);
    const ink = (c: string, i: number) => written(c, 20, i + 1);
    const passed = chars.flatMap((c, i) =>
      ink(c, i).flatMap((_, k) =>
        everyHsk().matches(
          ink(c, i).filter((_, j) => j !== k),
          c,
          normal,
        )
          ? [`${c} without ${k}`]
          : [],
      ),
    );
    expect(chars.filter((c, i) => !everyHsk().matches(ink(c, i), c, normal))).toEqual([]);
    expect(passed).toEqual([]);
  }, 30_000); // about 300 checks among 4,104 characters: a few seconds

  // Every kind of simple mistake, on one stroke at a time. Before 2026-12-25 most of these passed: only
  // likeness to another real character refused ink, and these make no real character. In real, unsteady
  // writing some misplaced or leaning strokes do pass (rates: spec decision #86).
  describe("in steady writing, one clear mistake is enough to refuse a character", () => {
    const longer = [...CHARS].filter((c) => template(c).length > 2);
    /** Which of `chars`, wrong in the way `spoil` makes them, still pass. All must pass unspoiled. */
    function stillPass(spoil: (ink: Ink, k: number) => Ink | null, chars = longer): string[] {
      return chars.flatMap((c, i) => {
        const ink = written(c, 20, i + 1);
        expect(matches(ink, c), `${c} written right`).toBe(true);
        return ink.flatMap((_, k) => {
          const spoiled = spoil(ink, k);
          return spoiled && matches(spoiled, c) ? [`${c} stroke ${k}`] : [];
        });
      });
    }
    const shift = (stroke: Ink[number], dx: number, dy: number) =>
      stroke.map(([x, y]): Point => [x + dx, y + dy]);
    const swap = (ink: Ink, k: number, stroke: Ink[number]) => ink.map((s, i) => (i === k ? stroke : s));

    it("a stroke too many: the same line twice", () => {
      // Beside it, not further along: that would only make it longer.
      const beside = (stroke: Ink[number]) => {
        const [a, b] = [stroke[0], stroke[stroke.length - 1]];
        const flat = Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]);
        return flat ? shift(stroke, 0, 110) : shift(stroke, 110, 0);
      };
      expect(stillPass((ink, k) => [...ink, beside(ink[k])], [...CHARS])).toEqual([]);
    });

    it("a stroke too many: a dot", () => {
      expect(stillPass((ink, k) => [...ink, [ink[k][0], shift(ink[k], 50, 60)[0]]], [...CHARS])).toEqual([]);
    });

    it("a stroke in the wrong place, by about 0.4 of the character's size", () => {
      expect(stillPass((ink, k) => swap(ink, k, shift(ink[k], 260, -260)))).toEqual([]);
    });

    it("a slanting stroke leaning the other way", () => {
      const mirrored = (stroke: Ink[number]): Ink[number] | null => {
        const [a, b] = [stroke[0], stroke[stroke.length - 1]];
        const [w, h] = [Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])];
        if (Math.min(w, h) < 180) return null; // too short or too upright to tell
        return stroke.map(([x, y]): Point => [a[0] + b[0] - x, y]);
      };
      expect(
        stillPass((ink, k) => {
          const stroke = mirrored(ink[k]);
          return stroke && swap(ink, k, stroke);
        }),
      ).toEqual([]);
    });
  });

  // Here the strokes themselves are near enough: what is wrong is where they meet the ones around them.
  it.each([
    ["土", "the bottom line drawn through the upright", 2, 0, -180],
    ["中", "the upright right of the middle", 3, 150, 0],
    ["木", "the upright left of the middle", 1, -140, 0],
  ])("refuses %s with %s", (char, _, stroke, dx, dy) => {
    const ink = written(char, 20);
    const moved = ink.map((s, i) => (i === stroke ? s.map(([x, y]): Point => [x + dx, y + dy]) : s));
    expect(matches(ink, char)).toBe(true);
    expect(matches(moved, char)).toBe(false);
  });

  it("accepts a whole part as far out of place, since its strokes still meet", () => {
    const ink = written("好", 20); // 女, then 子 from the fourth stroke on
    const wider = ink.map((s, i) => (i < 3 ? s : s.map(([x, y]): Point => [x + 140, y])));
    expect(matches(wider, "好")).toBe(true);
  });

  it("refuses unsteady writing with a stroke missing, though it might be two strokes joined", () => {
    const passed = [..."学谢爱是国"].flatMap((c, i) => {
      const ink = written(c, 100, i + 1);
      expect(matches(ink, c), c).toBe(true);
      return ink.flatMap((_, k) => (matches(ink.toSpliced(k, 1), c) ? [`${c} without ${k}`] : []));
    });
    expect(passed).toEqual([]);
  });

  it("accepts strokes drawn from their other end, one or all: the character looks the same", () => {
    const refused = [..."一二三十人八大土口老师学生你"].flatMap((c, i) => {
      const ink = written(c, 20, i + 1);
      const one = ink.flatMap((s, k) =>
        matches(ink.with(k, s.toReversed()), c) ? [] : [`${c} stroke ${k}`],
      );
      return matches(
        ink.map((s) => s.toReversed()),
        c,
      )
        ? one
        : [...one, `${c} all`];
    });
    expect(refused).toEqual([]);
  });

  it.each([
    ["好", "打", 3], // 扌 for 女
    ["板", "社", 4], // 礻 for 木
  ])("refuses %s written with the left part of %s, which makes no character", (char, other, strokes) => {
    const part = template(other).slice(0, strokes);
    expect(matches([...template(char).slice(0, strokes), ...template(char).slice(strokes)], char)).toBe(true);
    expect(matches([...part, ...template(char).slice(strokes)], char)).toBe(false);
  });

  // The strokes all fit each other here, and turning the ink back would make it perfect.
  describe("the whole character must be the right way up and the right way round", () => {
    const LEVELS = ["strict", "normal", "lenient"] as const;
    const moved = (char: string, how: (x: number, y: number) => Point): Ink =>
      written(char, 20).map((s) => s.map(([x, y]) => how(x, y)));
    const turned = (char: string, degrees: number) => {
      const [cos, sin] = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)];
      return moved(char, (x, y) => [x * cos - y * sin, x * sin + y * cos]);
    };
    const accepted = (chars: string, ink: (char: string) => Ink) =>
      [...chars].flatMap((c) => LEVELS.filter((l) => matches(ink(c), c, toleranceFor(l))).map((l) => c + l));

    it("accepts writing on a slight tilt", () => {
      const all = [..."一二十口田老学国"].flatMap((c) => LEVELS.map((l) => c + l));
      expect(accepted("一二十口田老学国", (c) => turned(c, 8))).toEqual(all);
      expect(accepted("一二十口田老学国", (c) => turned(c, -8))).toEqual(all);
    });

    it("accepts writing much narrower or flatter than the model", () => {
      const all = [..."老师学国你好"].flatMap((c) => LEVELS.map((l) => c + l));
      expect(accepted("老师学国你好", (c) => moved(c, (x, y) => [x * 0.55, y]))).toEqual(all);
      expect(accepted("老师学国你好", (c) => moved(c, (x, y) => [x, y * 0.55]))).toEqual(all);
    });

    it.each([
      [30, "一二十口田老学国你好"],
      [-30, "一二十口田老学国你好"],
      [45, "一二十口田老学国你好"],
      [90, "一二老学国你好"], // 十, 口 and 田 look the same on their side,
      [180, "老学国你好"], // and so do 一 and 二 upside down
    ])("refuses it turned %i degrees", (degrees, chars) => {
      expect(accepted(chars, (c) => turned(c, degrees))).toEqual([]);
    });

    it("refuses it mirrored", () => {
      expect(accepted("老学国你好", (c) => moved(c, (x, y) => [-x, y]))).toEqual([]);
    });
  });

  it("refuses a stroke drawn in two pieces, and a short stroke added at the end of another", () => {
    // 口's second stroke, across and down, with the pen lifted at the corner.
    const [left, turn, close] = template("口");
    const corner = turn.reduce((best, [x, y], i) => (x - y > turn[best][0] - turn[best][1] ? i : best), 0);
    const [x, y] = close[close.length - 1];
    for (const level of ["strict", "normal", "lenient"] as const) {
      const passes = (ink: Ink) => matches(ink, "口", toleranceFor(level));
      expect(passes([left, turn, close]), level).toBe(true);
      expect(passes([left, turn.slice(0, corner + 1), turn.slice(corner), close]), level).toBe(false);
      expect(passes([left, turn, close, [[x, y], [x + 70, y - 5]]]), level).toBe(false); // prettier-ignore
    }
  });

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
    // No other character does: what fits better is this one with a stroke left out.
    const alone = createRecognizer();
    alone.add(char, template(char));
    expect(alone.matches(ink, char, normal)).toBe(false);
    expect(alone.matches(template(char), char, normal)).toBe(true);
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

  it("says how many strokes a character has, and throws for one never added", () => {
    expect(recognizer.strokeCount("老")).toBe(6);
    expect(recognizer.strokeCount("一")).toBe(1);
    expect(() => recognizer.strokeCount("龘")).toThrow(/龘/);
  });
});
