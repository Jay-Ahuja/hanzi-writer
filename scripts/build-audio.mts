// npm run data:audio: write the recordings the app ships (spec 02) to public/data/audio/ (committed):
//   index.json   which recording says which word (src/domain/recording.ts)
//   <hash>.bin   packs of audio-cmn's 24 kbit/s MP3s, unchanged, joined end to end
// audio-cmn is fetched with git into .data-cache/ (gitignored) at a pinned commit, only the folder used.
// Run after `npm run data:build`: it reads the HSK lists and that build's copy of CC-CEDICT.
// Sources and licences: public/data/SOURCES.md.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { HSK_LEVELS, type HskWord } from "../src/domain/hsk.ts";
import { chooseClips, packClips, wordOfFile } from "./lib/recordings.ts";

const REPO = "https://github.com/hugolpz/audio-cmn.git";
const COMMIT = "3b48e380c5eb5d23c1d3d815d52c182a812c81c8";
const FOLDER = "24k-abr/hsk";
const CACHE = join(".data-cache", "audio-cmn");
const CEDICT = join(".data-cache", "cedict.txt");
const OUT = join("public", "data", "audio");

if (!existsSync(CEDICT)) throw new Error(`${CEDICT} is missing: run npm run data:build first`);

const git = (...args: string[]) => execFileSync("git", ["-C", CACHE, ...args], { encoding: "utf8" }).trim();
if (!existsSync(join(CACHE, ".git"))) {
  console.log(`Fetching ${REPO} (${FOLDER})`);
  mkdirSync(CACHE, { recursive: true });
  git("init", "--quiet");
  git("remote", "add", "origin", REPO);
}
git("sparse-checkout", "set", "--no-cone", `/${FOLDER}/`);
git("fetch", "--quiet", "--depth=1", "--filter=blob:none", "origin", COMMIT);
git("checkout", "--quiet", "--force", COMMIT);

const files = new Map<string, string>();
for (const name of readdirSync(join(CACHE, FOLDER))) {
  const word = wordOfFile(name);
  if (word) files.set(word, join(CACHE, FOLDER, name));
}
const levels = HSK_LEVELS.map(
  (n) => JSON.parse(readFileSync(`public/data/hsk-${n}.json`, "utf8")) as HskWord[],
);
const { clips, ambiguous, unknown } = chooseClips(
  [...files.keys()],
  levels,
  readFileSync(CEDICT, "utf8").split("\n"),
);
const { index, files: packs } = packClips(
  clips.map(({ word, keys }) => ({ keys, bytes: readFileSync(files.get(word)!) })),
);

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
for (const [name, bytes] of packs) writeFileSync(join(OUT, name), bytes);
writeFileSync(join(OUT, "index.json"), JSON.stringify(index));

const total = [...packs.values()].reduce((n, b) => n + b.length, 0);
console.log(
  `${clips.length} recordings in ${packs.size} packs (${(total / 1e6).toFixed(1)} MB), ${Object.keys(index.clips).length} keys.`,
  `Left out: ${ambiguous.length} with several readings, ${unknown.length} in neither list (${unknown.join(", ")}).`,
);
for (const [i, words] of levels.entries()) {
  const has = words.filter((w) => clips.some((c) => c.word === w.s)).length;
  console.log(`HSK ${i === 6 ? "7–9" : i + 1}: ${has} of ${words.length} words have a recording`);
}
