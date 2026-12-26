import { describe, expect, it } from "vitest";
import { listenPage } from "./listenPage.ts";

const toCheck = [
  { word: "的", readings: ["de", "dí", "dì"], hsk: false },
  { word: "便宜", readings: ["piányi", "biànyí"], hsk: true },
];
const rows = (html: string) => [...html.matchAll(/<tr data-word="([^"]+)">([\s\S]*?)<\/tr>/g)];

describe("listenPage", () => {
  it("lists HSK words first, each with its recording and a box per reading", () => {
    const html = listenPage(toCheck, {}, (w) => `hsk/cmn-${encodeURIComponent(w)}.mp3`);
    expect(rows(html).map((r) => r[1])).toEqual(["便宜", "的"]);
    const [cheap] = rows(html);
    expect(cheap[2]).toContain(`src="hsk/cmn-${encodeURIComponent("便宜")}.mp3"`);
    expect([...cheap[2].matchAll(/name="reading" value="([^"]+)"/g)].map((m) => m[1])).toEqual([
      "piányi",
      "biànyí",
    ]);
    expect(rows(html).filter((r) => r[2].includes(" checked"))).toEqual([]);
  });

  it("starts with what was heard before ticked, a row heard to fit none included", () => {
    const html = listenPage(toCheck, { 便宜: ["piányi"], 的: [] }, (w) => w);
    const [cheap, of] = rows(html);
    expect(cheap[2]).toContain(`value="piányi" checked`);
    expect(cheap[2]).not.toContain(`value="biànyí" checked`);
    expect(cheap[2]).toContain(`name="heard" checked`);
    expect(of[2]).toContain(`name="heard" checked`);
    expect(of[2]).not.toContain(`value="de" checked`);
  });

  it("escapes what it writes into the page", () => {
    const html = listenPage([{ word: "<b>", readings: ['"x'], hsk: true }], {}, () => "a&b");
    expect(html).toContain(`data-word="&#60;b&#62;"`);
    expect(html).toContain(`value="&#34;x"`);
    expect(html).toContain(`src="a&#38;b"`);
  });
});
