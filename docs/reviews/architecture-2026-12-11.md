# Architecture review — 2026-12-11

After milestone 2 (reviewed at `d350a08`). Inputs: docs/progress.md, docs/architecture.md (Gotchas, Assumptions), docs/GLOSSARY.md, docs/specs/01-handwriting-srs.md, all of `src/`, e2e file list and git history. Nothing missing.

The codebase is small (~1,300 lines of app code) and mostly in good shape: `domain/grade.ts` and `domain/pinyin.ts` are deep, pure and well tested; `saveReview`/`undoReview` are transactional and tested. The opportunities below are ranked by how much they help **milestone 3** (queue builder, study day, home counts, prompt modes, real data) and milestones 4–6, which all land in the same files.

## Overview

| #   | Opportunity                                                       | Payoff                                          | Cost                  | Risk   |
| --- | ----------------------------------------------------------------- | ----------------------------------------------- | --------------------- | ------ |
| 1   | One study-queue module for "what is due" (session and home)       | High: milestone 3 is built on it                | M (3 files + tests)   | Medium |
| 2   | Session bookkeeping as a pure, unit-tested module                 | High: only e2e covers it today; M3/M4 grow it   | S–M (2 files + tests) | Low    |
| 3   | One Hanzi Writer seam (`createWriter`) for quiz, replay and intro | Medium–high: milestone 4 adds a third use       | S–M (3 files)         | Medium |
| 4   | `domain/card.ts`: card key, characters of a word, new card        | Medium: M3 pipeline, M5 custom decks, M7 import | S (4 files + tests)   | Low    |
| 5   | Prompt and English-with-note rendering in one place               | Low–medium: M3 prompt modes, M6 notes           | S (3 files)           | Low    |

Hotspots (commits touching each file): `index.css` 5, `CharacterQuiz.tsx` 4, `db/reviews.ts` 4, `reviews.test.ts` 4, `e2e/strokes.ts` 4, `useStudySession.ts` 3, `StudyScreen.tsx` 3.

---

## 1. One study-queue module for "what is due"

**Problem.**

- `nextDueCard` and `countDue` repeat the same filter loop: candidates → skip → `isDue` → look up deck links → active deck (`src/db/reviews.ts:48-55` and `:67-73`). They already differ slightly (one bulk-gets decks per card, the other preloads active deck ids), which is the start of drift.
- Both query `deckCards` once per due card (`reviews.ts:51`, `:71`), and the session calls **both** on every word (`useStudySession.ts:78`, `:86`). The Assumptions already flag this as ~11k reads per word with HSK decks.
- The due rule (`isDue`, learn-ahead) is a scheduling decision living in the db layer (`reviews.ts:21-25`), so it can't be tested without IndexedDB, and the study day (AC9) has no obvious home.
- `HomeScreen` queries Dexie directly for decks and word counts (`src/features/home/HomeScreen.tsx:19-23`). Milestone 3 adds per-deck due/new counts, Study-all vs per-deck study and "All done for today", so this component would grow a query layer.
- `reviews.ts` does two jobs: choosing cards (queue) and recording reviews (FSRS + logs).

**Proposed shape.**

```ts
// src/domain/queue.ts — pure
export function isDue(card: Card, now: Date, learnAheadMs: number): boolean;
export function dueQueue(input: {
  cards: Card[];
  links: DeckCard[];
  decks: Deck[];
  now: Date;
  skip?: ReadonlySet<string>;
  learnAheadMs?: number;
  deckId?: string;
}): DueCard[]; // earliest first, each with the deck it's studied from

// src/db/queue.ts — loads once, delegates to the pure function
export function loadDueQueue(db: HanziDb, now: Date, opts?: QueueOptions): Promise<DueCard[]>;
export function homeSummary(db: HanziDb, now: Date): Promise<{ decks: DeckRow[]; due: number }>;
```

`nextDueCard` becomes `queue[0]`, `countDue` becomes `queue.length`; `reviews.ts` keeps only `saveReview`/`undoReview`. Links and decks are loaded with one `anyOf` / one `toArray` each, not per card. Milestone 3 then adds study day, new-per-day and reviews-before-new **inside `dueQueue`**, as pure unit-tested rules.

**Payoff.** Milestone 3 (AC9, AC10, AC12, AC13) becomes "extend one pure function" instead of editing two db loops and a component. Retires the N+1 Assumption. Milestone 4 (new words after reviews) and 8 (weak characters) reuse the same input shape.

