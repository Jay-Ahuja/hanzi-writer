import HanziWriter, { type HanziWriterOptions } from "hanzi-writer";
import { loadStrokeData } from "./strokeData.ts";
import { writerColors } from "./writerColors.ts";

/** A Hanzi Writer drawn into an element, and how to take it down again. */
export interface WriterHandle {
  writer: HanziWriter;
  /** Settles once the stroke data has loaded (true) or failed to (false); it never hangs. */
  loaded: Promise<boolean>;
  /** Stop any quiz or animation and clear the element. Safe to call more than once. */
  dispose(): void;
}

export type WriterOptions = Partial<HanziWriterOptions> & {
  /** Side of the square writer in CSS pixels. */
  size: number;
  padding: number;
  /** Called once if the character's stroke data can't be loaded (not after dispose). */
  onLoadError?(): void;
};

/**
 * The one place the app creates a Hanzi Writer: stroke data from the app's own files, the app's
 * animation speed, the theme's colours (writerColors), a `loaded` promise that also settles on failure (the
 * library's quiz() never does), and a dispose that undoes whatever the writer was doing.
 * Hanzi Writer has no destroy: its document listeners stay (see Gotchas in docs/architecture.md).
 */
export function createWriter(el: HTMLElement, char: string, options: WriterOptions): WriterHandle {
  const { size, padding, onLoadError, ...rest } = options;
  let disposed = false;
  let settle: (ok: boolean) => void = () => {};
  const loaded = new Promise<boolean>((resolve) => {
    settle = resolve;
  });
  const writer = HanziWriter.create(el, char, {
    width: size,
    height: size,
    padding,
    ...writerColors(el),
    // Quick enough not to stall a session.
    strokeAnimationSpeed: 1.5,
    delayBetweenStrokes: 150,
    ...rest,
    charDataLoader: (c, onLoad, onError) => {
      loadStrokeData(c).then(onLoad, onError);
    },
    onLoadCharDataSuccess: () => settle(true),
    onLoadCharDataError: () => {
      settle(false);
      if (!disposed) onLoadError?.();
    },
  });
  return {
    writer,
    loaded,
    dispose() {
      if (disposed) return;
      disposed = true;
      writer.cancelQuiz();
      // pauseAnimation throws (synchronously) once the stroke data has failed to load.
      try {
        writer.pauseAnimation().catch(() => {});
      } catch {
        // nothing was animating
      }
      el.replaceChildren();
    },
  };
}
