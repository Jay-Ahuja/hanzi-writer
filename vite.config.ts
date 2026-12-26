import react from "@vitejs/plugin-react";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import { STROKE_PACKS, strokeFromPack } from "./scripts/lib/precache.ts";

// Precached under a revision, so an update downloads only what changed. Packs and shapes are written by
// scripts/copy-strokes.mts, which runs before dev and build.
const revisioned = (url: string) => ({
  url,
  revision: createHash("md5")
    .update(readFileSync(`public/${url}`))
    .digest("hex"),
});
const strokeFiles = [
  "strokes/ARPHICPL.TXT",
  "strokes/shapes.json", // what freehand writing is recognised with
  ...Array.from({ length: STROKE_PACKS }, (_, n) => `strokes/packs/${n}.json`),
];

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    // Offline PWA (spec: offline, decision #41; AC19). Precache: the app shell, HSK lists, the
    // character table, the index of recordings and the strokes of every HSK character, in packs.
    // Cached on first use: CC-CEDICT shards, other characters' stroke files and packs of recordings
    // (spec 02 #5, AC40). Not active on the dev server.
    VitePWA({
      registerType: "autoUpdate",
      injectRegister: "script-defer",
      manifest: {
        name: "Morning Ink",
        short_name: "Morning Ink",
        description: "Write Chinese words by hand, with spaced repetition.",
        display: "standalone",
        start_url: "/",
        background_color: "#003087",
        theme_color: "#003087",
        icons: [
          { src: "icons/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icons/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        // Control the page on the first visit too, so what it fetches is cached from the start.
        clientsClaim: true,
        // A new version takes over at once. Without it, it waits until every tab with the app is closed,
        // and reloading never shows it. The plugin sets this only when `injectRegister` is left out.
        skipWaiting: true,
        globPatterns: [
          "**/*.{js,css,html,svg,png,webmanifest,woff2}",
          "data/hsk-*.json",
          "data/characters.json",
          "data/LICENSES.txt",
          // Which recording says which word; it changes with the packs, so it updates with the app.
          "data/audio/index.json",
        ],
        // 404.html is the host's, not the app's; it must not be able to fail the all-or-nothing precache.
        globIgnores: ["strokes/**", "data/cedict/**", "404.html"],
        // Page loads get the app, except files opened by themselves (About links the stroke licence).
        navigateFallbackDenylist: [/^\/strokes\//, /^\/data\//],
        additionalManifestEntries: strokeFiles.map(revisioned),
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.startsWith("/strokes/"),
            handler: "CacheFirst",
            options: {
              cacheName: "strokes",
              expiration: { maxEntries: 2000 },
              // HSK characters come from the precached packs.
              plugins: [{ cachedResponseWillBeUsed: strokeFromPack }],
            },
          },
          {
            urlPattern: ({ url }) => url.pathname.startsWith("/data/cedict/"),
            handler: "CacheFirst",
            options: { cacheName: "cedict", expiration: { maxEntries: 64 } },
          },
          {
            // Packs are named after their content, so a kept one is never out of date. No limit: all
            // of them are about 40 MB, and a pack dropped from the cache would leave its words silent
            // offline.
            urlPattern: ({ url }) => url.pathname.startsWith("/data/audio/") && url.pathname.endsWith(".bin"),
            handler: "CacheFirst",
            options: { cacheName: "audio" },
          },
        ],
      },
    }),
  ],
});
