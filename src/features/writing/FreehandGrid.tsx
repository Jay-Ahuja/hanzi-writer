import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CharacterResult } from "../../domain/grade.ts";
import type { Ink, Recognizer, Tolerance } from "../../domain/recognition.ts";
import { GridLines } from "./GridLines.tsx";
import { GridSpinner } from "./GridSpinner.tsx";
import { loadRecognizer } from "./recognizerData.ts";
import { StrokeAnimation } from "./StrokeAnimation.tsx";
import { usePen } from "./usePen.ts";

/** How long an accepted character stays on the grid before the next one. */
const FINISHED_PAUSE_MS = 400;

interface Props {
  char: string;
  /** Grid side in CSS pixels. */
  size: number;
  /** How close the ink must come to the character (strictness setting). */
  tolerance: Tolerance;
  label: string;
  onComplete(result: CharacterResult): void;
  /** Reveal couldn't load the character's strokes. */
  onLoadError(char: string): void;
}

/** What a stroke's points draw; a single point (a tap) draws a dot. */
function pathOf(stroke: Ink[number]): string {
  const [first, ...rest] = stroke.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`);
  return `M${first}${rest.length ? rest.map((p) => `L${p}`).join("") : "h0"}`;
}

/**
 * One 田字格 grid to write a character on as on paper (spec decisions #78–#81): the ink stays as
 * drawn, and nothing is judged until Check. Ink that isn't the character counts as a mistake and
 * stays, to be fixed or, when the app is wrong, accepted with "I wrote it right". Reveal plays the
 * character's strokes, then gives a blank grid again. Remount (via `key`) for the next character.
 */
export function FreehandGrid({ char, size, tolerance, label, onComplete, onLoadError }: Props) {
  const [recognizer, setRecognizer] = useState<Recognizer | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [ink, setInk] = useState<Ink>([]);
  const [mistakes, setMistakes] = useState(0);
  const [hinted, setHinted] = useState(false);
  // The ink on the grid was checked and refused; false again as soon as it changes.
  const [refused, setRefused] = useState(false);
  // When the refused ink has more strokes than the character: how many each (never which character).
  const [tooMany, setTooMany] = useState<{ drawn: number; has: number } | null>(null);
  // "complete": accepted, pausing on the grid before the next character.
  const [phase, setPhase] = useState<"writing" | "revealing" | "complete">("writing");
  const checkRef = useRef<HTMLButtonElement>(null);
  const finished = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // Latest callback for the timer, which outlives the render that set it.
  const latestOnComplete = useRef(onComplete);
  useLayoutEffect(() => {
    latestOnComplete.current = onComplete;
  });
  useEffect(() => () => clearTimeout(finished.current), []);
  // The last character's Check, or the last word's grade, took the focus with it when it went.
  useEffect(() => {
    if (document.activeElement === document.body) checkRef.current?.focus({ preventScroll: true });
  }, []);

  /** Resolves true once loaded. A load that finishes after this character is gone changes nothing. */
  const load = useCallback(
    () =>
      loadRecognizer(char).then(
        (r) => {
          setRecognizer(r);
          setLoadError(null);
          return true;
        },
        (e: unknown) => {
          setLoadError(e instanceof Error ? e.message : String(e));
          return false;
        },
      ),
    [char],
  );
  useEffect(() => {
    void load();
  }, [load]);

  function change(next: Ink) {
    setInk(next);
    setRefused(false);
  }

  const writing = phase === "writing";
  const pen = usePen(writing, (stroke) => change([...ink, stroke]));

  function finish(result: CharacterResult) {
    setPhase("complete");
    finished.current = setTimeout(() => latestOnComplete.current(result), FINISHED_PAUSE_MS);
  }

  const canCheck = writing && recognizer !== null && ink.length > 0 && !refused;
  function check() {
    // Not in the middle of a stroke (a second finger on the button).
    if (!canCheck || pen.isDown()) return;
    if (recognizer.matches(ink, char, tolerance)) {
      finish({ mistakes, hinted });
    } else {
      setMistakes(mistakes + 1);
      setRefused(true);
      const drawn = ink.filter((s) => s.length > 0).length;
      const has = recognizer.strokeCount(char);
      setTooMany(drawn > has ? { drawn, has } : null);
    }
  }

  /** The app misread the ink: take it as the character, and take back the mistake it counted. */
  function overrule() {
    if (!writing || pen.isDown()) return;
    setMistakes(mistakes - 1);
    finish({ mistakes: mistakes - 1, hinted });
  }

  function reveal() {
    if (!writing) return;
    pen.cancel(); // the grid goes, and with it the end of a stroke still being drawn
    change([]);
    setHinted(true);
    setPhase("revealing");
  }

  async function retry() {
    // The button goes once it has worked; Check is what it was for.
    if (await load()) checkRef.current?.focus();
  }

  const canErase = writing && ink.length > 0;
  // As wide as the grid, or wider when a short screen makes the grid too narrow for four buttons.
  const rowWidth = `max(${size}px, min(100%, 22rem))`;
  return (
    <>
      {phase === "revealing" ? (
        <StrokeAnimation
          char={char}
          size={size}
          label={`${label}: the character's strokes`}
          rowsBelow={false}
          onDone={() => setPhase("writing")}
          onLoadError={onLoadError}
        />
      ) : (
        <div
          className={phase === "complete" ? "grid grid-complete" : "grid"}
          style={{ width: size, height: size }}
          data-testid="writing-grid"
          data-step="write"
          data-mode="freehand"
          data-char={char}
          data-size={size}
          data-padding={0}
          data-ready={recognizer !== null}
          data-strokes-done={ink.length}
          data-mistakes={mistakes}
          data-hinted={hinted}
          role="img"
          aria-label={label}
          ref={pen.ref}
          {...pen.handlers}
        >
          <GridLines />
          {!recognizer && !loadError && <GridSpinner />}
          {/* Remounted by every refusal, so its red flash plays again. */}
          {refused && writing && <span key={mistakes} className="grid-miss" aria-hidden="true" />}
          <svg className="ink" viewBox={`0 0 ${size} ${size}`} strokeWidth={size / 36} aria-hidden="true">
            {ink.map((stroke, i) => (
              <path key={i} d={pathOf(stroke)} />
            ))}
            {pen.stroke && <path d={pathOf(pen.stroke)} />}
          </svg>
        </div>
      )}
      <div className="ink-feedback" style={{ width: rowWidth }}>
        {loadError ? (
          <>
            <p role="alert">Couldn't load what checks your writing ({loadError}). Your writing is kept.</p>
            <button type="button" onClick={() => void retry()}>
              Try again
            </button>
          </>
        ) : (
          refused &&
          writing && (
            <>
              <p role="alert">
                {tooMany
                  ? `You wrote ${tooMany.drawn} strokes; this character has ${tooMany.has}.`
                  : "That doesn't look like the character."}{" "}
                Fix it or Reveal it.
              </p>
              <button type="button" onClick={overrule}>
                I wrote it right
              </button>
            </>
          )
        )}
      </div>
      {/* aria-disabled, not disabled, so a focused button keeps focus. */}
      <div className="quiz-actions ink-actions" style={{ width: rowWidth }}>
        <button type="button" aria-disabled={!canErase} onClick={() => canErase && change(ink.slice(0, -1))}>
          Erase last
        </button>
        <button type="button" aria-disabled={!canErase} onClick={() => canErase && change([])}>
          Clear
        </button>
        <button type="button" aria-disabled={!writing} onClick={reveal}>
          Reveal
        </button>
        <button type="button" className="primary" ref={checkRef} aria-disabled={!canCheck} onClick={check}>
          Check
        </button>
      </div>
    </>
  );
}
