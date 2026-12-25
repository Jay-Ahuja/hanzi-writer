import type HanziWriter from "hanzi-writer";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CharacterResult } from "../../domain/grade.ts";
import { GridLines } from "./GridLines.tsx";
import { GridSpinner } from "./GridSpinner.tsx";
import { useStrokes } from "./useStrokes.ts";
import { createWriter } from "./writer.ts";

/** How long a finished character stays on the grid, so its last stroke visibly snaps into place. */
const FINISHED_PAUSE_MS = 400;
/** Mistakes on one stroke before its outline shows as a hint (spec decision #6). */
const HINT_AFTER_MISTAKES = 3;

interface Props {
  char: string;
  /** Grid side in CSS pixels. */
  size: number;
  /** Hanzi Writer's stroke tolerance (1 is its default; the strictness setting, AC20). */
  leniency?: number;
  label: string;
  /**
   * "write" (default): from memory, on an empty grid, with Hint and Reveal. "trace": over the
   * character's outline, as the new-word intro's second step; no Hint or Reveal.
   */
  step?: "trace" | "write";
  onComplete(result: CharacterResult): void;
  onLoadError(char: string): void;
}

/** The running writer and how to (re)start its quiz; set by the effect, used by the buttons. */
interface Live {
  writer: HanziWriter;
  startQuiz(): void;
}

/**
 * One 田字格 grid running a Hanzi Writer quiz for one character, with Hint and Reveal below it.
 * Every stroke is checked as it ends: a correct one stays, a wrong one is erased and counted as
 * a mistake. After 3 mistakes on a stroke, Hint, or Reveal, the character counts as hinted.
 * Remount (via `key`) for the next character.
 */
