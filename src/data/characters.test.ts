import { afterEach, describe, expect, it, vi } from "vitest";
import { characterInfo, loadCharacterTable, type CharacterTable } from "./characters.ts";

const TABLE: CharacterTable = {
  行: ["xíng, háng", "go; row", "行"],
  生: ["shēng", "life", "生"],
  无: ["", "", "无"],
};

describe("characterInfo", () => {
  it("gives meaning, radical and the reading that matches the word's syllable, in its citation tone", () => {
    expect(characterInfo(TABLE, "行", "háng")).toEqual({ pinyin: "háng", meaning: "go; row", radical: "行" });
    expect(characterInfo(TABLE, "生", "sheng")?.pinyin).toBe("shēng");
  });

  it("uses the first reading when no syllable is given or none matches", () => {
    expect(characterInfo(TABLE, "行")?.pinyin).toBe("xíng");
    expect(characterInfo(TABLE, "行", "zhōng")?.pinyin).toBe("xíng");
  });

  it("is undefined for a character not in the table", () => {
    expect(characterInfo(TABLE, "龘")).toBeUndefined();
  });
});

describe("loadCharacterTable", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("fetches the table once, and again after a failed load", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("nope", { status: 500 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(TABLE)));
    vi.stubGlobal("fetch", fetchMock);
    await expect(loadCharacterTable()).rejects.toThrow(/500/);
    expect(await loadCharacterTable()).toEqual(TABLE);
    expect(await loadCharacterTable()).toEqual(TABLE);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
