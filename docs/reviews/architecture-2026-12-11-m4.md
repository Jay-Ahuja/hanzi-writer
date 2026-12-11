# Architecture review — 2026-12-11 (after milestone 4)

Reviewed at `1aa0c92`. This is the second review today; the first is [architecture-2026-12-11.md](architecture-2026-12-11.md) (after milestone 2). Inputs: docs/progress.md, docs/architecture.md (Gotchas, Assumptions, Decisions), docs/GLOSSARY.md, docs/specs/01-handwriting-srs.md (flows 3–5, Data, ACs 14–25, milestones 5–8), all of `src/`, `scripts/lib/hskData.ts`, the e2e file list and git history. No inputs were missing.

The earlier review's #1–#3 have all landed: the queue, the session bookkeeping and the Hanzi Writer seam are now deep, pure or single modules, and they held up through milestones 3 and 4. App code is about 2,900 lines. The opportunities below are ranked by how much they help **milestone 5** (custom decks: paste, CC-CEDICT auto-fill, linking, deletion, editing English and notes). After that come milestone 6 (context notes, editable English) and milestone 7 (strictness, import, offline).

## Overview

| #   | Opportunity                                                                      | Payoff                                                      | Cost                    | Risk       |
| --- | -------------------------------------------------------------------------------- | ----------------------------------------------------------- | ----------------------- | ---------- |
| 1   | One home for decks and their words: create, add-or-link by key, delete orphans   | High: M5's AC15 and AC16 are this module; M7 import too     | S–M (4 files + tests)   | Low–medium |
| 2   | Canonical pinyin: one module for pinyin rules and a spacing-insensitive card key | High: retires M5's riskiest Assumption (duplicate cards)    | M (5 files + v4 schema) | Medium     |
| 3   | Card English and note: one prompt rule, one component, one edit path             | Medium: M5 paste-flow edits, M6 AC25 (edit from result)     | S (4 files + tests)     | Low        |
| 4   | `WritingGrid`: one grid shell for watch, trace and write                         | Medium: the spinner, strictness (AC20) and resize land once | S (3 files)             | Low        |
| 5   | Session transitions that drop stale results                                      | Medium: fixes the known Undo race as a class                | S (1 file + e2e)        | Low–medium |

Hotspots (commits touching each file, `src e2e scripts`): `StudyScreen.tsx` 9, `index.css` 7, `useStudySession.ts` 7, `CharacterQuiz.tsx` 6, `testHooks.ts` 6, `db/reviews.ts` 6. #3, #4 and #5 all make `StudyScreen.tsx`, `CharacterQuiz.tsx` and `useStudySession.ts` smaller.

---

## 1. One home for decks and their words

**Problem.**

