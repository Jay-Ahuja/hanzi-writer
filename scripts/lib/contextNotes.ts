// Pure logic for `npm run data:notes` (scripts/context-notes.mts): context notes for HSK words
// (spec decisions #33–35, #61). Notes are written by Claude in a chat: this builds the prompts
// to paste, reads the replies back and checks every note. No I/O here.
import type { HskWord } from "../../src/domain/hsk.ts";
import type { ContextNotes } from "./hskData.ts";

/** The longest note, brackets included: it sits after the English on the prompt card. */
export const MAX_NOTE_LENGTH = 40;
/** Look-alike words listed per word in a prompt. */
const MAX_LOOKALIKES = 6;

type Word = Pick<HskWord, "s" | "t" | "p" | "e">;

/** A word's key in context-notes.json: simplified|pinyin, the pinyin as shipped. */
export function noteKey(word: Pick<HskWord, "s" | "p">): string {
  return `${word.s}|${word.p}`;
}

/** The senses of an English line, comparable across words: "To be able to (coll.)" → "be able to". */
export function senseKeys(english: string): string[] {
  return english
    .split(/;\s*/)
    .map((sense) =>
      sense
        .replace(/\([^)]*\)/g, "")
        .trim()
        .toLowerCase()
        .replace(/^to /, "")
        .trim(),
    )
    .filter(Boolean);
}

// Tone-marked vowels, except é (café, résumé): a note with one is showing pinyin.
const TONE_MARK = /[āáǎàēěèīíǐìōóǒòūúǔùǖǘǚǜ]/i;
const HAN = /\p{Script=Han}/u;
// Numbered pinyin: "hui4", "lu:3".
const NUMBERED_PINYIN = /\b[a-zü:]+[1-5]\b/i;

/**
 * Why a note can't ship, or null when it can: blank, too long, or giving the answer away. A note
 * has no Chinese characters at all (so none of the word's, in either script: decision #61), no
 * pinyin with tone marks and no square brackets ("[hui4]").
 */
export function noteProblem(note: string): string | null {
  const text = note.trim();
  if (!text || text === "()") return "empty";
  if (text.length > MAX_NOTE_LENGTH)
    return `too long (${text.length} characters, at most ${MAX_NOTE_LENGTH})`;
  if (HAN.test(text)) return "contains Chinese characters";
  if (/[[\]]/.test(text)) return "contains square brackets";
  if (TONE_MARK.test(text) || NUMBERED_PINYIN.test(text)) return "contains pinyin";
  return null;
}

/** A note as shipped: trimmed, in round brackets, as the prompt shows it after the English. */
function asShipped(note: string): string {
  const bare = note
    .trim()
    .replace(/^\((.*)\)$/s, "$1")
    .trim();
  return `(${bare})`;
}

/** Each word once, by note key (a word in two levels has one note). */
function unique(words: readonly Word[]): Word[] {
  const byKey = new Map<string, Word>();
  for (const word of words) if (!byKey.has(noteKey(word))) byKey.set(noteKey(word), word);
  return [...byKey.values()];
}

/** For each word, the other words sharing an English sense, most shared senses first. */
function lookalikes(words: readonly Word[]): Map<string, Word[]> {
  const bySense = new Map<string, Word[]>();
  for (const word of words) {
    for (const sense of new Set(senseKeys(word.e))) {
      const list = bySense.get(sense) ?? [];
      list.push(word);
      bySense.set(sense, list);
    }
  }
  const result = new Map<string, Word[]>();
  for (const word of words) {
    const shared = new Map<Word, number>();
    for (const sense of new Set(senseKeys(word.e))) {
      for (const other of bySense.get(sense) ?? []) {
        if (other.s !== word.s) shared.set(other, (shared.get(other) ?? 0) + 1);
      }
    }
    const ranked = [...shared].sort((a, b) => b[1] - a[1]).map(([other]) => other);
    result.set(noteKey(word), ranked.slice(0, MAX_LOOKALIKES));
  }
  return result;
}

