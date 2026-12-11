// Copy Make Me a Hanzi stroke data (the hanzi-writer-data package: simplified and traditional,
// ~9,500 characters) to public/strokes/, which is gitignored. Runs before dev, build and e2e.
// Skips the copy when the package version hasn't changed since the last one.
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const pkgJson = require.resolve("hanzi-writer-data/package.json");
const src = dirname(pkgJson);
const dest = "public/strokes";
const stamp = join(dest, ".version");
const version = (JSON.parse(readFileSync(pkgJson, "utf8")) as { version: string }).version;

if (existsSync(stamp) && readFileSync(stamp, "utf8") === version) process.exit(0);
mkdirSync(dest, { recursive: true });
cpSync(src, dest, {
  recursive: true,
  filter: (from) =>
    from === src || (from.endsWith(".json") && from !== pkgJson) || from.endsWith("ARPHICPL.TXT"),
});
writeFileSync(stamp, version);
console.log(`Copied hanzi-writer-data ${version} stroke files to ${dest}/`);
