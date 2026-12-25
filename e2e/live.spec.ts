import { test, expect, expectToday } from "./fixtures.ts";
import { onlyRecordingsMissing } from "./sound.ts";
import { passIntro, waitForOffline, writeCharacter } from "./strokes.ts";
import type { Page } from "@playwright/test";

// Safe to run against the deployed site (E2E_BASE_URL): all data is in this test's own throwaway
// browser, and the site has no server to write to. The db fixture is off there, so no seeding.
test.use({ serviceWorkers: "allow" });

const FIRST = "爱"; // the first HSK 1 word (public/data/hsk-1.json)

async function startHsk1(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start HSK 1" }).click();
  await expectToday(page, 0, 10);
}

/** Study's first new word, watched, traced, written from memory and graded. */
async function writeFirstWord(page: Page) {
  await page.getByRole("button", { name: "Start writing" }).click();
  const grid = page.getByTestId("writing-grid");
  await passIntro(page, grid, FIRST);
  await writeCharacter(page, grid, FIRST);
  const result = page.getByRole("region", { name: "Result" });
  await expect(result.getByText(/^radical/)).toBeVisible(); // the character table loaded
  await result.getByRole("button", { name: /^Good/ }).click();
  await expect(grid).toHaveAccessibleName(/character 1 of 2$/); // on to the next word, 爱好
}

test(
  "start HSK 1, write its first word, and the review is still there after a reload",
  { tag: "@live" },
  async ({ page }) => {
    test.setTimeout(90_000);
    await startHsk1(page);
    const recording = page.waitForResponse(/\/data\/audio\/\w+\.bin$/); // the word's, while it is written
    await writeFirstWord(page);
    expect((await recording).ok()).toBe(true);
    await page.reload();
    await page.getByRole("button", { name: "Stats" }).click();
    await expect(page.getByText("review today").locator("..")).toContainText("1");
  },
);

test(
  "after the first visit finishes downloading, the app opens and a new word works offline",
  { tag: "@live" },
  async ({ page, context, consoleErrors }) => {
    test.setTimeout(240_000);
    await startHsk1(page);
    await waitForOffline(page);
    await context.setOffline(true);
    const checkMissing = onlyRecordingsMissing(page, consoleErrors);
    await page.reload();
    await expectToday(page, 0, 10);
    await writeFirstWord(page);
    checkMissing();
  },
);

test(
  "the host answers 404 for a missing file, never the app, and asks not to be indexed",
  { tag: "@live" },
  async ({ request }) => {
    test.skip(
      !process.env.E2E_BASE_URL,
      "Cloudflare's own behaviour (404.html, _headers); vite preview has neither",
    );
    const home = await request.get("/");
    expect(home.status()).toBe(200);
    expect(home.headers()["x-robots-tag"]).toContain("noindex");
    expect((await request.get(`/strokes/${encodeURIComponent(FIRST)}.json`)).status()).toBe(200);
    expect((await request.get("/strokes/missing.json")).status()).toBe(404);
    const licence = await request.get("/strokes/ARPHICPL.TXT");
    expect(await licence.text()).toContain("ARPHIC PUBLIC LICENSE");
    expect(await (await request.get("/sw.js")).text()).not.toContain("404.html");
  },
);
