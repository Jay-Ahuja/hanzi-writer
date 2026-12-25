import type { ReactNode } from "react";
import type { Script } from "../../db/db.ts";
import type { DeckRow } from "../../db/queue.ts";
import { charactersOf } from "../../domain/card.ts";
import { hskCover, hskLevelName } from "../../domain/hsk.ts";
import { GlyphDrawing } from "../writing/CharacterBox.tsx";
import { useStrokes } from "../writing/useStrokes.ts";

/**
 * A book cover: a title over one large character. The character is decoration, hidden from screen
 * readers, and missing until its strokes load. `level` picks an HSK level's colours; without it, the
 * cover is a custom deck's. `children` go at the foot of the cover.
 */
function Cover({
  title,
  char,
  level,
  children,
}: {
  title: ReactNode;
  char?: string;
  level?: number;
  children?: ReactNode;
}) {
  return (
    <span className="cover" data-level={level}>
      {char && <CoverGlyph char={char} />}
      <span className="cover-title">{title}</span>
      {children}
    </span>
  );
}

function CoverGlyph({ char }: { char: string }) {
  const strokes = useStrokes(char)?.[0].strokes;
  return (
    <span className="cover-glyph" aria-hidden="true">
      {strokes && <GlyphDrawing strokes={strokes} />}
    </span>
  );
}

/** An HSK level's cover; with `named`, it also says the script, and reads "HSK 1 · simplified". */
export function HskCover({
  level,
  script,
  named = false,
  children,
}: {
  level: number;
  script: Script;
  named?: boolean;
  children?: ReactNode;
}) {
  const title = (
    <>
      <strong>{hskLevelName(level)}</strong>
      {named && (
        <>
          <span className="visually-hidden"> · </span>
          <span>{script}</span>
        </>
      )}
    </>
  );
  return (
    <Cover title={title} char={hskCover(level, script)} level={level}>
      {children}
    </Cover>
  );
}

/** A deck's cover: its HSK level's, or its name over the first character of its first word. */
export function DeckCover({ deck, children }: { deck: DeckRow; children?: ReactNode }) {
  if (deck.kind === "hsk" && deck.hskLevel) {
    return (
      <HskCover level={deck.hskLevel} script={deck.script} named>
        {children}
      </HskCover>
    );
  }
  const title = (
    <>
      <strong>{deck.name}</strong>
      <span aria-hidden="true">your own deck</span>
    </>
  );
  return (
    <Cover title={title} char={charactersOf(deck.firstWord ?? "")[0]}>
      {children}
    </Cover>
  );
}