**Cost and risk.** New `domain/queue.ts`, `db/queue.ts`; edit `reviews.ts`, `useStudySession.ts`, `HomeScreen.tsx`; move queue tests out of `reviews.test.ts`. ~150 lines moved, ~60 new. Risk: ordering and learn-ahead semantics (home must **not** learn ahead; a card in two decks must count once and pick an active deck).

**How to verify.** Keep green: `reviews.test.ts` (nextDueCard/countDue cases, ported), all e2e (`writing`, `result`, `smoke`). Add unit tests for `dueQueue`: learn-ahead only for (re)learning cards, skip set, card in an active and an inactive deck, card in two active decks counted once, ordering by due.

## 2. Session bookkeeping as a pure, unit-tested module

**Problem.** `useStudySession` mixes React state with session rules that have no unit test:

- position/total maths: `seen = saved + skipped`, `total = seen + remaining` (`src/features/writing/useStudySession.ts:85-87`);
- summary: distinct words, reviews, Again count (`:80-82`);
- undo removes the last saved entry for that card (`:156-158`);
- skip set and the `busy` re-entrancy guard (`:70-73`).

These are exactly the rules the spec's later milestones extend (new words today, new-per-day per deck, "words reviewed / how many Again", resume after sleep), and today they can only be checked by e2e.

**Proposed shape.**

```ts
// src/domain/session.ts — pure, immutable
export interface SessionProgress {
  saved: { cardId: string; grade: Grade }[];
  skipped: ReadonlySet<string>;
}
export const emptyProgress: SessionProgress;
export function recordSaved(p, cardId, grade): SessionProgress;
export function recordUndo(p, cardId): SessionProgress;
export function recordSkipped(p, cardId): SessionProgress;
export function position(p, remaining: number): { position: number; total: number };
export function summary(p): Summary;
```

The hook keeps only async orchestration and React state.

**Payoff.** Fast unit tests for counting rules that M3/M4 will change; the hook shrinks to I/O. Pairs naturally with #1 (the hook would ask the queue, then `position(progress, queue.length)`).

**Cost and risk.** New `domain/session.ts` + test; edit `useStudySession.ts`. ~80 lines. Low risk: behaviour identical, e2e covers the integration.

**How to verify.** Keep green: `e2e/result.spec.ts` (undo, summary, Again returning), `e2e/writing.spec.ts` (position "1 / 5", skip on load error). Add unit tests: repeat word counts once in `words` but twice in `reviews`; undo removes only the latest entry for that card; skipped words advance position but not summary.

## 3. One Hanzi Writer seam for quiz, replay and (soon) intro

**Problem.** `CharacterQuiz.tsx:64-85` and `StrokeReplay.tsx:19-33` each create a writer with the same loader wiring, the same animation speeds, an `active` flag and their own cleanup (`CharacterQuiz.tsx:115-121`, `StrokeReplay.tsx:35-40` — one cancels a quiz, the other pauses an animation). Six Gotchas are about this library (no destroy, `quiz()` never settles on load failure, StrictMode cleanup, `animateCharacter` cancels the quiz, outline double-draw, synchronous `onComplete`). Each new writer use has to re-learn them. Milestone 4's intro (animate → trace → write from memory) is a third use, and the spec's ">300 ms spinner" needs a load-state signal in one place.

**Proposed shape.**

```ts
// src/features/writing/writer.ts
export interface WriterHandle {
  writer: HanziWriter;
  loaded: Promise<boolean>; // false on stroke-data error (never hangs)
  dispose(): void; // cancel quiz, pause animation, clear the element
}
export function createWriter(
  el: HTMLElement,
  char: string,
  opts: {
    size: number;
    padding: number;
    outline?: boolean;
    onLoadError?(): void;
  } & Partial<HanziWriterOptions>,
): WriterHandle;
```

Shared speeds/colours (`writerColors.ts`, `strokeData.ts`) fold into it. Components keep their own React state.

**Payoff.** Milestone 4 builds intro on a tested seam; the spinner (open item in progress.md) gets one `loaded` promise; a future fix for the document-listener leak lands once.

**Cost and risk.** New `writer.ts`; edit `CharacterQuiz.tsx`, `StrokeReplay.tsx`; fold in `strokeData.ts`, `writerColors.ts` (or re-export). ~60 lines. Medium risk: cleanup order around an imperative library; must re-check on `npm run dev` under StrictMode (Gotcha).

