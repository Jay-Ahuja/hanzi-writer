/** What the result screen's breakdown shows for one character. */
export interface CharacterInfo {
  /** Citation pinyin with tone mark. */
  pinyin: string;
  meaning: string;
  radical: string;
}

/**
 * public/data/characters.json (Make Me a Hanzi, built by scripts/build-data.mts): per character,
 * [readings joined with ", ", meaning, radical].
 */
export type CharacterTable = Record<string, [string, string, string]>;

let table: Promise<CharacterTable> | undefined;

/** Fetch the character table once per page; a failed load is tried again on the next call. */
export function loadCharacterTable(): Promise<CharacterTable> {
  table ??= (async () => {
    const res = await fetch(`${import.meta.env.BASE_URL}data/characters.json`);
    if (!res.ok) throw new Error(`Character data: HTTP ${res.status}`);
    return (await res.json()) as CharacterTable;
  })().catch((e: unknown) => {
    table = undefined;
    throw e;
  });
  return table;
}

const toneless = (p: string) =>
  p
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/**
 * Breakdown data for one character, or undefined when the table has none. With the character's
 * syllable in the word ("háng" in 银行), the pinyin is the reading that matches it in its citation
 * tone (a neutral-tone "sheng" gives "shēng"); otherwise the first reading.
 */
export function characterInfo(t: CharacterTable, char: string, syllable?: string): CharacterInfo | undefined {
  const row = t[char];
  if (!row) return undefined;
  const [readings, meaning, radical] = row;
  const list = readings.split(", ");
  const pinyin = (syllable && list.find((r) => toneless(r) === toneless(syllable))) || list[0];
  return { pinyin, meaning, radical };
}
