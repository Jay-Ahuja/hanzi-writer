import { hanziOf } from "../../domain/recording.ts";
import { chooseVoice } from "../../domain/voice.ts";
import type { Sound } from "./speaker.ts";

/** How long to wait for a browser to list its voices (Chromium lists none until `voiceschanged`). */
const VOICES_MS = 1000;

let listed: Promise<SpeechSynthesisVoice[]> | undefined;

/** The device's voices; an empty list is asked for again next time. */
function voices(synth: SpeechSynthesis): Promise<SpeechSynthesisVoice[]> {
  const now = synth.getVoices();
  if (now.length) return Promise.resolve(now);
  listed ??= new Promise<SpeechSynthesisVoice[]>((done) => {
    const finish = () => {
      clearTimeout(timer);
      synth.removeEventListener("voiceschanged", finish);
      done(synth.getVoices());
    };
    const timer = setTimeout(finish, VOICES_MS);
    synth.addEventListener("voiceschanged", finish);
  }).then((list) => {
    if (!list.length) listed = undefined;
    return list;
  });
  return listed;
}

const speech = (): SpeechSynthesis | undefined =>
  typeof speechSynthesis !== "undefined" && typeof SpeechSynthesisUtterance !== "undefined"
    ? speechSynthesis
    : undefined;

/**
 * A word, by its `recordingKey`, in the device's Mandarin voice (spec 02, AC38); undefined when the
 * browser has no speech or no Mandarin voice. Only the characters are spoken, so a word with several
 * readings may be misread (spec 02, risks).
 */
export async function deviceVoice(key: string): Promise<Sound | undefined> {
  const synth = speech();
  if (!synth) return undefined;
  const voice = chooseVoice(await voices(synth));
  if (!voice) return undefined;
  return {
    start(onEnd) {
      const utterance = new SpeechSynthesisUtterance(hanziOf(key));
      utterance.voice = voice;
      utterance.lang = voice.lang;
      // An error ends it too: cancelled, or not allowed.
      utterance.onend = utterance.onerror = () => onEnd();
      synth.cancel();
      synth.speak(utterance);
      return () => synth.cancel();
    },
  };
}

let primed = false;

/**
 * Let the device voice speak without a tap from now on: iOS lets speech start by itself only after
 * the page has spoken once while a tap is handled (unverified on a device, docs/architecture.md).
 */
export function unlockSpeech(): void {
  const synth = speech();
  if (primed || !synth) return;
  primed = true;
  try {
    synth.speak(new SpeechSynthesisUtterance(""));
  } catch {
    // no speech: the learner studies in silence
  }
}
