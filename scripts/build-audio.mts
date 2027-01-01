// npm run data:audio: write the recordings the app ships (spec 02) to public/data/audio/ (committed):
//   index.json   which recording says which word (src/domain/recording.ts)
//   <hash>.bin   packs of audio-cmn's 24 kbit/s MP3s (words and syllables), unchanged, joined end to end
// audio-cmn is fetched with git into .data-cache/ (gitignored) at a pinned commit, only the folders used.
// Packs only grow: clips already in a committed pack stay there, and the rest go in new packs
// (packClips), so a rebuild never changes a pack that is committed or cached on a device.
// HSK words no person has recorded are said by a computer voice: this build lists them in
// .data-cache/voice/words.json, scripts/computer-voice.py says and checks them, and the next run packs
// them last. A clip already in a committed pack is kept, so the voice is only needed for new words. A
// word whose clip a person finds wrong goes in scripts/data/computer-rejected.json.
// Ambiguous recordings get keys only once a person has heard them: scripts/data/checked-readings.json,
// written with the page this build leaves in .data-cache/listen.html.
// Run after `npm run data:build`: it reads the HSK lists and that build's copy of CC-CEDICT.
// Sources and licences: public/data/SOURCES.md.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { HSK_LEVELS, type HskWord } from "../src/domain/hsk.ts";
import { fromNumbered } from "../src/domain/pinyin.ts";
import { recordingKey, type RecordingIndex } from "../src/domain/recording.ts";
import { spoken, voicedClips, wordsToSay } from "./lib/computerVoice.ts";
import { parseCedict } from "./lib/cedict.ts";
import { FORMER_WORDS } from "./lib/hskOverrides.ts";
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
const VOICE = join(".data-cache", "voice");
const COMPUTER_VOICED = join("scripts", "data", "computer-voiced.json");
const COMPUTER_REJECTED = join("scripts", "data", "computer-rejected.json");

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
// And the characters a traditional card written before its word was corrected still has.
const inLists = new Set(levels.flat().map((w) => recordingKey(w.s, w.p)));
const sayable = [...levels, FORMER_WORDS.filter((w) => inLists.has(recordingKey(w.s, w.p)))];
const checked = JSON.parse(readFileSync(CHECKED, "utf8")) as CheckedReadings;
const cedict = readFileSync(CEDICT, "utf8").split("\n");
const { clips, ambiguous, unknown, toCheck } = chooseClips([...files.keys()], sayable, cedict, {
  syllables: [...syllableFiles.keys()],
  checked,
});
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

// Last, so that a person's recording always wins.
const dictionary = new Map<string, string[]>();
for (const { s, numbered } of parseCedict(cedict))
  dictionary.set(s, [...(dictionary.get(s) ?? []), fromNumbered(numbered)]);
const { toSay, unsure } = wordsToSay(sayable, new Set(clips.flatMap((c) => c.keys)), {
  dictionary,
  rejected: JSON.parse(readFileSync(COMPUTER_REJECTED, "utf8")) as string[],
});
mkdirSync(VOICE, { recursive: true });
writeFileSync(join(VOICE, "words.json"), JSON.stringify(toSay));
// What computer-voice.py learns the tones from: how each HSK word a person says should sound.
const hskWords = new Map(levels.flat().map((w) => [recordingKey(w.s, w.p), w]));
const recorded = clips.flatMap((c) => {
  const word = c.keys.map((key) => hskWords.get(key)).find((w) => w !== undefined);
  const file = "word" in c ? files.get(c.word)! : syllableFiles.get(c.syllable)!;
  return word ? [{ hanzi: word.s, file, ...spoken(word.s, word.p) }] : [];
});
writeFileSync(join(VOICE, "recorded.json"), JSON.stringify(recorded));
const voicedBefore = new Set(
  existsSync(COMPUTER_VOICED) ? (JSON.parse(readFileSync(COMPUTER_VOICED, "utf8")) as string[]) : [],
);
const said = voicedClips(
  toSay,
  (key) => {
    const file = join(VOICE, "clips", `${key.replace("|", "_")}.mp3`);
    return existsSync(file) ? new Uint8Array(readFileSync(file)) : undefined;
  },
  voicedBefore,
  earlier,
);
writeFileSync(
  COMPUTER_VOICED,
  `${JSON.stringify(
    said.map((w) => w.key),
    null,
    2,
  )}\n`,
);

const { index, files: packs } = packClips(
  [
    ...clips.map((c) => ({
      keys: c.keys,
      bytes: readFileSync("word" in c ? files.get(c.word)! : syllableFiles.get(c.syllable)!),
    })),
    ...said,
  ],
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
  `${said.length} words said by the computer voice; ${toSay.length - said.length} have no recording at all, nor do ${unsure.length} that CC-CEDICT reads another way (${unsure.join(", ")}).`,
  `${toCheck.length} recordings wait for a person to hear them (${toCheck.filter((c) => c.hsk).length} HSK words): open ${LISTEN}.`,
);
for (const [i, words] of levels.entries()) {
  const has = words.filter((w) => index.clips[recordingKey(w.s, w.p)]).length;
  console.log(`HSK ${i === 6 ? "7–9" : i + 1}: ${has} of ${words.length} words have a recording`);
}
