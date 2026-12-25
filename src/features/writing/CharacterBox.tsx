import { GridLines } from "./GridLines.tsx";
import { useStrokes } from "./useStrokes.ts";

/** One character's strokes, in the colour of the text around them. */
export function GlyphDrawing({ strokes }: { strokes: readonly string[] }) {
  return (
    // Make Me a Hanzi's box: x 0 to 1024, y 900 down to -124.
    <svg className="glyph" viewBox="-60 -60 1144 1144" aria-hidden="true">
      <g transform="translate(0 900) scale(1 -1)">
        {strokes.map((d, i) => (
          <path key={i} d={d} />
        ))}
      </g>
    </svg>
  );
}

/**
 * A character drawn from its strokes, as the learner writes it. Its text is always there for
 * screen readers, and shows until the strokes load (or if they can't).
 */
export function Glyph({ char }: { char: string }) {
  const strokes = useStrokes(char)?.[0].strokes;
  return (
    <>
      <span className={strokes ? "visually-hidden" : undefined} lang="zh">
        {char}
      </span>
      {strokes && <GlyphDrawing strokes={strokes} />}
    </>
  );
}

/** A finished character on its own small practice grid; with no `char`, an empty grid. */
export function CharacterBox({ char }: { char?: string }) {
  return (
    <span className="char-box">
      <GridLines />
      {char && <Glyph char={char} />}
    </span>
  );
}
