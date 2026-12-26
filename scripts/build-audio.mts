// npm run data:audio: write the recordings the app ships (spec 02) to public/data/audio/ (committed):
//   index.json   which recording says which word (src/domain/recording.ts)
//   <hash>.bin   packs of audio-cmn's 24 kbit/s MP3s (words and syllables), unchanged, joined end to end
// audio-cmn is fetched with git into .data-cache/ (gitignored) at a pinned commit, only the folders used.
// Packs only grow: clips already in a committed pack stay there, and the rest go in new packs
// (packClips), so a rebuild never changes a pack that is committed or cached on a device.
// Ambiguous recordings get keys only once a person has heard them: scripts/data/checked-readings.json,
// written with the page this build leaves in .data-cache/listen.html.
// Run after `npm run data:build`: it reads the HSK lists and that build's copy of CC-CEDICT.
// Sources and licences: public/data/SOURCES.md.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { HSK_LEVELS, type HskWord } from "../src/domain/hsk.ts";
import { recordingKey, type RecordingIndex } from "../src/domain/recording.ts";
import { listenPage } from "./lib/listenPage.ts";
import {
  chooseClips,
  packClips,
  syllableOfFile,
  wordOfFile,
  type CheckedReadings,
} from "./lib/recordings.ts";

const REPO = "https://github.com/hugolpz/audio-cmn.git";
const COMMIT = "3b48e380c5eb5d23c1d3d815d52c182a812c81c8";
const FOLDER = "24k-abr/hsk";
const SYLLABLES = "24k-abr/syllabs";
const CHECKED = join("scripts", "data", "checked-readings.json");
const LISTEN = join(".data-cache", "listen.html");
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
git("sparse-checkout", "set", "--no-cone", `/${FOLDER}/`, `/${SYLLABLES}/`);
git("fetch", "--quiet", "--depth=1", "--filter=blob:none", "origin", COMMIT);
git("checkout", "--quiet", "--force", COMMIT);

const files = new Map<string, string>();
for (const name of readdirSync(join(CACHE, FOLDER))) {
  const word = wordOfFile(name);
  if (word) files.set(word, join(CACHE, FOLDER, name));
}
const syllableFiles = new Map<string, string>();
for (const name of readdirSync(join(CACHE, SYLLABLES))) {
  const pinyin = syllableOfFile(name);
  if (pinyin) syllableFiles.set(pinyin, join(CACHE, SYLLABLES, name));
}
const levels = HSK_LEVELS.map(
  (n) => JSON.parse(readFileSync(`public/data/hsk-${n}.json`, "utf8")) as HskWord[],
);
const checked = JSON.parse(readFileSync(CHECKED, "utf8")) as CheckedReadings;
const { clips, ambiguous, unknown, toCheck } = chooseClips(
  [...files.keys()],
  levels,
  readFileSync(CEDICT, "utf8").split("\n"),
  {
    syllables: [...syllableFiles.keys()],
    checked,
  },
);
// The rules come first: a word heard but no longer ambiguous, or a character's reading a syllable
// already says, keeps the recording the rules give it.
const unused = Object.keys(checked).filter((word) => !toCheck.some((c) => c.word === word));
if (unused.length) console.warn(`${CHECKED}: not needed any more, so not used: ${unused.join(", ")}`);
const earlierIndex = join(OUT, "index.json");
const earlier = existsSync(earlierIndex)
  ? (() => {
      const index = JSON.parse(readFileSync(earlierIndex, "utf8")) as RecordingIndex;
      return { index, files: new Map(index.packs.map((name) => [name, readFileSync(join(OUT, name))])) };
    })()
  : undefined;
const { index, files: packs } = packClips(
  clips.map((c) => ({
    keys: c.keys,
    bytes: readFileSync("word" in c ? files.get(c.word)! : syllableFiles.get(c.syllable)!),
  })),
  earlier,
);

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
for (const [name, bytes] of packs) writeFileSync(join(OUT, name), bytes);
writeFileSync(join(OUT, "index.json"), JSON.stringify(index));

// The page for hearing what the rest say, next to the recordings it plays.
const fileNames = new Map([...files].map(([word, path]) => [word, relative(".data-cache", path)]));
writeFileSync(
  LISTEN,
  listenPage(toCheck, checked, (word) => fileNames.get(word)!.split("/").map(encodeURIComponent).join("/")),
);

const total = [...packs.values()].reduce((n, b) => n + b.length, 0);
const added = [...packs.keys()].filter((name) => !earlier?.files.has(name)).length;
const bySyllable = clips.filter((c) => "syllable" in c).length;
console.log(
  `${clips.length} recordings (${bySyllable} of them syllables) in ${packs.size} packs, ${added} new (${(total / 1e6).toFixed(1)} MB), ${Object.keys(index.clips).length} keys.`,
  `Left out: ${ambiguous.length} words with several readings, ${unknown.length} in neither list (${unknown.join(", ")}).`,
  `${toCheck.length} recordings wait for a person to hear them (${toCheck.filter((c) => c.hsk).length} HSK words): open ${LISTEN}.`,
);
for (const [i, words] of levels.entries()) {
  const has = words.filter((w) => index.clips[recordingKey(w.s, w.p)]).length;
  console.log(`HSK ${i === 6 ? "7–9" : i + 1}: ${has} of ${words.length} words have a recording`);
}
