import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import { HSK_LEVELS, type HskWord } from "./src/domain/hsk.ts";
import { hskStrokeFiles } from "./scripts/lib/precache.ts";

// Stroke files change only with the hanzi-writer-data package, so its version is their revision.
const require = createRequire(import.meta.url);
const strokesVersion = (require("hanzi-writer-data/package.json") as { version: string }).version;
const hskLevels = HSK_LEVELS.map(
  (n) => JSON.parse(readFileSync(`public/data/hsk-${n}.json`, "utf8")) as HskWord[],
);

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    // Offline PWA (spec: offline, decision #41; AC19). Precache: the app shell, HSK lists, the
    // character table and the stroke files of every HSK character. Cached on first use: CC-CEDICT
    // shards and other characters' stroke files. Not active on the dev server.
    VitePWA({
      registerType: "autoUpdate",
      injectRegister: "script-defer",
      manifest: {
        name: "Hanzi Writer",
        short_name: "Hanzi Writer",
        description: "Write Chinese words stroke by stroke, with spaced repetition.",
        display: "standalone",
        start_url: "/",
        background_color: "#ffffff",
        theme_color: "#2f5fd0",
        icons: [
          { src: "icons/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icons/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        // Control the page on the first visit too, so what it fetches is cached from the start.
        clientsClaim: true,
        globPatterns: [
          "**/*.{js,css,html,svg,png,webmanifest}",
          "data/hsk-*.json",
          "data/characters.json",
          "data/LICENSES.txt",
        ],
        // 404.html is the host's, not the app's; it must not be able to fail the all-or-nothing precache.
        globIgnores: ["strokes/**", "data/cedict/**", "404.html"],
        // Page loads get the app, except files opened by themselves (About links the stroke licence).
        navigateFallbackDenylist: [/^\/strokes\//, /^\/data\//],
        additionalManifestEntries: ["strokes/ARPHICPL.TXT", ...hskStrokeFiles(hskLevels)].map((url) => ({
          url,
          revision: strokesVersion,
        })),
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.startsWith("/strokes/"),
            handler: "CacheFirst",
            options: { cacheName: "strokes", expiration: { maxEntries: 2000 } },
          },
          {
            urlPattern: ({ url }) => url.pathname.startsWith("/data/cedict/"),
            handler: "CacheFirst",
            options: { cacheName: "cedict", expiration: { maxEntries: 64 } },
          },
        ],
      },
    }),
  ],
});
