import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toleranceFor } from "../../domain/settings.ts";

const line = (y: number) => [0, y, 100, y];
const SHAPES = { 一: [line(50)], 二: [line(10), line(90)] };
// 三, a character the shapes file doesn't have, as its own stroke file (Make Me a Hanzi: y up).
const THREE = { medians: [800, 400, 0].map((y) => [[0, y], [800, y]]) }; // prettier-ignore
const json = (v: unknown) => new Response(JSON.stringify(v));

describe("loadRecognizer", () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  let loadRecognizer: (typeof import("./recognizerData.ts"))["loadRecognizer"];
  beforeEach(async () => {
    vi.resetModules(); // it keeps what it loaded for as long as the page lives
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    ({ loadRecognizer } = await import("./recognizerData.ts"));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("knows the characters of the shapes file, fetched once however many ask", async () => {
    fetchMock.mockResolvedValueOnce(json(SHAPES));
    const [a, b] = await Promise.all([loadRecognizer("一"), loadRecognizer("二")]);
    expect(b).toBe(a);
    expect(fetchMock.mock.calls).toEqual([["/strokes/shapes.json"]]);
    const two = [[[0, 0], [50, 0]], [[0, 40], [50, 40]]] as const; // prettier-ignore
    expect(a.matches(two, "二", toleranceFor("normal"))).toBe(true);
    expect(a.matches(two, "一", toleranceFor("normal"))).toBe(false);
  });

  it("adds a character the file doesn't have from its own stroke file", async () => {
    fetchMock.mockResolvedValueOnce(json(SHAPES)).mockResolvedValueOnce(json(THREE));
    const r = await loadRecognizer("三");
    expect(fetchMock).toHaveBeenLastCalledWith(`/strokes/${encodeURIComponent("三")}.json`);
    const three = [0, 40, 80].map((y) => [[0, y], [80, y]] as const); // prettier-ignore
    expect(r.matches(three, "三", toleranceFor("normal"))).toBe(true);
    await loadRecognizer("三");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("fails when either file can't be fetched, and works when asked again", async () => {
    const nope = () => new Response("nope", { status: 503 });
    fetchMock
      .mockResolvedValueOnce(nope())
      .mockResolvedValueOnce(json(SHAPES))
      .mockResolvedValueOnce(nope())
      .mockResolvedValueOnce(json(THREE));
    await expect(loadRecognizer("三")).rejects.toThrow(/503/);
    await expect(loadRecognizer("三")).rejects.toThrow(/503/);
    expect((await loadRecognizer("三")).has("三")).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });
});
