import { State } from "ts-fsrs";
import { describe, expect, it } from "vitest";
import { cardKey, charactersOf, newCard } from "./card.ts";

const NOW = new Date("2026-12-10T10:00:00Z");

describe("cardKey", () => {
  it("is script|hanzi|pinyin", () => {
    expect(cardKey("traditional", "老師", "lǎoshī")).toBe("traditional|老師|lǎoshī");
  });
});

describe("charactersOf", () => {
  it("splits a word into characters by code point, not UTF-16 unit", () => {
    expect(charactersOf("老师")).toEqual(["老", "师"]);
    expect(charactersOf("𠮷野")).toEqual(["𠮷", "野"]);
  });
});

describe("newCard", () => {
  it("is a new word, due at `due` (default now), with its key, never introduced", () => {
    const fields = {
      script: "simplified" as const,
      hanzi: "你好",
      pinyin: "nǐ hǎo",
      english: "hello",
      contextNote: "",
    };
    const c = newCard(fields, NOW);
    expect(c).toMatchObject({ ...fields, key: "simplified|你好|nǐ hǎo", introducedAt: null, createdAt: NOW });
    expect(c.fsrs.state).toBe(State.New);
    expect(c.fsrs.due).toEqual(NOW);
    expect(c.id).toMatch(/\S{8,}/);
    const later = new Date(NOW.getTime() + 5);
    expect(newCard(fields, NOW, later).fsrs.due).toEqual(later);
    expect(newCard(fields, NOW).id).not.toBe(c.id);
  });
});
