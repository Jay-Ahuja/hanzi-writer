import "fake-indexeddb/auto";
import { State } from "ts-fsrs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { backupToJson, parseBackup } from "../domain/backup.ts";
import { ADDED_WORDS, MISSING_TRADITIONAL } from "../domain/addedWords.ts";
import { CORRECTIONS } from "../domain/corrections.ts";
import { newDeck } from "../domain/deck.ts";
import { hskDeckId, hskNewWordDue, type HskWord } from "../domain/hsk.ts";
import { readBackup, replaceAll } from "./backup.ts";
import { updateCardText } from "./cards.ts";
import { addMissingWords, correctCards, updateHskDecks, updateOnOpen } from "./hskUpdates.ts";
import { createDb, type Card, type HanziDb, type Script } from "./db.ts";
import { createDeck } from "./decks.ts";
import { activateHskDeck } from "./hsk.ts";
import { saveReview } from "./reviews.ts";

const NOW = new Date("2026-12-10T15:00:00Z");
// As the lists had them before the correction.
const ORGAN: HskWord = {
  s: "脏",
  t: "臟",
  p: "zàng",
  e: "viscera; (anatomy) organ",
  n: "(internal organs, viscera)",
};
const SEA: HskWord = { s: "大海", t: "大海", p: "dǎhǎi", e: "sea; ocean", n: "(the open sea)" };
const FRUIT: HskWord = {
  s: "结果",
  t: "結果",
  p: "jiē guǒ",
  e: "to bear fruit",
  n: "(verb, plant produces)",
};
const TEACHER: HskWord = { s: "老师", t: "老師", p: "lǎoshī", e: "teacher", n: "(at school)" };

const dbs: HanziDb[] = [];
let db: HanziDb;
const freshDb = () => {
  const d = createDb(`test-${crypto.randomUUID()}`);
  dbs.push(d);
  return d;
};
beforeEach(() => {
  db = freshDb();
});
afterEach(async () => {
  for (const d of dbs.splice(0)) {
    d.close();
    await d.delete();
  }
});

const byHanzi = async (hanzi: string, from = db): Promise<Card[]> =>
  (await from.cards.toArray()).filter((c) => c.hanzi === hanzi);
const only = async (hanzi: string, from = db): Promise<Card> => {
  const cards = await byHanzi(hanzi, from);
  expect(cards).toHaveLength(1);
  return cards[0];
};
const write = (card: Card, at = NOW) =>
  saveReview(
    db,
    card.id,
    Array.from(card.hanzi, () => ({ mistakes: 0, hinted: false })),
    at,
    "easy",
  );
const custom = async (hanzi: string, pinyin: string, english: string, script: Script = "simplified") => {
  const deck = newDeck({ name: "Class", kind: "custom", script }, NOW);
  await createDeck(db, deck, [{ script, hanzi, pinyin, english, contextNote: "" }], NOW);
  return { deck, card: (await byHanzi(hanzi)).find((c) => c.pinyin === pinyin)! };
};
const decksOf = async (cardId: string) =>
  (await db.deckCards.where("cardId").equals(cardId).toArray()).map((l) => l.deckId);

