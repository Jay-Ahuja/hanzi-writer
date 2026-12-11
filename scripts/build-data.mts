// npm run data:build: download the HSK 3.0 word lists, CC-CEDICT English and Make Me a Hanzi's
// character dictionary, and write the app's static data to public/data/ (committed):
//   public/data/hsk-<n>.json   words of HSK level n (n = 7 holds levels 7–9, one list in the standard)
//   public/data/characters.json  pinyin, meaning and radical per character
// Downloads are cached in .data-cache/ (gitignored); delete it to fetch again. Stroke data comes
// from the hanzi-writer-data package (scripts/copy-strokes.mts).
// Sources and licences: public/data/SOURCES.md.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import {
  buildCharacters,
  buildLevel,
  type DictEntry,
  type LevelReport,
  type Overrides,
} from "./lib/hskData.ts";

const CACHE = ".data-cache";
const OUT = "public/data";
const HSK_LIST =
  "https://raw.githubusercontent.com/krmanik/HSK-3.0/main/New%20HSK%20(2021)/HSK%20List%20(Meaning)";
const CEDICT_HSK =
  "https://raw.githubusercontent.com/drkameleon/complete-hsk-vocabulary/main/wordlists/exclusive/new";
const MMAH = "https://raw.githubusercontent.com/skishore/makemeahanzi/master/dictionary.txt";
// Words the sources get wrong (wrong reading in the list, or no English anywhere). Keyed by the
// list's simplified|pinyin; checked by hand. Add to it when a build report or a learner finds one.
const OVERRIDES: Overrides = {
  "便宜|biànyí": { p: "piányi", e: "cheap; inexpensive" },
  "干吗|gànmá": { e: "why?; what for?; what are you doing?" },
  "老头儿|lǎotóur": { e: "old man; father; husband (informal)" },
  "体检|tǐjiǎn": { e: "physical examination; health check-up" },
  "无可厚非|wúkě-hòufēi": { e: "not deserving criticism; understandable" },
  "下功夫|xià gōngfu": { e: "to put in time and effort; to work hard at" },
  "效仿|xiàofǎng": { e: "to imitate; to follow the example of" },
  "抑扬顿挫|yìyáng-dùncuò": { e: "rising and falling cadence (of speech or music)" },
};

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
const dictionary = new Map<string, DictEntry>();
for (const { n } of LEVELS) {
  const entries = JSON.parse(
    await cached(`${CEDICT_HSK}/${n}.min.json`, `cedict-hsk-${n}.json`),
  ) as DictEntry[];
  for (const e of entries) dictionary.set(e.s, e);
}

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
};
for (const { n, list } of LEVELS) {
  const tsv = await cached(`${HSK_LIST}/${list}`, `hsk-${n}.tsv`);
  const rows = tsv
    .split("\n")
    .filter((l) => l.trim())
    .map((l) => l.split("\t"));
  const { words, report } = buildLevel(rows, dictionary, hasStrokes, OVERRIDES);
  for (const k of report.overridden) applied.add(k);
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
const unused = Object.keys(OVERRIDES).filter((k) => !applied.has(k));
if (unused.length) console.warn(`Overrides that matched no word (check the key): ${unused.join(", ")}`);

const characters = buildCharacters((await cached(MMAH, "mmah-dictionary.txt")).split("\n"), hasStrokes);
writeFileSync(join(OUT, "characters.json"), JSON.stringify(characters));
console.log(`characters.json: ${Object.keys(characters).length} characters`);
