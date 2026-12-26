import { test as base, expect, type Page } from "@playwright/test";
import type { E2eDump } from "../src/dev/testHooks.ts";
import type { SeedOptions } from "../src/db/seed.ts";
import { fakeSpeech } from "./sound.ts";

/** Data helpers that run inside the page, through the app's own Dexie schema (src/dev/testHooks.ts). */
export interface Db {
  /** Sample deck of 5 new words, or with `{ reviews: true }` 5 learned words due for review. */
  seed(options?: SeedOptions): Promise<void>;
  reset(): Promise<void>;
  /** Saved cards and review logs, read through the app's own schema. */
  dump(): Promise<E2eDump>;
  /** Review logs written in the last day: this session's, not the week-old ones `seed({ reviews: true })` adds. */
  sessionLogs(): Promise<E2eDump["reviewLogs"]>;
  /** Delete one card by its word, behind the app's back. */
  deleteCard(hanzi: string): Promise<void>;
  /** Put back a card removed by deleteCard. */
  restoreCard(hanzi: string): Promise<void>;
  /** Give a card (by its word) a context note. */
  setContextNote(hanzi: string, note: string): Promise<void>;
  /** Close the app's database so its reads and writes fail, until openDb. */
  closeDb(): Promise<void>;
  openDb(): Promise<void>;
  /** Hold a write lock on one table, so a write to it stays in flight until releaseTable. */
  holdTable(table: "reviewLogs" | "settings"): Promise<void>;
  releaseTable(): Promise<void>;
}

/**
 * `db`: the page's IndexedDB, reached through the app's own code. Automatic: EVERY test
 * starts on "/" with an empty database, whether or not it asks for `db`, so tests never
 * depend on run order. Call `db.seed()` for sample data, then reload.
 * `consoleErrors`: fails the test if the page logs a console error.
 */
export const test = base.extend<{ db: Db; consoleErrors: string[] }>({
  db: [
    async ({ page }, provide) => {
      if (process.env.E2E_BASE_URL) {
        // Live mode: never touch any database. A @live test that asks for `db` fails loudly.
        await provide(
          new Proxy({} as Db, {
            get() {
              throw new Error("The db fixture is disabled against a deployed site (E2E_BASE_URL).");
            },
          }),
        );
        return;
      }
      // Silent, and no device voice, unless a test gives it some (sound.ts `listen`).
      await fakeSpeech(page);
      await page.goto("/");
      // main.tsx installs the hooks after a dynamic import, which can finish after "load":
      // wait for them before every call (also after a test reloads the page).
      const ready = async () => {
        try {
          await page.waitForFunction(() => window.__e2e !== undefined, null, { timeout: 5_000 });
        } catch {
          throw new Error("window.__e2e missing after 5 s: is this an e2e build (VITE_E2E=1)?");
        }
      };
      await ready();
      await page.evaluate(() => window.__e2e!.reset());
      await provide({
        seed: async (options) => (await ready(), page.evaluate((o) => window.__e2e!.seed(o), options)),
        reset: async () => (await ready(), page.evaluate(() => window.__e2e!.reset())),
        dump: async () => (await ready(), page.evaluate(() => window.__e2e!.dump())),
        sessionLogs: async () => {
          await ready();
          const { reviewLogs } = await page.evaluate(() => window.__e2e!.dump());
          const dayAgo = Date.now() - 24 * 60 * 60 * 1000;
          return reviewLogs.filter((l) => new Date(l.reviewedAt).getTime() > dayAgo);
        },
        deleteCard: async (hanzi) => (
          await ready(),
          page.evaluate((h) => window.__e2e!.deleteCard(h), hanzi)
        ),
        restoreCard: async (hanzi) => (
          await ready(),
          page.evaluate((h) => window.__e2e!.restoreCard(h), hanzi)
        ),
        closeDb: async () => (await ready(), page.evaluate(() => window.__e2e!.closeDb())),
        openDb: async () => (await ready(), page.evaluate(() => window.__e2e!.openDb())),
        holdTable: async (table) => (await ready(), page.evaluate((t) => window.__e2e!.holdTable(t), table)),
        releaseTable: async () => (await ready(), page.evaluate(() => window.__e2e!.releaseTable())),
        setContextNote: async (hanzi, note) => (
          await ready(),
          page.evaluate(([h, n]) => window.__e2e!.setContextNote(h, n), [hanzi, note] as const)
        ),
      });
    },
    { auto: true },
  ],
  consoleErrors: [
    async ({ page }, provide) => {
      const errors: string[] = [];
      page.on("console", (m) => {
        if (m.type() === "error") errors.push(m.text());
      });
      page.on("pageerror", (e) => errors.push(e.message));
      await provide(errors);
      expect(errors, "console errors").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

/** What home says there is to do today. */
export async function expectToday(page: Page, due: number, fresh: number) {
  const today = page.getByRole("list", { name: "Today" }).getByRole("listitem");
  await expect(today).toHaveText([`${due} to review`, `${fresh} new today`]);
}

/** Home, by its tab: the main screens have no Back. */
export async function goHome(page: Page) {
  await page.getByRole("button", { name: "Learn", exact: true }).click();
}

/** Take a level's book off home's shelf: its deck is added. */
export async function addHskDeck(page: Page, level: string, script: "Simplified" | "Traditional") {
  await page.getByRole("group", { name: "Script" }).getByRole("button", { name: script }).click();
  await page.getByRole("button", { name: `Add ${level}`, exact: true }).click();
}

/** Open a deck's options on home: its prompt, Edit and Turn off. */
export async function openDeck(page: Page, name: string) {
  await page.getByRole("button", { name: `Options for ${name}` }).click();
}
