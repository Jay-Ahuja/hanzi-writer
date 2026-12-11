import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Run tests in a non-UTC zone so UTC-vs-local date bugs fail here and in CI (which runs in UTC).
    env: { TZ: "America/New_York" },
    environment: "node",
    include: ["src/**/*.test.{ts,tsx}", "scripts/**/*.test.ts"],
  },
});
