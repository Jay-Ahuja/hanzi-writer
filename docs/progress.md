# Progress

Rewritten by /handoff and updated by /build. Keep it short.

## Working now

All 8 milestones of `docs/specs/01-handwriting-srs.md` (AC1–AC26):

- **Writing and results:** stroke-by-stroke quiz with mistakes, auto hint after 3, Hint and Reveal; new words go through watch → trace → write from memory. Result screen with tone colours, replay, breakdown, grade override, one-level Undo; Again cards return in the session.
- **Decks:** HSK 3.0 decks (1–6, 7–9, either script, from `npm run data:build`), custom decks from pasted words with CC-CEDICT auto-fill, linking of shared words, editing and deleting. 04:00 study day, reviews before new words, per-deck new-per-day.
- **Prompts:** English (with a context note for every HSK word, written in Claude chats via `npm run data:notes`) and/or pinyin; English and note editable on the result screen and a deck's word list.
- **Milestone 7:** **Settings** (stroke strictness → Hanzi Writer leniency 0.7 / 1 / 1.5; **Export backup**; **Import a backup**, checked by `parseBackup`, confirmed, then every table replaced in one transaction). Home reminds to install the app and to back up. Dark theme follows the system. Offline PWA: app, HSK lists, character table and the 4,081 HSK characters' strokes precached; CC-CEDICT and other strokes cached on first use.
- **Milestone 8:** **Weak characters** (mistakes and hints per character in the last 30 days, with ungraded **Practise**) and **Stats** (reviews today, streak, grades you changed, words learned per deck, 7 days of due reviews), both opened from the bottom of home. Schema v6 (character stats, filled from existing reviews) and backup format 2 (format 1 still imports). A tab running an older version stops saving once another tab upgrades the database, and offers Reload.
- **Try it:** `npm run dev`, open `/?seed`, reload `/`, press **Study**. Offline: `npm run build && npm run preview`, load once, turn the network off in DevTools, reload.

## In progress

Nothing; `main` is clean, no other worktrees.

## Blockers / known bugs

- **Real iPad/iPhone:** writing with a finger or Pencil works (checked by the user, 2026-12-23). Still **unverified** there: install detection, backup download and file picking in Safari. Check before `/deploy`.
- **For `/polish`:**

  1. the grid size is fixed per session and capped at 480 px; no spinner when stroke data takes over 300 ms
  2. **Leave session** on the result screen sits a few pixels below the fold at 1280×720
  3. the breakdown offers no retry when the character table fails to load
  4. on a phone, a word row's Edit and Remove buttons wrap onto separate lines
  5. long CC-CEDICT English fills the paste review's inputs; Remove on the edit-deck screen can't be undone
  6. practising a weak **traditional** character can be ambiguous: 31 groups share meaning and pinyin (後/后, 麵/面); decide whether to show a studied word with the character blanked out (spec #73)
  7. the install reminder shows Safari's steps in every browser and can't be dismissed (spec #69)

- **Data quality:** about 380 long HSK glosses, 36 fallback meanings, 224 toneless matches (fixes go in `scripts/lib/hskOverrides.ts`). 43 context notes say little; improving them needs a new chat run before decks are activated (decision #64).

## Next step

The spec's milestones are all built. Before putting it online:

1. Type: `/polish` (the list above).
2. On the real iPad or iPhone, check what writing didn't cover: install the app (the reminder on home should disappear), export a backup, import it again. It needs an HTTPS address (Gotchas: `crypto.randomUUID`). Run `npm run build` and restart `npm run preview` first, so the device gets milestone 8.
3. Type: `/deploy`

## Maintenance

Written by /retro and /architecture-review when they run. Copied unchanged by /handoff.

- `/retro`: 2026-12-23 after milestone 7 (0bbd9a2)
- `/architecture-review`: 2026-12-13 after milestone 6 (c7344f4), [report](reviews/architecture-2026-12-13-m6.md)

## Last checked

2026-12-23 after milestone 8: `npm run check` passed (format, lint with no warnings, typecheck, 374/374 unit tests). `npm run e2e -- --repeat-each=2`: 198/198 passed (99 tests, each twice); after the review fixes, `npm run e2e`: 99/99.
