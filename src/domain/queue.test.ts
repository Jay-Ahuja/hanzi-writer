import { createEmptyCard, State } from "ts-fsrs";
import { describe, expect, it } from "vitest";
import type { Card, Deck, DeckCard } from "../db/db.ts";
import { chooseNewWords, dueQueue, LEARN_AHEAD_MS, MORE_WORDS, nextWords } from "./queue.ts";

const NOW = new Date("2026-12-10T10:00:00Z");
const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);

function card(id: string, due: Date, state: State = State.New): Card {
  return {
    id,
    key: `simplified|${id}|x`,
    script: "simplified",
    hanzi: id,
    pinyin: "x",
    english: id,
    contextNote: "",
    fsrs: { ...createEmptyCard(due), due, state },
    introducedAt: null,
    createdAt: NOW,
  };
}

function deck(id: string, active = true): Deck {
  return {
    id,
    name: `Deck ${id}`,
    kind: "custom",
    script: "simplified",
    promptMode: "english+pinyin",
    newPerDay: 10,
    active,
    createdAt: NOW,
  };
}

const link = (deckId: string, cardId: string): DeckCard => ({ deckId, cardId });
const hanzi = (q: { card: Card }[]) => q.map((d) => d.card.hanzi);

describe("dueQueue", () => {
  it("lists due cards in active decks, earliest due first, each with its deck", () => {
    const cards = [card("b", at(-1)), card("a", at(-3)), card("c", at(-2))];
    const q = dueQueue({
      cards,
      links: cards.map((c) => link("d1", c.id)),
      decks: [deck("d1")],
      now: NOW,
    });
    expect(hanzi(q)).toEqual(["a", "c", "b"]);
    expect(q.every((d) => d.deck.id === "d1")).toBe(true);
  });

  it("breaks a tie in due time by card id, so the order is stable", () => {
    const cards = [card("b", NOW), card("a", NOW)];
    const q = dueQueue({ cards, links: cards.map((c) => link("d1", c.id)), decks: [deck("d1")], now: NOW });
    expect(hanzi(q)).toEqual(["a", "b"]);
  });

  it("leaves out cards not yet due, skipped cards, and cards with no active deck", () => {
    const cards = [
      card("due", NOW),
      card("later", at(5)),
      card("tomorrow", new Date("2026-12-11T10:00:00Z"), State.Review),
      card("skipped", NOW),
      card("inactive", NOW),
    ];
    const q = dueQueue({
      cards,
      links: [
        link("d1", "due"),
        link("d1", "later"),
        link("d1", "tomorrow"),
        link("d1", "skipped"),
        link("off", "inactive"),
      ],
      decks: [deck("d1"), deck("off", false)],
      now: NOW,
      skip: new Set(["skipped"]),
    });
    expect(hanzi(q)).toEqual(["due"]);
  });

  it("leaves out a card that belongs to no deck at all", () => {
    expect(dueQueue({ cards: [card("orphan", NOW)], links: [], decks: [deck("d1")], now: NOW })).toEqual([]);
  });

  it("lists a card in two decks once, from its first active deck by deck id", () => {
    const q = dueQueue({
      cards: [card("a", NOW)],
      links: [link("d2", "a"), link("d1", "a"), link("d3", "a")], // lowest active deck isn't the last link
      decks: [deck("d1", false), deck("d2"), deck("d3")],
      now: NOW,
    });
    expect(q).toHaveLength(1);
    expect(q[0].deck.id).toBe("d2");
  });

  it("puts a learning card pulled forward after the cards really due", () => {
    const cards = [card("learning", at(1), State.Learning), card("due", NOW)];
    const q = dueQueue({
      cards,
      links: cards.map((c) => link("d1", c.id)),
      decks: [deck("d1")],
      now: NOW,
      learnAheadMs: LEARN_AHEAD_MS,
    });
    expect(hanzi(q)).toEqual(["due", "learning"]);
  });

  it("doesn't learn ahead unless asked (home's due count)", () => {
    const cards = [card("learning", at(1), State.Learning)];
    const input = { cards, links: [link("d1", "learning")], decks: [deck("d1")], now: NOW };
    expect(dueQueue(input)).toEqual([]);
    expect(hanzi(dueQueue({ ...input, learnAheadMs: LEARN_AHEAD_MS }))).toEqual(["learning"]);
  });
});

// Vitest runs in America/New_York: NOW is 05:00 local, so this study day ends at 04:00 local
// tomorrow, 2026-12-11T09:00Z.
const DAY_END = new Date("2026-12-11T09:00:00Z");