describe("correctCards", () => {
  it("corrects a studied card in place: reading, English and note change, schedule and reviews stay", async () => {
    await activateHskDeck(db, 2, "simplified", [ORGAN, SEA, TEACHER], NOW);
    const teacher = await only("老师");
    await write(await only("脏"));
    const before = await only("脏");

    expect(await correctCards(db)).toBe(2);
    expect(await only("脏")).toEqual({
      ...before,
      key: "simplified|脏|zāng",
      pinyin: "zāng",
      english: "dirty; filthy",
      contextNote: "(clothes, hands)",
    });
    expect(before.fsrs.state).toBe(State.Review);
    expect((await db.reviewLogs.toArray()).map((l) => l.cardId)).toEqual([before.id]);
    // Only the tone was wrong: the English and note were already right.
    expect(await only("大海")).toMatchObject({
      key: "simplified|大海|dàhǎi",
      pinyin: "dàhǎi",
      english: "sea; ocean",
      contextNote: "(the open sea)",
    });
    expect(await only("老师")).toEqual(teacher);
    expect(await db.deckCards.count()).toBe(3);
    // And once is enough.
    expect(await correctCards(db)).toBe(0);
  });

  it("keeps English and a note the learner edited", async () => {
    await activateHskDeck(db, 2, "simplified", [ORGAN], NOW);
    await updateCardText(db, (await only("脏")).id, { english: "dirty!", contextNote: "my note" });
    await correctCards(db);
    expect(await only("脏")).toMatchObject({ pinyin: "zāng", english: "dirty!", contextNote: "my note" });
  });

  it("leaves a word the learner added with that reading, and a level whose reading is right", async () => {
    await custom("脏", "zàng", "organ");
    await activateHskDeck(db, 7, "simplified", [FRUIT], NOW);
    const before = await db.cards.toArray();
    expect(await correctCards(db)).toBe(0);
    expect(await db.cards.toArray()).toEqual(before);
  });

  it("leaves the card to another deck that has it, and gives the HSK deck the right word as a new one", async () => {
    const { deck, card } = await custom("脏", "zàng", "organ");
    await activateHskDeck(db, 2, "simplified", [ORGAN], NOW); // links the organ card
    await write(card);
    const organ = (await db.cards.get(card.id))!;
    expect(await correctCards(db)).toBe(1);
    expect(await db.cards.get(card.id)).toEqual(organ);
    expect(await decksOf(card.id)).toEqual([deck.id]);
    const dirty = (await byHanzi("脏")).find((c) => c.id !== card.id)!;
    // With the list's text, not the other deck's, and first among HSK 2's new words.
    expect(dirty).toMatchObject({
      key: "simplified|脏|zāng",
      pinyin: "zāng",
      english: "dirty; filthy",
      contextNote: "(clothes, hands)",
      introducedAt: null,
    });
    expect(dirty.fsrs.due).toEqual(hskNewWordDue(2, 0));
    expect(await decksOf(dirty.id)).toEqual([hskDeckId(2, "simplified")]);
    expect((await db.reviewLogs.toArray()).map((l) => l.cardId)).toEqual([card.id]);
    expect(await correctCards(db)).toBe(0);
  });

  it("splits 结果 when both its levels are added: a result in HSK 2, to bear fruit in 7–9", async () => {
    await activateHskDeck(db, 2, "simplified", [TEACHER, FRUIT], NOW);
    await activateHskDeck(db, 7, "simplified", [FRUIT], NOW);
    const fruit = await only("结果");
    await correctCards(db);
    expect(await decksOf(fruit.id)).toEqual([hskDeckId(7, "simplified")]);
    expect(await db.cards.get(fruit.id)).toEqual(fruit);
    const result = (await byHanzi("结果")).find((c) => c.id !== fruit.id)!;
    expect(result).toMatchObject({
      pinyin: "jiéguǒ",
      english: "result; outcome; as a result",
      contextNote: "(how something turned out)",
    });
    expect(result.fsrs.due).toEqual(fruit.fsrs.due); // its place in the list
    expect(await decksOf(result.id)).toEqual([hskDeckId(2, "simplified")]);
  });

  it("corrects one card for two levels that share the mistake", async () => {
    const past: HskWord = { s: "过去", t: "過去", p: "guò qu", e: "(verb suffix)", n: "(after verb, away)" };
    await activateHskDeck(db, 2, "simplified", [past], NOW);
    await activateHskDeck(db, 3, "simplified", [past], NOW);
    const before = await only("过去");
    expect(await correctCards(db)).toBe(1);
    expect(await only("过去")).toMatchObject({ id: before.id, pinyin: "guòqù" });
    expect(await decksOf(before.id)).toHaveLength(2);
  });

  it("corrects 结果 for HSK 2, where it is a result, not bearing fruit", async () => {
    await activateHskDeck(db, 2, "simplified", [FRUIT], NOW);
    await correctCards(db);
    expect(await only("结果")).toMatchObject({ pinyin: "jiéguǒ", english: "result; outcome; as a result" });
  });

  it("gives an unwritten traditional card the right character, and leaves a written one", async () => {
    await activateHskDeck(db, 2, "traditional", [ORGAN], NOW);
    await correctCards(db);
    expect(await only("髒")).toMatchObject({ key: "traditional|髒|zāng", english: "dirty; filthy" });

    db = freshDb();
    await activateHskDeck(db, 2, "traditional", [ORGAN, SEA], NOW);
    await write(await only("臟"));
    const written = await only("臟");
    expect(await correctCards(db)).toBe(1);
    expect(await only("臟")).toEqual(written);
    expect((await only("大海")).pinyin).toBe("dàhǎi");
  });

  it("gives the HSK deck the right character when another deck keeps the written card", async () => {
    const { deck, card } = await custom("臟", "zàng", "organ", "traditional");
    await activateHskDeck(db, 2, "traditional", [ORGAN], NOW);
    await write(card);
    await correctCards(db);
    expect(await decksOf(card.id)).toEqual([deck.id]);
    expect(await decksOf((await only("髒")).id)).toEqual([hskDeckId(2, "traditional")]);
  });

  describe("when the learner already has the right reading as a card", () => {
    it("puts that card in the HSK deck, with the reviews of both, and the wrong one goes", async () => {
      const { deck, card } = await custom("大海", "dà hǎi", "sea");
      await write(card);
      const right = (await db.cards.get(card.id))!;
      await activateHskDeck(db, 2, "simplified", [SEA], NOW);
      const wrong = (await byHanzi("大海")).find((c) => c.id !== card.id)!;
      await write(wrong, new Date(NOW.getTime() + 60_000));

      expect(await correctCards(db)).toBe(1);
      expect(await only("大海")).toEqual(right);
      expect((await decksOf(card.id)).sort()).toEqual([deck.id, hskDeckId(2, "simplified")].sort());
      expect(await decksOf(wrong.id)).toEqual([]);
      expect((await db.reviewLogs.toArray()).map((l) => l.cardId)).toEqual([card.id, card.id]);
    });

    it("gives it the wrong one's progress when it has none", async () => {
      const { card } = await custom("大海", "dà hǎi", "sea");
      await activateHskDeck(db, 2, "simplified", [SEA], NOW);
      const wrong = (await byHanzi("大海")).find((c) => c.id !== card.id)!;
      await write(wrong);
      const { fsrs } = (await db.cards.get(wrong.id))!;
      await correctCards(db);
      expect(await only("大海")).toEqual({ ...card, fsrs, introducedAt: NOW });
    });

    it("keeps the wrong one, with its reviews, while another deck has it", async () => {
      const { deck, card: organ } = await custom("脏", "zàng", "organ");
      await write(organ);
      const { card: dirty } = await custom("脏", "zāng", "dirty");
      await activateHskDeck(db, 2, "simplified", [ORGAN], NOW); // links the organ card
      expect(await decksOf(organ.id)).toHaveLength(2);
      await correctCards(db);
      expect(await decksOf(organ.id)).toEqual([deck.id]);
      expect(await decksOf(dirty.id)).toContain(hskDeckId(2, "simplified"));
      expect((await db.reviewLogs.toArray()).map((l) => l.cardId)).toEqual([organ.id]);
      expect((await db.cards.get(dirty.id))!.introducedAt).toBeNull();
    });
  });

  it("leaves data that exports and imports as a valid backup, also after a merge", async () => {
    const { card } = await custom("大海", "dà hǎi", "sea");
    await activateHskDeck(db, 2, "simplified", [SEA, ORGAN], NOW);
    await write((await byHanzi("大海")).find((c) => c.id !== card.id)!);
    await correctCards(db);
    expect(parseBackup(backupToJson(await readBackup(db, NOW))).ok).toBe(true);
  });
});

