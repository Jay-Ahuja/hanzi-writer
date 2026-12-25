import type { CharacterJson } from "hanzi-writer";
import { useEffect, useState } from "react";
import { charactersOf } from "../../domain/card.ts";
import { loadStrokeData } from "./strokeData.ts";

/** The stroke data of each character of `text`; null until all are in, or if any can't be loaded. */
export function useStrokes(text: string): CharacterJson[] | null {
  const [loaded, setLoaded] = useState<{ text: string; strokes: CharacterJson[] } | null>(null);
  useEffect(() => {
    let current = true;
    Promise.all(charactersOf(text).map(loadStrokeData)).then(
      (strokes) => current && setLoaded({ text, strokes }),
      () => {}, // the character shows as plain text instead
    );
    return () => {
      current = false;
    };
  }, [text]);
  return loaded?.text === text ? loaded.strokes : null;
}
