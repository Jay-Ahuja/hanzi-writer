// npm run data:build: download the HSK 3.0 word lists, CC-CEDICT English and Make Me a Hanzi's
// character dictionary, and write the app's static data to public/data/ (committed):
//   public/data/hsk-<n>.json   words of HSK level n (n = 7 holds levels 7–9, one list in the standard)
//   public/data/characters.json  pinyin, meaning and radical per character
//   public/data/cedict/<n>.json  CC-CEDICT readings for the add-words screen, sharded by first character
// Downloads are cached in .data-cache/ (gitignored); delete it to fetch again. Stroke data comes
// from the hanzi-writer-data package (scripts/copy-strokes.mts).
// Sources and licences: public/data/SOURCES.md.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { gunzipSync } from "node:zlib";
import { buildDictionary } from "./lib/cedict.ts";
import {
  buildCharacters,
  buildLevel,
  type ContextNotes,
  type DictEntry,
  type LevelReport,
} from "./lib/hskData.ts";
import { OVERRIDES, overridesFor, withAddedWords } from "./lib/hskOverrides.ts";

const CACHE = ".data-cache";
const OUT = "public/data";
const HSK_LIST =
  "https://raw.githubusercontent.com/krmanik/HSK-3.0/main/New%20HSK%20(2021)/HSK%20List%20(Meaning)";
const CEDICT_HSK =
  "https://raw.githubusercontent.com/drkameleon/complete-hsk-vocabulary/main/wordlists/exclusive/new";
const CEDICT = "https://www.mdbg.net/chinese/export/cedict/cedict_1_0_ts_utf-8_mdbg.txt.gz";
const MMAH = "https://raw.githubusercontent.com/skishore/makemeahanzi/master/dictionary.txt";
const LEVELS = [
  { n: 1, list: "HSK%201.tsv" },
  { n: 2, list: "HSK%202.tsv" },
  { n: 3, list: "HSK%203.tsv" },
  { n: 4, list: "HSK%204.tsv" },
  { n: 5, list: "HSK%205.tsv" },
  { n: 6, list: "HSK%206.tsv" },
  { n: 7, list: "HSK%207-9.tsv" },
];

async function cached(url: string, name: string): Promise<string> {
  const path = join(CACHE, name);
  if (existsSync(path)) return readFileSync(path, "utf8");
  console.log(`Downloading ${url}`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const text = await res.text();
  writeFileSync(path, text);
  return text;
}

const require = createRequire(import.meta.url);
const strokeDir = dirname(require.resolve("hanzi-writer-data/package.json"));
const hasStrokes = (c: string) => existsSync(join(strokeDir, `${c}.json`));

mkdirSync(CACHE, { recursive: true });
mkdirSync(OUT, { recursive: true });

const applied = new Set<string>();
const missed: string[] = [];
const dictionary = new Map<string, DictEntry>();
for (const { n } of LEVELS) {
  const entries = JSON.parse(
    await cached(`${CEDICT_HSK}/${n}.min.json`, `cedict-hsk-${n}.json`),
  ) as DictEntry[];
  for (const e of entries) dictionary.set(e.s, e);
}

// Context notes, written by `npm run data:notes` (scripts/context-notes.mts), keyed by simplified|pinyin.
const notes = JSON.parse(readFileSync("scripts/data/context-notes.json", "utf8")) as ContextNotes;
const notesUsed = new Set<string>();

const totals: Record<keyof LevelReport, number> = {
  notAWord: 0,
  noStrokes: 0,
  noTraditionalStrokes: 0,
  duplicate: 0,
  englishFallback: 0,
  tonelessMatch: 0,
  noEnglish: 0,
  overridden: 0,
  unsplitPinyin: 0,
  noNote: 0,
};
for (const { n, list } of LEVELS) {
  const tsv = await cached(`${HSK_LIST}/${list}`, `hsk-${n}.tsv`);
  const rows = tsv
    .split("\n")
    .filter((l) => l.trim())
    .map((l) => l.split("\t"));
  const { words: listed, report } = buildLevel(rows, dictionary, hasStrokes, overridesFor(n), notes);
  const words = withAddedWords(n, listed);
  for (const k of report.overridden) applied.add(k);
  for (const k of Object.keys(overridesFor(n)))
    if (!(k in OVERRIDES) && !report.overridden.includes(k)) missed.push(`${n}: ${k}`);
  for (const w of words) notesUsed.add(`${w.s}|${w.p}`);
  writeFileSync(join(OUT, `hsk-${n}.json`), JSON.stringify(words));
  const left = Object.entries(report)
    .filter(([, v]) => v.length)
    .map(([k, v]) => `${k} ${v.length}${v.length <= 5 ? ` (${v.join(", ")})` : ""}`);
  console.log(
    `HSK ${n === 7 ? "7–9" : n}: ${words.length} words from ${rows.length} rows. ${left.join("; ")}`,
  );
  for (const k of Object.keys(totals) as (keyof LevelReport)[]) totals[k] += report[k].length;
}
console.log("Totals:", totals);
const unused = [...Object.keys(OVERRIDES).filter((k) => !applied.has(k)), ...missed];
if (unused.length) console.warn(`Overrides that matched no word (check the key): ${unused.join(", ")}`);
const staleNotes = Object.keys(notes).filter((k) => !notesUsed.has(k));
if (staleNotes.length) console.warn(`Context notes that matched no word: ${staleNotes.join(", ")}`);

const characters = buildCharacters((await cached(MMAH, "mmah-dictionary.txt")).split("\n"), hasStrokes);
writeFileSync(join(OUT, "characters.json"), JSON.stringify(characters));
console.log(`characters.json: ${Object.keys(characters).length} characters`);

// The full CC-CEDICT changes daily; the cached copy pins it until .data-cache/cedict.txt is deleted.
const cedictPath = join(CACHE, "cedict.txt");
if (!existsSync(cedictPath)) {
  console.log(`Downloading ${CEDICT}`);
  const res = await fetch(CEDICT);
  if (!res.ok) throw new Error(`${CEDICT}: HTTP ${res.status}`);
  writeFileSync(cedictPath, gunzipSync(Buffer.from(await res.arrayBuffer())));
}
const cedictLines = readFileSync(cedictPath, "utf8").split("\n");
const shards = buildDictionary(cedictLines, hasStrokes);
const cedictOut = join(OUT, "cedict");
rmSync(cedictOut, { recursive: true, force: true });
mkdirSync(cedictOut);
shards.forEach((rows, n) => writeFileSync(join(cedictOut, `${n}.json`), JSON.stringify(rows)));
const version = cedictLines.find((l) => l.startsWith("#! date="))?.slice(8) ?? "unknown";
console.log(
  `cedict/: ${shards.reduce((n, s) => n + s.length, 0)} rows in ${shards.length} shards (CC-CEDICT ${version})`,
);
