import type { HskWord } from "../domain/hsk.ts";

/** Fetch one HSK level's word list (public/data/hsk-<level>.json, built by scripts/build-data.mts). */
export async function loadHskWords(level: number): Promise<HskWord[]> {
  const res = await fetch(`${import.meta.env.BASE_URL}data/hsk-${level}.json`);
  if (!res.ok) throw new Error(`HSK ${level} word list: HTTP ${res.status}`);
  return (await res.json()) as HskWord[];
}
