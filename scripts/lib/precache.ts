import { charactersOf } from "../../src/domain/card.ts";
import type { HskWord } from "../../src/domain/hsk.ts";
import { FORMER_WORDS } from "./hskOverrides.ts";

/**
 * Offline strokes (spec: offline, decisions #41 and #77). The app always asks for one character's
 * file (`strokeData.ts`: `/strokes/<char>.json`). Precaching the ~4,100 HSK files that way took
 * about 7 minutes on the real host, since Workbox fetches one file at a time, so the build packs
 * them into STROKE_PACKS files and the service worker takes characters out of those.
 */
export const STROKE_PACKS = 128;

/** Every character of every HSK word, in both scripts, once. */
export function hskCharacters(levels: readonly (readonly HskWord[])[]): string[] {
  const chars = new Set<string>();
  for (const words of levels) {
    for (const w of words) for (const c of charactersOf(w.s + (w.t ?? ""))) chars.add(c);
  }
  return [...chars];
}

/** What is kept offline: the lists' characters, and those a card already written may still have. */
export const offlineCharacters = (levels: readonly (readonly HskWord[])[]): string[] =>
  hskCharacters([...levels, FORMER_WORDS]);

/** The characters of each pack: pack n is `/strokes/packs/<n>.json`, `{ <char>: <its stroke file> }`. */
export function strokePacks(chars: readonly string[]): string[][] {
  const packs: string[][] = Array.from({ length: STROKE_PACKS }, () => []);
  for (const c of chars) packs[c.codePointAt(0)! % STROKE_PACKS].push(c);
  return packs;
}

/**
 * Workbox plugin callback for the `/strokes/` route: a file that isn't in the runtime cache comes
 * from its precached pack, if it has one. Workbox copies this function's source into the service
 * worker, so it can't use anything outside itself: 128 is STROKE_PACKS (precache.test.ts checks).
 */
export const strokeFromPack = async ({
  request,
  cachedResponse,
}: {
  request: Request;
  cachedResponse?: Response | null;
}): Promise<Response | null> => {
  if (cachedResponse) return cachedResponse;
  const name = /\/strokes\/([^/]+)\.json$/.exec(new URL(request.url).pathname);
  if (!name) return null;
  const char = decodeURIComponent(name[1]);
  const pack = await caches.match(`/strokes/packs/${char.codePointAt(0)! % 128}.json`, {
    ignoreSearch: true,
  });
  if (!pack) return null;
  const strokes = ((await pack.json()) as Record<string, unknown>)[char];
  return strokes === undefined
    ? null
    : new Response(JSON.stringify(strokes), { headers: { "Content-Type": "application/json" } });
};
