import { readFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { extname, resolve } from "node:path";
import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures.ts";
import { waitForOffline } from "./strokes.ts";

// A deploy reaches browsers that already have the app. Released from a server of this test's own, on an
// origin of its own, since the shared one can't change its files while other tests use it.
test.use({ serviceWorkers: "allow" });

declare global {
  interface Window {
    /** Another service worker took over since this page loaded. */
    __takenOver?: boolean;
  }
}

const DIST = resolve(import.meta.dirname, "../dist-e2e");
const TYPES: Record<string, string> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".webmanifest": "application/manifest+json",
};

/** The build as release `n`: the same files, but the page names its release and the precache lists that page. */
async function fileOf(path: string, n: number): Promise<Buffer | string> {
  const file = await readFile(resolve(DIST, `.${path}`));
  if (path === "/index.html") return `${file.toString()}<meta name="release" content="${n}">`;
  if (path !== "/sw.js") return file;
  const sw = file.toString();
  const listed = sw.replace(/(url:"index\.html",revision:")[^"]+/, `$1release-${n}`);
  if (listed === sw) throw new Error("index.html isn't in sw.js's precache list");
  return listed;
}

let server: Server;
let release = 1;
let origin = "";

test.beforeEach(async () => {
  release = 1;
  server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url ?? "/", "http://localhost").pathname);
    const name = path === "/" ? "/index.html" : path;
    fileOf(name, release).then(
      (body) => {
        // As the host answers: always check for a newer file.
        res.setHeader("cache-control", "public, max-age=0, must-revalidate");
        res.setHeader("content-type", TYPES[extname(name)] ?? "application/octet-stream");
        res.end(body);
      },
      (e: unknown) => res.writeHead(404).end(String(e)),
    );
  });
  await new Promise<void>((listening) => server.listen(0, "localhost", listening));
  origin = `http://localhost:${(server.address() as AddressInfo).port}`;
});

test.afterEach(async () => {
  server.closeAllConnections();
  await new Promise((closed) => server.close(closed));
});

const shown = (page: Page) => page.locator('meta[name="release"]').getAttribute("content");

test("a new release takes over while the app is open, without a reload, and the next load shows it", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => {
    navigator.serviceWorker.addEventListener("controllerchange", () => (window.__takenOver = true));
  });
  await page.goto(origin);
  await waitForOffline(page);
  expect(await shown(page)).toBe("1");

  release = 2;
  // The app comes from the device, so the first load after a release still shows the old one, and finds the new.
  await page.reload();
  expect(await shown(page)).toBe("1");
  // The old page stays as it is: a word being written isn't lost.
  await expect.poll(() => page.evaluate(() => window.__takenOver), { timeout: 20_000 }).toBe(true);
  await expect(page.getByRole("button", { name: "Start HSK 1" })).toBeVisible();
  expect(await shown(page)).toBe("1");

  await page.reload();
  expect(await shown(page)).toBe("2");
});
