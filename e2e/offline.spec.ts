import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { test, expect, expectToday } from "./fixtures.ts";
import { heard, listen, onlyRecordingsMissing, packUrl } from "./sound.ts";
import { waitForOffline, writeCharacter } from "./strokes.ts";
import { HSK_LEVELS, type HskWord } from "../src/domain/hsk.ts";
import { hskCharacters } from "../scripts/lib/precache.ts";

// Milestone 7: the app works offline after first load (AC19, spec decision #41). Service workers
// are blocked in every other spec (playwright.config.ts), so only these tests install one.
test.use({ serviceWorkers: "allow" });

test("after the first load, a review session on an HSK deck completes with the network off (AC19)", async ({
  page,
  db,
  context,
  consoleErrors,
}) => {
  test.setTimeout(180_000);
  await db.seed({ reviews: true }); // HSK 1 words: their stroke files are precached
  await page.goto("/");
  await waitForOffline(page);

  await context.setOffline(true);
  const checkMissing = onlyRecordingsMissing(page, consoleErrors);
  await page.reload();
  await expectToday(page, 5, 0);
  await page.getByRole("button", { name: "Start writing" }).click();
  const grid = page.getByTestId("writing-grid");
  await writeCharacter(page, grid, "老");
  await writeCharacter(page, grid, "师");
  const result = page.getByRole("region", { name: "Result" });
  // The character table (breakdown) comes from the precache too.
  await expect(result.getByText("old, aged; experienced")).toBeVisible();
  await result.getByRole("button", { name: /^Good/ }).click();
  await expect(page.getByRole("heading", { name: "student" })).toBeVisible();
  expect(await db.sessionLogs()).toEqual([expect.objectContaining({ finalGrade: "good" })]);
  checkMissing();
});

test("a recording heard once plays again with the network off; a word whose recording was never fetched is said in the device voice (AC40)", async ({
  page,
  db,
  context,
  consoleErrors,
}) => {
  test.setTimeout(180_000);
  await listen(page);
  await db.seed({ reviews: true });
  await page.goto("/");
  await waitForOffline(page);
  const grid = page.getByTestId("writing-grid");
  const result = page.getByRole("region", { name: "Result" });
  await page.getByRole("button", { name: "Start writing" }).click();
  await writeCharacter(page, grid, "老");
  await writeCharacter(page, grid, "师");
  await expect.poll(() => heard(page)).toEqual(["老师 starts", "老师 ends"]);
  // Workbox answers first and writes the cache in the background: wait for the write.
  const pack = (hanzi: string, pinyin: string) => packUrl(hanzi, pinyin).replace("**", "");
  expect(pack("学生", "xuésheng")).not.toBe(pack("老师", "lǎoshī")); // or 学生's would be kept too
  const cached = (url: string) => page.evaluate(async (u) => (await caches.match(u)) !== undefined, url);
  await expect.poll(() => cached(pack("老师", "lǎoshī"))).toBe(true);
  expect(await cached(pack("学生", "xuésheng"))).toBe(false);
  await page.getByRole("button", { name: "Leave session" }).click(); // 老师 is still due

  await context.setOffline(true);
  const checkMissing = onlyRecordingsMissing(page, consoleErrors);
  await page.reload();
  await page.getByRole("button", { name: "Start writing" }).click();
  await writeCharacter(page, grid, "老");
  await writeCharacter(page, grid, "师");
  await expect.poll(() => heard(page)).toEqual(["老师 starts", "老师 ends"]);
  await result.getByRole("button", { name: /^Good/ }).click();
  await writeCharacter(page, grid, "学");
  await writeCharacter(page, grid, "生");
  await expect
    .poll(async () => (await heard(page)).slice(2))
    .toEqual(["学生 said by Tingting zh-CN starts", "学生 said by Tingting zh-CN ends"]);
  checkMissing();
});

// Two characters with stroke data that no HSK word uses: not precached.
const strokeDir = dirname(createRequire(import.meta.url).resolve("hanzi-writer-data/package.json"));
const data = resolve(import.meta.dirname, "../public/data");
const precached = new Set(
  hskCharacters(
    HSK_LEVELS.map((n) => JSON.parse(readFileSync(join(data, `hsk-${n}.json`), "utf8")) as HskWord[]),
  ),
);
const [usedOnline, neverUsed] = readdirSync(strokeDir)
  .filter((f) => f.endsWith(".json") && f !== "package.json")
  .map((f) => f.slice(0, -".json".length))
  .filter((c) => !precached.has(c))
  .map((c) => `strokes/${encodeURIComponent(c)}.json`);

test("stroke files of other characters and dictionary shards are kept once used, and only then", async ({
  page,
  context,
  consoleErrors,
}) => {
  test.setTimeout(180_000);
  await page.goto("/");
  await waitForOffline(page);
  const fetchOk = (url: string) =>
    page.evaluate(
      (u) =>
        fetch(u).then(
          (r) => r.ok,
          () => false,
        ),
      url,
    );
  expect(await fetchOk(`/${usedOnline}`)).toBe(true);
  expect(await fetchOk("/data/cedict/0.json")).toBe(true);
  // Workbox answers first and writes the cache in the background: wait for the writes.
  const cached = (url: string) => page.evaluate(async (u) => (await caches.match(u)) !== undefined, url);
  await expect.poll(() => cached(`/${usedOnline}`)).toBe(true);
  await expect.poll(() => cached("/data/cedict/0.json")).toBe(true);

  await context.setOffline(true);
  expect(await fetchOk(`/${usedOnline}`)).toBe(true);
  expect(await fetchOk("/data/cedict/0.json")).toBe(true);
  expect(await fetchOk(`/${neverUsed}`)).toBe(false);
  expect(await fetchOk("/data/cedict/1.json")).toBe(false);
  // The browser logs the deliberate offline failures.
  consoleErrors.length = 0;
});

test("with the app installed, the licence files open offline as themselves, and the host's 404 page is not precached", async ({
  page,
  context,
}) => {
  test.setTimeout(180_000);
  await page.goto("/");
  await waitForOffline(page);
  // 404.html is the host's page: how a host answers it must not be able to fail the precache.
  const cached = (url: string) =>
    page.evaluate(async (u) => (await caches.match(u, { ignoreSearch: true })) !== undefined, url);
  expect(await cached("/index.html")).toBe(true);
  // Workbox downloads them one at a time: 4,100 files took about 7 minutes on the real host.
  const files = await page.evaluate(async () => {
    const names = (await caches.keys()).filter((k) => k.includes("precache"));
    return (await Promise.all(names.map(async (k) => (await caches.open(k)).keys()))).flat().length;
  });
  expect(files).toBeGreaterThan(128);
  expect(files).toBeLessThan(200);
  expect(await cached("/404.html")).toBe(false);
  // The fonts are the app's own, so offline looks the same.
  const fonts = await page.evaluate(async () => {
    const urls = await Promise.all(
      (await caches.keys()).map(async (k) => (await (await caches.open(k)).keys()).map((r) => r.url)),
    );
    return urls.flat().filter((u) => u.includes(".woff2")).length;
  });
  expect(fonts).toBe(4);
  // The service worker answers page loads with the app; the licence files must be themselves,
  // offline too.
  await context.setOffline(true);
  await page.goto("/strokes/ARPHICPL.TXT");
  await expect(page.getByText("ARPHIC PUBLIC LICENSE").first()).toBeVisible();
  await page.goto("/data/LICENSES.txt");
  await expect(page.getByText("Open Spaced Repetition").first()).toBeVisible();
});
