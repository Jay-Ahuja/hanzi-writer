import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cardTextErrors } from "../domain/card.ts";
import { updateCardText } from "./cards.ts";
import { createDb, type HanziDb } from "./db.ts";
import { loadDueQueue } from "./queue.ts";
import { seed } from "./seed.ts";

const NOW = new Date("2026-12-10T15:00:00Z");

let db: HanziDb;
beforeEach(async () => {
  db = createDb(`test-${crypto.randomUUID()}`);
  await seed(db, NOW);
});
afterEach(async () => {
  db.close();
  await db.delete();
});

const card = async (hanzi: string) => (await db.cards.toArray()).find((c) => c.hanzi === hanzi)!;

describe("cardTextErrors", () => {
  it("needs English, and neither field may show a character of the word (decision #61)", () => {
    expect(cardTextErrors("老师", { english: "teacher", contextNote: "(at school)" })).toEqual({});
    expect(cardTextErrors("老师", { english: "  ", contextNote: "" })).toEqual({
      english: "English can't be empty",
    });
    expect(cardTextErrors("老师", { english: "a 老 hand", contextNote: "(not 师傅)" })).toEqual({
      english: "English can't contain 老 or 师: it would show the answer",
      contextNote: "The note can't contain 老 or 师: it would show the answer",
    });
  });
});

describe("updateCardText", () => {
  it("saves a card's English and note, trimmed, and its next prompt shows them (AC25)", async () => {
    const before = await card("老师");
    await updateCardText(db, before.id, { english: "  teacher; instructor ", contextNote: " (at school) " });
    const after = await card("老师");
    expect(after).toEqual({ ...before, english: "teacher; instructor", contextNote: "(at school)" });
    const next = (await loadDueQueue(db, NOW)).find((d) => d.card.id === before.id)!;
    expect([next.card.english, next.card.contextNote]).toEqual(["teacher; instructor", "(at school)"]);
  });

  it("allows an empty note", async () => {
    const { id } = await card("学生");
    await updateCardText(db, id, { english: "student", contextNote: "" });
    expect((await card("学生")).contextNote).toBe("");
  });

  it("refuses text that fails the checks, or a card that's gone, changing nothing", async () => {
    const before = await card("老师");
    await expect(updateCardText(db, before.id, { english: "", contextNote: "" })).rejects.toThrow(
      "English can't be empty",
    );
    await expect(updateCardText(db, before.id, { english: "teacher", contextNote: "(老)" })).rejects.toThrow(
      /note can't contain 老/,
    );
    await expect(updateCardText(db, "missing", { english: "x", contextNote: "" })).rejects.toThrow(
      /not found/,
    );
    expect(await card("老师")).toEqual(before);
  });
});
