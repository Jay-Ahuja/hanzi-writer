import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, type Page } from "@playwright/test";
import { recordingKey, type RecordingIndex } from "../src/domain/recording.ts";

const AUDIO = resolve(import.meta.dirname, "../public/data/audio");
const index = JSON.parse(readFileSync(resolve(AUDIO, "index.json"), "utf8")) as RecordingIndex;

/** The pack that holds a word's recording, as the app fetches it. */
export const packUrl = (hanzi: string, pinyin: string) =>
  `**/data/audio/${index.packs[index.clips[recordingKey(hanzi, pinyin)][0]]}`;

/** Seed words by the size of their MP3, which is how `heard` tells them apart. */
const WORDS = new Map(
  [
    ["老师", "lǎoshī"],
    ["学生", "xuésheng"],
    ["谢谢", "xièxie"],
    ["中国", "zhōngguó"], // said by the computer voice
  ].map(([hanzi, pinyin]) => [index.clips[recordingKey(hanzi, pinyin)][2], hanzi]),
);

type What = "starts" | "stops" | "ends";

declare global {
  interface Window {
    /** How often the page unlocked speech by speaking an empty utterance (`unlockSpeech`). */
    __speechUnlocks?: number;
    /** Recordings by size, and the device voice by what it says, in the order they happened. */
    __sound?: (
      { what: What; bytes: number; state: AudioContextState } | { what: What; said: string; voice: string }
    )[];
  }
}

/** A device voice as the page sees it (`SpeechSynthesisVoice`). */
export interface FakeVoice {
  name: string;
  lang: string;
  localService: boolean;
  default: boolean;
  voiceURI: string;
}

const voice = (name: string, lang: string): FakeVoice => ({
  name,
  lang,
  localService: true,
  default: false,
  voiceURI: name,
});

/**
 * Chinese voices as headless Chromium 160 listed them on macOS (read 2026-12-25, in this order, among
 * 190; some left out): a Taiwan voice first, a Cantonese one, then mainland ones.
 */
export const MAC_VOICES: FakeVoice[] = [
  voice("Meijia", "zh-TW"),
  voice("Sinji", "zh-HK"),
  voice("Tingting", "zh-CN"),
  voice("Li-Mu", "zh-CN"),
];

/**
 * Stand in for the browser's speech (`speechSynthesis`), which in headless Chromium really speaks
 * through the machine's voices. Shaped on what Chromium did (2026-12-25): `getVoices()` is empty until
 * `voiceschanged`, and `cancel()` ends the current utterance with an error. Each utterance lasts
 * `ms`. What is said goes into `window.__sound`; an empty utterance (the unlock in a tap) is only
 * counted, in `window.__speechUnlocks`.
 * `fixtures.ts` installs it with no voices in every test; `listen` again with some.
 */
export async function fakeSpeech(page: Page, voices: FakeVoice[] = [], ms = 300): Promise<void> {
  await page.addInitScript(
    ({ voices, ms }) => {
      const sounds = (window.__sound ??= []);
      let listed: typeof voices = [];
      let current: { utterance: FakeUtterance; timer: number } | undefined;
      class FakeUtterance extends EventTarget {
        voice: (typeof voices)[number] | null = null;
        lang = "";
        onend: ((e: Event) => void) | null = null;
        onerror: ((e: Event) => void) | null = null;
        text: string;
        constructor(text = "") {
          super();
          this.text = text;
        }
      }
      const note = (u: FakeUtterance, what: "starts" | "stops" | "ends") =>
        sounds.push({ what, said: u.text, voice: `${u.voice?.name ?? "no voice"} ${u.lang}` });
      const synth = Object.assign(new EventTarget(), {
        getVoices: () => listed,
        speak(utterance: FakeUtterance) {
          if (!utterance.text) {
            window.__speechUnlocks = (window.__speechUnlocks ?? 0) + 1;
            return;
          }
          synth.cancel();
          note(utterance, "starts");
          const timer = window.setTimeout(() => {
            current = undefined;
            note(utterance, "ends");
            utterance.onend?.(new Event("end"));
          }, ms);
          current = { utterance, timer };
        },
        cancel() {
          if (!current) return;
          const { utterance, timer } = current;
          current = undefined;
          clearTimeout(timer);
          note(utterance, "stops");
          utterance.onerror?.(Object.assign(new Event("error"), { error: "interrupted" }));
        },
      });
      // Getters, as the browser's are: what is being said now.
      Object.defineProperties(synth, {
        speaking: { get: () => current !== undefined },
        pending: { get: () => false },
      });
      setTimeout(() => {
        listed = voices;
        synth.dispatchEvent(new Event("voiceschanged"));
      }, 50);
      Object.defineProperty(window, "speechSynthesis", { value: synth, configurable: true });
      Object.defineProperty(window, "SpeechSynthesisUtterance", { value: FakeUtterance, configurable: true });
    },
    { voices, ms },
  );
}

