import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { hasRecording } from "../../data/recordings.ts";
import type { Card } from "../../db/db.ts";
import { recordingKey } from "../../domain/recording.ts";
import { speaker, unlockSound } from "./webAudio.ts";

export interface WordAudio {
  /** The word on screen has a recording. */
  available: boolean;
  playing: boolean;
  /** A tap on the speaker button couldn't be answered. */
  failed: boolean;
  /** Say it without a tap; silent when it can't be. */
  autoplay(): void;
  /** Say it because the learner tapped the speaker button. */
  play(): void;
  stop(): void;
}

/**
 * The recording of the word on screen (none: `undefined`). It is looked up and loaded as soon as the
 * word appears, to be ready when it has been written. Any sound stops when the word changes, the screen
 * goes, or the app is no longer in view; nothing resumes by itself.
 */
export function useWordAudio(card: Pick<Card, "hanzi" | "pinyin"> | undefined): WordAudio {
  const key = card && recordingKey(card.hanzi, card.pinyin);
  const state = useSyncExternalStore(speaker.subscribe, speaker.state);
  /** The latest word found to have a recording. */
  const [recorded, setRecorded] = useState<string>();

  // The word on screen now. Set when a word appears, cleared when it goes; an answer about any other
  // word is late and dropped.
  const onScreen = useRef<string>(undefined);

  const lookUp = useCallback((word: string) => {
    hasRecording(word).then(
      (has) => {
        if (!has || onScreen.current !== word) return;
        setRecorded(word);
        speaker.prepare(word);
      },
      () => {}, // no list of recordings: asked again when the word is finished, and by the next word
    );
  }, []);

  useEffect(() => {
    if (!key) return;
    onScreen.current = key;
    lookUp(key);
    return () => {
      onScreen.current = undefined;
      speaker.stop();
    };
  }, [key, lookUp]);

  useEffect(() => {
    const hidden = () => {
      if (document.visibilityState === "hidden") speaker.stop();
    };
    // iOS can take the sound away again (a call, the background): any later touch gives it back.
    document.addEventListener("visibilitychange", hidden);
    document.addEventListener("pointerup", unlockSound);
    document.addEventListener("touchend", unlockSound);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      document.removeEventListener("pointerup", unlockSound);
      document.removeEventListener("touchend", unlockSound);
    };
  }, []);

  const available = key !== undefined && recorded === key;
  return {
    available,
    playing: state === "playing",
    failed: state === "failed",
    // Asked even before the lookup has answered: a recording that arrives while its word is still on
    // screen is played, and a word without one fails silently.
    autoplay: () => {
      if (!key) return;
      // A word finished just as the app goes to the background would start after everything was stopped.
      if (document.visibilityState !== "hidden") speaker.say(key);
      if (!available) lookUp(key); // the first try failed: what can be said gets its button too
    },
    play: () => {
      if (available) speaker.say(key, { tapped: true });
    },
    stop: speaker.stop,
  };
}
