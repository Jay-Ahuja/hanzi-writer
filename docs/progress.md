# Progress

Rewritten by /handoff and updated by /build. Keep it short.

## Working now

All 8 milestones of `docs/specs/01-handwriting-srs.md` (AC1–AC27), and freehand writing (AC28–AC32), live.

- **Freehand writing (new default):** write the whole character on a blank grid in any stroke order, then **Check**. Erase last, Clear, Reveal; a refusal keeps the ink and counts a mistake, and **I wrote it right** takes it back. In Study and practice. **Settings → Writing** switches back to stroke by stroke. New words are still watched and traced first. Recognition runs in the browser, offline (`src/domain/recognition.ts`, spec #78–#81).
- **Stroke by stroke and results:** stroke-by-stroke quiz with mistakes, auto hint after 3, Hint and Reveal; new words go through watch → trace → write from memory. Result screen with tone colours, replay, breakdown, grade override, one-level Undo; Again cards return in the session.
- **Decks:** HSK 3.0 decks (1–6, 7–9, either script, from `npm run data:build`), custom decks from pasted words with CC-CEDICT auto-fill, linking of shared words, editing and deleting. 04:00 study day, reviews before new words, per-deck new-per-day.
- **Prompts:** English (with a context note for every HSK word, written in Claude chats via `npm run data:notes`) and/or pinyin; English and note editable on the result screen and a deck's word list.
- **Milestone 7:** **Settings** (stroke strictness → Hanzi Writer leniency 0.7 / 1 / 1.5; **Export backup**; **Import a backup**, checked by `parseBackup`, confirmed, then every table replaced in one transaction). Home reminds to install the app and to back up. Dark theme follows the system. Offline PWA: app, HSK lists, character table and the 4,081 HSK characters' strokes (in 128 packs, spec #77) precached; CC-CEDICT and other strokes cached on first use.
- **Milestone 8:** **Weak characters** (mistakes and hints per character in the last 30 days, with ungraded **Practise**) and **Stats** (reviews today, streak, grades you changed, words learned per deck, 7 days of due reviews), both opened from the bottom of home. Schema v6 (character stats, filled from existing reviews) and backup format 2 (format 1 still imports). A tab running an older version stops saving once another tab upgrades the database, and offers Reload.
- **New look (2026-12-24, pull request #3, merged):** made for Columbia students (spec #83): navy and light blue, home opens on the next new word, white writing paper under a navy header, a session ends on the characters written. It replaced a Duolingo-style version on the same branch (#82).
- **Audio, milestone 1 of 3 (2026-12-25, not merged yet):** a word that has a recording is said once on its result screen, and a speaker button beside the pinyin says it again. Grading, continuing, leaving or hiding the app stops it. 8,125 recordings from audio-cmn (4,049 of the 5,419 HSK 1–6 words) ship in 375 packs, 36 MB, built by `npm run data:audio`; credited on About. Words without a recording show no button yet.
- **Live** since 2026-12-24 at https://hanzi-writer.jay-ahuja-apps.workers.dev: Cloudflare Workers static assets (`wrangler.jsonc`, spec #76). Every merge into `main` deploys. HSK strokes download as 128 packs (spec #77), so offline is ready in 4–24 s on a desktop connection. **About** (from Settings) credits data and libraries (AC27).
- **Try it:** `npm run dev`, open `/?seed`, reload `/`, press **Start writing**. Offline: `npm run build && npm run preview`, load once, turn the network off in DevTools, reload.

## In progress

Audio pronunciation (`docs/specs/02-audio.md`): milestone 1 is in pull request #6 (`t3/research-prioritize-app-features`), waiting for the user to merge; milestones 2 and 3 are not started. Work goes on a branch and through a pull request; merging needs the user's OK (docs/guardrails.md).

## Blockers / known bugs

- **Waiting on the user, on the real iPad or iPhone at the live address:** install the app (home's reminder should disappear), try it offline after a minute or two, export a backup and import it again. Writing with a finger or Pencil already works (2026-12-23); the rest is **unverified** in Safari.
- **Audio on a real iPad is unverified:** whether words play without an extra tap for a whole session, whether the silent switch mutes them, and whether the recordings sound right. Claude can't hear them. Until milestone 2, a word is silent offline.
- **Freehand on a real iPad is unverified:** how often correct writing is refused, and whether a resting palm is ignored with the Pencil. Limits: `toleranceFor` in `src/domain/settings.ts`. Known: in quick writing a missing stroke passes about one time in four, about 5% of look-alikes pass (己/已, 未/末), and stroke order isn't checked. Quick strokes selecting text on the iPad is fixed, confirmed there by the user (2026-12-24).
- **Decisions waiting on the user:**

  1. practising a weak **traditional** character can be ambiguous: 31 groups share meaning and pinyin (後/后, 麵/面). Show a studied word with the character blanked out? (spec #73)
  2. the install reminder shows Safari's steps in every browser and can't be dismissed (spec #69)
  3. the grid's size is fixed when a session starts (rotating doesn't resize it) and capped at 480 px
  4. audio: may one recording serve a word's two spellings when only a neutral tone differs (小心 xiǎoxin / xiǎoxīn)? Built as yes (spec 02 #16)

- **Smaller:** Remove on the edit-deck screen can't be undone (it asks first); long English is cut off in the paste review; errors show the database's own wording; 呢's prompt pushes a new word's grid slightly off a 375×667 screen.
- **Data quality:** about 380 long HSK glosses, 36 fallback meanings, 224 toneless matches (fixes go in `scripts/lib/hskOverrides.ts`). 43 context notes say little (decision #64).

## Next step

1. Merge pull request #6 with the user's OK, once its `check` job passes (it adds 36 MB to the repository, for good).
2. On the iPad, at the live address: study a few words. Is each one said on its result screen without a tap? Does the silent switch mute it? Does it still work after switching apps and coming back?
3. If sound works there, type `/build docs/specs/02-audio.md milestone 2` (device voice, characters with several readings, offline). If not, `/debug <what happened>` first: milestone 2 builds on it.

If freehand writing refuses correct writing or accepts wrong characters: `/debug <what you wrote and what happened>`.

Also due: `/template-sync` (this app is on v3.5.0, the template on v4.1.0), then `/architecture-review` (last one after milestone 6), which should also trim docs/architecture.md: about 6,000 words of Gotchas and Assumptions are read at the start of every build.

Assumption to watch: the first database schema change now meets real installed apps, and "Reload brings the new version" was never tested with a real newer build (docs/architecture.md).

## Maintenance

Written by /retro and /architecture-review when they run. Copied unchanged by /handoff.

- `/retro`: 2026-12-25 after audio milestone 1 (5031478)
- `/architecture-review`: 2026-12-13 after milestone 6 (c7344f4), [report](reviews/architecture-2026-12-13-m6.md)

## Last checked

2026-12-25, branch `t3/research-prioritize-app-features` (audio milestone 1): format, lint, typecheck, unit tests (458/458) and the production build passed with no warnings; e2e twice through, 198 passed and 1 skipped (it needs the real host) each time. Neither the new look nor audio is tried on a real iPad or iPhone.
