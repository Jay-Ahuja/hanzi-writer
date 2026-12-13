# Architecture review: 2026-12-13 (after milestone 6)

Reviewed at `c7344f4`. Earlier reviews: [after milestone 2](architecture-2026-12-11.md) and [after milestone 4](architecture-2026-12-11-m4.md). Inputs: docs/progress.md, docs/architecture.md (Gotchas, Assumptions, Decisions), docs/GLOSSARY.md, docs/specs/01-handwriting-srs.md (flows 4–5, Data, AC17–AC24, milestones 7–8), `src/` (db, domain, writing, decks, home), the Hanzi Writer 3.7 source, and the git history. No inputs were missing.

**Status of the last review.** #1 (decks module), #2 (canonical pinyin) and #3 (card English and note) have landed and held up through milestones 5 and 6. #4 (`WritingGrid`) and #5 (session loads that drop stale results) are still open. #5 is the known Undo race in progress.md, and it comes back below as #4. App code is about 4,800 lines.

The opportunities are ranked by how much they help **milestone 7**: offline PWA, export/import (AC17), strictness (AC20) and dark theme (AC24). Milestone 8 (weak characters, stats) comes after that.

## Overview

| #   | Opportunity                                                                    | Payoff                                                      | Cost                      | Risk       |
| --- | ------------------------------------------------------------------------------ | ----------------------------------------------------------- | ------------------------- | ---------- |
| 1   | One backup module: a pure codec (shape, dates, rules) plus one replace-all     | High: AC17 is this module; it guards every table            | M (3 new files + tests)   | Medium     |
| 2   | Settings: one table, one module, strictness mapped to Hanzi Writer in one spot | High: AC20, export reminder, backup's settings, M8 stats    | S–M (schema v5 + 4 files) | Low–medium |
| 3   | Theme tokens: CSS custom properties, with writer colours read from them        | Medium–high: AC24 can't be done in CSS alone (Hanzi Writer) | S–M (index.css + 3 files) | Medium     |
| 4   | Session loads that can't overwrite a newer screen (the Undo race)              | Medium: fixes a known bug as a class, before the PWA ships  | S (1 file + 1 e2e)        | Low        |

Not ranked this time: last review's #4, the `WritingGrid` shell. `StrokeAnimation.tsx:60-75` and `CharacterQuiz.tsx:148-167` still duplicate the grid markup and its `data-*` attributes. Strictness (#2) and colours (#3) now go in through `createWriter`, not the grid, so the shell is mainly for the stroke-loading spinner in `/polish`. Do it there.

Hotspots (commits per file, `src scripts e2e`): `index.css` 10, `StudyScreen.tsx` 10, `scripts/lib/hskData.ts` 10, `useStudySession.ts` 8, `shippedData.test.ts` 8, `HomeScreen.tsx` 7. #3 makes `index.css` a list of tokens; #4 touches `useStudySession.ts`. The data scripts churned because of milestone 6's content work, not because their structure is wrong.

---

## 1. One backup module: a pure codec and one replace-all

**Problem.**

