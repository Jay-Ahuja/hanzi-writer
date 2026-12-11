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

Milestone 3 (2026-12-11), AC9, AC10, AC12, AC13, AC21: real HSK 3.0 content, decks, study day and queue.

- `npm run data:build` writes the HSK 3.0 (2021) word lists, 1–6 and 7–9, 11,034 words, plus a character table for 9,574 characters to `public/data/`. Sources: official pinyin and traditional forms, English from CC-CEDICT, Make Me a Hanzi; licences are in `public/data/SOURCES.md`. Pinyin is repaired at build time, so every word gets tone colours.
- Stroke files are copied from `hanzi-writer-data` before dev, build and e2e (`public/strokes/` is no longer committed).
- Home:
  - first run offers **Start HSK 1**
  - active decks show "N due · M new" and can be studied one at a time; **Study** covers all
  - each deck has a prompt-mode select and **Turn off**/**Turn on**
  - **Add an HSK deck** picks a level and script
  - "All done for today" shows the next review time
- Queue (`src/domain/queue.ts`): due reviews (by the 04:00 study day), then new words within every active deck's new-per-day limit (counted from `introducedAt`), then learn-ahead cards. Schema v3 indexes `[fsrs.state+fsrs.due]` and `introducedAt`, so new cards are read as keys only.
- The result screen's breakdown uses the real character table, showing the reading that matches the word.
- Tests: 168 unit (37 of them check the shipped data in `public/data/`), 36 e2e (runner counts). Try it: `npm run dev`, open `/` in a fresh profile (or after clearing site data), press **Start HSK 1**, then **Study**.

Refactor (2026-12-11), architecture review #3: one Hanzi Writer seam, `createWriter` (`src/features/writing/writer.ts`), used by the quiz, the replay and the intro animation. Behaviour unchanged.

Milestone 4 (2026-12-11), AC11: new-word intro.

- A new word's characters each go through three steps, named on the prompt ("New word · Watch the stroke order of 老"): the stroke-order animation plays once over the outline, the learner traces it (no Hint/Reveal, mistakes not counted), then writes it from memory with Hint and Reveal as usual. Only the from-memory results are graded (`src/domain/intro.ts`, `WordWriting`).
- A new word shows English and pinyin whatever the deck's prompt mode (spec decision #54). Once learned (also when it comes back later in the same session) there is no intro.
- The grid now leaves 380 px for the rest of the screen, so **Leave session** fits a 1280×720 desktop (it was already cut off there on the review screen).
- Review-flow e2e tests now seed learned words due for review (`db.seed({ reviews: true })`); intro tests use new words.
- Tests: 172 unit, 43 e2e (runner counts). Try it: `npm run dev`, open `/?seed` (5 new words), reload `/`, press **Study**.

## In progress

## Blockers / known bugs

- Undo stays visible while the next word loads after a skipped word (stroke data failed); pressing it then shows the undone result screen, which the in-flight load overwrites with the next word (position off by one). Pre-existing; for `/debug` (hide Undo during a load, or drop a stale load's result).
- Grid size is fixed when the session starts (rotating mid-session keeps the old size) and capped at 480 px, leaving space unused on iPad. Resizing remounts the quiz and would lose the current character's mistakes, so it needs care. For `/polish`.
- No loading spinner in the grid when stroke data takes over 300 ms (spec States section). For `/polish`: `createWriter`'s `loaded` promise is the signal.
- On a 1280×720 desktop the result screen's **Leave session** is a few pixels below the fold (93 % visible). For `/polish`.
- About 380 HSK English glosses are long (over 80 characters, straight from CC-CEDICT), 29 fall back to the list's noisier meanings, and 222 come from a reading matched without tones (most are only neutral-tone differences, but a wrong reading like 便宜 biànyí can hide there). For milestone 6 (context notes, editable English); fixes go in `OVERRIDES` in `scripts/lib/hskOverrides.ts`.
- Character breakdown: when the character table fails to load, the result screen says so but offers no retry (grading still works).
- Editing a card's English and context note from the result screen (spec States) is not built; it belongs with AC25 (milestone 6).

## Next step

`/build docs/specs/01-handwriting-srs.md milestone 5`: custom decks from pasted hanzi with CC-CEDICT auto-fill (AC14, AC15, AC16); mind the card-key pinyin normalisation in Assumptions. Milestone 6 (context notes, editable English) can run in parallel. Maintenance: the last `/architecture-review` was after milestone 2 (its #3 is now done), so run one now, before milestone 5; `/retro` ran after milestone 3.

## Maintenance

Written by /retro and /architecture-review when they run. Copied unchanged by /handoff.

- `/retro`: 2026-12-11 after milestone 3 (cb75656)
- `/architecture-review`: 2026-12-11 after milestone 4 (1aa0c92), [report](reviews/architecture-2026-12-11-m4.md)

## Last checked
