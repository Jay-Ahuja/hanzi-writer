// Invariants of the data the app ships (public/data/, written by `npm run data:build`). Generated
// data is code: these run on the committed files, so a bad build can't reach the learner unseen.
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { cardKey, charactersOf } from "../../src/domain/card.ts";
import { HSK_LEVELS, type HskWord } from "../../src/domain/hsk.ts";
import { syllables } from "../../src/domain/pinyin.ts";
import type { CharacterTable } from "./hskData.ts";
import { OVERRIDES } from "./hskOverrides.ts";

const DATA = resolve(import.meta.dirname, "../../public/data");
const read = <T>(name: string): T => JSON.parse(readFileSync(join(DATA, name), "utf8")) as T;
const levels = HSK_LEVELS.map((n) => ({ n, words: read<HskWord[]>(`hsk-${n}.json`) }));
const strokeDir = dirname(createRequire(import.meta.url).resolve("hanzi-writer-data/package.json"));
const hasStrokes = (c: string) => existsSync(join(strokeDir, `${c}.json`));

describe.each(levels)("hsk-$n.json", ({ words }) => {
  it("has words", () => {
    expect(words.length).toBeGreaterThan(100);
  });

  it("gives every word simplified hanzi, pinyin and English (no blank prompt)", () => {
    const blank = words.filter((w) => !w.s.trim() || !w.p.trim() || !w.e.trim());
    expect(blank).toEqual([]);
  });

  it("splits every pinyin into one syllable per character (tone colours)", () => {
    const unsplit = words
      .filter((w) => !syllables(w.p, charactersOf(w.s).length))
      .map((w) => `${w.s} ${w.p}`);
    expect(unsplit).toEqual([]);
  });

  it("has stroke data for every character of every word it ships, in both scripts", () => {
    const missing = words
      .flatMap((w) => [...charactersOf(w.s), ...charactersOf(w.t ?? "")])
      .filter((c) => !hasStrokes(c));
    expect([...new Set(missing)]).toEqual([]);
  });

  it("has one word per card key in each script", () => {
    for (const script of ["simplified", "traditional"] as const) {
      const keys = words.flatMap((w) => {
        const hanzi = script === "simplified" ? w.s : w.t;
        return hanzi ? [cardKey(script, hanzi, w.p)] : [];
      });
      const repeated = keys.filter((k, i) => keys.indexOf(k) !== i);
      expect(repeated, script).toEqual([]);
    }
  });
});

describe("characters.json", () => {
  const table = read<CharacterTable>("characters.json");

  it("covers every character of every HSK word", () => {
    const chars = new Set(
      levels.flatMap(({ words }) => words.flatMap((w) => charactersOf(w.s + (w.t ?? "")))),
    );
    expect([...chars].filter((c) => !table[c])).toEqual([]);
  });
});

describe("OVERRIDES", () => {
  it("every correction is in the shipped data (none stale or mistyped)", () => {
    const all = levels.flatMap(({ words }) => words);
    const missing = Object.entries(OVERRIDES).filter(([key, fix]) => {
      const s = key.split("|")[0];
      return !all.some((w) => w.s === s && (!fix.p || w.p === fix.p) && (!fix.e || w.e === fix.e));
    });
    expect(missing.map(([k]) => k)).toEqual([]);
  });
});
