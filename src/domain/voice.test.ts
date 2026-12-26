import { describe, expect, it } from "vitest";
import { chooseVoice, type VoiceInfo } from "./voice.ts";

const voice = (name: string, lang: string, localService = true): VoiceInfo => ({
  name,
  lang,
  localService,
  default: false,
});

/**
 * Chinese voices as `speechSynthesis.getVoices()` gave them in Playwright's headless Chromium 160 on
 * macOS (read 2026-12-25), in that order, among 190 voices; a few of the 21 left out.
 */
const MAC = [
  voice("Eddy (Chinese (China mainland))", "zh-CN"),
  voice("Eddy (Chinese (Taiwan))", "zh-TW"),
  voice("Li-Mu", "zh-CN"),
  voice("Meijia", "zh-TW"),
  voice("Sinji", "zh-HK"),
  voice("Tingting", "zh-CN"),
];

describe("chooseVoice", () => {
  it("takes a mainland voice first (spec 02 #12)", () => {
    expect(chooseVoice(MAC)?.name).toBe("Eddy (Chinese (China mainland))");
    expect(chooseVoice([...MAC].reverse())?.name).toBe("Tingting");
  });

  it("takes a Taiwan voice when there is no mainland one", () => {
    expect(chooseVoice(MAC.filter((v) => v.lang !== "zh-CN"))?.name).toBe("Eddy (Chinese (Taiwan))");
  });

  it("never takes a Cantonese voice, or a voice for another language (AC38)", () => {
    expect(chooseVoice([voice("Sinji", "zh-HK")])).toBeUndefined();
    expect(
      chooseVoice([voice("a", "yue-HK"), voice("b", "zh-yue"), voice("c", "zh-Hant-HK")]),
    ).toBeUndefined();
    expect(chooseVoice([voice("Samantha", "en-US"), voice("Kyoko", "ja-JP")])).toBeUndefined();
    expect(chooseVoice([])).toBeUndefined();
  });

  it("reads the other ways a language can be written", () => {
    // Not seen on a device: BCP 47 allows them, and some platforms write an underscore.
    for (const lang of ["zh_CN", "zh-cn", "zh-Hans-CN", "cmn-Hans-CN", "cmn-CN"])
      expect(chooseVoice([voice("Sinji", "zh-HK"), voice("x", lang)])?.name, lang).toBe("x");
    for (const lang of ["zh_TW", "zh-Hant-TW", "cmn-Hant-TW"])
      expect(chooseVoice([voice("Sinji", "zh-HK"), voice("x", lang)])?.name, lang).toBe("x");
  });

  it("prefers a voice on the device, which works offline, then the device's default", () => {
    const online = voice("online", "zh-CN", false);
    const onDevice = voice("on device", "zh-CN");
    expect(chooseVoice([online, onDevice])?.name).toBe("on device");
    expect(chooseVoice([onDevice, { ...voice("default", "zh-CN"), default: true }])?.name).toBe("default");
    // Mainland beats Taiwan even when only the Taiwan voice is on the device.
    expect(chooseVoice([voice("tw", "zh-TW"), online])?.name).toBe("online");
  });
});
