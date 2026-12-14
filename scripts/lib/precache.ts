import { charactersOf } from "../../src/domain/card.ts";
import type { HskWord } from "../../src/domain/hsk.ts";

/**
 * The stroke files the service worker precaches (spec: offline, decision #41): one per character
 * of every HSK word, in both scripts, as the path the app fetches (`strokeData.ts`:
 * `strokes/<encodeURIComponent(char)>.json`). Other characters' stroke files are cached the first
 * time they're used.
 */
export function hskStrokeFiles(levels: readonly (readonly HskWord[])[]): string[] {
  const chars = new Set<string>();
  for (const words of levels) {
    for (const w of words) for (const c of charactersOf(w.s + (w.t ?? ""))) chars.add(c);
  }
  return [...chars].map((c) => `strokes/${encodeURIComponent(c)}.json`);
}
