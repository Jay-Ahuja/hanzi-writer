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
  ].map(([hanzi, pinyin]) => [index.clips[recordingKey(hanzi, pinyin)][2], hanzi]),
);

declare global {
  interface Window {
    __sound?: { what: "starts" | "stops" | "ends"; bytes: number; state: AudioContextState }[];
  }
}

/**
 * Note every sound the page plays from its next load on, by watching the browser's own Web Audio: it
 * still decodes and plays the real recordings. `slow` plays them 50 times slower, so that a test can act
 * while a word is being said.
 */
export async function listen(page: Page, { slow = false } = {}): Promise<void> {
  await page.addInitScript((slow) => {
    const sounds: NonNullable<Window["__sound"]> = (window.__sound = []);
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

/** What has been heard since the page loaded, e.g. ["老师 starts", "老师 ends"]. */
export async function heard(page: Page): Promise<string[]> {
  const sounds = await page.evaluate(() => window.__sound!);
  return sounds.map(
    ({ what, bytes, state }) =>
      `${WORDS.get(bytes) ?? `unknown (${bytes} bytes)`} ${what}${state === "running" ? "" : ` (${state})`}`,
  );
}

/**
 * For a test that goes offline: recordings aren't kept on the device yet (spec 02 milestone 2), so
 * fetching one fails there and Chromium logs it. The function returned checks that nothing but
 * recordings failed to load since the call (make it once offline), then clears those logs; any other console error stays and fails the test.
 */
export function onlyRecordingsMissing(page: Page, consoleErrors: string[]): () => void {
  const failed: string[] = [];
  page.on("requestfailed", (request) => failed.push(new URL(request.url()).pathname));
  return () => {
    expect(failed.filter((path) => !path.startsWith("/data/audio/"))).toEqual([]);
    const others = consoleErrors.filter((e) => !e.includes("net::ERR_INTERNET_DISCONNECTED"));
    consoleErrors.splice(0, Infinity, ...others);
  };
}
