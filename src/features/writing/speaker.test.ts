import { describe, expect, it } from "vitest";
import { createSpeaker, type Sound } from "./speaker.ts";

/** A promise settled by the test, to choose what finishes when. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((res, rej) => ((resolve = res), (reject = rej)));
  return { promise, resolve, reject };
}

/** A sound that notes in `log` when it starts and stops; `end()` lets the latest play finish. */
function sound(name: string, log: string[]) {
  const ends: (() => void)[] = [];
  const made: Sound = {
    start(onEnd) {
      log.push(`${name} starts`);
      ends.push(onEnd);
      return () => log.push(`${name} stops`);
    },
  };
  return { sound: made, end: (play = ends.length - 1) => ends[play]() };
}

/** Let every promise already settled run its callbacks. */
const settle = () => new Promise((done) => setTimeout(done, 0));

/**
 * A speaker whose loads the test settles by word, in the order they were asked for. The device has no
 * voice unless `voice` gives one, and the 1.5 s a recording gets runs out only when the test calls
 * `timeOut()` (the latest wait first).
 */
function setUp({
  ready = () => Promise.resolve(),
  voice = (_key: string): Promise<Sound | undefined> => Promise.resolve(undefined),
  voiceStopsMusic = false,
} = {}) {
  const log: string[] = [];
  const loads: { key: string; load: ReturnType<typeof deferred<Sound>> }[] = [];
  const waits: { ms: number; over: () => void }[] = [];
  const voiced: string[] = [];
  const unlocks: string[] = [];
  const speaker = createSpeaker({
    ready,
    voiceStopsMusic: () => voiceStopsMusic,
    unlockVoice: () => void unlocks.push("unlocked"),
    load: (key) => {
      const load = deferred<Sound>();
      loads.push({ key, load });
      return load.promise;
    },
    voice: (key) => {
      voiced.push(key);
      return voice(key);
    },
    wait: (ms) => new Promise<void>((over) => waits.push({ ms, over })),
  });
  const timeOut = (wait = waits.length - 1) => waits[wait].over();
  return { log, loads, speaker, waits, timeOut, voiced, unlocks };
}

/** A device whose voice says any word, noting it in `log` as "voice <key>". */
function withVoice(log: string[]) {
  const ends: (() => void)[] = [];
  const voice = (key: string) =>
    Promise.resolve<Sound>({
      start(onEnd) {
        log.push(`voice ${key} starts`);
        ends.push(onEnd);
        return () => log.push(`voice ${key} stops`);
      },
    });
  return { voice, end: () => ends.at(-1)!() };
}

