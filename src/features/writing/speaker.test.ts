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

/** A speaker whose loads the test settles by word, in the order they were asked for. */
function setUp({ ready = () => Promise.resolve() } = {}) {
  const log: string[] = [];
  const loads: { key: string; load: ReturnType<typeof deferred<Sound>> }[] = [];
  const speaker = createSpeaker({
    ready,
    load: (key) => {
      const load = deferred<Sound>();
      loads.push({ key, load });
      return load.promise;
    },
  });
  return { log, loads, speaker };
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

  it("a load that fails after the learner moved on reports nothing", async () => {
    const { loads, speaker } = setUp();
    speaker.say("a", { tapped: true });
    speaker.stop();
    loads[0].load.reject(new Error("offline"));
    await settle();
    expect(speaker.state()).toBe("idle");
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