describe("addMissingWords", () => {
  const STILL: HskWord = { s: "还", t: "還", p: "hái", e: "still", n: "(still, single)" };

  it("adds a level's missing words to its deck as new words, at their place in the list", async () => {
    await activateHskDeck(db, 1, "simplified", [TEACHER, STILL], NOW);
    await write(await only("还"));
    const still = await only("还");
    expect(await addMissingWords(db)).toBe(3);
    const back = (await byHanzi("还")).find((c) => c.id !== still.id)!;
    expect(back).toMatchObject({
      key: "simplified|还|huán",
      english: "to return; to pay back",
      contextNote: "(a book, money)",
      introducedAt: null,
    });
    const at = ADDED_WORDS.find((w) => w.word.p === "huán")!.at;
    expect(back.fsrs.due).toEqual(hskNewWordDue(1, at));
    expect(await decksOf(back.id)).toEqual([hskDeckId(1, "simplified")]);
    expect(await db.cards.get(still.id)).toEqual(still);
    expect((await db.cards.toArray()).map((c) => c.hanzi).sort()).toEqual(
      ["老师", "还", "还", "干", "地"].sort(),
    );
    // And once is enough.
    expect(await addMissingWords(db)).toBe(0);
    expect(await db.cards.count()).toBe(5);
  });

  it("writes them in the deck's script, and leaves custom decks alone", async () => {
    await activateHskDeck(db, 1, "traditional", [TEACHER], NOW);
    await custom("狗", "gǒu", "dog");
    await addMissingWords(db);
    const added = (await db.cards.toArray()).filter((c) => !["老師", "狗"].includes(c.hanzi));
    expect(added.map((c) => `${c.script} ${c.hanzi}`).sort()).toEqual(
      ["還", "乾", "地", "出", "歲"].map((h) => `traditional ${h}`).sort(),
    );
  });

  it("links a word the learner already has, with its progress", async () => {
    const { deck, card } = await custom("还", "huán", "give back");
    await write(card);
    const mine = (await db.cards.get(card.id))!;
    await activateHskDeck(db, 1, "simplified", [TEACHER], NOW);
    expect(await addMissingWords(db)).toBe(3);
    expect(await only("还")).toEqual(mine);
    expect((await decksOf(card.id)).sort()).toEqual([deck.id, hskDeckId(1, "simplified")].sort());
  });
});

