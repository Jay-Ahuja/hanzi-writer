import { createRecognizer, inkFromMedians, type Point, type Recognizer } from "../../domain/recognition.ts";
import { fromShape, type Shape } from "../../domain/shapes.ts";
import { loadStrokeData } from "./strokeData.ts";

/** How long to teach the recognizer characters before letting the page draw and take input. */
const SLICE_MS = 8;

let hsk: Promise<Recognizer> | undefined;

/**
 * The page's one recognizer, once it knows every HSK character and `char`. The HSK characters are
 * loaded on the first call (~0.6 MB gzipped, precached); any other character comes from its own
 * stroke file. A failed load is tried again on the next call.
 */
export async function loadRecognizer(char: string): Promise<Recognizer> {
  hsk ??= loadHsk().catch((e: unknown) => {
    hsk = undefined;
    throw e;
  });
  const recognizer = await hsk;
  if (!recognizer.has(char)) {
    const { medians } = await loadStrokeData(char);
    recognizer.add(char, inkFromMedians(medians.map((s) => s.map(([x, y]): Point => [x, y]))));
  }
  return recognizer;
}

async function loadHsk(): Promise<Recognizer> {
  const res = await fetch(`${import.meta.env.BASE_URL}strokes/shapes.json`);
  if (!res.ok) throw new Error(`Character shapes: HTTP ${res.status}`);
  const shapes = (await res.json()) as Record<string, Shape>;
  const recognizer = createRecognizer();
  let started = performance.now();
  for (const [char, shape] of Object.entries(shapes)) {
    recognizer.add(char, fromShape(shape));
    if (performance.now() - started > SLICE_MS) {
      await new Promise((r) => setTimeout(r));
      started = performance.now();
    }
  }
  return recognizer;
}