const INSTRUCTIONS = `I'm building a Chinese handwriting flashcard app. A card shows English plus a short context note, and the learner writes the Chinese word from memory. Many words share an English meaning, so the note says which word is wanted, e.g. 会 "learned skill", 能 "physically able", 可以 "permission".

For each word below (key — English · look-alikes), write one note:
- 2 to 5 plain English words, lowercase except proper nouns and abbreviations ("Chinese", "TV"), at most 35 characters, no brackets.
- It must point to this word rather than its look-alikes (shown with their English).
- With no look-alikes, give a usage hint instead: register (formal, spoken, written), part of speech, or typical use (e.g. "measure word for books").
- Never write Chinese characters or pinyin, and don't repeat the English.

Reply with only one JSON object in a code block, mapping every key exactly as written (the text before " — ") to its note:
\`\`\`json
{"会|huì": "learned skill"}
\`\`\`

Words:`;

/**
 * Prompts to paste into a Claude chat, `size` words each, for the words that have no note yet.
 * Words whose English overlaps go into the same prompt, each listed with its look-alikes.
 */
export function promptChunks(words: readonly Word[], notes: ContextNotes, size: number): string[] {
  const all = unique(words);
  const alike = lookalikes(all);
  const pending = new Set(all.filter((word) => !notes[noteKey(word)]));
  // Order: each word followed by its look-alikes still pending, so they share a prompt.
  const ordered: Word[] = [];
  const queued = new Set<Word>();
  for (const word of all) {
    const queue = [word];
    while (queue.length) {
      const next = queue.shift()!;
      if (!pending.has(next) || queued.has(next)) continue;
      queued.add(next);
      ordered.push(next);
      queue.push(...(alike.get(noteKey(next)) ?? []));
    }
  }
  const line = (word: Word) => {
    const others = alike.get(noteKey(word)) ?? [];
    const list = others.length ? ` · look-alikes: ${others.map((o) => `${o.s} (${o.e})`).join("; ")}` : "";
    return `${noteKey(word)} — ${word.e}${list}`;
  };
  const chunks: string[] = [];
  for (let i = 0; i < ordered.length; i += size) {
    chunks.push(
      `${INSTRUCTIONS}\n${ordered
        .slice(i, i + size)
        .map(line)
        .join("\n")}\n`,
    );
  }
  return chunks;
}

/** The notes in one chat reply: its JSON object (in a code block or not), key → note. */
export function parseReply(text: string): Record<string, string> {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end < start) throw new Error("No JSON object in the reply");
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.slice(start, end + 1));
  } catch (e) {
    throw new Error(`The reply's JSON is not valid JSON (${e instanceof Error ? e.message : String(e)})`);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("The reply's JSON is not an object of key → note");
  }
  for (const [key, note] of Object.entries(parsed)) {
    if (typeof note !== "string") throw new Error(`The note for ${key} is not text`);
  }
  return parsed as Record<string, string>;
}

export interface ImportResult {
  /** Every note after the import, sorted by key. */
  notes: Record<string, string>;
  added: number;
  replaced: number;
  /** [key, why, note as written]. */
  rejected: [string, string, string][];
  /** Keys that match no HSK word (mistyped by the chat). */
  unknown: string[];
  /** Words still without a note. */
  missing: string[];
}

/** Merge chat replies into the notes: valid notes are added (or replace a word's note); the rest are reported. */
export function importReplies(
  words: readonly Word[],
  existing: ContextNotes,
  replies: readonly Record<string, string>[],
): ImportResult {
  const byKey = new Map(unique(words).map((word) => [noteKey(word), word]));
  const notes: Record<string, string> = { ...existing };
  let added = 0;
  let replaced = 0;
  const rejected: [string, string, string][] = [];
  const unknown: string[] = [];
  for (const reply of replies) {
    for (const [rawKey, raw] of Object.entries(reply)) {
      const key = rawKey.normalize("NFC"); // a chat may return pinyin decomposed (a + ̌)
      if (!byKey.has(key)) {
        unknown.push(key);
        continue;
      }
      const note = asShipped(raw);
      const problem = noteProblem(note);
      if (problem) {
        rejected.push([key, problem, raw]);
        continue;
      }
      if (notes[key] === undefined) added++;
      else if (notes[key] !== note) replaced++;
      notes[key] = note;
    }
  }
  const sorted = Object.fromEntries(Object.entries(notes).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  const missing = [...byKey.keys()].filter((key) => !sorted[key]);
  return { notes: sorted, added, replaced, rejected, unknown, missing };
}
