import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { GridLines } from "./GridLines.tsx";
import { GridSpinner } from "./GridSpinner.tsx";
import { createWriter } from "./writer.ts";

/** How long the finished character stays on the grid before the trace step. */
const FINISHED_PAUSE_MS = 600;

interface Props {
  char: string;
  /** Grid side in CSS pixels. */
  size: number;
  label: string;
  /** Keep room for the message and buttons under the grid (default); false when the caller shows its own. */
  rowsBelow?: boolean;
  /** The animation has played through once. */
  onDone(): void;
  /** Given, a tap on the grid or on "Tap to skip" under it (with `rowsBelow`) ends the watching early. */
  onSkip?(): void;
  onLoadError(char: string): void;
}

/**
 * The watch step of the new-word intro, and freehand writing's Reveal: a 田字格 grid that plays the
 * character's stroke order over its outline, once, then hands over. Remount (via `key`) for another character.
 */
export function StrokeAnimation({ char, size, label, rowsBelow = true, onDone, onSkip, onLoadError }: Props) {
  const target = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const callbacks = useRef({ onDone, onLoadError });
  useLayoutEffect(() => {
    callbacks.current = { onDone, onLoadError };
  });
  const padding = Math.round(size * 0.05);

  useEffect(() => {
    const el = target.current;
    if (!el) return;
    let active = true;
    let finished: ReturnType<typeof setTimeout> | undefined;
    const handle = createWriter(el, char, {
      size,
      padding,
      showCharacter: false,
      showOutline: true,
      onLoadError: () => callbacks.current.onLoadError(char),
    });
    void (async () => {
      if (!(await handle.loaded) || !active) return;
      setReady(true);
      await handle.writer.animateCharacter();
      if (!active) return;
      finished = setTimeout(() => {
        if (active) callbacks.current.onDone();
      }, FINISHED_PAUSE_MS);
    })();
    return () => {
      active = false;
      clearTimeout(finished);
      handle.dispose();
    };
  }, [char, size, padding]);

  return (
    <>
      <div
        className="grid"
        style={{ width: size, height: size }}
        data-testid="writing-grid"
        data-step="watch"
        data-char={char}
        data-size={size}
        data-padding={padding}
        data-ready={ready}
        role="img"
        aria-label={label}
        onClick={onSkip}
      >
        <GridLines />
        {!ready && <GridSpinner />}
        <div ref={target} className="grid-writer" />
      </div>
      {/* Keeps the grid where the quiz's message and Hint/Reveal row will put it, so nothing jumps. */}
      {rowsBelow && (
        <>
          <p className="tip tip-stroke">
            {onSkip && (
              <button type="button" className="tip-skip" onClick={onSkip}>
                Tap to skip
              </button>
            )}
          </p>
          <div className="quiz-actions" style={{ width: size }} aria-hidden="true" />
        </>
      )}
    </>
  );
}
