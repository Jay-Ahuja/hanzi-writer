// npm run data:notes -- <command>: context notes for HSK words, written by Claude in a chat (no
// API key or paid API run). Notes live in scripts/data/context-notes.json (committed) and reach
// the app through `npm run data:build`.
//
//   prompts [size]   write one prompt per `size` words still without a note (default 400) to
//                    .data-cache/notes-prompts/NN.md; paste each into a Claude chat
//   import [file…]   read chat replies (files, or stdin: `pbpaste | npm run data:notes -- import`),
//                    check every note and merge the valid ones; then run `npm run data:build`
//   status           how many words have a note
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { HSK_LEVELS, type HskWord } from "../src/domain/hsk.ts";
import { importReplies, parseReply, promptChunks } from "./lib/contextNotes.ts";
import type { ContextNotes } from "./lib/hskData.ts";

export const NOTES_FILE = "scripts/data/context-notes.json";
const PROMPTS = ".data-cache/notes-prompts";

const words = HSK_LEVELS.flatMap(
  (n) => JSON.parse(readFileSync(`public/data/hsk-${n}.json`, "utf8")) as HskWord[],
);
const notes = JSON.parse(readFileSync(NOTES_FILE, "utf8")) as ContextNotes;
const [command = "status", ...args] = process.argv.slice(2);

function readStdin(): string {
  if (process.stdin.isTTY) console.log("Paste a reply, then press Ctrl-D (or pipe one: pbpaste | …)");
  return readFileSync(0, "utf8");
}

if (command === "prompts") {
  const size = Number(args[0] ?? 400);
  if (!Number.isInteger(size) || size < 1)
    throw new Error(`Prompt size must be a whole number (got ${args[0]})`);
  rmSync(PROMPTS, { recursive: true, force: true });
  mkdirSync(PROMPTS, { recursive: true });
  const chunks = promptChunks(words, notes, size);
  chunks.forEach((text, i) => writeFileSync(join(PROMPTS, `${String(i + 1).padStart(2, "0")}.md`), text));
  console.log(
    chunks.length
      ? `${chunks.length} prompts in ${PROMPTS}/. Paste each into a Claude chat, copy the reply, then:\n  pbpaste | npm run data:notes -- import`
      : "Every word has a note.",
  );
} else if (command === "import") {
  const texts = args.length ? args.map((f) => readFileSync(f, "utf8")) : [readStdin()];
  const result = importReplies(words, notes, texts.map(parseReply));
  writeFileSync(NOTES_FILE, `${JSON.stringify(result.notes, null, 1)}\n`);
  console.log(
    `Added ${result.added}, replaced ${result.replaced}. ${result.missing.length} words still without a note.`,
  );
  for (const [key, why, note] of result.rejected) console.warn(`Rejected ${key} "${note}": ${why}`);
  if (result.unknown.length) console.warn(`Keys matching no HSK word: ${result.unknown.join(", ")}`);
  console.log("Next: npm run data:build (puts the notes into public/data/), then npm test.");
} else if (command === "status") {
  const result = importReplies(words, notes, []);
  console.log(`${Object.keys(notes).length} notes; ${result.missing.length} words without one.`);
  if (!existsSync(PROMPTS)) console.log("Start with: npm run data:notes -- prompts");
} else {
  throw new Error(`Unknown command ${command}: use prompts, import or status`);
}
