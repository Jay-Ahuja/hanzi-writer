# Progress

Rewritten by /handoff and updated by /build. Keep it short.

## Working now

Scaffolded (2026-12-10): Vite + React + TS app shell with a home page that lists decks from IndexedDB (Dexie), sample-data seed, Vitest + Playwright harness, Prettier + oxlint + pre-commit hook, CI.

Milestone 1 (2026-12-10), AC1, AC2, AC4, AC6: write and grade one word end to end.

- Home shows decks, the due count and a **Study** button.
- The writing screen shows the prompt (deck, position, English, pinyin), one slot per character and a 田字格 grid. Every stroke is checked by Hanzi Writer as it ends: wrong strokes fade out and count as mistakes.
- A finished word gets its proposed grade (`src/domain/grade.ts`), saved with ts-fsrs and a ReviewLog in one transaction (`src/db/reviews.ts`), and the next due card loads. The session ends with "All done for now".
- Unhappy paths: stroke data that fails to load skips the word ungraded; a failed save stays on the word with a message.
- Seed: 5 HSK 1 words (simplified, english+pinyin), all due now. Stroke data only for those 10 characters (`public/strokes/`).
- Tests: 19 unit, 7 e2e. E2E draws real strokes from stroke medians (`e2e/strokes.ts`), so the spec's main testing risk is retired.

## In progress

## Blockers / known bugs

## Next step

`/build docs/specs/01-handwriting-srs.md milestone 2`: hints, reveal, result screen and override (AC3, AC5, AC7, AC8, AC18). Hints are switched off in `CharacterQuiz` until then (`showHintAfterMisses: false`), because grading must count them. The result screen needs per-character meaning, pinyin and radical. Milestone 3 builds that data, so milestone 2 needs a small stand-in for the seed characters.

## Maintenance

Written by /retro and /architecture-review when they run. Copied unchanged by /handoff.

- `/retro`: not run yet
- `/architecture-review`: not run yet

## Last checked
