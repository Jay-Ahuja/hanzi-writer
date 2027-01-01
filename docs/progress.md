# Progress

Rewritten by /handoff and updated by /build. Keep it short.

## Working now

All 8 milestones of `docs/specs/01-handwriting-srs.md` (AC1–AC27), and freehand writing (AC28–AC32, AC46), live.

- **Freehand writing (new default):** write the whole character on a blank grid in any stroke order, then **Check**. Erase last, Clear, Reveal; a refusal keeps the ink and counts a mistake, and **I wrote it right** takes it back. In Study and practice. **Settings → Writing** switches back to stroke by stroke. New words are still watched and traced first. Check looks at every stroke: one missing, too many or clearly out of place is refused (spec #86); too many says how many the character has (#88). Recognition runs in the browser, offline (`src/domain/recognition.ts`, spec #78–#81).
- **Stroke by stroke and results:** stroke-by-stroke quiz with mistakes, auto hint after 3, Hint and Reveal; new words go through watch → trace → write from memory. Result screen with tone colours, replay, breakdown, grade override, one-level Undo; Again cards return in the session.
- **Decks:** HSK 3.0 decks (1–6, 7–9, either script, from `npm run data:build`), custom decks from pasted words with CC-CEDICT auto-fill, linking of shared words, editing and deleting. 04:00 study day, reviews before new words, per-deck new-per-day.
- **Prompts:** English (with a context note for every HSK word, written in Claude chats via `npm run data:notes`) and/or pinyin; English and note editable on the result screen and a deck's word list.
- **Milestone 7:** **Settings** (stroke strictness → Hanzi Writer leniency 0.7 / 1 / 1.5; **Export backup**; **Import a backup**, checked by `parseBackup`, confirmed, then every table replaced in one transaction). Home reminds to install the app and to back up. Dark theme follows the system. Offline PWA: app, HSK lists, character table and the 4,104 HSK characters' strokes (in 128 packs, spec #77) precached; CC-CEDICT and other strokes cached on first use.
- **Milestone 8:** **Weak characters** (mistakes and hints per character in the last 30 days, with ungraded **Practise**) and **Stats** (reviews today, streak, grades you changed, words learned per deck, 7 days of due reviews), both opened from the bottom of home. Schema v6 (character stats, filled from existing reviews) and backup format 2 (format 1 still imports). A tab running an older version stops saving once another tab upgrades the database, and offers Reload.
- **New look (2026-12-24, pull request #3, merged):** made for Columbia students (spec #83): navy and light blue, home opens on the next new word, white writing paper under a navy header, a session ends on the characters written. It replaced a Duolingo-style version on the same branch (#82).
- **Learn is a bookshelf (2026-12-25, pull request #5, merged):** decks are book covers with one large character, two to a row on a phone and four on a wide screen; press a cover to study it, "…" for its options. HSK levels to add stand on a shelf with their word counts, simplified or traditional; decks turned off are grey below yours. On a wide screen the next word and Start writing sit side by side (spec #84, #85).
- **Audio, milestone 1 of 3 (2026-12-25, pull request #6):** a word that has a recording is said once on its result screen, and a speaker button beside the pinyin says it again. Grading, continuing, leaving or hiding the app stops it. 8,125 recordings from audio-cmn (4,049 of the 5,419 HSK 1–6 words) ship in 375 packs, 36 MB, built by `npm run data:audio`; credited on About. Words without a recording show no button yet.
- **Audio, milestone 2 of 3 (pull request #12, merged 2026-12-25):** every word has a voice. A recording gets 1.5 s; otherwise the device's Mandarin voice says the word (zh-CN, then zh-TW, never Cantonese). With neither, autoplay is silent and the speaker button, now on every result screen, says "No audio for this word on this device". A character with several readings plays the syllable for its own reading (长 cháng and zhǎng differ), and a word heard once plays offline. 10,062 recordings in 417 packs, 40 MB; HSK 1–6 words with one: 4,294 of 5,419. Rebuilds only add packs (spec 02 #19). The 132 recordings with several readings (便宜, 的, 了…) wait for you to listen: `npm run data:audio` writes the page to `.data-cache/listen.html` (spec 02 #21).
- **Audio, milestone 3 of 3 (pull request #16, merged and live 2026-12-27):** a new word is said once as it appears, on its first character's Watch step, and a speaker button stays beside its pinyin through watch, trace and write. **Settings → Audio** turns "Say words automatically" off: then nothing plays by itself, in the intro or on the result screen, and the speaker buttons still work. The choice is in backups; a backup from before it imports as On. The button takes no room from the writing grid (checked at 375×667). This completes spec 02 (AC33–AC45).
- **Result screen redesign (pull request #19, merged and live 2026-12-29):** the characters just written stay large, each in the colour of how it went, and the proposed grade takes that colour (AC48, spec 01 #90, after Skritter). Each grade says when the word comes back (AC49, #91).
- **Music keeps playing (pull request #20, merged and live 2026-12-30):** on an iPhone or iPad, words mix with Spotify instead of stopping it (AC50, spec 02 #31). The device voice would stop it, so there a word without a recording (about 1 in 5 of HSK 1–6) is said only on a tap of its speaker button; Settings → Audio says so.
- **Recordings for the missing words (pull request #21, merged and live 2026-12-30):** a computer voice (Qwen3-TTS) says 3,941 HSK words nobody has recorded, each clip checked for its syllables and tones, and 95 characters got their syllable's recording. 10,921 of 11,034 HSK words (99%) now have a recording, so nearly all play by themselves over Spotify (AC51, spec 02 #32, #33).
- **Wrong pinyin corrected (pull request #23, merged and live 2026-12-30):** 95 HSK words had a wrong reading or another word's (肚子 dǔzi, 脏 "organ", 女人 "wife"). The lists are right now, and decks added before are corrected when the app opens, keeping progress and edited English (AC52, spec 01 #92). 90 of the 95 have a recording; 10,944 of all 11,034 HSK words do.
- **Second readings (pull request #24, merged and live 2027-01-01):** 60 words the HSK lists teach and ours lost: 33 where a higher level repeated the first reading (行 háng, 只 zhī, 得 děi) and 27 missing (长 cháng, 还 huán). Decks added before get them as new words when the app opens (AC53, spec 01 #93). 11,061 HSK words now, 10,974 with a recording.
- **Learn at any time (branch `feat/learn-any-time`, not merged):** with the day's words done, the session's end, home and the deck's cover offer the next 10 new words, past the limit (AC55). Learned words can be practised ungraded: a session's words at its end, recent ones from home or the deck's "…" (AC56, spec 01 #95, #96).
- **Word-list fixes (pull request #25, merged 2027-01-01):** 75 traditional forms corrected and 5 missing words added to the traditional decks (岁 and 出 among them); 干 gàn says "to do", 长 zhǎng "to grow". Decks added before are corrected too (AC54, spec 01 #94). The README's recordings show today's result screen.
- **Skip the animation (2026-12-28, pull request #18, merged and live):** while a new word's stroke order plays, a tap on the grid or **Tap to skip** goes straight to tracing (AC47, spec 01 #89).
- **Morning Ink (2026-12-25, pull requests #8 and #9, merged):** the app's new name (晨墨), with a new icon, Low Library at sunrise (spec #87), and a new README with a banner and screenshots. The repo, the web address, the database and the backup format keep the old name, so nobody's progress is lost.
- **Live** since 2026-12-24 at https://hanzi-writer.jay-ahuja-apps.workers.dev: Cloudflare Workers static assets (`wrangler.jsonc`, spec #76). Every merge into `main` deploys. HSK strokes download as 128 packs (spec #77), so offline is ready in 4–24 s on a desktop connection. **About** (from Settings) credits data and libraries (AC27).
- **Try it:** `npm run dev`, open `/?seed`, reload `/`, press **Start writing**. Offline: `npm run build && npm run preview`, load once, turn the network off in DevTools, reload.

## In progress

The rename to Morning Ink is live (2026-12-25; the 4 live smoke tests pass). Not checked on a real iPhone or iPad: a copy already on the home screen may keep the old name and icon until it is deleted and added again (export a backup first).

Audio pronunciation (`docs/specs/02-audio.md`): milestone 1 is merged (pull request #6). Milestone 2 is merged (pull request #12, squashed) and live. Tried by the user over Tailscale (2026-12-25): 吧 ba's syllable was in French, so audio-cmn's neutral-tone syllables are no longer used (spec 02 #20). Milestone 3 (the intro, the setting, backup) is merged (pull request #16, squashed, ff5587c) and live, with a polish fix: the speaker button's focus ring no longer crosses the word above it, in the intro and on the result screen. It has only been tried in Chromium, with a fake device voice.

This Mac had no Node: Claude installed Node 22.24 in `~/.local/node` (official build, checksum checked). Put `~/.local/node/bin` first on `PATH` before `npm` commands.

Updates now reach the learner (pull request #10, merged 2026-12-25): before it, a browser that already had the app kept the old version, reload or not, until every tab with it was closed. The first load after a release still shows the old version; the next one shows the new. Tried in Chromium only, not in Safari or on an iPad.

Work goes on a branch and through a pull request; merging needs the user's OK (docs/guardrails.md).

## Blockers / known bugs

- **Waiting on the user, on the real iPad or iPhone at the live address:** install the app (home's reminder should disappear), try it offline after a minute or two, export a backup and import it again. Writing with a finger or Pencil already works (2026-12-23); the rest is **unverified** in Safari.
- **Audio on a real iPad is unverified:** whether words play without an extra tap for a whole session (recordings and the device voice), whether a new word is said when a session opens on it, whether the device voice speaks Mandarin, whether the silent switch mutes them, and whether the recordings sound right. Claude can't hear them.
- **Audio, known limits (spec 02 #25, #28):** a new word's recording only starts loading when the word appears, so on a slow connection it is first said in the device voice and then by the recording on its result screen. A very long pinyin (more than a seven-character word's) wraps a line earlier beside the speaker button; no HSK word does.
- **Freehand on a real iPad is unverified:** how often correct writing is refused, and whether a resting palm is ignored with the Pencil. Limits: `toleranceFor` in `src/domain/settings.ts`. Known (spec #86, measured on other people's writing): Normal refuses about 1 in 20 correct characters; a single stroke with the wrong length or lean still often passes, one in the wrong place about 1 time in 5; stroke order and direction aren't checked. Quick strokes selecting text on the iPad is fixed, confirmed there by the user (2026-12-24).
- **Decisions waiting on the user:**

  1. practising a weak **traditional** character can be ambiguous: 31 groups share meaning and pinyin (後/后, 麵/面). Show a studied word with the character blanked out? (spec #73)
  2. the install reminder shows Safari's steps in every browser and can't be dismissed (spec #69)
  3. the grid's size is fixed when a session starts (rotating doesn't resize it) and capped at 480 px
  4. on a slow connection a new word is first said in the device voice, then by its recording on the result screen; loading the next word's recording ahead would fix it (spec 02 #25, open questions)
  5. with "Say words automatically" off, "No audio for this word on this device" stays from the intro until the word is graded (spec 02 #30, open questions)

- **Smaller:** Remove on the edit-deck screen can't be undone (it asks first); long English is cut off in the paste review; errors show the database's own wording; 呢's prompt pushes a new word's grid slightly off a 375×667 screen.
- **Data quality:** about 380 long HSK glosses, 36 fallback meanings, 224 toneless matches (fixes go in `scripts/lib/hskOverrides.ts`). 43 context notes say little (decision #64).

## Next step

Merge `feat/learn-any-time` (needs the user's OK, CI green), then run the live smoke test.

After that, the user tries the live app on a real iPhone with Spotify playing: start a session, write a word with a recording (老师), then one without (你好): the music goes on, and only a tap on 你好's speaker button may stop it. After that:

1. On the iPad, at the live address: start a session that opens on a new word, and study a few words, one without a recording (你好 in the sample deck). Is each recorded word said without a tap, the new word included? Does a tap on 你好's speaker button say it, in Mandarin? Does the silent switch mute both? Does Settings → Audio → Off silence everything but the speaker buttons?
2. When you have 20 minutes: `npm run data:audio`, open `.data-cache/listen.html`, tick what each recording says, save the download as `scripts/data/checked-readings.json`, and run `npm run data:audio` again.

Spec 02 has no milestone left. Its two open questions still wait for you: loading the next new word's recording ahead of time (#25), and how long "No audio for this word on this device" stays when "Say words automatically" is off (#30).

If freehand writing refuses correct writing or accepts wrong characters: `/debug <what you wrote and what happened>`.

Also due: `/retro` (the last one covers everything up to audio milestone 1, but not the bookshelf or milestones 2 and 3), `/template-sync` (this app is on v3.5.0, the template on v4.1.0), then `/architecture-review` (last one after milestone 6), which should also trim docs/architecture.md: about 6,000 words of Gotchas and Assumptions are read at the start of every build.

Assumption to watch: the first database schema change now meets real installed apps, and "Reload brings the new version" was never tested with a real newer build (docs/architecture.md).

## Maintenance

Written by /retro and /architecture-review when they run. Copied unchanged by /handoff.

- `/retro`: 2026-12-25 after audio milestone 1 (5031478)
- `/architecture-review`: 2026-12-13 after milestone 6 (c7344f4), [report](reviews/architecture-2026-12-13-m6.md)

## Last checked

2026-12-29, `fix/keep-music-playing`: format, lint, typecheck and unit tests (565/565) passed with no warnings; e2e, whole suite once: 270 passed and 1 skipped (271 tests). Not tried on a real iPhone or iPad.