- The rule "each word becomes a new card, or is linked to the card that already has its key" exists only inline in `activateHskDeck` (`src/db/hsk.ts:40-61`): it dedupes by key, looks up existing cards with `anyOf`, adds the rest and links them. Milestone 5's AC15 ("a word already in another deck is linked, not duplicated, and keeps its progress") needs exactly this, for a custom deck and for "add words" on an existing one.
- A Deck object is assembled by hand in two places, with the new-per-day default in two spellings: `src/db/hsk.ts:5,29-39` (`DEFAULT_NEW_PER_DAY`) and `src/db/seed.ts:56-65` (`newPerDay: 10`). Milestone 5's create-deck form would make it three.
- `src/db/decks.ts:13-22` handles only `active` and `promptMode`. Milestone 5 adds name, new-per-day, removing words and deleting a deck with orphan cleanup (the spec's Data section: delete the DeckCards, then each card with no DeckCard left, together with its ReviewLogs). No module owns "a card exists while at least one DeckCard points to it".

**Proposed shape.**

```ts
// src/domain/deck.ts (pure)
export const DEFAULT_NEW_PER_DAY = 10;
export function newDeck(fields: Pick<Deck, "name" | "kind" | "script"> & Partial<Deck>, now: Date): Deck;

// src/db/decks.ts (each call is one transaction)
export function createDeck(db, deck: Deck, words: readonly WordToAdd[], now): Promise<AddResult>;
export function addWords(db, deckId, words: readonly WordToAdd[], now): Promise<AddResult>;
//   WordToAdd = CardFields & { due?: Date }; AddResult = { added: number; linked: number }
export function removeWords(db, deckId, cardIds): Promise<void>; // orphans go, with their logs
export function deleteDeck(db, deckId): Promise<void>; // refuses kind "hsk"
export function updateDeck(
  db,
  deckId,
  change: Partial<Pick<Deck, "name" | "promptMode" | "newPerDay" | "active">>,
);
```

`activateHskDeck` becomes "find or `createDeck(newDeck(…), words with hskNewWordDue)`", and `seed` uses `newDeck` + `createDeck`. Orphan removal is a single private helper, shared by `removeWords` and `deleteDeck`.

**Payoff.** Milestone 5 becomes UI plus calls into one tested module. AC15 and AC16 are unit tests of `addWords` and `deleteDeck`. Milestone 7's import and any future "add words" reuse it. The dedupe-and-link logic gets tests that don't need an HSK word list.

**Cost and risk.** New `domain/deck.ts`; edits to `db/decks.ts`, `db/hsk.ts` and `db/seed.ts`; tests move from `hsk.test.ts` to a new `decks.test.ts`. About 80 lines moved and 60 new. Risk: HSK activation keeps its exact behaviour (a word listed twice keeps its first entry; a second call only activates). Writing `removeWords`/`deleteDeck` now, before their UI exists, is fine as long as the AC16 tests come with them. Otherwise, leave them to milestone 5.

**How to verify.** Keep green: `src/db/hsk.test.ts`, `src/db/seed.test.ts`, `src/db/queue.test.ts`, `e2e/decks.spec.ts`. Add unit tests: `addWords` links an existing card and keeps its `fsrs` and `introducedAt`; a repeated key within one call adds one card; `added`/`linked` counts; `deleteDeck` keeps a card shared with another deck and removes an unshared card and its logs; `deleteDeck` refuses an HSK deck.

## 2. Canonical pinyin: one module, and a card key that ignores spacing and case

**Problem.**

- Card identity is `script|hanzi|pinyin` with the pinyin **exactly as written** (`src/domain/card.ts:5-7`). The Assumptions already say this breaks at milestone 5. CC-CEDICT writes `lao3 shi1` (numbered, spaced) while the HSK list writes `lǎoshī`, so a pasted 老师 would silently become a second card. That breaks AC15, and the learner can't see why.
- The pinyin rules are split across three places, with three slightly different "strip the tones" functions:
  - `src/domain/pinyin.ts:28` (`bare`, for syllable splitting)
  - `src/data/characters.ts:30-34` (`toneless`, for matching a reading, which also lowercases)
  - `scripts/lib/hskData.ts:35-51` (`normalizePinyin`, `matchKey` and `tonelessKey`, which also map `u:`→ü and drop spaces, apostrophes and hyphens)

  `repairPinyin` (`hskData.ts:61-78`) is build-time only. Milestone 5's CC-CEDICT JSON needs numbered → tone-mark conversion plus the same repair, or `syllables()` fails and the word shows without tone colours (another Assumption).

- Checked for this review: keying the shipped data by `matchKey`-style pinyin (NFC, lowercase, `u:`→ü, no spaces, apostrophes or hyphens) gives **0 collisions** among 11,034 simplified and 11,029 traditional HSK words. A canonical key would merge nothing that is distinct today.

**Proposed shape.**

```ts
// src/domain/pinyin.ts (adds to what is there)
export function toneless(p: string): string; // one definition; characters.ts and hskData.ts use it
export function pinyinKey(p: string): string; // NFC, lowercase, u:→ü, no spaces/'/-: for identity and matching
export function fromNumbered(p: string): string; // "lao3 shi1" → "lǎo shī", "nu:3" → "nǚ", 5/none → neutral
export function repairPinyin(p: string, count: number): string; // moved from scripts/lib/hskData.ts

// src/domain/card.ts
export function cardKey(script, hanzi, pinyin) {
  return `${script}|${hanzi}|${pinyinKey(pinyin)}`;
}
```

Card `pinyin` keeps the display form; only `key` changes. A Dexie `version(4)` upgrade recomputes `key` for existing cards. The unique `&key` index fails the upgrade loudly if two cards would merge, which the check above shows can't happen with HSK data. Dev and test data are the only existing data, but the upgrade should still be written properly.

**Payoff.** Retires two Assumptions (card-key normalisation, and `syllables()` needing converted CC-CEDICT pinyin) before milestone 5 builds on them. AC15 then holds whatever spacing CC-CEDICT uses. Milestone 7's import gets one key rule to validate against. There is one definition of "the same reading" instead of three.

**Cost and risk.** Edits to `domain/pinyin.ts`, `domain/card.ts`, `data/characters.ts`, `scripts/lib/hskData.ts` (imports the moved functions) and `db/db.ts` (v4 upgrade). `fromNumbered` is new code with real edge cases: tone placement on `iu`/`ui`, ü, erhua `r5`, and capitalised proper nouns. About 120 lines. Risk: **this changes the data model (the key format)**. The rest is behaviour-preserving, but this part changes stored data, so confirm the key rule first. A short `/interview`, or a one-line decision here: "two readings that differ only in spacing, case or apostrophes are the same card." Lowercasing merges a proper noun with a common word of the same hanzi and tones; none exist in HSK, but a custom deck could have one.

**How to verify.** Keep green: `pinyin.test.ts`, `card.test.ts`, `characters.test.ts`, `scripts/lib/hskData.test.ts`, `scripts/lib/shippedData.test.ts` (unique keys), `hsk.test.ts`, all e2e. Add unit tests:

- `pinyinKey("lǎoshī") === pinyinKey("lǎo shī")`
- `fromNumbered` covers each tone, `lu:4`, `liu2`, `hui4`, `er2`/`r5` and the neutral tone
- a shipped-data test that canonical keys are unique per script
- a v4 upgrade test that rekeys a v3 card and keeps its id and progress

## 3. Card English and note: one prompt rule, one component, one edit path

**Problem.**

- English with its context note is rendered twice, with the same markup: `src/features/writing/StudyScreen.tsx:201-205` (prompt) and `src/features/writing/ResultScreen.tsx:82-85` (result). Milestone 6 (AC25) makes it editable on the result screen, and milestone 5 shows and edits it in the paste flow, so it would be three copies.
- The prompt rule "a new word shows English and pinyin whatever the deck's prompt mode" (spec decision #54) lives in the component (`StudyScreen.tsx:166-169`), not in `promptParts` (`src/domain/prompt.ts:4-6`), so only e2e covers it.
- Editing a card mid-session has no path: the session holds the `Card` object it loaded (`useStudySession.ts:83`), so an edit saved to the database wouldn't show on screen until the next load. AC25 says an edit "appears in its next prompt". That works through the reload today, but the result screen itself would keep the old text.
- The previous review's #5 (prompt rendering in one place) was never built. This is it, now with a concrete reason.

**Proposed shape.**

```ts
// src/domain/prompt.ts
export function promptParts(mode: PromptMode, isNew = false): { english: boolean; pinyin: boolean };

// src/features/writing/CardEnglish.tsx: English plus the note in its quieter style; the one place
// milestone 6 makes editable
export function CardEnglish({
  card,
  as,
}: {
  card: Pick<Card, "english" | "contextNote">;
  as?: "h1" | "p";
}): JSX.Element;

// src/db/cards.ts
export function updateCardText(
  db,
  cardId,
  change: Partial<Pick<Card, "english" | "contextNote">>,
): Promise<Card>;
// useStudySession: editCard(change) saves, then replaces state.current.card
```

**Payoff.** Milestone 6's editable English becomes a change to one component plus one session action. Milestone 5's paste flow reuses `CardEnglish`. Decision #54 gets a unit test. `StudyScreen.tsx`, the top hotspot, loses a block.

**Cost and risk.** New `CardEnglish.tsx` and `db/cards.ts`; edits to `prompt.ts`, `StudyScreen.tsx` and `ResultScreen.tsx`. About 60 lines. `updateCardText`/`editCard` can wait for milestone 6; the pure and render parts are worth doing now. Risk: the prompt's heading levels (`h1` English, `p` pinyin, or `h1` pinyin alone) must stay as they are, because e2e role queries depend on them.

**How to verify.** Keep green: `prompt.test.ts`, `e2e/decks.spec.ts` (prompt modes, AC12), `e2e/intro.spec.ts`, `e2e/result.spec.ts`. Add unit tests: `promptParts(mode, true)` shows both parts for every mode; `updateCardText` persists and refuses a missing card.

## 4. `WritingGrid`: one grid shell for watch, trace and write

**Problem.**

- `CharacterQuiz.tsx:147-180` and `StrokeAnimation.tsx:59-79` render the same shell: the `.grid` div at `size`, the `data-testid`/`data-step`/`data-char`/`data-size`/`data-padding`/`data-ready` attributes that e2e reads, `GridLines`, the writer target, and the `quiz-actions` row (an empty placeholder in two of the three steps). The padding rule `Math.round(size * 0.05)` appears twice (`CharacterQuiz.tsx:57`, `StrokeAnimation.tsx:29`), and `e2e/strokes.ts` mirrors it.
- Three pending items each touch every grid:
  - the loading spinner after 300 ms (progress.md blockers, spec States)
  - grid resizing on rotation (blockers)
  - the strictness setting (AC20, milestone 7), which reaches the quiz's options

  Without a shell, the spinner gets written twice and the e2e data contract drifts.

**Proposed shape.**

```tsx
// src/features/writing/WritingGrid.tsx
export function gridPadding(size: number): number;
export function WritingGrid(props: {
  size: number;
  char: string;
  step: IntroStep;
  label: string;
  loaded: Promise<boolean> | null; // shows the spinner after 300 ms until it settles
  data?: Record<string, string | number | boolean>; // quiz-only attributes (strokes-done, mistakes…)
  targetRef: Ref<HTMLDivElement>;
  actions?: ReactNode; // Hint/Reveal, or the placeholder row
}): JSX.Element;
```

`CharacterQuiz` and `StrokeAnimation` keep their effects and render `WritingGrid`. Strictness later becomes one option that `CharacterQuiz` passes to `createWriter`.

**Payoff.** The spinner (a `/polish` item) is built once. AC20 and resizing each have one obvious place to go. The e2e attribute contract has one owner.

**Cost and risk.** New `WritingGrid.tsx`; edits to `CharacterQuiz.tsx` and `StrokeAnimation.tsx`. About 40 lines net. Risk: a renamed or dropped `data-*` attribute breaks e2e helpers. Keep the names exactly.

**How to verify.** Keep green: every e2e spec (they all go through `data-testid="writing-grid"`), plus `screenshots.spec.ts` for layout. The spinner, if built in the same step, needs an e2e test with a delayed stroke route (`page.route` holding `/strokes/*`). As a pure refactor, no new tests are needed.

## 5. Session transitions that drop stale results

**Problem.** The known bug in progress.md ("Undo stays visible while the next word loads after a skipped word… the in-flight load overwrites") is one case of a general pattern. `useStudySession` awaits and then sets state without checking that nothing else happened meanwhile:

- `loadNext` (`src/features/writing/useStudySession.ts:71-84`) sets `writing`/`done` after `await loadDueQueue`
- `skipWord` (`:159-169`) starts a load while Undo is still offered (`canUndo` is true in `writing`, `:172`)
- `undo` (`:137-156`) sets the result screen, and a pending load then replaces it

The `busy` ref guards only save and undo, not loads. Milestone 7's "resume after the device sleeps" and milestone 8's practice sessions add more of these transitions.

**Proposed shape.** Add one generation counter in the hook. Every transition takes a ticket, and a result is applied only if its ticket is still the latest:

```ts
const generation = useRef(0);
/** Run an async step; its state changes apply only if no other step started meanwhile. */
function transition(step: (isCurrent: () => boolean) => Promise<void>): Promise<void>;
```

`loadNext`, `confirmGrade`, `undo` and `skipWord` go through `transition`. Undo starts a new generation, so the pending load's result is dropped. Alternatively, `canUndo` can be false while loading. That fixes this one case, but not the class.

**Payoff.** Fixes the known bug and the class it belongs to, in one place. Later session features inherit the guard instead of re-deriving it.

**Cost and risk.** One file, about 30 lines, plus an e2e test for the race (a held stroke route for the skipped word, then Undo while the next word loads). This is a bug fix, so it goes through `/debug` with this shape as the plan rather than through `/build refactor`. Risk: dropping a result that should apply, such as the load that follows a successful save. Each transition must start its own generation only once.

**How to verify.** Keep green: `session.test.ts`, `e2e/result.spec.ts` (undo cases), `e2e/writing.spec.ts` (skip on load failure). Add the race e2e test described above. It must fail before the change.

---

## Considered, not picked

- `message(e)` is defined twice (`useHome.ts:9`, `useStudySession.ts:51`). Trivial; fold it in when either file is next touched.
- `homeSummary` runs one `count()` per deck (`src/db/queue.ts:100`). That's 14 HSK decks at most, all in one read transaction, so it's fine.
- `testHooks.ts` keeps growing ad hoc helpers (6 commits). Acceptable for test-only code, but milestone 5 should seed custom decks through #1's `createDeck`, not with new raw table writes.
- `useHome` is a sound one-action-at-a-time seam. Milestone 5's deck actions fit into its `run` without change.

## Suggested order

Do #1 and #2 before milestone 5; together they are its data layer. Do #2 first if you want the key rule settled before any custom card exists. Do #3's pure and render parts with #1, or at the start of milestone 5. Do #4 with the `/polish` spinner item. Take #5 to `/debug` as the fix for the known Undo bug.
