import { expect, it } from "vitest";
import { PRACTICE_WORDS } from "../../db/practice.ts";
import { learnMoreLabel, practiseLabel } from "./moreWords.ts";

it("says how many new words come next", () => {
  expect([1, 10].map(learnMoreLabel)).toEqual(["Learn 1 more word", "Learn 10 more words"]);
});

it("says which of the session's words are practised: all that fit one practice, else the last", () => {
  expect([1, 2, PRACTICE_WORDS, PRACTICE_WORDS + 1].map(practiseLabel)).toEqual([
    "Practise this word",
    "Practise these words",
    "Practise these words",
    "Practise the last 20 words",
  ]);
});
