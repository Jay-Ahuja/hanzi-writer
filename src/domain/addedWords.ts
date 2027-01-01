import type { HskWord } from "./hsk.ts";
import type { Script } from "../db/db.ts";

/** A word a level's list lacked, and its place in the list as shipped now. */
export interface AddedWord {
  level: number;
  /** Its position in the level's list, counting from 0 with every added word in place. */
  at: number;
  /** Only in decks of this script: the other's always had it. */
  script?: Script;
  word: HskWord;
}

/**
 * Second readings the HSK standard teaches in the same level as the first, which the source list leaves
 * out (还 hái, still, but not huán, to return; spec 01 #93). `npm run data:build` puts them in the shipped
 * lists; `addMissingWords` in the HSK decks added before. In list order within a level. Not here: a second
 * way to say the same word (谁 shuí, 熟 shóu, 编辑 biānji) and the suffix 头 tou.
 */
export const ADDED_WORDS: readonly AddedWord[] = [
  { level: 1, at: 66, word: { s: "地", t: "地", p: "dì", e: "ground; field; land", n: "(soil, the floor)" } },
  {
    level: 1,
    at: 110,
    word: { s: "干", t: "乾", p: "gān", e: "dry; dried food; in vain", n: "(no water left)" },
  },
  {
    level: 1,
    at: 151,
    word: { s: "还", t: "還", p: "huán", e: "to return; to pay back", n: "(a book, money)" },
  },
  { level: 2, at: 52, word: { s: "长", t: "長", p: "cháng", e: "long; length", n: "(hair, a river, time)" } },
  {
    level: 2,
    at: 108,
    word: {
      s: "倒",
      t: "倒",
      p: "dǎo",
      e: "to fall over; to collapse; to go bankrupt",
      n: "(a tree, a person)",
    },
  },
  {
    level: 2,
    at: 112,
    word: { s: "得", t: "得", p: "dé", e: "to get; to obtain; to win", n: "(a prize, a grade, an illness)" },
  },
  {
    level: 3,
    at: 28,
    word: {
      s: "背",
      t: "背",
      p: "bēi",
      e: "to carry on one's back; to shoulder",
      n: "(a schoolbag, a child)",
    },
  },
  {
    level: 3,
    at: 382,
    word: { s: "精神", t: "精神", p: "jīngshén", e: "spirit; mind; essence", n: "(mental, not physical)" },
  },
  {
    level: 3,
    at: 703,
    word: {
      s: "调",
      t: "調",
      p: "tiáo",
      e: "to adjust; to mix; to season (food)",
      n: "(volume, temperature, flavours)",
    },
  },
  {
    level: 4,
    at: 166,
    word: {
      s: "倒车",
      t: "倒車",
      p: "dàochē",
      e: "to reverse; to back up (a vehicle)",
      n: "(parking a car)",
    },
  },
  {
    level: 4,
    at: 325,
    word: { s: "划", t: "划", p: "huá", e: "to row; to paddle; to be worth it", n: "(a boat)" },
  },
  {
    level: 4,
    at: 424,
    word: {
      s: "卷",
      t: "卷",
      p: "juàn",
      e: "volume; scroll; examination paper",
      n: "(measure word for books)",
    },
  },
  {
    level: 4,
    at: 710,
    word: { s: "挑", t: "挑", p: "tiǎo", e: "to raise; to poke; to stir up", n: "(with a stick, trouble)" },
  },
  {
    level: 5,
    at: 640,
    word: { s: "扇", t: "扇", p: "shān", e: "to fan; to slap (a face)", n: "(moving air with the hand)" },
  },
  {
    level: 5,
    at: 768,
    word: { s: "吐", t: "吐", p: "tù", e: "to vomit; to throw up", n: "(when feeling sick)" },
  },
  {
    level: 6,
    at: 552,
    word: {
      s: "露",
      t: "露",
      p: "lòu",
      e: "to show; to reveal; to let slip",
      n: "(spoken, teeth, a secret)",
    },
  },
  {
    level: 6,
    at: 569,
    word: {
      s: "蒙",
      t: "矇",
      p: "mēng",
      e: "to deceive; to make a wild guess",
      n: "(tricking someone, an exam)",
    },
  },
  {
    level: 7,
    at: 717,
    word: { s: "大意", t: "大意", p: "dàyì", e: "general idea; gist; main idea", n: "(of a text)" },
  },
  {
    level: 7,
    at: 746,
    word: {
      s: "担",
      t: "擔",
      p: "dàn",
      e: "load carried on a shoulder pole; picul (50 kg)",
      n: "(measure word for loads)",
    },
  },
  {
    level: 7,
    at: 828,
    word: { s: "地道", t: "地道", p: "dìdào", e: "tunnel; underground passage", n: "(dug under the ground)" },
  },
  {
    level: 7,
    at: 1173,
    word: { s: "缝", t: "縫", p: "féng", e: "to sew; to stitch", n: "(clothes, a wound)" },
  },
  {
    level: 7,
    at: 1669,
    word: {
      s: "哄",
      t: "鬨",
      p: "hòng",
      e: "uproar; to create a disturbance",
      n: "(a crowd fooling around)",
    },
  },
  {
    level: 7,
    at: 1670,
    word: { s: "哄", t: "哄", p: "hǒng", e: "to coax; to soothe; to humour", n: "(a crying child)" },
  },
  {
    level: 7,
    at: 1781,
    word: { s: "晃", t: "晃", p: "huàng", e: "to sway; to shake", n: "(from side to side)" },
  },
  {
    level: 7,
    at: 2827,
    word: {
      s: "闷",
      t: "悶",
      p: "mēn",
      e: "stuffy; to cover tightly; to keep to oneself",
      n: "(no fresh air, shut indoors)",
    },
  },
  {
    level: 7,
    at: 3011,
    word: { s: "拧", t: "擰", p: "nǐng", e: "to twist; to screw", n: "(a bottle cap, a screw)" },
  },
  {
    level: 7,
    at: 3835,
    word: { s: "率", t: "率", p: "shuài", e: "to lead; to command", n: "(troops, a team)" },
  },
];

/**
 * Words the traditional lists left out, since the source wrote them with a rare character that has no
 * strokes (岁 as 嵗; spec 01 #94). The source list has them, so only `addMissingWords` needs these.
 */
export const MISSING_TRADITIONAL: readonly AddedWord[] = [
  {
    level: 1,
    at: 48,
    script: "traditional",
    word: { s: "出", t: "出", p: "chū", e: "to go out; to come out; to occur", n: "(out, single char)" },
  },
  {
    level: 1,
    at: 351,
    script: "traditional",
    word: {
      s: "岁",
      t: "歲",
      p: "suì",
      e: "years old; classifier for years (of age); year",
      n: "(age in years)",
    },
  },
  {
    level: 3,
    at: 76,
    script: "traditional",
    word: { s: "厂", t: "廠", p: "chǎng", e: "factory; yard; depot", n: "(factory, single)" },
  },
  {
    level: 3,
    at: 957,
    script: "traditional",
    word: { s: "总", t: "總", p: "zǒng", e: "general; overall; to sum up", n: "(always, overall)" },
  },
  {
    level: 7,
    at: 3821,
    script: "traditional",
    word: {
      s: "竖",
      t: "豎",
      p: "shù",
      e: "to erect; vertical; vertical stroke (in Chinese characters)",
      n: "(stand upright, vertical)",
    },
  },
];
