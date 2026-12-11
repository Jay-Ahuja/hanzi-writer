import type { Script } from "../db/db.ts";
import { dictionaryShard, readingsOf, type DictionaryRow } from "../domain/dictionary.ts";
import { draftWords, type Rejection, type WordDraft } from "../domain/paste.ts";
import { loadCharacterTable } from "./characters.ts";

const shards = new Map<number, Promise<DictionaryRow[]>>();

/** Fetch one dictionary shard once per page; a failed load is tried again on the next call. */
function loadShard(n: number): Promise<DictionaryRow[]> {
  let shard = shards.get(n);
  if (!shard) {
    shard = (async () => {
      const res = await fetch(`${import.meta.env.BASE_URL}data/cedict/${n}.json`);
      if (!res.ok) throw new Error(`Dictionary: HTTP ${res.status}`);
      return (await res.json()) as DictionaryRow[];
    })().catch((e: unknown) => {
      shards.delete(n);
      throw e;
    });
    shards.set(n, shard);
  }
  return shard;
}

/**
 * Look pasted words up for a deck in `script`: the character table says which characters have
 * stroke data (it holds exactly those), and CC-CEDICT gives readings. Fetches only the shards the
 * words need. Rejects when any of them can't be fetched (offline before first use).
 */
export async function lookUpWords(
  words: readonly string[],
  script: Script,
): Promise<{ drafts: WordDraft[]; rejected: Rejection[] }> {
  const needed = [...new Set(words.map(dictionaryShard))];
  const [table, ...loaded] = await Promise.all([loadCharacterTable(), ...needed.map(loadShard)]);
  const rowsOf = new Map(needed.map((n, i) => [n, loaded[i]]));
  const rows = (hanzi: string) => rowsOf.get(dictionaryShard(hanzi)) ?? [];
  const other: Script = script === "simplified" ? "traditional" : "simplified";
  return draftWords(
    words,
    (hanzi) => readingsOf(rows(hanzi), hanzi, script),
    (char) => char in table,
    (hanzi) => readingsOf(rows(hanzi), hanzi, other).length > 0,
    script,
  );
}
