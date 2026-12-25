import type HanziWriter from "hanzi-writer";
import { useEffect, useRef, useState } from "react";
import { Icon } from "../../components/Icon.tsx";
import { createWriter } from "./writer.ts";

const SIZE = 72;

/** A small character, shown whole, with a button that replays its stroke order. */
export function StrokeReplay({ char }: { char: string }) {
  const target = useRef<HTMLDivElement>(null);
  const writer = useRef<HanziWriter | null>(null);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const el = target.current;
    if (!el) return;
    const handle = createWriter(el, char, {
      size: SIZE,
      padding: 4,
      showOutline: true,
      onLoadError: () => setFailed(true),
    });
    writer.current = handle.writer;
    return () => {
      writer.current = null;
      handle.dispose();
    };
  }, [char]);

  async function replay() {
    const w = writer.current;
    if (!w || playing || failed) return;
    setPlaying(true);
    await w.animateCharacter();
    if (writer.current === w) setPlaying(false);
  }

  return (
    <div className="replay">
      <div
        ref={target}
        className="replay-char"
        style={{ width: SIZE, height: SIZE }}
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
