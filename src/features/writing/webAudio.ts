import { loadRecording } from "../../data/recordings.ts";
import { deviceVoice, unlockSpeech, voiceStopsMusic } from "./deviceVoice.ts";
import { createSpeaker, type Sound } from "./speaker.ts";

/**
 * Where words are played: one Web Audio context for the page's life, made at the first tap that starts a
 * session. Web Audio rather than an <audio> element, since one tap unlocks it for every later sound and
 * an iPhone's silent switch should mute it (both unverified on a device, docs/architecture.md).
 */
let context: AudioContext | undefined;

/** Safari's Audio Session API, which TypeScript doesn't know yet. */
type WithAudioSession = Navigator & { audioSession?: { type: string } };

/**
 * Let words play without a tap from now on. iOS allows it only when called while a tap is handled.
 * Never throws: a browser without sound still lets the learner study, in silence.
 */
export function unlockSound(): void {
  if (!voiceStopsMusic()) unlockSpeech();
  // Words play mixed with what other apps are playing, rather than instead of it (AC50).
  const session = (navigator as WithAudioSession).audioSession;
  if (session) session.type = "ambient";
  try {
    context ??= new AudioContext();
  } catch {
    return;
  }
  // Not running before the first unlock, and after iOS interrupts it (a call, the background).
  if (context.state !== "running") context.resume().catch(() => {});
}

async function loadSound(key: string): Promise<Sound> {
  const bytes = await loadRecording(key);
  const player = (context ??= new AudioContext());
  const buffer = await player.decodeAudioData(bytes);
  return {
    start(onEnd) {
      const source = player.createBufferSource();
      source.buffer = buffer;
      source.connect(player.destination);
      source.onended = onEnd;
      source.start();
      return () => source.stop();
    },
  };
}

/** The one voice of the app: a word at a time, whichever screen asks; the device voice when there is no recording. */
export const speaker = createSpeaker({
  load: loadSound,
  voice: deviceVoice,
  voiceStopsMusic,
  unlockVoice: unlockSpeech,
  ready: async () => {
    if (context && context.state !== "running") await context.resume();
  },
});
