import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { recordingKey } from "../../domain/recording.ts";

/**
 * A browser's speech, shaped on what Chromium did (2026-12-25, e2e/sound.ts `fakeSpeech`): no voices
 * until `voiceschanged`, and `cancel()` ends what is being said with an error. Utterances queue: one
 * spoken while another is being said waits for it. `silent` drops every utterance without an event, as
 * iOS can when speech isn't allowed; with `late`, an utterance waits until `begin()`.
 */
function fakeBrowser(
  voices: { name: string; lang: string }[],
  { silent = false, late = false }: { silent?: boolean; late?: boolean } = {},
) {
  const said: { text: string; voice?: string; lang: string }[] = [];
  let listed: typeof voices = [];
  let current: Utterance | undefined;
  const queue: Utterance[] = [];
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
  const next = () => {
    current = queue.shift();
    if (current) said.push({ text: current.text, voice: current.voice?.name, lang: current.lang });
  };
  const synth = Object.assign(new EventTarget(), {
    getVoices: () => listed.map((v) => ({ ...v, localService: true, default: false })),
    speak(u: Utterance) {
      if (silent) return;
      queue.push(u);
      if (!current && !late) next();
    },
    cancel() {
      const u = current;
      queue.length = 0;
      current = undefined;
      u?.onerror?.();
    },
  });
  // Getters, not values: Object.assign would copy what they say now.
  Object.defineProperties(synth, {
    speaking: { get: () => current !== undefined },
    pending: { get: () => queue.length > 0 },
  });
  vi.stubGlobal("speechSynthesis", synth);
  vi.stubGlobal("SpeechSynthesisUtterance", Utterance);
  return {
    said,
    list() {
      listed = voices;
      synth.dispatchEvent(new Event("voiceschanged"));
    },
    begin: () => next(),
    finish() {
      const u = current;
      next();
      u?.onend?.();
    },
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

  it("is cut off at once: the browser stops saying it, and no end is reported after", async () => {
    const browser = fakeBrowser(MANDARIN);
    browser.list();
    const { deviceVoice } = await load();
    const ended = vi.fn();
    const cutOff = (await deviceVoice(key))!.start(ended);
    expect(speechSynthesis.speaking).toBe(true);
    cutOff();
    expect(speechSynthesis.speaking).toBe(false);
    await vi.advanceTimersByTimeAsync(5000);
    expect(ended).not.toHaveBeenCalled();
  });

  it("stops whatever it was saying before it says the next word", async () => {
    const browser = fakeBrowser(MANDARIN);
    browser.list();
    const { deviceVoice } = await load();
    const first = vi.fn();
    (await deviceVoice(key))!.start(first);
    (await deviceVoice(recordingKey("老师", "lǎoshī")))!.start(() => {});
    expect(first).toHaveBeenCalledOnce();
    expect(browser.said.map((s) => s.text)).toEqual(["你好", "老师"]);
  });

  it("ends a word the browser dropped without a word, once nothing is being said (spec 02 #18)", async () => {
    fakeBrowser(MANDARIN, { silent: true }).list();
    const { deviceVoice } = await load();
    const ended = vi.fn();
    (await deviceVoice(key))!.start(ended);
    await vi.advanceTimersByTimeAsync(999);
    expect(ended).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(ended).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(5000);
    expect(ended).toHaveBeenCalledOnce();
  });

  it("waits for a word the browser is slow to start", async () => {
    const browser = fakeBrowser(MANDARIN, { late: true });
    browser.list();
    const { deviceVoice } = await load();
    const ended = vi.fn();
    (await deviceVoice(key))!.start(ended);
    await vi.advanceTimersByTimeAsync(3000);
    expect(ended).not.toHaveBeenCalled();
    browser.begin();
    browser.finish();
    expect(ended).toHaveBeenCalledOnce();
  });

  it("lets a long word be said to its end, which ends it once", async () => {
    const browser = fakeBrowser(MANDARIN);
    browser.list();
    const { deviceVoice } = await load();
    const ended = vi.fn();
    (await deviceVoice(key))!.start(ended);
    await vi.advanceTimersByTimeAsync(5000);
    expect(ended).not.toHaveBeenCalled();
    browser.finish();
    await vi.advanceTimersByTimeAsync(5000);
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

describe("voiceStopsMusic", () => {
  const MAC =
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/27.2 Safari/605.1.15";
  it.each([
    ["an iPhone", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15", 5, true],
    ["an iPad, which calls itself a Mac", MAC, 5, true],
    ["a Mac", MAC, 0, false],
    ["an Android phone", "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/143.0.0.0", 5, false],
  ])("on %s", async (_device, userAgent, maxTouchPoints, stops) => {
    vi.stubGlobal("navigator", { userAgent, maxTouchPoints });
    expect((await load()).voiceStopsMusic()).toBe(stops);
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
