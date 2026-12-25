import type { CharacterJson } from "hanzi-writer";

/** Reads in flight or done, by character: one drawn in several places is read once. */
const loads = new Map<string, Promise<CharacterJson>>();

/**
 * One character's stroke data (Make Me a Hanzi format) from the app's own static files. A failed
 * read is forgotten, so asking again tries again.
 */
export function loadStrokeData(char: string): Promise<CharacterJson> {
  let load = loads.get(char);
  if (!load) {
    load = fetchStrokeData(char);
    loads.set(char, load);
    load.catch(() => loads.delete(char));
  }
  return load;
}

async function fetchStrokeData(char: string): Promise<CharacterJson> {
  const res = await fetch(`${import.meta.env.BASE_URL}strokes/${encodeURIComponent(char)}.json`);
  if (!res.ok) throw new Error(`Stroke data for ${char}: HTTP ${res.status}`);
  return (await res.json()) as CharacterJson;
}