export function CharacterQuiz({
  char,
  size,
  leniency = 1,
  label,
  step = "write",
  onComplete,
  onLoadError,
}: Props) {
  const target = useRef<HTMLDivElement>(null);
  const live = useRef<Live | null>(null);
  const [ready, setReady] = useState(false);
  const [strokesDone, setStrokesDone] = useState(0);
  const [mistakes, setMistakes] = useState(0);
  const [hinted, setHinted] = useState(false);
  /** The stroke last shown as a hint; its message stays until that stroke is written. */
  const [shownStroke, setShownStroke] = useState<number | null>(null);
  const [revealing, setRevealing] = useState(false);
  // The last stroke is in: the character pauses on the grid, and Hint/Reveal are off.
  const [complete, setComplete] = useState(false);
  // Read by Hanzi Writer's callbacks, which outlive any one render. Mistakes are counted here,
  // not from the quiz, because Reveal restarts the quiz and the quiz's own count restarts with it.
  const counts = useRef({ strokesDone: 0, mistakes: 0, hinted: false, complete: false });
  // Latest callbacks without restarting the quiz when the parent re-renders.
  const callbacks = useRef({ onComplete, onLoadError });
  useLayoutEffect(() => {
    callbacks.current = { onComplete, onLoadError };
  });
  const padding = Math.round(size * 0.05);
  const trace = step === "trace";
  const strokeCount = useStrokes(char)?.[0].strokes.length;

  const markHinted = () => {
    counts.current.hinted = true;
    setHinted(true);
  };
  /** The next stroke is lighting up on the grid: say so. */
  const markStrokeShown = () => {
    markHinted();
    setShownStroke(counts.current.strokesDone);
  };

  useEffect(() => {
    const el = target.current;
    if (!el) return;
    let active = true;
    let finished: ReturnType<typeof setTimeout> | undefined;
    counts.current = { strokesDone: 0, mistakes: 0, hinted: false, complete: false };
    const handle = createWriter(el, char, {
      size,
      padding,
      showCharacter: false,
      showOutline: trace,
      showHintAfterMisses: HINT_AFTER_MISTAKES,
      leniency,
      // Slower than the default flash, so a hint is visible long enough to follow.
      strokeHighlightSpeed: 0.5,
      highlightOnComplete: false,
      // The learner's own line: about as thick as the character's strokes.
      drawingWidth: Math.max(8, Math.round(size * 0.04)),
      onLoadError: () => callbacks.current.onLoadError(char),
    });
    const { writer } = handle;
    const startQuiz = () =>
      writer
        .quiz({
          onCorrectStroke: (s) => {
            if (!active) return;
            counts.current.strokesDone = s.strokeNum + 1;
            setStrokesDone(s.strokeNum + 1);
          },
          onMistake: (s) => {
            if (!active) return;
            counts.current.mistakes++;
            setMistakes(counts.current.mistakes);
            // Hanzi Writer shows the hint itself at this point (showHintAfterMisses).
            if (s.mistakesOnStroke >= HINT_AFTER_MISTAKES) markStrokeShown();
          },
          onComplete: () => {
            counts.current.complete = true;
            setComplete(true);
            const { mistakes: m, hinted: h } = counts.current;
            finished = setTimeout(() => {
              if (active) callbacks.current.onComplete({ mistakes: m, hinted: h });
            }, FINISHED_PAUSE_MS);
          },
        })
        .then(() => {
          if (active) setReady(true);
        });
    live.current = { writer, startQuiz: () => void startQuiz() };
    void startQuiz();
    return () => {
      active = false;
      live.current = null;
      clearTimeout(finished);
      handle.dispose();
    };
  }, [char, size, padding, trace, leniency]);

  // Off while loading, revealing, or pausing after the last stroke (there is no next stroke, and
  // a hint then would not count). aria-disabled, not disabled, so a focused button keeps focus.
  const off = !ready || revealing || complete;

  function hint() {
    if (!live.current || off || counts.current.complete) return;
    markStrokeShown();
    void live.current.writer.highlightStroke(counts.current.strokesDone);
  }

  /** Animate the whole character, then restart the quiz over its outline for tracing. */
  async function reveal() {
    const current = live.current;
    if (!current || off || counts.current.complete) return;
    markHinted();
    setRevealing(true);
    await current.writer.animateCharacter();
    if (live.current !== current) return; // unmounted or remounted meanwhile
    await current.writer.showOutline();
    if (live.current !== current) return;
    counts.current.strokesDone = 0;
    setStrokesDone(0);
    setShownStroke(null);
    current.startQuiz();
    setRevealing(false);
  }

  return (
    <>
      <div
        className={complete ? "grid grid-complete" : "grid"}
        style={{ width: size, height: size }}
        data-testid="writing-grid"
        data-step={step}
        data-char={char}
        data-size={size}
        data-padding={padding}
        data-leniency={leniency}
        data-ready={ready}
        data-strokes-done={strokesDone}
        data-mistakes={mistakes}
        data-hinted={hinted}
        data-revealing={revealing}
        role="img"
        aria-label={label}
      >
        <GridLines />
        {!ready && <GridSpinner />}
        {/* Remounted by every mistake, so its red flash plays again. */}
        {mistakes > 0 && <span key={mistakes} className="grid-miss" aria-hidden="true" />}
        <div ref={target} className="grid-writer" />
      </div>
      <p className="tip tip-stroke" aria-live="polite">
        {trace
          ? strokeCount && `Stroke ${Math.min(strokesDone + 1, strokeCount)} of ${strokeCount}`
          : shownStroke === strokesDone && !complete && "Watch the next stroke, then draw it."}
      </p>
      {trace ? (
        <div className="quiz-actions" style={{ width: size }} aria-hidden="true" />
      ) : (
        <div className="quiz-actions" style={{ width: size }}>
          <button type="button" onClick={hint} aria-disabled={off}>
            Hint
          </button>
          <button type="button" onClick={() => void reveal()} aria-disabled={off}>
            Reveal
          </button>
        </div>
      )}
    </>
  );
}
