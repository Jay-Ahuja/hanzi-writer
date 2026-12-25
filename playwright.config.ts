import { defineConfig, devices } from "@playwright/test";
import { createHash } from "node:crypto";

// The app keeps its data in the browser's IndexedDB, and every test gets a brand-new
// browser context, so every test starts with its own empty database. The `db` fixture
// (e2e/fixtures.ts) also clears it explicitly before each test.
// Each checkout gets its own port, from its folder's path, so worktrees can run e2e side by side. Fixed, not
// a free one: Playwright reads this file again in every worker.
const PORT = Number(
  process.env.E2E_PORT ??
    20_000 +
      (createHash("sha256")
        .update(import.meta.dirname)
        .digest()
        .readUInt32BE() %
        10_000),
);
// Live mode: E2E_BASE_URL=https://your-app.example npm run e2e -- --grep @live
// Tests a deployed site: no local server, and only tests tagged @live (read-only, no seeding).
const LIVE_URL = process.env.E2E_BASE_URL;
// E2E builds go to their own folder, so a build with test hooks is never deployed by mistake.
const OUT_DIR = "dist-e2e";

export default defineConfig({
  testDir: "e2e",
  // Playwright empties outputDir at the start of every run. Keeping it off
  // test-results/ means the screenshots a reviewer is pointed at still exist.
  outputDir: "test-results/pw-output",
  // Against a deployed site, ONLY @live tests may run, even if someone forgets --grep.
  grep: LIVE_URL ? /@live/ : undefined,
  globalTeardown: "./e2e/teardown.ts",
  fullyParallel: true, // each test has its own browser context, so its own IndexedDB
  // Stops a run that hangs or crawls. If it trips, check the machine's load first (Gotchas).
  globalTimeout: Number(process.env.E2E_GLOBAL_TIMEOUT ?? 15 * 60_000),
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: LIVE_URL ?? `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    // The service worker precaches ~12 MB of stroke files; only e2e/offline.spec.ts allows it.
    serviceWorkers: "block",
    // Bundled Chromium by default. Set PW_CHANNEL=chrome to use an installed Chrome
    // (see Gotchas: browser download blocked in some environments).
    channel: process.env.PW_CHANNEL || undefined,
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: LIVE_URL
    ? undefined
    : {
        // --bypass-lock: Vite refuses a second preview of one project; this one has its own folder and port.
        command: `node scripts/copy-strokes.mts && vite build --outDir ${OUT_DIR} && vite preview --outDir ${OUT_DIR} --port ${PORT} --strictPort --bypass-lock`,
        url: `http://localhost:${PORT}`,
        reuseExistingServer: false, // never test against a stale server
        timeout: 180_000,
        env: { VITE_E2E: "1" },
      },
});
