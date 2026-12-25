import type { ReactNode } from "react";
import type { Card } from "../../db/db.ts";
import { charactersOf } from "../../domain/card.ts";
import { CharacterBox } from "../writing/CharacterBox.tsx";
import { useStrokes } from "../writing/useStrokes.ts";

/**
 * The navy top of home: the app's name, the streak, and what to write now. The grid holds the
 * next new word, or nothing (`hanzi` null) when there is none to show. `action` is the one big
 * button and what goes with it, beside the word on a wide screen.
 */
export function Hero({
  streak,
  hanzi,
  action,
  children,
}: {
  /** Study days in a row; nothing shows for 0. */
  streak: number;
  hanzi: string | null;
  action?: ReactNode;
  children: ReactNode;
}) {
  const chars = hanzi ? charactersOf(hanzi) : [undefined];
  return (
    <header className="band hero">
      <div className="hero-top">
        <h1 tabIndex={-1} className="wordmark">
          Hanzi Writer
        </h1>
        {streak > 0 && <span className="streak">{streak}-day streak</span>}
      </div>
      <div className="hero-main">
        <div className="hero-word">
          <div className="hero-boxes" data-count={Math.min(chars.length, 4)}>
            {chars.map((c, i) => (
              <CharacterBox key={i} char={c} />
            ))}
          </div>
          <div className="hero-text">{children}</div>
        </div>
        {action && <div className="hero-action">{action}</div>}
      </div>
    </header>
  );
}

/** What the hero says beside the next new word: pinyin, meaning and how many strokes it has. */
export function NextWord({ word }: { word: Card }) {
  const strokes = useStrokes(word.hanzi)?.reduce((n, c) => n + c.strokes.length, 0);
  return (
    <>
      <p>Next new word</p>
      <p className="hero-pinyin">{word.pinyin}</p>
      <p className="hero-english">{word.english}</p>
      {/* The space keeps the line's place until the strokes load. */}
      <p>{strokes ? `${strokes} ${strokes === 1 ? "stroke" : "strokes"}` : "\u00a0"}</p>
    </>
  );
}