describe("a second reading: 行 xíng in HSK 1, and again in HSK 3 for háng", () => {
  const before = (s: string, level: number): HskWord => {
    const { t = s, was } = CORRECTIONS.find((c) => c.s === s && c.level === level && c.secondReading)!;
    return { s, t: was.t ?? t, p: was.p, e: was.e!, n: was.n };
  };
  const WALK = before("行", 3);
  const HSK1 = hskDeckId(1, "simplified");
  const HSK3 = hskDeckId(3, "simplified");
  const row = async () => (await byHanzi("行")).find((c) => c.pinyin === "háng")!;
  const ROW = {
    english: "row; line; profession",
    contextNote: CORRECTIONS.find((c) => c.s === "行" && c.secondReading)!.now.n,
    introducedAt: null,
  };

  it("with both levels, the lower one keeps the card and the higher one gets the reading as new", async () => {
    await activateHskDeck(db, 1, "simplified", [WALK], NOW);
    await activateHskDeck(db, 3, "simplified", [WALK], NOW);
    await write(await only("行"));
    const walk = await only("行");
    await updateHskDecks(db);
    expect(await db.cards.get(walk.id)).toEqual(walk);
    expect(await decksOf(walk.id)).toEqual([HSK1]);
    expect(await row()).toMatchObject(ROW);
    expect(await decksOf((await row()).id)).toEqual([HSK3]);
  });

  it("with only the higher level, a card not studied yet becomes the second reading", async () => {
    await activateHskDeck(db, 3, "simplified", [WALK], NOW);
    const walk = await only("行");
    await correctCards(db);
    expect(await only("行")).toMatchObject({ ...ROW, id: walk.id, pinyin: "háng", fsrs: walk.fsrs });
  });

  it("does so for a card from before the notes too", async () => {
    await activateHskDeck(db, 3, "simplified", [{ ...WALK, n: undefined }], NOW);
    await correctCards(db);
    expect(await only("行")).toMatchObject({ ...ROW, pinyin: "háng" });
  });

  it("with only the higher level, a written card stays as it is and the reading is a new word", async () => {
    await activateHskDeck(db, 3, "simplified", [WALK], NOW);
    await write(await only("行"));
    const walk = await only("行");
    expect(await correctCards(db)).toBe(1);
    expect(await db.cards.get(walk.id)).toEqual(walk);
    expect(await db.reviewLogs.where("cardId").equals(walk.id).count()).toBe(1);
    expect(await decksOf(walk.id)).toEqual([HSK3]);
    expect(await row()).toMatchObject({ ...ROW, fsrs: { due: hskNewWordDue(3, 0) } });
    expect(await decksOf((await row()).id)).toEqual([HSK3]);
    // Once is enough.
    expect(await correctCards(db)).toBe(0);
    expect(await byHanzi("行")).toHaveLength(2);
    // Adding the lower level later puts the first reading where the list has it.
    await activateHskDeck(db, 1, "simplified", [WALK], NOW);
    await correctCards(db);
    expect(await db.cards.get(walk.id)).toEqual(walk);
    expect(await decksOf(walk.id)).toEqual([HSK1]);
    expect(await decksOf((await row()).id)).toEqual([HSK3]);
  });

  it("never puts edited English on the other reading", async () => {
    await activateHskDeck(db, 3, "simplified", [WALK], NOW);
    const walk = await only("行");
    await db.cards.update(walk.id, { english: "to walk (slowly)" });
    await correctCards(db);
    expect(await db.cards.get(walk.id)).toEqual({ ...walk, english: "to walk (slowly)" });
    expect(await row()).toMatchObject(ROW);
  });

  it("nor an edited note", async () => {
    await activateHskDeck(db, 3, "simplified", [WALK], NOW);
    const walk = await only("行");
    await db.cards.update(walk.id, { contextNote: "(on foot)" });
    await correctCards(db);
    expect(await db.cards.get(walk.id)).toEqual({ ...walk, contextNote: "(on foot)" });
    expect(await row()).toMatchObject(ROW);
  });

  it("comes among its own level's new words, not where the lower level has the character", async () => {
    await activateHskDeck(db, 1, "simplified", [TEACHER, WALK], NOW);
    await activateHskDeck(db, 3, "simplified", [WALK], NOW);
    await correctCards(db);
    expect((await row()).fsrs.due).toEqual(hskNewWordDue(3, 0));
  });

  it("a card written with other traditional characters stays, and the reading still arrives (只, 隻)", async () => {
    await activateHskDeck(db, 3, "traditional", [before("只", 3)], NOW);
    await write(await only("只"));
    const onlyCard = await only("只");
    await correctCards(db);
    expect(await only("只")).toEqual(onlyCard);
    expect(await only("隻")).toMatchObject({ pinyin: "zhī", introducedAt: null });
    expect(await correctCards(db)).toBe(0);
  });
});

