import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dictionaryShard, type DictionaryRow } from "../domain/dictionary.ts";
import type { CharacterTable } from "./characters.ts";

const TABLE: CharacterTable = {
  老: ["lǎo", "", ""],
  师: ["shī", "", ""],
  師: ["shī", "", ""],
  猫: ["māo", "", ""],
};
const SHARDS: Record<number, DictionaryRow[]> = {
  [dictionaryShard("老")]: [["老师", "lǎo shī", "teacher", "老師"]],
};

/** A fetch that serves the table and shards, failing the first `fail` requests for `failUrl`. */
function serve(failUrl = "", fail = 0) {
  const fetchMock = vi.fn((url: string) => {
    if (url.includes(failUrl) && failUrl && fail-- > 0)
      return Promise.resolve(new Response("", { status: 503 }));
    if (url.endsWith("data/characters.json")) return Promise.resolve(new Response(JSON.stringify(TABLE)));
    const shard = /cedict\/(\d+)\.json$/.exec(url);
    if (shard) return Promise.resolve(new Response(JSON.stringify(SHARDS[Number(shard[1])] ?? [])));
    return Promise.resolve(new Response("", { status: 404 }));
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

// The shard and character-table caches live for the page: each test gets fresh modules.
let lookUpWords: typeof import("./dictionary.ts").lookUpWords;

describe("lookUpWords", () => {
  beforeEach(async () => {
    vi.resetModules();
    ({ lookUpWords } = await import("./dictionary.ts"));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("drafts found and unknown words and rejects ones without stroke data, in the deck's script", async () => {
    serve();
    const { drafts, rejected } = await lookUpWords(["老師", "猫", "龘"], "traditional");
    expect(drafts.map((d) => [d.hanzi, d.manual, d.readings.map((r) => r.pinyin)])).toEqual([
      ["老師", false, ["lǎo shī"]],
      ["猫", true, [""]],
    ]);
    expect(rejected).toEqual([{ line: "龘", reason: "no-strokes", chars: ["龘"] }]);
  });

  it("rejects a word written in the other script", async () => {
    serve();
    const { drafts, rejected } = await lookUpWords(["老师"], "traditional");
    expect(drafts).toEqual([]);
    expect(rejected).toEqual([{ line: "老师", reason: "other-script", deckScript: "traditional" }]);
  });

  it("fetches each shard a lookup needs once per page", async () => {
    const fetchMock = serve();
    await lookUpWords(["猫"], "simplified");
    await lookUpWords(["猫", "老师"], "simplified");
    const shardUrl = `cedict/${dictionaryShard("猫")}.json`;
    expect(fetchMock.mock.calls.filter(([u]) => u.endsWith(shardUrl))).toHaveLength(1);
  });

  it("fails when a shard can't be fetched, and fetches it again on the next try", async () => {
    const shardUrl = `cedict/${dictionaryShard("老")}.json`;
    serve(shardUrl, 1);
    await expect(lookUpWords(["老师"], "simplified")).rejects.toThrow(/Dictionary: HTTP 503/);
    const { drafts } = await lookUpWords(["老师"], "simplified");
    expect(drafts[0].readings[0].english).toBe("teacher");
  });
});
