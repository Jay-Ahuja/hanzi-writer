import HanziWriter from "hanzi-writer";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CharacterResult } from "../../domain/grade.ts";
import { loadStrokeData } from "./strokeData.ts";

/** How long a finished character stays on the grid, so its last stroke visibly snaps into place. */
const FINISHED_PAUSE_MS = 400;

interface Props {
  char: string;
  /** Grid side in CSS pixels. */
  size: number;
  label: string;
  onComplete(result: CharacterResult): void;
  onLoadError(char: string): void;
}

/**
 * One 田字格 grid running a Hanzi Writer quiz for one character. Every stroke is checked as it
 * ends: a correct one stays, a wrong one is erased and counted as a mistake. Remount (via `key`)
 * for the next character.
 */
export function CharacterQuiz({ char, size, label, onComplete, onLoadError }: Props) {
  const target = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [strokesDone, setStrokesDone] = useState(0);
  const [mistakes, setMistakes] = useState(0);
  // Latest callbacks without restarting the quiz when the parent re-renders.
  const callbacks = useRef({ onComplete, onLoadError });
  useLayoutEffect(() => {
    callbacks.current = { onComplete, onLoadError };
  });
  const padding = Math.round(size * 0.05);

  useEffect(() => {
    const el = target.current;
    if (!el) return;
    let live = true;
    let finished: ReturnType<typeof setTimeout> | undefined;
    const writer = HanziWriter.create(el, char, {
      width: size,
      height: size,
      padding,
      showCharacter: false,
      showOutline: false,
      // Hints are milestone 2 (AC3); until they are tracked for grading, never show one.
      showHintAfterMisses: false,
      highlightOnComplete: false,
      charDataLoader: (c, onLoad, onError) => {
        loadStrokeData(c).then(onLoad, onError);
      },
      onLoadCharDataError: () => {
        if (live) callbacks.current.onLoadError(char);
      },
    });
    void writer
      .quiz({
        onCorrectStroke: (s) => {
          if (live) setStrokesDone(s.strokeNum + 1);
        },
        onMistake: (s) => {
          if (live) setMistakes(s.totalMistakes);
        },
        onComplete: ({ totalMistakes }) => {
          finished = setTimeout(() => {
            if (live) callbacks.current.onComplete({ mistakes: totalMistakes, hinted: false });
          }, FINISHED_PAUSE_MS);
        },
      })
      .then(() => {
        if (live) setReady(true);
      });
    return () => {
      live = false;
      clearTimeout(finished);
      writer.cancelQuiz();
      el.replaceChildren();
    };
  }, [char, size, padding]);

  return (
    <div
      className="grid"
      style={{ width: size, height: size }}
      data-testid="writing-grid"
      data-char={char}
      data-size={size}
      data-padding={padding}
      data-ready={ready}
      data-strokes-done={strokesDone}
      data-mistakes={mistakes}
      role="img"
      aria-label={label}
    >
      <svg className="grid-lines" viewBox="0 0 100 100" aria-hidden="true" preserveAspectRatio="none">
        <rect x="0.5" y="0.5" width="99" height="99" />
        <line x1="50" y1="0" x2="50" y2="100" />
        <line x1="0" y1="50" x2="100" y2="50" />
        <line x1="0" y1="0" x2="100" y2="100" />
        <line x1="100" y1="0" x2="0" y2="100" />
      </svg>
      <div ref={target} className="grid-writer" />
    </div>
  );
}