describe("wrong English and traditional forms (spec 01 #94)", () => {
  const was = CORRECTIONS.find((c) => c.s === "干" && c.was.p === "gàn")!;
  const TRUNK: HskWord = { s: "干", t: "幹", p: "gàn", e: was.was.e!, n: was.was.n };
  const RECALL: HskWord = { s: "回忆", t: "迴憶", p: "huíyì", e: "to recall", n: "(memory)" };
  const recall = async () => (await db.cards.toArray()).map((c) => c.hanzi);

  it("puts right English on the card, with its progress, once", async () => {
    await activateHskDeck(db, 1, "simplified", [TRUNK], NOW);
    await write(await only("干"));
    const before = await only("干");
    expect(await correctCards(db)).toBe(1);
    expect(await only("干")).toEqual({ ...before, english: was.now.e, contextNote: was.now.n });
    expect(await correctCards(db)).toBe(0);
  });

  it("keeps edited English", async () => {
    await activateHskDeck(db, 1, "traditional", [TRUNK], NOW);
    await db.cards.update((await only("幹")).id, { english: "do" });
    await correctCards(db);
    expect(await only("幹")).toMatchObject({ english: "do", contextNote: was.now.n });
  });

  it("keeps an edited note", async () => {
    await activateHskDeck(db, 1, "simplified", [TRUNK], NOW);
    await db.cards.update((await only("干")).id, { contextNote: "(mine)" });
    await correctCards(db);
    expect(await only("干")).toMatchObject({ english: was.now.e, contextNote: "(mine)" });
  });

  it("puts a word's pinyin right where its key stays the same", async () => {
    const SIGH: HskWord = { s: "赞叹不已", t: "贊嘆不已", p: "Zàntànbùyǐ", e: "to praise", n: "(praise)" };
    await activateHskDeck(db, 7, "simplified", [SIGH], NOW);
    expect(await correctCards(db)).toBe(1);
    expect(await only("赞叹不已")).toMatchObject({ pinyin: "zàntànbùyǐ", english: "to praise" });
  });

  it("corrects a word of two levels once, in both decks (并)", async () => {
    const AND: HskWord = { s: "并", t: "并", p: "bìng", e: "and", n: "(formal)" };
    for (const level of [3, 4]) await activateHskDeck(db, level, "traditional", [AND], NOW);
    expect(await correctCards(db)).toBe(1);
    expect(await decksOf((await only("並")).id)).toHaveLength(2);
    expect(await correctCards(db)).toBe(0);
  });

  it("gives a card not written yet the right traditional characters; a written one keeps its own", async () => {
    await activateHskDeck(db, 5, "traditional", [RECALL], NOW);
    const before = await only("迴憶");
    expect(await correctCards(db)).toBe(1);
    expect(await only("回憶")).toEqual({ ...before, hanzi: "回憶", key: "traditional|回憶|huíyì" });

    await db.cards.clear();
    await db.deckCards.clear();
    await db.decks.clear();
    await activateHskDeck(db, 5, "traditional", [RECALL], NOW);
    await write(await only("迴憶"));
    expect(await correctCards(db)).toBe(0);
    expect(await recall()).toEqual(["迴憶"]);
  });

  it("adds the words the traditional lists left out to traditional decks only", async () => {
    await activateHskDeck(db, 3, "traditional", [TEACHER], NOW);
    await activateHskDeck(db, 3, "simplified", [TEACHER], NOW);
    await addMissingWords(db, MISSING_TRADITIONAL);
    expect((await recall()).sort()).toEqual(["老師", "老师", "廠", "總"].sort());
  });
});

