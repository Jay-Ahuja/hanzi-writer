import { hanziOf } from "../../domain/recording.ts";
import { chooseVoice } from "../../domain/voice.ts";
import type { Sound } from "./speaker.ts";

/** How long to wait for a browser to list its voices (Chromium lists none until `voiceschanged`). */
const VOICES_MS = 1000;

/** How often to look whether the browser is still saying a word. */
const WATCH_MS = 1000;

let listed: Promise<SpeechSynthesisVoice[]> | undefined;

/** Held until it ends: Chromium can collect an utterance nobody holds, and then never end it. */
let saying: SpeechSynthesisUtterance | undefined;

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
      let watch: ReturnType<typeof setInterval> | undefined;
      let over = false;
      const end = () => {
        if (over) return;
        over = true;
        clearInterval(watch);
        if (saying === utterance) saying = undefined;
        onEnd();
      };
      // An error ends it too: cancelled, or not allowed.
      utterance.onend = utterance.onerror = end;
      synth.cancel();
      saying = utterance;
      synth.speak(utterance);
      // A browser can drop it without an event (iOS when speech isn't allowed): it has ended once
      // nothing is being said, or the speaker button would show it playing for ever (spec 02 #18).
      watch = setInterval(() => {
        if (!synth.speaking && !synth.pending) end();
      }, WATCH_MS);
      return () => {
        over = true;
        clearInterval(watch);
        synth.cancel();
      };
    },
  };
}

/**
 * Whether the device voice stops what other apps are playing (Spotify, a podcast): on iPhones and iPads,
 * where Safari speaks through a sound session that doesn't mix (docs/architecture.md, Gotchas). Every
 * browser there is Safari underneath, and an iPad calls itself a Mac, one with a touch screen.
 */
export function voiceStopsMusic(): boolean {
  const { userAgent, maxTouchPoints } = navigator;
  return /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
}

let primed = false;

/**
 * Let the device voice speak without a tap from now on: iOS lets speech start by itself only after
 * the page has spoken once while a tap is handled (unverified on a device, docs/architecture.md).
 * Even this empty utterance can stop another app's music, see `voiceStopsMusic`.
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
