import type { Overrides } from "./hskData.ts";

// Words the sources get wrong (wrong reading in the list, or no English anywhere). Keyed by the
// list's simplified|pinyin; checked by hand. Add to it when a build report or a learner finds one.
export const OVERRIDES: Overrides = {
  "便宜|biànyí": { p: "piányi", e: "cheap; inexpensive" },
  "干吗|gànmá": { e: "why?; what for?; what are you doing?" },
  "老头儿|lǎotóur": { e: "old man; father; husband (informal)" },
  "体检|tǐjiǎn": { e: "physical examination; health check-up" },
  "无可厚非|wúkě-hòufēi": { e: "not deserving criticism; understandable" },
  "下功夫|xià gōngfu": { e: "to put in time and effort; to work hard at" },
  "效仿|xiàofǎng": { e: "to imitate; to follow the example of" },
  "抑扬顿挫|yìyáng-dùncuò": { e: "rising and falling cadence (of speech or music)" },
};