describe("dueQueue: the study day (AC9)", () => {
  it("counts a review card due before the next 04:00 as due today, and not one due at or after it", () => {
    const cards = [
      card("tonight", new Date(DAY_END.getTime() - 1), State.Review),
      card("tomorrow", DAY_END, State.Review),
    ];
    const q = dueQueue({ cards, links: cards.map((c) => link("d1", c.id)), decks: [deck("d1")], now: NOW });
    expect(hanzi(q)).toEqual(["tonight"]);
  });

  it("at 23:00 includes a review card due at 03:00 the next morning", () => {
    const at23 = new Date("2026-12-11T04:00:00Z"); // 23:00 local on the 10th
    const cards = [card("early", new Date("2026-12-11T08:00:00Z"), State.Review)]; // 03:00 local
    const q = dueQueue({ cards, links: [link("d1", "early")], decks: [deck("d1")], now: at23 });
    expect(hanzi(q)).toEqual(["early"]);
  });

  it("doesn't pull a learning card forward to the end of the day, only by the learn-ahead window", () => {
    const cards = [card("learning", at(60), State.Learning)];
    const q = dueQueue({
      cards,
      links: [link("d1", "learning")],
      decks: [deck("d1")],
      now: NOW,
      learnAheadMs: LEARN_AHEAD_MS,
    });
    expect(q).toEqual([]);
  });
});

describe("dueQueue: reviews before new words, within each deck's limit (AC10)", () => {
  const newCards = (prefix: string, n: number) =>
    Array.from({ length: n }, (_, i) => card(`${prefix}${i}`, at(-100 + i)));

  it("puts due reviews first, then new words in list order, then learning cards pulled forward", () => {
    const cards = [
      card("new0", at(-30)),
      card("ahead", at(5), State.Learning),
      card("review", at(-1), State.Review),
      card("new1", at(-20)),
      card("learning", at(-2), State.Learning),
    ];
    const q = dueQueue({
      cards,
      links: cards.map((c) => link("d1", c.id)),
      decks: [deck("d1")],
      now: NOW,
      learnAheadMs: LEARN_AHEAD_MS,
    });
    expect(hanzi(q)).toEqual(["learning", "review", "new0", "new1", "ahead"]);
    expect(q.map((e) => e.isNew)).toEqual([false, false, true, true, false]);
  });

  it("takes at most newPerDay new words from a deck", () => {
    const cards = newCards("n", 5);
    const q = dueQueue({
      cards,
      links: cards.map((c) => link("d1", c.id)),
      decks: [{ ...deck("d1"), newPerDay: 3 }],
      now: NOW,
    });
    expect(hanzi(q)).toEqual(["n0", "n1", "n2"]);
  });

  it("counts words already introduced this study day against the limit", () => {
    const cards = newCards("n", 5);
    const links = [...cards.map((c) => link("d1", c.id)), link("d1", "earlier"), link("d1", "other")];
    const q = dueQueue({
      cards,
      links,
      decks: [{ ...deck("d1"), newPerDay: 3 }],
      now: NOW,
      introducedToday: new Set(["earlier", "other"]),
    });
    expect(hanzi(q)).toEqual(["n0"]);
  });

  it("applies each deck's own limit when studying all decks", () => {
    const a = newCards("a", 4);
    const b = newCards("b", 4);
    const q = dueQueue({
      cards: [...a, ...b],
      links: [...a.map((c) => link("d1", c.id)), ...b.map((c) => link("d2", c.id))],
      decks: [
        { ...deck("d1"), newPerDay: 1 },
        { ...deck("d2"), newPerDay: 2 },
      ],
      now: NOW,
    });
    expect(hanzi(q).sort()).toEqual(["a0", "b0", "b1"]);
  });

  it("lists a word new in two decks once, using a slot in each, so neither deck goes over", () => {
    const shared = card("shared", at(-200)); // first in list order
    const onlyD2 = newCards("d2-", 2);
    const q = dueQueue({
      cards: [shared, ...onlyD2],
      links: [link("d1", "shared"), link("d2", "shared"), ...onlyD2.map((c) => link("d2", c.id))],
      decks: [
        { ...deck("d1"), newPerDay: 1 },
        { ...deck("d2"), newPerDay: 2 },
      ],
      now: NOW,
    });
    // shared uses d1's only slot and one of d2's two; d2-0 takes the other, d2-1 waits.
    expect(hanzi(q)).toEqual(["shared", "d2-0"]);
    expect(q[0].deck.id).toBe("d1");
  });

  it("holds back a shared new word while any of its active decks is full, but not for an inactive one", () => {
    const shared = card("shared", at(-50));
    const input = {
      cards: [shared],
      links: [link("d1", "shared"), link("d2", "shared"), link("d2", "earlier")],
      now: NOW,
      introducedToday: new Set(["earlier"]),
    };
    const full = { ...deck("d2"), newPerDay: 1 };
    expect(dueQueue({ ...input, decks: [deck("d1"), full] })).toEqual([]);
    expect(hanzi(dueQueue({ ...input, decks: [deck("d1"), { ...full, active: false }] }))).toEqual([
      "shared",
    ]);
  });

  it("shows no new words from a deck whose limit is 0, but still its reviews", () => {
    const cards = [card("new", at(-5)), card("review", at(-1), State.Review)];
    const q = dueQueue({
      cards,
      links: cards.map((c) => link("d1", c.id)),
      decks: [{ ...deck("d1"), newPerDay: 0 }],
      now: NOW,
    });
    expect(hanzi(q)).toEqual(["review"]);
  });
});

