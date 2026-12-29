import type HanziWriter from "hanzi-writer";
import { useEffect, useRef, useState } from "react";
import { Icon } from "../../components/Icon.tsx";
import { GridLines } from "./GridLines.tsx";
import { createWriter } from "./writer.ts";

/**
 * A written character on its practice grid, shown whole, with a button that replays its stroke order.
 * `size` is the grid's side in CSS pixels. Drawn in the `--writer-stroke` of where it is.
 */
export function StrokeReplay({ char, size }: { char: string; size: number }) {
  const target = useRef<HTMLDivElement>(null);
  const writer = useRef<HanziWriter | null>(null);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const el = target.current;
    if (!el) return;
    const handle = createWriter(el, char, {
      size,
      padding: Math.round(size / 18),
      showOutline: true,
      onLoadError: () => setFailed(true),
    });
    writer.current = handle.writer;
    return () => {
      writer.current = null;
      setPlaying(false); // a new size cuts a replay short, and it never reports its end
      handle.dispose();
    };
  }, [char, size]);

  async function replay() {
    const w = writer.current;
    if (!w || playing || failed) return;
    setPlaying(true);
    await w.animateCharacter();
    if (writer.current === w) setPlaying(false);
  }

  return (
    <div className="replay" style={{ width: size, height: size }}>
      <GridLines />
      <div
        ref={target}
        className="grid-writer"
        data-testid="stroke-replay"
        data-playing={playing}
        aria-hidden="true"
      />
      {/* aria-disabled, not disabled, so the button keeps focus while it plays. */}
      <button type="button" onClick={() => void replay()} aria-disabled={playing || failed}>
        <Icon name="play" />
        <span className="visually-hidden">
          Replay <span lang="zh">{char}</span>
        </span>
      </button>
    </div>
  );
}
