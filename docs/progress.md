# Progress

Rewritten by /handoff and updated by /build. Keep it short.

## Working now

Milestones 1–7 of `docs/specs/01-handwriting-srs.md` (AC1–AC21, AC24, AC25):

- **Writing and results:** stroke-by-stroke quiz with mistakes, auto hint after 3, Hint and Reveal; new words go through watch → trace → write from memory. Result screen with tone colours, replay, breakdown, grade override, one-level Undo; Again cards return in the session.
- **Decks:** HSK 3.0 decks (1–6, 7–9, either script, from `npm run data:build`), custom decks from pasted words with CC-CEDICT auto-fill, linking of shared words, editing and deleting. 04:00 study day, reviews before new words, per-deck new-per-day.
- **Prompts:** English (with a context note for every HSK word, written in Claude chats via `npm run data:notes`) and/or pinyin; English and note editable on the result screen and a deck's word list.
- **Milestone 7:** **Settings** (stroke strictness → Hanzi Writer leniency 0.7 / 1 / 1.5; **Export backup**; **Import a backup**, checked by `parseBackup`, confirmed, then every table replaced in one transaction). Home reminds to install the app and to back up. Dark theme follows the system. Offline PWA: app, HSK lists, character table and the 4,081 HSK characters' strokes precached; CC-CEDICT and other strokes cached on first use.
- **Try it:** `npm run dev`, open `/?seed`, reload `/`, press **Study**. Offline: `npm run build && npm run preview`, load once, turn the network off in DevTools, reload.

## In progress

Nothing; `main` is clean, no other worktrees.

## Blockers / known bugs

- **Unverified on a real iPad/iPhone** (Assumptions): touch and Pencil writing, install detection, backup download and file picking in Safari. Check before `/deploy`.
- **For `/polish`:**

  1. the grid size is fixed per session and capped at 480 px; no spinner when stroke data takes over 300 ms
  2. **Leave session** on the result screen sits a few pixels below the fold at 1280×720
  3. the breakdown offers no retry when the character table fails to load
  4. on a phone, a word row's Edit and Remove buttons wrap onto separate lines
  5. long CC-CEDICT English fills the paste review's inputs; Remove on the edit-deck screen can't be undone
  6. the install reminder shows Safari's steps in every browser and can't be dismissed (spec #69)

- **Data quality:** about 380 long HSK glosses, 36 fallback meanings, 224 toneless matches (fixes go in `scripts/lib/hskOverrides.ts`). About 23 notes lowercase proper nouns and 43 say little; fixing them needs a new chat run before decks are activated (decision #64).

## Next step

`/retro` is due first (last run after milestone 5, per Maintenance). Then:

Type: `/build docs/specs/01-handwriting-srs.md milestone 8`

Weak characters and minimal stats (AC22, AC23): adds the CharStat table (schema v6) and backup format 2, which must still import format-1 files (spec #66). Assumptions this crosses: the service worker's `skipWaiting` + `clientsClaim` with a Dexie version bump (an open old tab loses its database connection), and `readFsrs`'s reliance on ts-fsrs's `elapsed_days` if the backup format changes.

## Maintenance

Written by /retro and /architecture-review when they run. Copied unchanged by /handoff.

- `/retro`: 2026-12-11 after milestone 5 (eab08e8 fix; HSK English no longer shows the answer)
- `/architecture-review`: 2026-12-13 after milestone 6 (c7344f4), [report](reviews/architecture-2026-12-13-m6.md)

## Last checked

2026-12-16 at 47bcc6b: `npm run check` passed (format, lint with no warnings, typecheck, 336/336 unit tests). `npm run e2e`: 86/86 passed.