describe("dueQueue: studying one deck", () => {
  it("lists only that deck's cards, studied from it even when another deck has a lower id", () => {
    const cards = [card("both", at(-2), State.Review), card("onlyD1", at(-1), State.Review)];
    const q = dueQueue({
      cards,
      links: [link("d1", "both"), link("d2", "both"), link("d1", "onlyD1")],
      decks: [deck("d1"), deck("d2")],
      now: NOW,
      deckId: "d2",
    });
    expect(hanzi(q)).toEqual(["both"]);
    expect(q[0].deck.id).toBe("d2");
  });

  it("is empty for an inactive deck", () => {
    const cards = [card("a", at(-1), State.Review)];
    const q = dueQueue({
      cards,
      links: [link("d1", "a")],
      decks: [deck("d1", false)],
      now: NOW,
      deckId: "d1",
    });
    expect(q).toEqual([]);
  });
});

describe("chooseNewWords", () => {
  const links = [link("d1", "a"), link("d2", "a"), link("d1", "b"), link("d2", "c"), link("d1", "d")];

  it("keeps the order it is given and leaves out skipped words and words in no active deck", () => {
    const chosen = chooseNewWords({
      ids: ["d", "orphan", "b", "a"],
      links,
      decks: [deck("d1"), deck("d2")],
      skip: new Set(["b"]),
    });
    expect(chosen.map((c) => [c.id, c.deck.id])).toEqual([
      ["d", "d1"],
      ["a", "d1"],
    ]);
  });

  it("studying one deck takes only its words, but a shared word still respects the other deck's limit", () => {
    const decks = [{ ...deck("d1"), newPerDay: 1 }, deck("d2")];
    const input = { ids: ["a", "b", "c", "d"], links, decks };
    expect(chooseNewWords({ ...input, deckId: "d2" }).map((c) => [c.id, c.deck.id])).toEqual([
      ["a", "d2"],
      ["c", "d2"],
    ]);
    const d1Full = { ...input, deckId: "d2", introducedToday: new Set(["b"]) };
    expect(chooseNewWords(d1Full).map((c) => c.id)).toEqual(["c"]);
  });
});

describe("more new words than the day's (AC55)", () => {
  const ids = Array.from({ length: MORE_WORDS + 3 }, (_, i) => `w${String(i).padStart(2, "0")}`);
  const links = ids.map((id) => link("d1", id));
  const full = { ...deck("d1"), newPerDay: 1 };

  it("the next set is the next new words in list order, at most MORE_WORDS, whatever the day's limit", () => {
    expect(nextWords({ ids, links, decks: [full] })).toEqual(ids.slice(0, MORE_WORDS));
    expect(nextWords({ ids: ids.slice(0, 2), links, decks: [full] })).toEqual(["w00", "w01"]);
  });

  it("leaves out skipped words, words in no active deck, and the words of other decks when studying one", () => {
    const input = {
      ids: ["a", "b", "c", "orphan"],
      links: [link("d1", "a"), link("d1", "b"), link("d2", "c")],
    };
    expect(nextWords({ ...input, decks: [full, deck("d2")], skip: new Set(["a"]) })).toEqual(["b", "c"]);
    expect(nextWords({ ...input, decks: [full, deck("d2")], deckId: "d2" })).toEqual(["c"]);
    expect(nextWords({ ...input, decks: [full, deck("d2", false)] })).toEqual(["a", "b"]);
  });

  it("takes words of a deck set to 0 new words a day only when that deck itself is studied", () => {
    const decks = [{ ...deck("d1"), newPerDay: 0 }];
    expect(nextWords({ ids, links, decks })).toEqual([]);
    expect(nextWords({ ids, links, decks, deckId: "d1" })).toHaveLength(MORE_WORDS);
  });

  it("the queue takes the extra words though the day's limit is used up, and no others", () => {
    const cards = ids.map((id) => card(id, at(-5)));
    const input = { cards, links: [...links, link("d1", "earlier")], decks: [full], now: NOW };
    const introducedToday = new Set(["earlier"]);
    expect(dueQueue({ ...input, introducedToday })).toEqual([]);
    const q = dueQueue({ ...input, introducedToday, extra: new Set(["w00", "w01"]) });
    expect(hanzi(q)).toEqual(["w00", "w01"]);
  });

  it("extra words use the day's slots too, so a new study day adds only what they leave", () => {
    const decks = [{ ...deck("d1"), newPerDay: 3 }];
    const chosen = chooseNewWords({ ids, links, decks, extra: new Set(["w00", "w01"]) });
    expect(chosen.map((c) => c.id)).toEqual(["w00", "w01", "w02"]);
  });
});
