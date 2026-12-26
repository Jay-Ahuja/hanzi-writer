import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { recordingKey } from "../../domain/recording.ts";

/**
 * A browser's speech, shaped on what Chromium did (2026-12-25, e2e/sound.ts `fakeSpeech`): no voices
 * until `voiceschanged`, and `cancel()` ends what is being said with an error.
 */
function fakeBrowser(voices: { name: string; lang: string }[]) {
  const said: { text: string; voice?: string; lang: string }[] = [];
  let listed: typeof voices = [];
  let current: Utterance | undefined;
  class Utterance {
    voice?: { name: string };
    lang = "";
    onend: (() => void) | null = null;
    onerror: (() => void) | null = null;
    text: string;
    constructor(text: string) {
      this.text = text;
    }
  }
  const synth = Object.assign(new EventTarget(), {
    getVoices: () => listed.map((v) => ({ ...v, localService: true, default: false })),
    speak(u: Utterance) {
      said.push({ text: u.text, voice: u.voice?.name, lang: u.lang });
      current = u;
    },
    cancel() {
      const u = current;
      current = undefined;
      u?.onerror?.();
    },
  });
  vi.stubGlobal("speechSynthesis", synth);
  vi.stubGlobal("SpeechSynthesisUtterance", Utterance);
  return {
    said,
    list() {
      listed = voices;
      synth.dispatchEvent(new Event("voiceschanged"));
    },
    finish: () => current?.onend?.(),
  };
}

const MANDARIN = [
  { name: "Sinji", lang: "zh-HK" },
  { name: "Tingting", lang: "zh-CN" },
];
const key = recordingKey("你好", "nǐhǎo");

// The module remembers its voices and whether it unlocked speech: a fresh copy for each test.
const load = async () => {
  vi.resetModules();
  return import("./deviceVoice.ts");
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("deviceVoice", () => {
  it("waits for the browser to list its voices, then says the characters in a Mandarin voice", async () => {
    const browser = fakeBrowser(MANDARIN);
    const { deviceVoice } = await load();
    const sound = deviceVoice(key);
    browser.list();
    const ended = vi.fn();
    (await sound)!.start(ended);
    expect(browser.said).toEqual([{ text: "你好", voice: "Tingting", lang: "zh-CN" }]);
    browser.finish();
    expect(ended).toHaveBeenCalledOnce();
  });

  it("is cut off at once, which ends it", async () => {
    const browser = fakeBrowser(MANDARIN);
    browser.list();
    const { deviceVoice } = await load();
    const ended = vi.fn();
    const cutOff = (await deviceVoice(key))!.start(ended);
    cutOff();
    expect(ended).toHaveBeenCalledOnce();
  });

  it("gives up after 1 s without a list, and asks again the next time", async () => {
    const browser = fakeBrowser(MANDARIN);
    const { deviceVoice } = await load();
    let answered = false;
    const first = deviceVoice(key).finally(() => (answered = true));
    await vi.advanceTimersByTimeAsync(999);
    expect(answered).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await first).toBeUndefined();
    // Asked again before the list comes: it waits for it, rather than keep the empty answer.
    const second = deviceVoice(key);
    browser.list();
    expect(await second).toBeDefined();
  });

  it("is undefined with only a Cantonese voice, or no speech at all", async () => {
    fakeBrowser([{ name: "Sinji", lang: "zh-HK" }]).list();
    expect(await (await load()).deviceVoice(key)).toBeUndefined();
    vi.unstubAllGlobals();
    expect(await (await load()).deviceVoice(key)).toBeUndefined();
  });
});

describe("unlockSpeech", () => {
  it("speaks once, silently, in the first tap only", async () => {
    const browser = fakeBrowser(MANDARIN);
    const { unlockSpeech } = await load();
    unlockSpeech();
    unlockSpeech();
    expect(browser.said).toEqual([{ text: "", voice: undefined, lang: "" }]);
  });

  it("does nothing without speech", async () => {
    const { unlockSpeech } = await load();
    expect(() => unlockSpeech()).not.toThrow();
  });
});
