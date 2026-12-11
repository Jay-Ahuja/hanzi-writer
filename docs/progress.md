# Progress

Rewritten by /handoff and updated by /build. Keep it short.

## Working now

Scaffolded (2026-12-10): Vite + React + TS app shell with a home page that lists decks from IndexedDB (Dexie), sample-data seed, Vitest + Playwright harness, Prettier + oxlint + pre-commit hook, CI.

Milestone 1 (2026-12-10), AC1, AC2, AC4, AC6: write and grade one word end to end.

- Home shows decks, the due count and a **Study** button.
- The writing screen shows the prompt (deck, position, English, pinyin), one slot per character and a 田字格 grid. Every stroke is checked by Hanzi Writer as it ends: wrong strokes fade out and count as mistakes.
- A finished word gets its proposed grade (`src/domain/grade.ts`), saved with ts-fsrs and a ReviewLog in one transaction (`src/db/reviews.ts`), and the next due card loads. The session ends with "All done for now".
- Unhappy paths: stroke data that fails to load skips the word ungraded; a failed save stays on the word with a message and a **Try again** button that re-saves the written word.
- Seed: 5 HSK 1 words (simplified, english+pinyin), all due now. Stroke data only for those 10 characters (`public/strokes/`).
- Tests: 20 unit, 11 e2e (including a screenshot spec for phone, iPad and desktop that saves to `test-results/screenshots/`). E2E draws real strokes from stroke medians (`e2e/strokes.ts`), so the spec's main testing risk is retired.

Milestone 2 (2026-12-11), AC3, AC5, AC7, AC8, AC18: hints, reveal, result screen, override, undo.

- Writing: 3 mistakes on one stroke flash that stroke as a hint; **Hint** shows the next stroke; **Reveal** animates the character, then the learner traces it over its outline. Each marks the character hinted (proposed grade Again).
- Result screen after every word: word and pinyin in tone colours (`src/domain/pinyin.ts` splits pinyin per character), a stroke-order replay and breakdown (meaning, pinyin with tone number, radical) per character, four grade buttons with the proposed one highlighted. A clean word also continues as Good on a tap anywhere. Nothing is saved until a grade is chosen; a choice other than the proposed one is logged as an override.
- **Undo** on the next word or at session end restores the card's FSRS state, removes the log, and returns to that word's result screen (`undoReview`, one level).
- Learning cards due within 20 min come back in the same session (`LEARN_AHEAD_MS`); the session ends with "N words reviewed, M graded Again."
- Character breakdown data is a stand-in for the 10 seed characters (`src/data/characters.ts`).
- Tests: 40 unit, 24 e2e (runner counts). Try it: `npm run dev`, open `/?seed`, then reload `/` and press Study.

Refactor (2026-12-11), architecture review #1: one study-queue module. `dueQueue` (pure, `src/domain/queue.ts`) decides what is due; `loadDueQueue` and `homeSummary` (`src/db/queue.ts`) read it for the session and home, with deck links in one query instead of one per due card. `reviews.ts` now only saves and undoes reviews. Behaviour unchanged.

Refactor (2026-12-11), architecture review #2: session bookkeeping (position and total, summary, undo, skipped words) is a pure, immutable module, `src/domain/session.ts`; `useStudySession` keeps only I/O, React state and the `busy` guard. Behaviour unchanged. Tests: 65 unit, 24 e2e (runner counts).

## In progress

## Blockers / known bugs

- Undo stays visible while the next word loads after a skipped word (stroke data failed); pressing it then shows the undone result screen, which the in-flight load overwrites with the next word (position off by one). Pre-existing; for `/debug` (hide Undo during a load, or drop a stale load's result).
- Grid size is fixed when the session starts (rotating mid-session keeps the old size) and capped at 480 px, leaving space unused on iPad. Resizing remounts the quiz and would lose the current character's mistakes, so it needs care. For `/polish`.
- No loading spinner in the grid when stroke data takes over 300 ms (spec States section). For milestone 3 or `/polish`.
- Editing a card's English and context note from the result screen (spec States) is not built; it belongs with AC25 (milestone 6).

## Next step

`/build docs/specs/01-handwriting-srs.md milestone 3`: the HSK 3.0 data pipeline and decks, study day, queue builder and prompt modes (AC9, AC10, AC12, AC13, AC21). Study day, new-per-day and reviews-before-new go into `dueQueue` (`src/domain/queue.ts`); the new-per-day limit must come from saved data (`introducedAt`), since it spans sessions and reloads; `src/domain/session.ts` holds only in-session counts (e.g. new words in this session's summary). Review #4 (`domain/card.ts`: card key, characters, new card) fits at the start of its data pipeline. It replaces the stand-in character data in `src/data/characters.ts` and the seed-only stroke files. Its pinyin must split with `syllables()` (apostrophes before vowel-initial syllables), or tone colours fall back to plain text. Before it, consider `/polish` for the writing and result screens.

## Maintenance

Written by /retro and /architecture-review when they run. Copied unchanged by /handoff.

- `/retro`: 2026-12-11 after milestone 1 (0c989fa)
- `/architecture-review`: 2026-12-11 after milestone 2 (d350a08), [report](reviews/architecture-2026-12-11.md)

## Last checked
