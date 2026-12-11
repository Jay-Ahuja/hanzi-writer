import type { CharacterJson } from "hanzi-writer";

/** Fetch one character's stroke data (Make Me a Hanzi format) from the app's own static files. */
export async function loadStrokeData(char: string): Promise<CharacterJson> {
  const res = await fetch(`${import.meta.env.BASE_URL}strokes/${encodeURIComponent(char)}.json`);
  if (!res.ok) throw new Error(`Stroke data for ${char}: HTTP ${res.status}`);
  return (await res.json()) as CharacterJson;
}
