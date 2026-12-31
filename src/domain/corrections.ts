import type { HskWord } from "./hsk.ts";

/**
 * An HSK word the lists shipped with the wrong reading, before and after. `was` and `now` carry the
 * English and note only when the reading changed them (脏 is zàng "organ" and zāng "dirty").
 */
export interface Correction {
  /** The level whose list has the mistake: 结果 is wrong in HSK 2 and right in HSK 7–9. */
  level: number;
  s: string;
  /** Traditional, when it differs from `s`. */
  t?: string;
  /** With `t` when the wrong reading is written with other characters in traditional (臟, organ; 髒, dirty). */
  was: Reading & { t?: string };
  now: Reading;
  /** `was` is a word of its own, not a mistake for `now`: see `SECOND_READINGS`. */
  secondReading?: true;
}

type Reading = Pick<HskWord, "p"> & Partial<Pick<HskWord, "e" | "n">>;

/**
 * The words and levels whose reading in the source HSK list isn't the one the HSK website gives (every word
 * compared on 2026-12-29, spec 01 #92), without those where both are right (血 xuè or xiě, 小心 xiǎoxin or
 * xiǎoxīn).
 */
const WRONG_READINGS: readonly Correction[] = [
  {
    level: 1,
    s: "教",
    was: { p: "jiào", e: "religion; teaching; to make", n: "(religion, teach)" },
    now: { p: "jiāo", e: "to teach; to instruct", n: "(give lessons in a subject)" },
  },
  { level: 2, s: "不一会儿", t: "不一會兒", was: { p: "bù yīhuǐr" }, now: { p: "bù yīhuìr" } },
  { level: 2, s: "大海", was: { p: "dǎhǎi" }, now: { p: "dàhǎi" } },
  {
    level: 2,
    s: "教学",
    t: "教學",
    was: { p: "jiāo xué", e: "to teach (as a professor)", n: "(teaching, pedagogy)" },
    now: { p: "jiàoxué", e: "teaching; instruction", n: "(what goes on in a classroom)" },
  },
  {
    level: 2,
    s: "结果",
    t: "結果",
    was: { p: "jiē guǒ", e: "to bear fruit", n: "(verb, plant produces)" },
    now: { p: "jiéguǒ", e: "result; outcome; as a result", n: "(how something turned out)" },
  },
  {
    level: 2,
    s: "数",
    t: "數",
    was: { p: "shù", e: "number; figure; several", n: "(number, count)" },
    now: { p: "shǔ", e: "to count; to rank as; to list", n: "(one, two, three)" },
  },
  {
    level: 2,
    s: "脏",
    t: "髒",
    was: { p: "zàng", t: "臟", e: "viscera; (anatomy) organ", n: "(internal organs, viscera)" },
    now: { p: "zāng", e: "dirty; filthy", n: "(clothes, hands)" },
  },
  {
    level: 3,
    s: "大夫",
    was: { p: "dàfū", e: "senior official (in imperial China)", n: "(imperial rank, official)" },
    now: { p: "dàifu", e: "doctor; physician", n: "(spoken, treats patients)" },
  },
  {
    level: 3,
    s: "所长",
    t: "所長",
    was: { p: "suǒcháng", e: "what one is good at", n: "(strong suit, merits)" },
    now: { p: "suǒzhǎng", e: "director; head of an institute or station", n: "(runs a research institute)" },
  },
  { level: 4, s: "肚子", was: { p: "dǔzi" }, now: { p: "dùzi" } },
  {
    level: 4,
    s: "量",
    was: { p: "liàng", e: "capacity; quantity; amount", n: "(amount, single character)" },
    now: { p: "liáng", e: "to measure", n: "(length, temperature)" },
  },
  { level: 4, s: "密切", was: { p: "mìqiē" }, now: { p: "mìqiè" } },
  {
    level: 4,
    s: "切",
    was: {
      p: "qiè",
      e: "definitely; absolutely (not); (scoffing or dismissive interjection) Yeah, right.",
      n: "(must not, dismissive)",
    },
    now: { p: "qiē", e: "to cut; to slice; to carve", n: "(with a kitchen knife)" },
  },
  {
    level: 5,
    s: "发行",
    t: "發行",
    was: { p: "fāháng", e: "issue; publish; distribute" },
    now: { p: "fāxíng", e: "to publish; to issue; to distribute" },
  },
  {
    level: 5,
    s: "咳",
    was: {
      p: "hāi",
      e: "sound of sighing; (interjection expressing surprise, sorrow, regret, disappointment etc) oh; damn",
      n: "(sigh, dismay)",
    },
    now: { p: "ké", e: "to cough", n: "(sore throat, a cold)" },
  },
  {
    level: 5,
    s: "拾",
    was: { p: "shè", e: "to ascend in light steps", n: "(rare reading, climb)" },
    now: { p: "shí", e: "to pick up; to tidy up; ten (on banknotes and cheques)", n: "(from the ground)" },
  },
  {
    level: 5,
    s: "弹",
    t: "彈",
    was: { p: "dàn", e: "crossball; bullet; shot", n: "(single character, ammo)" },
    now: { p: "tán", e: "to play (piano, guitar); to pluck; to spring back", n: "(with the fingers)" },
  },
  { level: 5, s: "完了", was: { p: "wánliǎo" }, now: { p: "wánle" } },
  {
    level: 5,
    s: "挣",
    t: "掙",
    was: {
      p: "zhēng",
      e: "to struggle to get free; to strive to acquire; to make (money)",
      n: "(earn wages, wriggle loose)",
    },
    now: { p: "zhèng", e: "to earn (money); to struggle free", n: "(wages, by working)" },
  },
  {
    level: 6,
    s: "挨",
    was: { p: "āi", e: "in order; in sequence; close to", n: "(in turn, next to)" },
    now: { p: "ái", e: "to suffer; to endure; to delay", n: "(a beating, hunger)" },
  },
  {
    level: 6,
    s: "背着",
    t: "背著",
    was: { p: "bēizhe", e: "carrying on one's back", n: "(piggyback, backpack style)" },
    now: {
      p: "bèizhe",
      e: "behind sb's back; keeping sth secret from sb; with one's back to",
      n: "(without telling someone)",
    },
  },
  {
    level: 6,
    s: "当天",
    t: "當天",
    was: { p: "dāngtiān", e: "on that day", n: "(spoken, common)" },
    now: { p: "dàngtiān", e: "the same day; that very day", n: "(not waiting until tomorrow)" },
  },
  {
    level: 6,
    s: "佛",
    was: { p: "fú", e: "seemingly; (female) head ornament", n: "(rare reading, not Buddha)" },
    now: { p: "fó", e: "Buddha; Buddhism", n: "(temple, religion)" },
  },
  {
    level: 6,
    s: "杆",
    t: "桿",
    was: { p: "gān", t: "杆", e: "pole", n: "(long stick, rod)" },
    now: { p: "gǎn", e: "stick; pole; classifier for long objects such as guns", n: "(rod, shaft)" },
  },
  {
    level: 6,
    s: "觉",
    t: "覺",
    was: { p: "jué", e: "to feel; to find that; thinking", n: "(single char, sense)" },
    now: { p: "jiào", e: "a sleep; a nap", n: "(noun, what you do at night)" },
  },
  { level: 6, s: "看得见", t: "看得見", was: { p: "kàndéjiàn" }, now: { p: "kàndejiàn" } },
  {
    level: 6,
    s: "铺",
    t: "鋪",
    was: { p: "pù", e: "store; plank bed; place to sleep", n: "(small shop, bunk)" },
    now: { p: "pū", e: "to spread; to lay; to pave", n: "(a bed, a road)" },
  },
  {
    level: 6,
    s: "正当",
    t: "正當",
    was: { p: "zhèngdāng", e: "timely; just (when needed)", n: "(right when, at the point)" },
    now: { p: "zhèngdàng", e: "proper; legitimate; reasonable", n: "(reasons, rights)" },
  },
  {
    level: 7,
    s: "唉",
    was: {
      p: "āi",
      e: "interjection or grunt of agreement or recognition (e.g. yes, it's me!); to sigh",
      n: "(interjection sound)",
    },
    now: { p: "ài", e: "alas; oh dear", n: "(a sad sigh)" },
  },
  {
    level: 7,
    s: "剥",
    t: "剝",
    was: { p: "bō", e: "to peel; to skin; to flay", n: "(remove shells or rind)" },
    now: { p: "bāo", e: "to peel; to shell; to skin", n: "(oranges, eggs, by hand)" },
  },
  {
    level: 7,
    s: "奔",
    was: { p: "bēn", e: "to hurry; to rush; to run quickly", n: "(run, dash)" },
    now: {
      p: "bèn",
      e: "to head for; to go straight to; to be getting on for (an age)",
      n: "(towards a goal)",
    },
  },
  {
    level: 7,
    s: "绷",
    t: "繃",
    was: { p: "běng", e: "to have a taut face", n: "(stern, tense expression)" },
    now: { p: "bēng", e: "to stretch tight; to tack (with thread or pins)", n: "(rope, cloth, nerves)" },
  },
  {
    level: 7,
    s: "掺",
    t: "摻",
    was: { p: "càn", e: "to mix; to grasp", n: "(mix in)" },
    now: { p: "chān", e: "to mix in; to blend; to dilute", n: "(add water to milk)" },
  },
  {
    level: 7,
    s: "盛",
    was: { p: "shèng", e: "flourishing; vigorous; magnificent", n: "(prosperous, grand)" },
    now: { p: "chéng", e: "to ladle; to fill (a bowl); to hold", n: "(rice, soup)" },
  },
  {
    level: 7,
    s: "钉",
    t: "釘",
    was: { p: "dīng", e: "nail; to follow closely; to keep at sb (to do sth)", n: "(nail, single)" },
    now: { p: "dìng", e: "to nail; to fasten; to sew on (a button)", n: "(with a hammer)" },
  },
  { level: 7, s: "定为", t: "定為", was: { p: "dìng wèi" }, now: { p: "dìngwéi" } },
  { level: 7, s: "高涨", t: "高漲", was: { p: "gāozhàng" }, now: { p: "gāozhǎng" } },
  { level: 7, s: "毫不", was: { p: "hàobù" }, now: { p: "háo bù" } },
  {
    level: 7,
    s: "糊",
    was: { p: "hū", e: "muddled; paste; scorched", n: "(paste or burnt)" },
    now: { p: "hú", e: "to paste; to glue; burnt (of food)", n: "(paper on a window)" },
  },
  { level: 7, s: "嚼", was: { p: "jué" }, now: { p: "jiáo" } },
  {
    level: 7,
    s: "卷子",
    was: { p: "juǎnzi", e: "steamed roll; spring roll", n: "(rolled dough, spiral)" },
    now: { p: "juànzi", e: "test paper; examination paper", n: "(handed in at school)" },
  },
  { level: 7, s: "倔", was: { p: "jué" }, now: { p: "juè" } },
  {
    level: 7,
    s: "空地",
    was: { p: "kōng-dì", e: "air-to-surface (missile)", n: "(missile type, military)" },
    now: { p: "kòngdì", e: "vacant land; open space", n: "(no buildings on it)" },
  },
  {
    level: 7,
    s: "谜",
    t: "謎",
    was: { p: "mèi", e: "puzzler; puzzle; rebus", n: "(riddle, mystery)" },
    now: { p: "mí", e: "riddle; puzzle; mystery", n: "(guess the answer)" },
  },
  {
    level: 7,
    s: "哦",
    was: { p: "ó", e: "oh (interjection indicating doubt or surprise)", n: "(realization, I see)" },
    now: { p: "ò", e: "oh (having just understood something)", n: "(now I see)" },
  },
  {
    level: 7,
    s: "漂",
    was: { p: "piào", e: "elegant; polished", n: "(single char, float)" },
    now: { p: "piāo", e: "to float; to drift", n: "(on water)" },
  },
  {
    level: 7,
    s: "撇",
    was: { p: "piē", e: "to cast away; to fling aside", n: "(toss aside, stroke)" },
    now: { p: "piě", e: "to throw; to curl (one's lips); left-falling stroke", n: "(calligraphy, a sneer)" },
  },
  {
    level: 7,
    s: "曲",
    was: { p: "qū", e: "bent; crooked; wrong", n: "(curved, crooked)" },
    now: { p: "qǔ", e: "tune; song; melody", n: "(piece of music)" },
  },
  { level: 7, s: "上调", t: "上調", was: { p: "shàngdiào" }, now: { p: "shàngtiáo" } },
  { level: 7, s: "谁知道", t: "誰知道", was: { p: "shuí zhīdào" }, now: { p: "shéi zhīdào" } },
  {
    level: 7,
    s: "下调",
    t: "下調",
    was: { p: "xiàdiào", e: "to demote; to pass down to a lower unit", n: "(lower rates, demote)" },
    now: { p: "xiàtiáo", e: "to adjust downwards; to lower (prices, wages)", n: "(interest rates, fees)" },
  },
  {
    level: 7,
    s: "削",
    was: { p: "xuē", e: "to pare; to reduce; to remove", n: "(peel with knife, pare)" },
    now: { p: "xiāo", e: "to peel with a knife; to pare; to sharpen (a pencil)", n: "(apple, pencil)" },
  },
  { level: 7, s: "泄露", was: { p: "xièlù" }, now: { p: "xièlòu" } },
  {
    level: 7,
    s: "一晃",
    was: {
      p: "yīhuǎng",
      e: "(of passing time) in an instant; (of a sight) in a flash",
      n: "(in a flash, time)",
    },
    now: { p: "yīhuàng", e: "(of time) to pass in a flash", n: "(years gone before you know it)" },
  },
  { level: 7, s: "一言一行", was: { p: "yīyán-yìxíng" }, now: { p: "yīyán-yīxíng" } },
  { level: 7, s: "应付", t: "應付", was: { p: "yīngfù" }, now: { p: "yìngfu" } },
  {
    level: 7,
    s: "拽",
    was: { p: "yè", e: "to drag; to haul", n: "(pull, drag, slang)" },
    now: { p: "zhuài", e: "to pull; to drag; to tug at", n: "(by the sleeve)" },
  },
  {
    level: 7,
    s: "幢",
    was: { p: "chuáng", e: "banner", n: "(flag, measure for buildings)" },
    now: { p: "zhuàng", e: "classifier for buildings", n: "(houses, high-rises)" },
  },
  { level: 7, s: "兹", t: "茲", was: { p: "cí" }, now: { p: "zī" } },
  {
    level: 7,
    s: "琢磨",
    was: {
      p: "zhuómó",
      e: "to carve and polish (jade); to polish and refine a literary work",
      n: "(ponder, refine)",
    },
    now: { p: "zuómo", e: "to ponder; to mull over; to think through", n: "(turn over in one's mind)" },
  },

  // The light tone makes another word or sense: 女人 nǚren is a wife, nǚrén a woman.
  { level: 1, s: "男人", was: { p: "nánren" }, now: { p: "nánrén" } },
  {
    level: 1,
    s: "女人",
    was: { p: "nǚren", e: "wife", n: "(colloquial, as spouse)" },
    now: { p: "nǚrén", e: "woman; female adult", n: "(everyday, not a girl)" },
  },
  { level: 2, s: "大大", was: { p: "dàda" }, now: { p: "dàdà" } },
  { level: 2, s: "方向", was: { p: "fāngxiang" }, now: { p: "fāngxiàng" } },
  { level: 2, s: "过年", t: "過年", was: { p: "guònian" }, now: { p: "guònián" } },
  {
    level: 2,
    s: "过去",
    t: "過去",
    was: { p: "guò qu", e: "(verb suffix)", n: "(after verb, away)" },
    now: { p: "guòqù", e: "to go over; to pass by; the past", n: "(away from here, or time gone by)" },
  },
  { level: 2, s: "见过", t: "見過", was: { p: "jiànguò" }, now: { p: "jiànguo" } },
  { level: 2, s: "运动", t: "運動", was: { p: "yùndong" }, now: { p: "yùndòng" } },
  { level: 2, s: "这时候", t: "這時候", was: { p: "zhè shíhòu" }, now: { p: "zhè shíhou" } },
  {
    level: 3,
    s: "过去",
    t: "過去",
    was: { p: "guò qu", e: "(verb suffix)", n: "(after verb, away)" },
    now: { p: "guòqù", e: "to go over; to pass by; the past", n: "(away from here, or time gone by)" },
  },
  { level: 3, s: "开发", t: "開發", was: { p: "kāifa" }, now: { p: "kāifā" } },
  { level: 3, s: "配合", was: { p: "pèihe" }, now: { p: "pèihé" } },
  { level: 3, s: "自然", was: { p: "zìran" }, now: { p: "zìrán" } },
  {
    level: 4,
    s: "地下",
    was: { p: "dìxia", e: "underground; subterranean; covert", n: "(below ground, secret)" },
    now: { p: "dìxià", e: "underground; subterranean; covert", n: "(below ground, secret)" },
  },
  {
    level: 4,
    s: "老公",
    was: { p: "lǎogong", e: "(coll.) eunuch", n: "(spoken, also husband)" },
    now: { p: "lǎogōng", e: "(coll.) husband", n: "(spoken, what a wife says)" },
  },
  {
    level: 4,
    s: "土地",
    was: { p: "tǔdi", e: "local god; genius loci", n: "(deity, also land)" },
    now: { p: "tǔdì", e: "land; soil; territory", n: "(to farm or build on)" },
  },
  { level: 4, s: "兄弟", was: { p: "xiōngdi" }, now: { p: "xiōngdì" } },
  { level: 5, s: "风光", t: "風光", was: { p: "fēngguang" }, now: { p: "fēngguāng" } },
  {
    level: 5,
    s: "跟前",
    was: {
      p: "gēnqian",
      e: "(of children, parents etc) at one's side; living with one",
      n: "(children close by, spoken)",
    },
    now: {
      p: "gēnqián",
      e: "in front of; in sb's presence; just before (a date)",
      n: "(right beside, spoken)",
    },
  },
  { level: 5, s: "劳动", t: "勞動", was: { p: "láodong" }, now: { p: "láodòng" } },
  {
    level: 5,
    s: "言语",
    t: "言語",
    was: { p: "yányu", e: "to speak; to tell", n: "(say something, colloquial)" },
    now: { p: "yányǔ", e: "words; speech; spoken language", n: "(what someone says)" },
  },
  {
    level: 6,
    s: "开通",
    t: "開通",
    was: { p: "kāitong", e: "open-minded", n: "(liberal, also activate)" },
    now: {
      p: "kāitōng",
      e: "to open (a road, a line); to launch (a service)",
      n: "(new railway, phone plan)",
    },
  },
  { level: 7, s: "废物", t: "廢物", was: { p: "fèiwu" }, now: { p: "fèiwù" } },
  { level: 7, s: "合计", t: "合計", was: { p: "héji" }, now: { p: "héjì" } },
  { level: 7, s: "口头", t: "口頭", was: { p: "kǒutou" }, now: { p: "kǒutóu" } },
  {
    level: 7,
    s: "冷战",
    t: "冷戰",
    was: { p: "lěngzhan", e: "(coll.) shiver; shudder", n: "(cold war, shiver)" },
    now: { p: "lěngzhàn", e: "cold war; strained relationship", n: "(not on speaking terms)" },
  },
  {
    level: 7,
    s: "利害",
    was: { p: "lìhai", e: "terrible; formidable; serious", n: "(gains and losses)" },
    now: { p: "lìhài", e: "pros and cons; advantages and disadvantages", n: "(gains and losses)" },
  },
  { level: 7, s: "人性", was: { p: "rénxing" }, now: { p: "rénxìng" } },
  { level: 7, s: "刑法", was: { p: "xíngfa" }, now: { p: "xíngfǎ" } },
  {
    level: 7,
    s: "烟火",
    t: "煙火",
    was: { p: "yānhuo", e: "smoke and fire; fireworks", n: "(also smoke of cooking)" },
    now: { p: "yānhuǒ", e: "smoke and fire; cooking fires; cooked food", n: "(everyday life, kitchens)" },
  },
  {
    level: 7,
    s: "用人",
    was: {
      p: "yòngren",
      e: "servant; to employ sb for a job; to manage people",
      n: "(household help, maid)",
    },
    now: { p: "yòngrén", e: "to employ sb for a job; to manage people", n: "(hiring staff)" },
  },
  { level: 3, s: "发送", t: "發送", was: { p: "fāsong" }, now: { p: "fāsòng" } },
  { level: 5, s: "相应", t: "相應", was: { p: "xiāngying" }, now: { p: "xiāngyìng" } },
  { level: 6, s: "图书", t: "圖書", was: { p: "túshu" }, now: { p: "túshū" } },
  { level: 7, s: "出主意", was: { p: "chū zhǔyì" }, now: { p: "chū zhǔyi" } },
  { level: 7, s: "惊醒", t: "驚醒", was: { p: "jīngxing" }, now: { p: "jīngxǐng" } },
];

