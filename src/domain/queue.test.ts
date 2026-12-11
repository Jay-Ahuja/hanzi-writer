import { createEmptyCard, State } from "ts-fsrs";
import { describe, expect, it } from "vitest";
import type { Card, Deck, DeckCard } from "../db/db.ts";
import { dueQueue, isDue, LEARN_AHEAD_MS } from "./queue.ts";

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

describe("isDue", () => {
  it("is due at or before now, whatever the state", () => {
    expect(isDue(card("a", NOW, State.Review), NOW, 0)).toBe(true);
    expect(isDue(card("a", at(-5), State.Review), NOW, LEARN_AHEAD_MS)).toBe(true);
    expect(isDue(card("a", at(1), State.New), NOW, 0)).toBe(false);
  });

  it("pulls forward a learning or relearning card due inside the window, up to its edge", () => {
    expect(isDue(card("a", at(1), State.Learning), NOW, LEARN_AHEAD_MS)).toBe(true);
    expect(isDue(card("a", at(20), State.Relearning), NOW, LEARN_AHEAD_MS)).toBe(true);
    expect(isDue(card("a", at(21), State.Learning), NOW, LEARN_AHEAD_MS)).toBe(false);
    expect(isDue(card("a", at(1), State.Learning), NOW, 0)).toBe(false);
  });

  it("doesn't pull forward a new or review card", () => {
    expect(isDue(card("a", at(1), State.New), NOW, LEARN_AHEAD_MS)).toBe(false);
    expect(isDue(card("a", at(1), State.Review), NOW, LEARN_AHEAD_MS)).toBe(false);
  });
});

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
    const cards = [card("due", NOW), card("later", at(5)), card("skipped", NOW), card("inactive", NOW)];
    const q = dueQueue({
      cards,
      links: [link("d1", "due"), link("d1", "later"), link("d1", "skipped"), link("off", "inactive")],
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
