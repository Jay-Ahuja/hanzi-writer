import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RecordingIndex } from "../domain/recording.ts";

const INDEX: RecordingIndex = {
  packs: ["aa.bin", "bb.bin"],
  clips: { "老师|lǎoshī": [1, 2, 3], "学生|xuésheng": [0, 0, 2] },
};
const PACK = new Uint8Array([9, 9, 1, 2, 3, 9]);

/** A fetch that serves the index and pack bb, failing each URL's first `fails[url]` requests. */
function serve(fails: Record<string, number> = {}, pack = PACK) {
  const fetchMock = vi.fn(async (url: string) => {
    if ((fails[url] ?? 0) > 0) {
      fails[url]--;
      return new Response("no", { status: 503 });
    }
    if (url === "/data/audio/index.json") return new Response(JSON.stringify(INDEX));
    if (url === "/data/audio/bb.bin") return new Response(pack);
    return new Response("no", { status: 404 });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

// The index is kept for the life of the page, so each test gets a fresh module.
let recordings: typeof import("./recordings.ts");
beforeEach(async () => {
  vi.resetModules();
  recordings = await import("./recordings.ts");
});
afterEach(() => vi.unstubAllGlobals());

describe("hasRecording", () => {
  it("says whether the index has the word in that reading, fetching the index once", async () => {
    const fetchMock = serve();
    expect(await recordings.hasRecording("老师|lǎoshī")).toBe(true);
    expect(await recordings.hasRecording("老师|láoshī")).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("rejects when the index can't be fetched, and fetches it again next time", async () => {
    serve({ "/data/audio/index.json": 1 });
    await expect(recordings.hasRecording("老师|lǎoshī")).rejects.toThrow(/503/);
    expect(await recordings.hasRecording("老师|lǎoshī")).toBe(true);
  });
});

describe("loadRecording", () => {
  it("cuts the word's clip out of its pack", async () => {
    serve();
    expect(new Uint8Array(await recordings.loadRecording("老师|lǎoshī"))).toEqual(new Uint8Array([1, 2, 3]));
  });

  it("rejects for a word without a recording, a missing pack and a pack that is too short", async () => {
    serve();
    await expect(recordings.loadRecording("你好|nǐhǎo")).rejects.toThrow(/No recording/);
    await expect(recordings.loadRecording("学生|xuésheng")).rejects.toThrow(/404/);
    serve({}, PACK.slice(0, 4));
    await expect(recordings.loadRecording("老师|lǎoshī")).rejects.toThrow(/too short/);
  });
});
