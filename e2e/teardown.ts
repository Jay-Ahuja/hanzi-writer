import fs from "node:fs";
import path from "node:path";

/**
 * Data lives in each test's browser context, which Playwright throws away, so there is no
 * database file to delete. Remove the e2e build instead: it contains test hooks and must
 * never be deployed.
 */
export default function teardown() {
  if (process.env.E2E_BASE_URL) return;
  fs.rmSync(path.resolve(import.meta.dirname, "..", "dist-e2e"), { recursive: true, force: true });
}