/**
 * Characters the lists teach at two levels, once for each reading (行 xíng, to walk, in HSK 1; háng, a row,
 * in HSK 3), where the source list gives one of the readings both times (spec 01 #93).
 */
const SECOND_READINGS: readonly Correction[] = [
  {
    level: 2,
    s: "过",
    t: "過",
    was: { p: "guò", e: "to cross; to go over; to pass (time)", n: "(go across or spend time)" },
    now: { p: "guo", e: "(after a verb) to have done before", n: "(particle, past experience)" },
  },
  {
    level: 3,
    s: "为",
    t: "為",
    was: { p: "wèi", e: "because of; for; to", n: "(for the sake of)" },
    now: { p: "wéi", e: "to act as; to become; to be", n: "(written, formal)" },
  },
  {
    level: 3,
    s: "了",
    was: {
      p: "le",
      e: "(completed action marker); (modal particle indicating change of state, situation now); (modal particle intensifying preceding clause)",
      n: "(particle, after verbs)",
    },
    now: {
      p: "liǎo",
      e: "to finish; to settle; (after a verb) can or can't",
      n: "(ending things, possibility)",
    },
  },
  {
    level: 3,
    s: "只",
    t: "隻",
    was: { p: "zhǐ", t: "只", e: "only; merely; just", n: "(single character adverb)" },
    now: { p: "zhī", e: "classifier for animals; one of a pair", n: "(cats, birds, hands)" },
  },
  {
    level: 3,
    s: "行",
    was: { p: "xíng", e: "to walk; to go; to travel", n: "(okay, single char)" },
    now: { p: "háng", e: "row; line; profession", n: "(rows of text, trades)" },
  },
  {
    level: 3,
    s: "重",
    was: { p: "zhòng", e: "heavy; serious; to attach importance to", n: "(heavy, single char)" },
    now: { p: "chóng", e: "again; to repeat; layer", n: "(doing it over)" },
  },
  {
    level: 4,
    s: "好",
    was: { p: "hǎo", e: "good; appropriate; proper", n: "(basic positive adjective)" },
    now: { p: "hào", e: "to be fond of; to be prone to", n: "(a habit or hobby)" },
  },
  {
    level: 4,
    s: "得",
    was: {
      p: "de",
      e: "structural particle: used after a verb (or adjective as main verb), linking it to following phrase indicating effect, degree, possibility etc",
      n: "(particle, complement marker)",
    },
    now: { p: "děi", e: "must; to have to; to need to", n: "(spoken, obligation)" },
  },
  {
    level: 4,
    s: "打",
    was: { p: "dǎ", e: "to beat; to strike; to hit", n: "(hit, single char)" },
    now: { p: "dá", e: "dozen", n: "(twelve eggs, pencils)" },
  },
  {
    level: 4,
    s: "着",
    t: "著",
    was: {
      p: "zhe",
      e: "aspect particle indicating action in progress or ongoing state",
      n: "(particle, after verbs)",
    },
    now: { p: "zháo", e: "to touch; to catch (a cold, fire); to fall asleep", n: "(reaching a result)" },
  },
  {
    level: 4,
    s: "种",
    t: "種",
    was: { p: "zhǒng", e: "seed; species; kind", n: "(single char, sort)" },
    now: { p: "zhòng", e: "to plant; to grow; to cultivate", n: "(trees, vegetables)" },
  },
  {
    level: 4,
    s: "空",
    was: { p: "kōng", e: "empty; air; sky", n: "(empty, vacant)" },
    now: { p: "kòng", e: "vacant; to leave blank; free time", n: "(no one using it)" },
  },
  {
    level: 4,
    s: "系",
    t: "繫",
    was: { p: "xì", t: "系", e: "to connect; to relate to; to tie up", n: "(tie, also department)" },
    now: { p: "jì", e: "to tie; to fasten; to button up", n: "(shoelaces, seat belt)" },
  },
  {
    level: 4,
    s: "啊",
    was: {
      p: "a",
      e: "modal particle ending sentence, showing affirmation, approval, or consent",
      n: "(particle, exclamation)",
    },
    now: { p: "ā", e: "ah!; oh!", n: "(surprise, starts a sentence)" },
  },
  {
    level: 4,
    s: "哪",
    was: { p: "nǎ", e: "how; which", n: "(which one)" },
    now: { p: "na", e: "sentence-final particle for emphasis", n: "(only after a sound ending in n)" },
  },
  {
    level: 4,
    s: "地方",
    was: { p: "dìfang", e: "area; place; space", n: "(place, local)" },
    now: { p: "dìfāng", e: "local; regional", n: "(not the central government)" },
  },
  {
    level: 5,
    s: "应",
    t: "應",
    was: { p: "yīng", e: "to agree (to do sth); should; ought to", n: "(respond or agree, single)" },
    now: { p: "yìng", e: "to answer; to respond; to comply with", n: "(a call, a request)" },
  },
  {
    level: 5,
    s: "待",
    was: { p: "dài", e: "to wait; to treat; to deal with", n: "(wait, treat, stay)" },
    now: { p: "dāi", e: "to stay; to remain", n: "(at home, for a few days)" },
  },
  {
    level: 5,
    s: "散",
    was: {
      p: "sàn",
      e: "to scatter; to break up (a meeting etc); to disperse",
      n: "(disperse, meeting ends)",
    },
    now: { p: "sǎn", e: "loose; scattered; to fall apart", n: "(not tied or packed together)" },
  },
  {
    level: 5,
    s: "落",
    was: {
      p: "luò",
      e: "to fall or drop; (of the sun) to set; (of a tide) to go out",
      n: "(fall, drop down)",
    },
    now: {
      p: "là",
      e: "to leave out; to leave behind; to lag behind",
      n: "(forgetting something somewhere)",
    },
  },
  {
    level: 6,
    s: "冲",
    t: "衝",
    was: {
      p: "chōng",
      t: "沖",
      e: "(of water) to dash against; to mix with water; to infuse",
      n: "(rinse, rush forward)",
    },
    now: { p: "chòng", e: "towards; powerful; pungent", n: "(facing someone, a strong smell)" },
  },
  {
    level: 6,
    s: "尽",
    t: "盡",
    was: {
      p: "jǐn",
      t: "儘",
      e: "to the greatest extent; (when used before a noun of location) furthest or extreme; to be within the limits of",
      n: "(single character, utmost)",
    },
    now: { p: "jìn", e: "to use up; to do one's utmost; entirely", n: "(nothing left, all one's effort)" },
  },
  {
    level: 6,
    s: "当",
    t: "當",
    was: { p: "dāng", e: "(onom.) dong; ding dong (bell); to be", n: "(serve as, act as)" },
    now: { p: "dàng", e: "to treat as; to take for; to pawn", n: "(mistaking one thing for another)" },
  },
  {
    level: 6,
    s: "涨",
    t: "漲",
    was: { p: "zhǎng", e: "to rise (of prices, rivers)", n: "(price or water rises, single)" },
    now: { p: "zhàng", e: "to swell; to distend", n: "(soaked beans, a red face)" },
  },
  {
    level: 6,
    s: "看",
    was: { p: "kàn", e: "to see; to look at; to read", n: "(the basic action, watch)" },
    now: { p: "kān", e: "to look after; to guard; to watch over", n: "(a child, a shop)" },
  },
  {
    level: 6,
    s: "转",
    t: "轉",
    was: { p: "zhuǎn", e: "to turn; to change direction; to transfer", n: "(turn, switch, forward)" },
    now: { p: "zhuàn", e: "to revolve; to spin; to stroll around", n: "(wheels, a walk round the shops)" },
  },
  {
    level: 6,
    s: "转动",
    t: "轉動",
    was: { p: "zhuǎn dòng", e: "to turn sth around; to swivel", n: "(rotate, spin)" },
    now: { p: "zhuàndòng", e: "to rotate; to revolve; to spin", n: "(by itself, a wheel)" },
  },
  {
    level: 7,
    s: "传",
    t: "傳",
    was: { p: "chuán", e: "to pass on; to spread; to transmit", n: "(pass on, spread)" },
    now: { p: "zhuàn", e: "biography; commentary (on a classic)", n: "(someone's life story)" },
  },
  {
    level: 7,
    s: "卡",
    was: { p: "kǎ", e: "to stop; to block; (computing) (coll.) slow", n: "(card, stuck, lagging)" },
    now: { p: "qiǎ", e: "to get stuck; to wedge; clip", n: "(a bone in the throat)" },
  },
  {
    level: 7,
    s: "圈",
    was: { p: "quān", e: "circle; ring; loop", n: "(ring, circle, single)" },
    now: { p: "juàn", e: "pen; sty; fold (for livestock)", n: "(pigs, sheep)" },
  },
  {
    level: 7,
    s: "横",
    t: "橫",
    was: { p: "héng", e: "horizontal; across; crosswise", n: "(sideways stroke)" },
    now: { p: "hèng", e: "harsh and unreasonable; unexpected", n: "(rude manner, sudden luck)" },
  },
  {
    level: 7,
    s: "炸",
    was: { p: "zhà", e: "to burst; to explode; to blow up", n: "(explode, deep fry)" },
    now: { p: "zhá", e: "to deep-fry", n: "(chicken, dough sticks)" },
  },
  {
    level: 7,
    s: "结",
    t: "結",
    was: { p: "jié", e: "knot; sturdy; bond", n: "(tie, knot, conclude)" },
    now: { p: "jiē", e: "to bear (fruit); to produce (seeds)", n: "(plants and trees)" },
  },
];

/**
 * Every correction of the source HSK list. `npm run data:build` puts `now` in the shipped lists;
 * `correctCards` puts it on cards made before. Never remove a row or change its `was`: a device or a
 * backup may still have the old card.
 */
export const CORRECTIONS: readonly Correction[] = [
  ...WRONG_READINGS,
  ...SECOND_READINGS.map((c) => ({ ...c, secondReading: true as const })),
];
