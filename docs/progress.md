# Progress

Rewritten by /handoff and updated by /build. Keep it short.

## Working now

All 8 milestones of `docs/specs/01-handwriting-srs.md` (AC1–AC27):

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
- **Left by `/polish` (2026-12-23), for the user to decide:**

  1. practising a weak **traditional** character can be ambiguous: 31 groups share meaning and pinyin (後/后, 麵/面); decide whether to show a studied word with the character blanked out (spec #73)
  2. the install reminder shows Safari's steps in every browser and can't be dismissed (spec #69)
  3. Remove on the edit-deck screen can't be undone (it asks first); long CC-CEDICT English is cut off in the paste review's one-line inputs
  4. the grid's size is fixed when a session starts (rotating the device doesn't resize it) and capped at 480 px
  5. errors show the database's own wording ("DatabaseClosedError Database has been closed")
  6. the longest prompt (呢, over 300 characters) still pushes a new word's grid a few pixels below a 375×667 screen; shorter English is the real fix

- **Data quality:** about 380 long HSK glosses, 36 fallback meanings, 224 toneless matches (fixes go in `scripts/lib/hskOverrides.ts`). 43 context notes say little; improving them needs a new chat run before decks are activated (decision #64).

## Next step

Going live on Cloudflare Workers static assets (free; spec #76, `wrangler.jsonc`). The user has made the `hanzi-writer` Worker, connected to GitHub; it isn't public yet.

1. The user sets the account's workers.dev subdomain and checks the build settings (`scripts/deploy-wizard.sh`, step 3); then push `main` (with approval), which builds and publishes it. Run the live tests on the address.
2. Record the address here, and in docs/architecture.md (Hosting). Switch docs/guardrails.md to branches and pull requests.
3. On the real iPad or iPhone, at that address: install the app (the reminder on home should disappear), wait for the first download, try it offline, export a backup and import it again.

## Maintenance

Written by /retro and /architecture-review when they run. Copied unchanged by /handoff.

- `/retro`: 2026-12-23 after milestone 7 (0bbd9a2)
- `/architecture-review`: 2026-12-13 after milestone 6 (c7344f4), [report](reviews/architecture-2026-12-13-m6.md)

## Last checked

2026-12-24 for `/deploy`: `npm run check` passed (383/383 unit tests, no warnings), `npm run e2e` 140 passed, 1 skipped (it needs the real host) and 1 flaky timing check in `writing.spec.ts` failed (its polling was too coarse; fixed, then 40/40), and the live tests passed against Cloudflare's local emulator (`wrangler dev`, with `wrangler.jsonc`).
