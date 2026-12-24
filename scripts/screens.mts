// npm run screens -- <path-and-query> <name> [--seed]
// Full-page screenshots of one page, for a reviewer, without a throwaway test or a hand-started
// server. Builds the e2e bundle (dist-e2e/, with test hooks so `?seed` works) if any source file
// is newer than it, serves it on a free port, and saves test-results/screenshots/<name>-<width>.png
// at each of the app's viewports. Each viewport gets a fresh browser context, so a fresh, empty
// IndexedDB; --seed loads the sample data first. test-results/screenshots/ is outside
// Playwright's outputDir, so `npm run e2e` doesn't empty it.
// Adapted from the template's reference scripts/screens.mjs (Next.js + SQLite) for Vite + IndexedDB.
import { chromium, type Browser } from "@playwright/test";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";

const OUT_DIR = "dist-e2e"; // the e2e bundle, never deployed
// The app's real viewports, as in e2e/screenshots.spec.ts.
const VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 820, height: 1180 },
  { width: 1280, height: 720 },
];

const args = process.argv.slice(2);
const seed = args.includes("--seed");
const [target, name] = args.filter((a) => a !== "--seed");
if (!target?.startsWith("/") || !name) {
  console.error(
    "Usage: npm run screens -- <path-and-query> <name> [--seed]   e.g. npm run screens -- / home --seed",
  );
  process.exit(1);
}

// Build when there's no build yet, or any file git knows about is newer than it.
const marker = `${OUT_DIR}/index.html`;
const builtAt = fs.existsSync(marker) ? fs.statSync(marker).mtimeMs : 0;
const sources = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], {
  encoding: "utf8",
})
  .split("\n")
  .filter((f) => f && fs.existsSync(f));
if (sources.some((f) => fs.statSync(f).mtimeMs > builtAt)) {
  console.log("Building…");
  execFileSync("node", ["scripts/copy-strokes.mts"], { stdio: "inherit" });
  execFileSync("npx", ["vite", "build", "--outDir", OUT_DIR], {
    stdio: "inherit",
    env: { ...process.env, VITE_E2E: "1" },
  });
}

const port = await new Promise<number>((resolve) => {
  const s = net.createServer().listen(0, () => {
    const { port } = s.address() as net.AddressInfo;
    s.close(() => resolve(port));
  });
});
const base = `http://localhost:${port}`;
// Own process group, so stopping it also stops whatever npx started.
const server = spawn(
  "npx",
  ["vite", "preview", "--outDir", OUT_DIR, "--port", String(port), "--strictPort", "--bypass-lock"],
  { detached: true, stdio: "ignore" },
);

let browser: Browser | undefined;
try {
  const deadline = Date.now() + 60_000;
  for (;;) {
    if (server.exitCode !== null) throw new Error(`the server exited (code ${server.exitCode})`);
    try {
      await fetch(base);
      break;
    } catch {
      if (Date.now() > deadline) throw new Error(`the server didn't answer on ${base} within 60s`);
      await new Promise((r) => setTimeout(r, 300));
    }
  }
  browser = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined });
  fs.mkdirSync("test-results/screenshots", { recursive: true });
  const url = new URL(target, base);
  if (seed) url.searchParams.set("seed", ""); // the app seeds before its first render
  for (const viewport of VIEWPORTS) {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const response = await page.goto(url.href, { waitUntil: "networkidle" });
    if (!response?.ok()) console.warn(`warning: ${target} answered ${response?.status()}`);
    for (const e of errors) console.warn(`warning: page error: ${e}`);
    const file = `test-results/screenshots/${name}-${viewport.width}.png`;
    await page.screenshot({ path: file, fullPage: true });
    console.log(file);
    await context.close();
  }
} finally {
  await browser?.close();
  if (server.exitCode === null) {
    const stopped = new Promise((r) => server.once("exit", r));
    try {
      process.kill(-server.pid!, "SIGTERM");
    } catch {
      // already stopped
    }
    await Promise.race([stopped, new Promise((r) => setTimeout(r, 5_000))]);
  }
}