**How to verify.** Keep green: all `e2e/writing.spec.ts` and `e2e/result.spec.ts` (hint by colour, reveal and trace, replay, load-error skip). Manual: `npm run dev`, `/?seed`, write a word, no console errors. Unit tests are of little value here (library needs a DOM); rely on e2e.

## 4. `domain/card.ts`: card key, characters, new card

**Problem.**

- The card key rule (`script|hanzi|pinyin`, the uniqueness rule from the glossary) is built inline in `src/db/seed.ts:37`. Milestone 3's data pipeline, milestone 5's custom decks (shared-card linking **by key**) and milestone 7's import will all build keys; three copies of a string format is a likely bug.
- "The characters of a word" is `Array.from(card.hanzi)` in `StudyScreen.tsx:140`, `ResultScreen.tsx:31` and `reviews.ts:93`. It must be code points (not `.split("")`), and it's the rule `saveReview` validates against.
- A fresh card (`createEmptyCard`, `introducedAt: null`, key) is assembled by hand in `seed.ts:34-42`.

**Proposed shape.**

```ts
// src/domain/card.ts
export function cardKey(script: Script, hanzi: string, pinyin: string): string;
export function charactersOf(hanzi: string): string[];
export function newCard(
  fields: Pick<Card, "script" | "hanzi" | "pinyin" | "english" | "contextNote">,
  now: Date,
  due?: Date,
): Card;
```

(`Script`/`Card` types may need to move from `db/db.ts` to `domain/` so domain doesn't import db; or domain imports types only.)

**Payoff.** M3/M5/M7 create cards through one function; the key format can't drift.

**Cost and risk.** New file + test; edit `seed.ts`, `reviews.ts`, two components. ~40 lines. Low risk.

**How to verify.** Keep green: `seed.test.ts`, `reviews.test.ts`, e2e. Add: `cardKey` format, `charactersOf` on a non-BMP character (e.g. 𠮷) and on multi-character words.

## 5. Prompt and English-with-note rendering in one place

**Problem.** English plus context note is rendered twice (`StudyScreen.tsx:157-160`, `ResultScreen.tsx:79-82`), and the prompt-mode rule (`showEnglish`/`showPinyin`, `StudyScreen.tsx:143-144`) lives in a component. Milestone 3 tests prompt modes, milestone 4's intro shows a prompt, milestone 6 makes the note central and editable.

**Proposed shape.** `src/components/EnglishWithNote.tsx` (`{ english, contextNote }`) and a tiny pure `promptParts(mode): { english: boolean; pinyin: boolean }` in `domain/` (or alongside #4's `card.ts`).

**Payoff.** Prompt-mode unit test instead of an e2e per mode; one place to change note styling and the edit affordance (M6).

**Cost and risk.** ~30 lines, 3 files. Low.

**How to verify.** Keep green: e2e prompt checks in `writing.spec.ts`, result-screen English in `result.spec.ts`. Add a unit test for `promptParts` over the three modes.

---

## Other findings (not ranked)

- **Names:** code, UI copy and tests follow the glossary. Minor: `Notice.kind` is `"saved"` for the "Undone: …" message too (`useStudySession.ts:160`); `"info"` would read truer. "Skip" (load-error skip) isn't a glossary term; fine while it's internal.
- **Test gaps:** `useStudySession` has no unit tests (#2). `HomeScreen` data loading is e2e-only (#1). Hanzi Writer components are e2e-only by necessity.
- **Gotchas worked around twice:** Hanzi Writer cleanup and the "latest callback in a ref" pattern (`CharacterQuiz.tsx:47-50`, `ResultScreen.tsx:36-39`). The second is small; a `useLatest` hook would be fine but isn't worth a step of its own.
- **Shallow modules:** `grades.ts` and `writerColors.ts` are tiny constant files; fine as they are (constants, not forwarding wrappers). `strokeData.ts` folds into #3.

## Suggested order

Do **#1 and #2 before milestone 3** (as one or two `/build refactor:` steps), since milestone 3's queue builder otherwise lands on duplicated loops and an untested hook. #4 fits at the start of milestone 3's pipeline work. #3 before milestone 4. #5 whenever prompt modes are touched. All five are behaviour-preserving refactors; none needs `/interview`.