describe("createSpeaker", () => {
  it("says a prepared word, loading it once, and is playing until it ends", async () => {
    const { log, loads, speaker } = setUp();
    const a = sound("a", log);
    speaker.prepare("a");
    loads[0].load.resolve(a.sound);
    speaker.say("a");
    await settle();
    expect(loads.map((l) => l.key)).toEqual(["a"]);
    expect(log).toEqual(["a starts"]);
    expect(speaker.state()).toBe("playing");
    a.end();
    expect(speaker.state()).toBe("idle");
  });

  it("stops at once, and stays idle", async () => {
    const { log, loads, speaker } = setUp();
    speaker.say("a");
    loads[0].load.resolve(sound("a", log).sound);
    await settle();
    speaker.stop();
    expect(log).toEqual(["a starts", "a stops"]);
    expect(speaker.state()).toBe("idle");
  });

  it("never plays a word that loads after stop (AC36)", async () => {
    const { log, loads, speaker } = setUp();
    speaker.say("a");
    speaker.stop();
    loads[0].load.resolve(sound("a", log).sound);
    await settle();
    expect(log).toEqual([]);
    expect(speaker.state()).toBe("idle");
  });

  it("never plays an older word over a newer one, even when the older loads last (AC36)", async () => {
    const { log, loads, speaker } = setUp();
    speaker.say("a");
    speaker.say("b");
    loads[1].load.resolve(sound("b", log).sound);
    await settle();
    loads[0].load.resolve(sound("a", log).sound);
    await settle();
    expect(log).toEqual(["b starts"]);
    expect(speaker.state()).toBe("playing");
  });

  it("starts over when asked again while playing; the first play's end changes nothing", async () => {
    const { log, loads, speaker } = setUp();
    const a = sound("a", log);
    speaker.say("a");
    loads[0].load.resolve(a.sound);
    await settle();
    speaker.say("a", { tapped: true });
    await settle();
    expect(log).toEqual(["a starts", "a stops", "a starts"]);
    a.end(0); // the browser reports a stopped sound's end a moment later
    expect(speaker.state()).toBe("playing");
    a.end(1);
    expect(speaker.state()).toBe("idle");
  });

  it("answers a tap at once, but shows nothing while autoplay loads", () => {
    const { speaker } = setUp();
    speaker.say("a");
    expect(speaker.state()).toBe("idle");
    speaker.say("a", { tapped: true });
    expect(speaker.state()).toBe("playing");
  });

  it("fails silently for autoplay, says so after a tap, and loads again on the next tap", async () => {
    const { log, loads, speaker } = setUp();
    speaker.say("a");
    loads[0].load.reject(new Error("offline"));
    await settle();
    expect(speaker.state()).toBe("idle");

    speaker.say("a", { tapped: true });
    loads[1].load.reject(new Error("offline"));
    await settle();
    expect(speaker.state()).toBe("failed");

    speaker.say("a", { tapped: true });
    expect(speaker.state()).toBe("playing");
    loads[2].load.resolve(sound("a", log).sound);
    await settle();
    expect(log).toEqual(["a starts"]);
  });

  it("a load that fails after the learner moved on reports nothing, and doesn't ask for the voice", async () => {
    const { loads, speaker, voiced } = setUp();
    speaker.say("a", { tapped: true });
    speaker.stop();
    loads[0].load.reject(new Error("offline"));
    await settle();
    expect(speaker.state()).toBe("idle");
    expect(voiced).toEqual([]);
  });

  it("doesn't play once the device allows sound, if it was stopped while waiting for that", async () => {
    const allowed = deferred<void>();
    const { log, loads, speaker } = setUp({ ready: () => allowed.promise });
    speaker.say("a");
    loads[0].load.resolve(sound("a", log).sound);
    await settle();
    speaker.stop();
    allowed.resolve();
    await settle();
    expect(log).toEqual([]);
  });

  it("says a word without a recording in the device voice at once (AC38)", async () => {
    const log: string[] = [];
    const device = withVoice(log);
    const { loads, speaker, waits } = setUp({ voice: device.voice });
    speaker.say("a");
    loads[0].load.reject(new Error("No recording for a"));
    await settle();
    expect(log).toEqual(["voice a starts"]);
    expect(speaker.state()).toBe("playing");
    expect(waits.map((w) => w.ms)).toEqual([1500]); // it didn't have to wait for the limit
    device.end();
    expect(speaker.state()).toBe("idle");
  });

  it("gives a recording 1.5 s, then says the word in the device voice and drops the recording (AC38)", async () => {
    const log: string[] = [];
    const { loads, speaker, timeOut, voiced } = setUp({ voice: withVoice(log).voice });
    speaker.say("a");
    await settle();
    expect(voiced).toEqual([]);
    timeOut();
    await settle();
    expect(log).toEqual(["voice a starts"]);
    loads[0].load.resolve(sound("a", log).sound);
    await settle();
    expect(log).toEqual(["voice a starts"]);
  });

  it("plays a recording that is ready within 1.5 s, and never asks for the voice", async () => {
    const log: string[] = [];
    const { loads, speaker, timeOut, voiced } = setUp({ voice: withVoice(log).voice });
    speaker.say("a");
    loads[0].load.resolve(sound("a", log).sound);
    await settle();
    timeOut();
    await settle();
    expect(log).toEqual(["a starts"]);
    expect(voiced).toEqual([]);
  });

  it("counts waiting for the device to allow sound in the 1.5 s (spec 02 #18)", async () => {
    const log: string[] = [];
    const { loads, speaker, timeOut } = setUp({
      ready: () => new Promise<void>(() => {}), // never allowed
      voice: withVoice(log).voice,
    });
    speaker.say("a", { tapped: true });
    loads[0].load.resolve(sound("a", log).sound);
    await settle();
    expect(log).toEqual([]);
    timeOut();
    await settle();
    expect(log).toEqual(["voice a starts"]);
    expect(speaker.state()).toBe("playing");
  });

  it("with no recording and no voice, autoplay is silent and a tap fails (AC39)", async () => {
    const { loads, speaker, voiced } = setUp();
    speaker.say("a");
    loads[0].load.reject(new Error("No recording for a"));
    await settle();
    expect(voiced).toEqual(["a"]);
    expect(speaker.state()).toBe("idle");
    speaker.say("a", { tapped: true });
    loads[1].load.reject(new Error("No recording for a"));
    await settle();
    expect(speaker.state()).toBe("failed");
  });

  it("a voice that fails to start is no voice", async () => {
    const { loads, speaker } = setUp({ voice: () => Promise.reject(new Error("speech is broken")) });
    speaker.say("a", { tapped: true });
    loads[0].load.reject(new Error("No recording for a"));
    await settle();
    expect(speaker.state()).toBe("failed");
  });

  it("never says a word in the voice after the learner moved on, even when the voice answers late", async () => {
    const log: string[] = [];
    const device = withVoice(log);
    const late = deferred<Sound | undefined>();
    const { loads, speaker, timeOut } = setUp({
      voice: (key) => (key === "a" ? late.promise : device.voice(key)),
    });
    speaker.say("a");
    loads[0].load.reject(new Error("No recording for a"));
    await settle();
    speaker.say("b");
    timeOut(); // b's recording is slow too
    await settle();
    expect(log).toEqual(["voice b starts"]);
    late.resolve(await device.voice("a"));
    await settle();
    expect(log).toEqual(["voice b starts"]);
    // And an old limit running out says nothing either.
    speaker.stop();
    timeOut(0);
    await settle();
    expect(log).toEqual(["voice b starts", "voice b stops"]);
  });

  it("stops the device voice at once", async () => {
    const log: string[] = [];
    const { loads, speaker } = setUp({ voice: withVoice(log).voice });
    speaker.say("a");
    loads[0].load.reject(new Error("No recording for a"));
    await settle();
    speaker.stop();
    expect(log).toEqual(["voice a starts", "voice a stops"]);
    expect(speaker.state()).toBe("idle");
  });

  describe("where the device voice stops the music of other apps (iPhone and iPad, AC50)", () => {
    it("autoplay never uses the voice: a word without a recording is silent", async () => {
      const log: string[] = [];
      const { loads, speaker, voiced, unlocks, waits } = setUp({
        voice: withVoice(log).voice,
        voiceStopsMusic: true,
      });
      speaker.say("a");
      loads[0].load.reject(new Error("No recording for a"));
      await settle();
      expect(waits).toEqual([]); // no limit that could end in the voice
      expect(voiced).toEqual([]);
      expect(unlocks).toEqual([]);
      expect(log).toEqual([]);
      expect(speaker.state()).toBe("idle");
    });

    it("autoplay plays a recording that takes longer than 1.5 s, unless the learner moved on", async () => {
      const log: string[] = [];
      const { loads, speaker, waits } = setUp({ voice: withVoice(log).voice, voiceStopsMusic: true });
      speaker.say("a");
      await settle();
      expect(waits).toEqual([]); // nothing gives up on it after 1.5 s
      loads[0].load.resolve(sound("a", log).sound);
      await settle();
      expect(log).toEqual(["a starts"]);
      speaker.say("b");
      speaker.stop();
      loads[1].load.resolve(sound("b", log).sound);
      await settle();
      expect(log).toEqual(["a starts", "a stops"]);
    });

    it("a tap says a word without a recording, unlocking the voice in the tap itself", async () => {
      const log: string[] = [];
      const { loads, speaker, unlocks } = setUp({ voice: withVoice(log).voice, voiceStopsMusic: true });
      speaker.say("a", { tapped: true });
      expect(unlocks).toEqual(["unlocked"]); // before anything is awaited: iOS allows it only in the tap
      loads[0].load.reject(new Error("No recording for a"));
      await settle();
      expect(log).toEqual(["voice a starts"]);
    });

    it("finishing a word leaves alone what a tap is saying, or about to say; once over, it is said again", async () => {
      const log: string[] = [];
      const device = withVoice(log);
      const { loads, speaker } = setUp({ voice: device.voice, voiceStopsMusic: true });
      speaker.say("a", { tapped: true });
      speaker.say("a"); // finished while the tap still waits for the recording
      expect(speaker.state()).toBe("playing");
      loads[0].load.reject(new Error("No recording for a"));
      await settle();
      speaker.say("a"); // finished while the voice talks
      await settle();
      expect(log).toEqual(["voice a starts"]);
      expect(speaker.state()).toBe("playing");
      device.end();
      speaker.say("a");
      loads[1].load.resolve(sound("a", log).sound);
      await settle();
      expect(log).toEqual(["voice a starts", "a starts"]);
    });

    it("another word is said even while a tapped one is", async () => {
      const log: string[] = [];
      const { loads, speaker } = setUp({ voiceStopsMusic: true });
      speaker.say("a", { tapped: true });
      loads[0].load.resolve(sound("a", log).sound);
      await settle();
      speaker.say("b");
      loads[1].load.resolve(sound("b", log).sound);
      await settle();
      expect(log).toEqual(["a starts", "a stops", "b starts"]);
    });

    it("a tap on a loaded recording the device won't play says so, and only the next tap uses the voice", async () => {
      const log: string[] = [];
      const { loads, speaker, timeOut, unlocks, voiced } = setUp({
        ready: () => new Promise<void>(() => {}), // never allowed
        voice: withVoice(log).voice,
        voiceStopsMusic: true,
      });
      speaker.prepare("a");
      loads[0].load.resolve(sound("a", log).sound);
      await settle();
      speaker.say("a", { tapped: true });
      timeOut();
      await settle();
      expect(voiced).toEqual([]); // not unlocked in that tap, so iOS would drop it
      expect(speaker.state()).toBe("failed");
      speaker.say("a", { tapped: true });
      expect(unlocks).toEqual(["unlocked"]);
      timeOut();
      await settle();
      expect(log).toEqual(["voice a starts"]);
    });

    it("autoplay gives a loaded recording 1.5 s to be allowed, then stays silent", async () => {
      const allowed = deferred<void>();
      const { log, loads, speaker, timeOut } = setUp({
        ready: () => allowed.promise,
        voiceStopsMusic: true,
      });
      speaker.say("a");
      loads[0].load.resolve(sound("a", log).sound);
      await settle();
      timeOut();
      await settle();
      allowed.resolve(); // by a touch much later
      await settle();
      expect(log).toEqual([]);
      expect(speaker.state()).toBe("idle");
    });

    it("a tap while the recording is still loading unlocks the voice, in case it doesn't arrive", () => {
      const { speaker, unlocks } = setUp({ voiceStopsMusic: true });
      speaker.prepare("a");
      speaker.say("a", { tapped: true });
      expect(unlocks).toEqual(["unlocked"]);
    });

    it("a tap on a word whose recording is loaded leaves the voice alone", async () => {
      const log: string[] = [];
      const { loads, speaker, unlocks, voiced } = setUp({
        voice: withVoice(log).voice,
        voiceStopsMusic: true,
      });
      speaker.prepare("a");
      loads[0].load.resolve(sound("a", log).sound);
      await settle();
      speaker.say("a", { tapped: true });
      await settle();
      expect(log).toEqual(["a starts"]);
      expect(unlocks).toEqual([]);
      expect(voiced).toEqual([]);
    });
  });

  it("tells subscribers when the state changes, until they leave", () => {
    const { speaker } = setUp();
    const seen: string[] = [];
    const leave = speaker.subscribe(() => seen.push(speaker.state()));
    speaker.say("a", { tapped: true });
    speaker.stop();
    leave();
    speaker.say("a", { tapped: true });
    expect(seen).toEqual(["playing", "idle"]);
  });
});