/**
 * Note every sound the page plays from its next load on, by watching the browser's own Web Audio: it
 * still decodes and plays the real recordings. `slow` plays them 50 times slower, so that a test can act
 * while a word is being said; the device voice then talks for 30 s a word. The device has `voices`
 * (`fakeSpeech`).
 */
export async function listen(
  page: Page,
  { slow = false, voices = MAC_VOICES }: { slow?: boolean; voices?: FakeVoice[] } = {},
): Promise<void> {
  await fakeSpeech(page, voices, slow ? 30_000 : 300);
  await page.addInitScript((slow) => {
    const sounds = (window.__sound ??= []);
    const sizes = new WeakMap<AudioBuffer, number>();
    const { decodeAudioData } = BaseAudioContext.prototype;
    BaseAudioContext.prototype.decodeAudioData = async function (bytes: ArrayBuffer) {
      const size = bytes.byteLength; // decoding empties `bytes`
      const buffer = await decodeAudioData.call(this, bytes);
      sizes.set(buffer, size);
      return buffer;
    };
    const { start, stop } = AudioBufferSourceNode.prototype;
    const stopped = new WeakSet<AudioScheduledSourceNode>();
    const note = (node: AudioBufferSourceNode, what: "starts" | "stops" | "ends") =>
      sounds.push({
        what,
        bytes: sizes.get(node.buffer!) ?? -1,
        state: node.context.state as AudioContextState,
      });
    AudioBufferSourceNode.prototype.start = function () {
      if (slow) this.playbackRate.value = 0.02;
      note(this, "starts");
      this.addEventListener("ended", () => stopped.has(this) || note(this, "ends"));
      start.call(this);
    };
    AudioBufferSourceNode.prototype.stop = function () {
      stopped.add(this);
      note(this, "stops");
      stop.call(this);
    };
  }, slow);
}

/**
 * What has been heard since the page loaded, e.g. ["老师 starts", "老师 ends"] for a recording, and
 * ["你好 said by Tingting zh-CN starts", …] for the device voice.
 */
export async function heard(page: Page): Promise<string[]> {
  const sounds = await page.evaluate(() => window.__sound!);
  return sounds.map((sound) =>
    "said" in sound
      ? `${sound.said} said by ${sound.voice} ${sound.what}`
      : `${WORDS.get(sound.bytes) ?? `unknown (${sound.bytes} bytes)`} ${sound.what}${sound.state === "running" ? "" : ` (${sound.state})`}`,
  );
}

/**
 * For a test that goes offline: a recording is kept on the device only once it has been fetched
 * (spec 02 #5), so fetching another fails there and Chromium logs it: ERR_INTERNET_DISCONNECTED, or
 * ERR_FAILED once the service worker answers it. The function returned checks that nothing but
 * recordings failed to load since the call (make it once offline), then clears as many of those logs
 * as recordings failed; any other console error stays and fails the test.
 */
export function onlyRecordingsMissing(page: Page, consoleErrors: string[]): () => void {
  const failed: string[] = [];
  page.on("requestfailed", (request) => failed.push(new URL(request.url()).pathname));
  return () => {
    expect(failed.filter((path) => !path.startsWith("/data/audio/"))).toEqual([]);
    let missing = failed.length;
    const others = consoleErrors.filter(
      (e) => !(/net::ERR_(INTERNET_DISCONNECTED|FAILED)/.test(e) && missing-- > 0),
    );
    consoleErrors.splice(0, Infinity, ...others);
  };
}

/** The app goes to the background, or comes back. Only its signal is made: the page itself keeps running. */
export async function become(page: Page, state: DocumentVisibilityState) {
  await page.evaluate((state) => {
    Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  }, state);
}
