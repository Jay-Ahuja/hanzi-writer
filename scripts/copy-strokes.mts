// Copy Make Me a Hanzi stroke data (the hanzi-writer-data package: simplified and traditional,
// ~9,500 characters) to public/strokes/, which is gitignored. Runs before dev, build and e2e.
// Also packs the HSK characters' files into public/strokes/packs/ for the offline download (lib/precache.ts).
// Skips the copy when the package version hasn't changed since the last one.
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { HSK_LEVELS, type HskWord } from "../src/domain/hsk.ts";
import { hskCharacters, strokePacks } from "./lib/precache.ts";

const require = createRequire(import.meta.url);
const pkgJson = require.resolve("hanzi-writer-data/package.json");
const src = dirname(pkgJson);
const dest = "public/strokes";
const stamp = join(dest, ".version");
const version = (JSON.parse(readFileSync(pkgJson, "utf8")) as { version: string }).version;

if (!existsSync(stamp) || readFileSync(stamp, "utf8") !== version) {
  mkdirSync(dest, { recursive: true });
  cpSync(src, dest, {
    recursive: true,
    filter: (from) =>
      from === src || (from.endsWith(".json") && from !== pkgJson) || from.endsWith("ARPHICPL.TXT"),
  });
  writeFileSync(stamp, version);
  console.log(`Copied hanzi-writer-data ${version} stroke files to ${dest}/`);
}

// Every time: the packs also depend on the HSK lists.
const levels = HSK_LEVELS.map(
  (n) => JSON.parse(readFileSync(`public/data/hsk-${n}.json`, "utf8")) as HskWord[],
);
mkdirSync(join(dest, "packs"), { recursive: true });
for (const [n, chars] of strokePacks(hskCharacters(levels)).entries()) {
  const files = chars.map(
    (c) => `${JSON.stringify(c)}:${readFileSync(join(src, `${c}.json`), "utf8").trim()}`,
  );
  writeFileSync(join(dest, "packs", `${n}.json`), `{${files.join(",")}}`);
}
