import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "vitest/config";

const noUserState = join(tmpdir(), "vitest-no-user-state");

export default defineConfig({
  test: {
    // The slowest tests (recognition, shipped data) take seconds alone, and passed the default 5 s when
    // e2e or another checkout kept the machine busy.
    testTimeout: 20_000,
    // Run tests in a non-UTC zone so UTC-vs-local date bugs fail here and in CI (which runs in UTC).
    // Per-user state points at a folder that does not exist, so a test that reads the developer's own
    // config fails on every machine instead of only in CI.
    env: {
      TZ: "America/New_York",
      APPDATA: noUserState,
      LOCALAPPDATA: noUserState,
      HOME: noUserState,
      USERPROFILE: noUserState,
      XDG_CONFIG_HOME: noUserState,
    },
    environment: "node",
    include: ["src/**/*.test.{ts,tsx}", "scripts/**/*.test.ts"],
  },
});
