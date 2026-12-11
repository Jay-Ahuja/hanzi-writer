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

## In progress

## Blockers / known bugs

- Grid size is fixed when the session starts (rotating mid-session keeps the old size) and capped at 480 px, leaving space unused on iPad. Resizing remounts the quiz and would lose the current character's mistakes, so it needs care. For `/polish`.
- No loading spinner in the grid when stroke data takes over 300 ms (spec States section). For milestone 2 or `/polish`.
- Until milestone 2 there are no hints, so a learner stuck on a stroke can only leave the session.

## Next step

`/build docs/specs/01-handwriting-srs.md milestone 2`: hints, reveal, result screen and override (AC3, AC5, AC7, AC8, AC18). Hints are switched off in `CharacterQuiz` until then (`showHintAfterMisses: false`), because grading must count them. The result screen needs per-character meaning, pinyin and radical. Milestone 3 builds that data, so milestone 2 needs a small stand-in for the seed characters.

## Maintenance

Written by /retro and /architecture-review when they run. Copied unchanged by /handoff.

- `/retro`: 2026-12-11 after milestone 1 (0c989fa)
- `/architecture-review`: not run yet

## Last checked
