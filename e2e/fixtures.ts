import { test as base, expect } from "@playwright/test";
import type { E2eDump } from "../src/dev/testHooks.ts";

/** Data helpers that run inside the page, through the app's own Dexie schema (src/dev/testHooks.ts). */
export interface Db {
  seed(): Promise<void>;
  reset(): Promise<void>;
  /** Saved cards and review logs, read through the app's own schema. */
  dump(): Promise<E2eDump>;
  /** Delete one card by its word, behind the app's back. */
  deleteCard(hanzi: string): Promise<void>;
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
      await page.goto("/");
      const hooks = () =>
        page.evaluate(() => {
          if (!window.__e2e) throw new Error("window.__e2e missing: is this an e2e build (VITE_E2E=1)?");
        });
      await hooks();
      await page.evaluate(() => window.__e2e!.reset());
      await provide({
        seed: () => page.evaluate(() => window.__e2e!.seed()),
        reset: () => page.evaluate(() => window.__e2e!.reset()),
        dump: () => page.evaluate(() => window.__e2e!.dump()),
        deleteCard: (hanzi) => page.evaluate((h) => window.__e2e!.deleteCard(h), hanzi),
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
