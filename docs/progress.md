# Progress

Rewritten by /handoff and updated by /build. Keep it short.

## Working now

All 8 milestones of `docs/specs/01-handwriting-srs.md` (AC1–AC27), and freehand writing (AC28–AC32), live.

- **Freehand writing (new default):** write the whole character on a blank grid in any stroke order, then **Check**. Erase last, Clear, Reveal; a refusal keeps the ink and counts a mistake, and **I wrote it right** takes it back. In Study and practice. **Settings → Writing** switches back to stroke by stroke. New words are still watched and traced first. Check looks at every stroke: one missing, too many or clearly out of place is refused (spec #86). Recognition runs in the browser, offline (`src/domain/recognition.ts`, spec #78–#81).
- **Stroke by stroke and results:** stroke-by-stroke quiz with mistakes, auto hint after 3, Hint and Reveal; new words go through watch → trace → write from memory. Result screen with tone colours, replay, breakdown, grade override, one-level Undo; Again cards return in the session.
- **Decks:** HSK 3.0 decks (1–6, 7–9, either script, from `npm run data:build`), custom decks from pasted words with CC-CEDICT auto-fill, linking of shared words, editing and deleting. 04:00 study day, reviews before new words, per-deck new-per-day.
- **Prompts:** English (with a context note for every HSK word, written in Claude chats via `npm run data:notes`) and/or pinyin; English and note editable on the result screen and a deck's word list.
- **Milestone 7:** **Settings** (stroke strictness → Hanzi Writer leniency 0.7 / 1 / 1.5; **Export backup**; **Import a backup**, checked by `parseBackup`, confirmed, then every table replaced in one transaction). Home reminds to install the app and to back up. Dark theme follows the system. Offline PWA: app, HSK lists, character table and the 4,081 HSK characters' strokes (in 128 packs, spec #77) precached; CC-CEDICT and other strokes cached on first use.
- **Milestone 8:** **Weak characters** (mistakes and hints per character in the last 30 days, with ungraded **Practise**) and **Stats** (reviews today, streak, grades you changed, words learned per deck, 7 days of due reviews), both opened from the bottom of home. Schema v6 (character stats, filled from existing reviews) and backup format 2 (format 1 still imports). A tab running an older version stops saving once another tab upgrades the database, and offers Reload.
- **New look (2026-12-24, pull request #3, merged):** made for Columbia students (spec #83): navy and light blue, home opens on the next new word, white writing paper under a navy header, a session ends on the characters written. It replaced a Duolingo-style version on the same branch (#82).
- **Learn is a bookshelf (2026-12-25, branch `feat/bookshelf-learn`, pull request #5, not merged):** decks are book covers with one large character, two to a row on a phone and four on a wide screen; press a cover to study it, "…" for its options. HSK levels to add stand on a shelf with their word counts, simplified or traditional; decks turned off are grey below yours. On a wide screen the next word and Start writing sit side by side (spec #84, #85).
- **Live** since 2026-12-24 at https://hanzi-writer.jay-ahuja-apps.workers.dev: Cloudflare Workers static assets (`wrangler.jsonc`, spec #76). Every merge into `main` deploys. HSK strokes download as 128 packs (spec #77), so offline is ready in 4–24 s on a desktop connection. **About** (from Settings) credits data and libraries (AC27).
- **Try it:** `npm run dev`, open `/?seed`, reload `/`, press **Start writing**. Offline: `npm run build && npm run preview`, load once, turn the network off in DevTools, reload.

## In progress

The Bookshelf Learn page (branch `feat/bookshelf-learn`, pull request #5) waits for the user's review and OK to merge (merging deploys). Stricter freehand checking is merged (pull request #7). Work goes on a branch and through a pull request; merging needs the user's OK (docs/guardrails.md).

## Blockers / known bugs

- **Waiting on the user, on the real iPad or iPhone at the live address:** install the app (home's reminder should disappear), try it offline after a minute or two, export a backup and import it again. Writing with a finger or Pencil already works (2026-12-23); the rest is **unverified** in Safari.
- **Freehand on a real iPad is unverified:** how often correct writing is refused, and whether a resting palm is ignored with the Pencil. Limits: `toleranceFor` in `src/domain/settings.ts`. Known (spec #86, measured on other people's writing): Normal refuses about 1 in 20 correct characters; a single stroke with the wrong length or lean still often passes, one in the wrong place about 1 time in 5; stroke order and direction aren't checked. Quick strokes selecting text on the iPad is fixed, confirmed there by the user (2026-12-24).
- **Flaky e2e test:** "home with HSK decks fits a phone viewport" sometimes finds the page scrolled (1 in 24 runs on `main`'s code, 2026-12-25). `feat/bookshelf-learn` scrolls to the top before that check; there it passed 25 runs in a row (2026-12-25).
- **Decisions waiting on the user:**

  1. practising a weak **traditional** character can be ambiguous: 31 groups share meaning and pinyin (後/后, 麵/面). Show a studied word with the character blanked out? (spec #73)
  2. the install reminder shows Safari's steps in every browser and can't be dismissed (spec #69)
  3. the grid's size is fixed when a session starts (rotating doesn't resize it) and capped at 480 px
  4. protect `main` on GitHub, so changes need a pull request with passing checks? Today it's only an instruction

- **Smaller:** Remove on the edit-deck screen can't be undone (it asks first); long English is cut off in the paste review; errors show the database's own wording; 呢's prompt pushes a new word's grid slightly off a 375×667 screen.
- **Data quality:** about 380 long HSK glosses, 36 fallback meanings, 224 toneless matches (fixes go in `scripts/lib/hskOverrides.ts`). 43 context notes say little (decision #64).

## Next step

Look at the Bookshelf page (`npm run dev`, open `/?seed`, reload `/`); `/polish` is done (2026-12-25). Then merge pull request #5 (merging deploys: needs approval and green CI), and write a session on the iPad. If freehand writing refuses correct writing or accepts mistakes: `/debug <what you wrote and what happened>`.

Then `/retro`: it covers milestone 8, `/polish`, `/deploy`, freehand writing, the new look and the bookshelf, all since the last one. `/architecture-review` is due after it (last one after milestone 6).

Assumption to watch: the first database schema change now meets real installed apps, and "Reload brings the new version" was never tested with a real newer build (docs/architecture.md).

## Maintenance

Written by /retro and /architecture-review when they run. Copied unchanged by /handoff.

- `/retro`: 2026-12-23 after milestone 7 (0bbd9a2)
- `/architecture-review`: 2026-12-13 after milestone 6 (c7344f4), [report](reviews/architecture-2026-12-13-m6.md)

## Last checked

2026-12-25, branch `feat/bookshelf-learn` with `main` (77bac71, stricter freehand checking) merged in: format, lint, typecheck, unit tests (461/461) and the production build passed with no warnings; e2e run twice through: 406 passed, 2 skipped (204 tests; the skipped one needs the real host). Freehand was also measured on 34,567 cases from real handwriting (spec #86). Neither the stricter check nor the new look and the bookshelf is tried on a real iPad or iPhone.
