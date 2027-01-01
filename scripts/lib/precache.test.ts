import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HSK_LEVELS, type HskWord } from "../../src/domain/hsk.ts";
import { hskCharacters, offlineCharacters, STROKE_PACKS, strokeFromPack, strokePacks } from "./precache.ts";

describe("hskCharacters", () => {
  const word = (s: string, t: string | null): HskWord => ({ s, t, p: "", e: "" });

  it("lists each character of both scripts once", () => {
    const chars = hskCharacters([[word("老师", "老師"), word("学生", "學生")], [word("老", "老")]]);
    expect(chars).toEqual(["老", "师", "師", "学", "生", "學"]);
  });

  it("leaves out a word's missing traditional form", () => {
    expect(hskCharacters([[word("猫", null)]])).toEqual(["猫"]);
  });

  // On the shipped lists: what the service worker precaches (AC19).
  const data = resolve(import.meta.dirname, "../../public/data");
  const chars = offlineCharacters(
    HSK_LEVELS.map((n) => JSON.parse(readFileSync(join(data, `hsk-${n}.json`), "utf8")) as HskWord[]),
  );
  const strokeDir = dirname(createRequire(import.meta.url).resolve("hanzi-writer-data/package.json"));

  it("covers a few thousand characters, each with a stroke file, and packs every one of them once", () => {
    expect(chars.length).toBeGreaterThan(3000);
    expect(chars.length).toBeLessThan(6000);
    expect(chars).toContain("師");
    // Of 剛纔 and 鷄, as a traditional card written before the lists were corrected still has them.
    expect(chars).toEqual(expect.arrayContaining(["纔", "鷄"]));
    expect(chars.filter((c) => !existsSync(join(strokeDir, `${c}.json`)))).toEqual([]);
    const packs = strokePacks(chars);
    expect(packs).toHaveLength(STROKE_PACKS);
    expect(packs.flat().sort()).toEqual([...chars].sort());
  });
});

describe("strokeFromPack", () => {
  afterEach(() => vi.unstubAllGlobals());
  const ask = (path: string, cachedResponse?: Response) =>
    strokeFromPack({ request: new Request(`https://app.example${path}`), cachedResponse });
  /** Precached packs holding these characters, laid out by strokePacks as the build does. */
  function precache(chars: string[]) {
    const packs = strokePacks(chars).map((p) => Object.fromEntries(p.map((c) => [c, { strokes: [c] }])));
    vi.stubGlobal("caches", {
      match: async (url: string) => {
        const n = /^\/strokes\/packs\/(\d+)\.json$/.exec(url)?.[1];
        return n && new Response(JSON.stringify(packs[Number(n)]));
      },
    });
  }

  it("takes each character out of the pack the build put it in", async () => {
    const chars = ["老", "师", "師", "爱", "𠮷"];
    precache(chars);
    for (const c of chars) {
      const res = await ask(`/strokes/${encodeURIComponent(c)}.json`);
      expect(await res?.json()).toEqual({ strokes: [c] });
    }
  });

  it("leaves everything else to the network: other characters, other files, no packs yet", async () => {
    precache(["老"]);
    expect(await ask(`/strokes/${encodeURIComponent("咭")}.json`)).toBeNull();
    expect(await ask("/strokes/ARPHICPL.TXT")).toBeNull();
    vi.stubGlobal("caches", { match: async () => undefined });
    expect(await ask(`/strokes/${encodeURIComponent("老")}.json`)).toBeNull();
  });

  it("keeps a file already in the runtime cache", async () => {
    precache(["老"]);
    const cached = new Response("cached");
    expect(await ask(`/strokes/${encodeURIComponent("老")}.json`, cached)).toBe(cached);
  });
});