- Export/import (Flow 5, AC17) has to move every table through JSON, and JSON loses `Date`. Dates sit at several depths: `Deck.createdAt`, `Card.createdAt`, `Card.introducedAt` (nullable), `Card.fsrs.due` and `Card.fsrs.last_review` (ts-fsrs's nested object), `ReviewLog.reviewedAt` and `ReviewLog.before.due`/`.last_review` (`src/db/db.ts:14-60`). If the code that revives them is spread around, a missed field shows up as a string in IndexedDB. Then `where("fsrs.due")` and `[fsrs.state+fsrs.due]` (`db.ts:84`) quietly stop matching that card, because IndexedDB sorts strings after dates, and the card never comes due again.
- The rules an import must enforce already exist, but in three places, and one of them is a UI file:
  - new-per-day: `src/features/decks/messages.ts:14-19` (`newPerDayError`, for the forms) and again `src/db/decks.ts:115` (`updateDeck`)
  - card text: `cardTextErrors` (`src/domain/card.ts`)
  - card identity: `cardKey`
  - the invariant "every card has at least one DeckCard" (Assumptions; `removeWords`/`deleteDeck` keep it)

  An import validator written from scratch would make the deck rules a third copy, and the orphan invariant would get its first check outside `decks.ts`.

- "Replace every table" needs one transaction over all tables. `reset` in `src/db/seed.ts:17-20` already does the clearing half (`db.tables`). Today the e2e `dump` (`src/dev/testHooks.ts:42-60`) is the only serialiser, and it converts by hand, for one test-only shape.

**Proposed shape.**

```ts
// src/domain/deck.ts: the deck rules, used by both forms, updateDeck and import
export function deckSettingsErrors(s: Partial<Pick<Deck, "name" | "newPerDay">>): {
  name?: string;
  newPerDay?: string;
};

// src/domain/backup.ts (pure, unit-tested without a browser)
export const BACKUP_FORMAT = 1;
export interface Backup {
  format: number;
  exportedAt: Date;
  decks: Deck[];
  cards: Card[];
  deckCards: DeckCard[];
  reviewLogs: ReviewLog[];
  settings: Settings;
}
export function toJson(b: Backup): string; // dates as ISO strings
export function parseBackup(
  text: string,
): { ok: true; backup: Backup; summary: BackupSummary } | { ok: false; error: string };
//   rejects a newer format, a bad shape, a bad date, a key that isn't cardKey(script, hanzi, pinyin),
//   a duplicate key, a DeckCard to a missing deck or card, a card with no deck, a log for a missing card
//   BackupSummary = { decks: number; cards: number; lastReviewAt: Date | null }  (Flow 5 step 2)

// src/db/backup.ts
export function readBackup(db: HanziDb, now: Date): Promise<Backup>;
export function replaceAll(db: HanziDb, backup: Backup): Promise<void>; // one rw transaction over db.tables
```

Dates are revived from one list of paths, kept next to the `Backup` type, so a field added later (CharStat in milestone 8) is one more line there. `newPerDayError` in `messages.ts` becomes a thin wrapper over `deckSettingsErrors`, or goes away.

**Payoff.** AC17 is mostly unit tests of `parseBackup` plus one round-trip test through fake-indexeddb. The import screen is then file input, summary, confirm. A broken file can't half-replace the data. Milestone 8's CharStat and stats join the format by adding a field. It also covers the Assumptions that say "Breaks at: import (milestone 7)": orphan cards, clock-skewed logs (the summary can show the last review date), and large decks.

**Cost and risk.** About 150 new lines (codec, db module, `deckSettingsErrors`), around 250 lines of tests, and small edits to `decks.ts`, `messages.ts`, and the two deck forms. Risk: the date paths must cover ts-fsrs's `Card` exactly. A round-trip test that compares with `toEqual` after a real `saveReview` catches a missed one. Decide during the build whether the backup holds `key`, or whether import recomputes it with `cardKey` (recomputing is safer; see Assumption on `pinyinKey` changes).

**How to verify.** Keep green: `src/db/decks.test.ts`, `src/db/cards.test.ts`, `src/db/reviews.test.ts`, `e2e/custom-decks.spec.ts`. Add unit tests:

- round trip: seed, review, export, `replaceAll` on an empty db, and the tables are equal, `Date` instances included
- rejects: a newer format, a string where a date belongs, a card with no deck, a duplicate key, a dangling DeckCard
- a rejected import changes nothing

Add e2e: an invalid file shows the message and home's counts are unchanged.

## 2. Settings: one table, one module, one strictness mapping

**Problem.**

- The spec's `Settings` (strictness, dayStartHour, lastExportAt) and `CharStat` have no table yet. `db.ts` ends at version 4.
- The day start is a constant, `DAY_START_HOUR` (`src/domain/studyDay.ts:2`), and its callers use the default parameter.
- Strictness has to reach Hanzi Writer's `leniency`. Writers are created in three places (`CharacterQuiz.tsx:71`, `StrokeAnimation.tsx:36`, `StrokeReplay.tsx:17`), but only the quiz matches strokes. Hanzi Writer reads `(options.leniency || 1) * leniencyAdjustment` (`hanzi-writer.js:685`), so a leniency of `0` silently becomes `1`. The mapping needs a test, as AC20 asks.
- Nothing decides yet how the session gets settings. If each screen reads the table on its own, it repeats what `loadDueQueue` and `useHome` each already do.

**Proposed shape.**

```ts
// src/domain/settings.ts (pure)
export type Strictness = "strict" | "normal" | "lenient";
export interface Settings {
  strictness: Strictness;
  dayStartHour: number;
  lastExportAt: Date | null;
}
export const DEFAULT_SETTINGS: Settings;
export function leniencyFor(s: Strictness): number; // AC20's unit test; never 0
export function exportReminderDue(s: Settings, now: Date): boolean;

// src/db/settings.ts: one row, id "settings"; schema v5 adds `settings: "id"` (and `charStats`, if M8's shape is settled)
export function getSettings(db: HanziDb): Promise<Settings>; // defaults when the row is missing
export function updateSettings(db: HanziDb, change: Partial<Settings>): Promise<Settings>;
```

`StudyScreen` reads the settings once when the session starts and passes `leniency` to `CharacterQuiz`, which passes it to `createWriter`. #1's `Backup.settings` uses the same type.

**Payoff.** AC20 becomes one unit test plus one prop. The export reminder and "Settings" screen read one function. Milestone 8 stats can use `dayStartHour` from the same place. The empty-row default means existing databases need no data migration.

**Cost and risk.** New files: `domain/settings.ts`, `db/settings.ts` and tests. Edits: `db.ts` (v5), `StudyScreen.tsx`, `CharacterQuiz.tsx`. About 80 lines plus tests. Risk: v5 is the first schema version since the v4 rekey. An upgrade test from a v4 fixture must still open (Gotcha: fixtures carry every field later upgrades read). Whether to make `dayStartHour` editable is a product choice the spec doesn't make. Keep it stored and read, with no UI.

**How to verify.** Keep green: `src/db/db.test.ts` (upgrade path), `src/domain/studyDay.test.ts`, `e2e/writing.spec.ts`. Add unit tests:

- `leniencyFor` for each value: ordered, none of them 0
- `getSettings` on an empty db returns the defaults
- `updateSettings` persists
- v4 → v5 upgrade keeps cards

## 3. Theme tokens, with writer colours read from them

**Problem.**

- `index.css` has 21 hard-coded colours (for example `#2f5fd0` at lines 59, 160 and 311; `#c62828` at 93, 181, 429, 435, 483 and 491; tone colours at 211–223). There are no custom properties. `color-scheme: light dark` (line 2) already turns the page dark, but these colours stay as they are.
- Hanzi Writer draws with colours passed as JS options, and parses only `#hex` or `rgb()`/`rgba()` strings: `colorStringToVals` (`hanzi-writer.js:76-107`) throws `Invalid color` on `var(--x)` or `color-mix()`. Its defaults are `strokeColor #555` and `drawingColor #333` (`hanzi-writer.js:2248-2252`). On a dark background, the learner's own strokes would be close to invisible, and the app's `OUTLINE_COLOR #dddddd` (`writerColors.ts:3`) would turn into a glaring outline. AC24 can't be done in CSS alone.
- The e2e helpers find hints and outlines by exact colour (`HINT_RGB`, `OUTLINE_RGB` in `e2e/strokes.ts`, used by `intro.spec.ts:3-45` and the hint tests). Any colour change has to stay in step with them.

**Proposed shape.**

```css
/* index.css: tokens once, dark values in one media block */
:root { --accent: #2f5fd0; --danger: #c62828; --tone-1: #d32f2f; …; --stroke: #333; --outline: #ddd; --hint: #e08a00; }
@media (prefers-color-scheme: dark) { :root { --accent: …; --stroke: #e6e6e6; --outline: #444; … } }
```

```ts
// src/features/writing/writerColors.ts
export interface WriterColors {
  stroke: string;
  drawing: string;
  outline: string;
  hint: string;
}
export function writerColors(el: Element): WriterColors; // getComputedStyle, rgb() strings Hanzi Writer accepts
```

`createWriter` sets all four colours from `writerColors(el)`, so no caller passes a colour. The e2e helpers keep matching on the light-theme values (tests run in light mode), plus one dark-mode e2e (`page.emulateMedia({ colorScheme: "dark" })`) that checks the drawn stroke isn't the background colour.

**Payoff.** AC24 means writing dark values for tokens that already exist, with no hunting through the stylesheet. The colours of the most-edited file get one home. The writer can never get an unparseable colour, because the function returns resolved values.

**Cost and risk.** `index.css` (about 25 lines changed), `writerColors.ts`, `writer.ts`, `CharacterQuiz.tsx` (drop `highlightColor`). Risk: computed values come back as `rgb(…)` with spaces. That matches Hanzi Writer's regex, but needs a unit check. A theme change while a writer is on screen keeps the old colours until the next character. That's fine, but say so in Assumptions. The colours e2e matches on must not change by accident; get the hex values from the current constants.

**How to verify.** Keep green: `e2e/intro.spec.ts`, `e2e/writing.spec.ts` (hint by colour), `e2e/result.spec.ts`, `e2e/screenshots.spec.ts`. Add: a dark-mode e2e (stroke colour differs from the background; screenshots at both schemes via `npm run screens`), and a unit test that `writerColors` output parses as `rgb()`.

## 4. Session loads that can't overwrite a newer screen

**Problem.**

- `loadNext` (`src/features/writing/useStudySession.ts:74-87`) always ends in `setState`, whoever started it and whatever happened in the meantime. `skipWord` (`:186-197`) starts a load without the `busy` guard. `canUndo` (`:200`) is true while that load runs (`state.kind === "writing"` from the previous word). So: Undo → `setState(result)` → the late load overwrites the undone result screen. That's the known bug in progress.md.
- Every new async path into the session (an offline fetch failure in milestone 7, an import while a session is open) brings the same race back. The fix belongs in the load, not in each caller.

**Proposed shape.**

Give each screen change a generation number. A load only commits if no newer change happened since it started:

```ts
const generation = useRef(0);
function commit(next: SessionState) { generation.current++; setState(next); }
const loadNext = useCallback(async () => {
  const mine = ++generation.current;
  const queue = await loadDueQueue(…);
  if (generation.current !== mine) return; // Undo, a later load, or unmount moved on
  setState(…);
}, …);
```

`undo`, `finishWord` and `confirmGrade` go through `commit`. `canUndo` is also false while a load is pending.

**Payoff.** Fixes the Undo race and any future late load as a class. It ships before the PWA makes sessions longer-lived. Small and local.

**Cost and risk.** One file, about 20 lines. Risk: the mount effect's `cancelled` flag and the generation counter overlap. Fold the flag into the counter (unmount bumps it).

**How to verify.** Keep green: `e2e/result.spec.ts` (undo), `e2e/writing.spec.ts` (skipped word), `src/domain/session.test.ts`. Add e2e: make a word's stroke data fail (`page.route` 503), and press Undo while the next word loads. The result screen of the undone word stays, and the next word loads afterwards.

---

## Gotchas found (added to docs/architecture.md)

- Hanzi Writer parses colours itself and accepts only `#hex` or `rgb()`/`rgba()`; a CSS variable or `color-mix()` throws "Invalid color".
- Hanzi Writer reads `options.leniency || 1`, so a leniency of 0 silently means 1.