it("a backup from before the correction is corrected as it is imported", async () => {
  await activateHskDeck(db, 2, "simplified", [SEA], NOW);
  const parsed = parseBackup(backupToJson(await readBackup(db, NOW)));
  if (!parsed.ok) throw new Error(parsed.error);
  const target = freshDb();
  await replaceAll(target, parsed.backup);
  expect((await only("大海", target)).pinyin).toBe("dàhǎi");
  expect((await only("长", target)).pinyin).toBe("cháng");
});

describe("updateOnOpen", () => {
  it("corrects old cards and adds missing words before the first read", async () => {
    await activateHskDeck(db, 2, "simplified", [SEA], NOW);
    db.close();
    const next = createDb(db.name);
    dbs.push(next);
    updateOnOpen(next);
    const pinyin = (await next.cards.toArray()).map((c) => c.pinyin);
    expect(pinyin.sort()).toEqual(["cháng", "dàhǎi", "dé", "dǎo"].sort());
  });

  it("still opens, changing nothing, when correcting fails", async () => {
    await activateHskDeck(db, 2, "simplified", [SEA, ORGAN], NOW);
    db.close();
    const next = createDb(db.name);
    dbs.push(next);
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    next.cards.hook("updating", (change) => {
      if ("pinyin" in change && change.pinyin === "zāng") throw new Error("disk full");
    });
    updateOnOpen(next);
    expect((await next.cards.toArray()).map((c) => c.pinyin).sort()).toEqual(["dǎhǎi", "zàng"].sort());
    expect(error).toHaveBeenCalledOnce();
    error.mockRestore();
  });
});
