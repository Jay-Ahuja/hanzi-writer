import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { hasRecording } from "../../data/recordings.ts";
import type { Card } from "../../db/db.ts";
import { recordingKey } from "../../domain/recording.ts";
import { speaker, unlockSound } from "./webAudio.ts";

export interface WordAudio {
  playing: boolean;
  /** A tap on the speaker button found neither a recording nor a device voice. */
  failed: boolean;
  /** Say it without a tap; silent when it can't be, and when "Say words automatically" is off. */
  autoplay(): void;
  /** Say it because the learner tapped the speaker button. */
  play(): void;
  stop(): void;
}

/**
 * The sound of the word on screen (none: `undefined`): its recording, or the device voice (spec 02).
 * A recording is looked up and loaded as soon as the word appears, to be ready when it has been
 * written. Any sound stops when the word changes, the screen goes, or the app is no longer in view;
 * nothing resumes by itself. `automatic` is the "Say words automatically" setting: off, only a tap on
 * the speaker button says a word.
 */
export function useWordAudio(
  card: Pick<Card, "hanzi" | "pinyin"> | undefined,
  automatic: boolean,
): WordAudio {
  const key = card && recordingKey(card.hanzi, card.pinyin);
  const state = useSyncExternalStore(speaker.subscribe, speaker.state);

  // The word on screen now. Set when a word appears, cleared when it goes; an answer about any other
  // word is late and dropped.
  const onScreen = useRef<string>(undefined);

  const lookUp = useCallback((word: string) => {
    hasRecording(word).then(
      (has) => {
        if (has && onScreen.current === word) speaker.prepare(word);
      },
      () => {}, // no list of recordings: asked again when the word is said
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

  return {
    playing: state === "playing",
    failed: state === "failed",
    // Asked even before the lookup has answered: a recording that arrives in time is played, else the
    // device voice says the word; with neither, autoplay is silent.
    autoplay: () => {
      // A word finished just as the app goes to the background would start after everything was stopped.
      if (automatic && key && document.visibilityState !== "hidden") speaker.say(key);
    },
    play: () => {
      if (key) speaker.say(key, { tapped: true });
    },
    stop: speaker.stop,
  };
}
