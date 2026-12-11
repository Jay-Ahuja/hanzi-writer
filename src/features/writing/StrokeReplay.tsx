import HanziWriter from "hanzi-writer";
import { useEffect, useRef, useState } from "react";
import { loadStrokeData } from "./strokeData.ts";
import { OUTLINE_COLOR } from "./writerColors.ts";

const SIZE = 88;

/** A small character, shown whole, with a button that replays its stroke order. */
export function StrokeReplay({ char }: { char: string }) {
  const target = useRef<HTMLDivElement>(null);
  const writer = useRef<HanziWriter | null>(null);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const el = target.current;
    if (!el) return;
    let active = true;
    const w = HanziWriter.create(el, char, {
      width: SIZE,
      height: SIZE,
      padding: 4,
      showOutline: true,
      outlineColor: OUTLINE_COLOR,
      strokeAnimationSpeed: 1.5,
      delayBetweenStrokes: 150,
      charDataLoader: (c, onLoad, onError) => {
        loadStrokeData(c).then(onLoad, onError);
      },
      onLoadCharDataError: () => {
        if (active) setFailed(true);
      },
    });
    writer.current = w;
    return () => {
      active = false;
      writer.current = null;
      void w.pauseAnimation();
      el.replaceChildren();
    };
  }, [char]);

  async function replay() {
    const w = writer.current;
    if (!w) return;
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
      <button type="button" onClick={() => void replay()} disabled={playing || failed}>
        Replay <span lang="zh">{char}</span>
      </button>
    </div>
  );
}
