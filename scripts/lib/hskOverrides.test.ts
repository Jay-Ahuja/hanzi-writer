import { expect, it } from "vitest";
import { OVERRIDES, overridesFor, withAddedWords } from "./hskOverrides.ts";

it("corrects a reading only in the level whose list has it wrong (结果 is right in HSK 7–9)", () => {
  expect(overridesFor(2)["结果|jiē guǒ"]).toEqual({ p: "jiéguǒ", e: "result; outcome; as a result" });
  expect(overridesFor(7)["结果|jiē guǒ"]).toBeUndefined();
  expect(overridesFor(7)).toMatchObject(OVERRIDES);
});

it("changes the traditional characters only where the wrong reading has others", () => {
  expect(overridesFor(2)["脏|zàng"]).toEqual({ p: "zāng", e: "dirty; filthy", t: "髒" });
  expect(overridesFor(2)["大海|dǎhǎi"]).toEqual({ p: "dàhǎi" });
});

it("puts the words the source leaves out in their level, each at its place", () => {
  const listed = Array.from({ length: 200 }, (_, i) => ({ s: `w${i}`, t: null, p: "x", e: "x" }));
  const all = withAddedWords(1, listed);
  expect(all).toHaveLength(203);
  expect([66, 110, 151].map((at) => `${all[at].s} ${all[at].p}`)).toEqual(["地 dì", "干 gān", "还 huán"]);
  expect(all.filter((w) => w.p === "x")).toEqual(listed);
});
