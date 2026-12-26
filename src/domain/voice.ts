/** What the app reads of a device voice (the Web Speech API's `SpeechSynthesisVoice`). */
export interface VoiceInfo {
  name: string;
  /** A BCP 47 tag: "zh-CN", "zh-TW", "zh-HK" (Cantonese)… */
  lang: string;
  /** On the device, so it works offline. */
  localService: boolean;
  default: boolean;
}

/** Mainland Mandarin first, then Taiwan's (spec 02 #12); anything else, Cantonese included, never. */
function regionRank(lang: string): number | undefined {
  const tag = lang.replace(/_/g, "-").toLowerCase().split("-");
  if (tag[0] !== "zh" && tag[0] !== "cmn") return undefined;
  const region = tag.slice(1).find((part) => part.length === 2);
  return region === "cn" ? 0 : region === "tw" ? 1 : undefined;
}

/**
 * The voice to say a word with when it has no recording (AC38): mainland Mandarin, then Taiwan
 * Mandarin, never Cantonese. Among those, one on the device, then the device's default, then the
 * first listed. Undefined when the device has no Mandarin voice.
 */
export function chooseVoice<V extends VoiceInfo>(voices: readonly V[]): V | undefined {
  const score = (v: V) => [regionRank(v.lang)!, v.localService ? 0 : 1, v.default ? 0 : 1];
  let best: V | undefined;
  for (const v of voices) {
    if (regionRank(v.lang) === undefined) continue;
    if (!best) {
      best = v;
      continue;
    }
    const [a, b] = [score(v), score(best)];
    const i = a.findIndex((x, n) => x !== b[n]);
    if (i >= 0 && a[i] < b[i]) best = v;
  }
  return best;
}
