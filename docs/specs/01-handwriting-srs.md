# 01 — Handwriting spaced-repetition trainer

Status: approved · Created: 2026-12-10 · Spec owner: user
Written by /interview. /build, /parallel-plan and the reviewer read it. If something changes during building, update this spec and say so in the Decision log.

## Summary

A personal, offline-first web app (PWA) for practising handwritten Chinese with a finger or Apple Pencil. Each **card** is a word: the **prompt** shows English (with a short **context note**) and/or pinyin, the learner writes the word character by character, and every **stroke** is checked against the known target as it is drawn (Skritter-style). The app proposes a **grade** from mistakes and hints, the learner can override it, and FSRS schedules the next review. Built for one learner (the owner), for daily study on iPad and phone.

## Goals and success signal

- Goal: replace Skritter/Pleco flashcards for daily handwriting practice with an app that teaches stroke order and remembers words efficiently.
- We'll know it worked when:
  - the owner uses it on most days for 3 weeks instead of other apps;
  - a 50-word review session takes under 10 minutes;
  - fewer than 1 in 20 graded words are overridden because the app misjudged a stroke.

## Scope

**In this version**

- Stroke-by-stroke writing with live feedback, hints and reveal (Hanzi Writer + Make Me a Hanzi stroke data).
- Words written character by character; simplified or traditional, chosen per deck.
- New-word intro: watch, trace, write from memory.
- Auto-grade with override; FSRS scheduling; undo last grade.
- Built-in HSK 3.0 decks (levels 1–9) and custom decks from pasted hanzi with dictionary auto-fill.
- Context notes on English prompts, generated once at build time for HSK words; editable per card.
- Per-deck prompt mode and new-words-per-day limit.
- Result screen: tone colours, stroke-order replay, character breakdown.
- Local storage (IndexedDB), offline, export/import JSON backup.
- Light/dark themes following the system; strictness setting.
- Later milestones in this spec: weak-characters practice list, minimal stats.

**Non-goals / later**

- Accounts, cloud sync, merging progress between devices.
- Audio pronunciation.
- Whole-character (free-write) recognition, Pleco-style.
- Reading/listening/tone cards; anything other than writing.
- HSK 2.0 lists; dictionary search by English/pinyin when adding words.
- Scheduling individual characters; rich statistics (graphs, heatmaps).
- Native apps, app stores, multiple users, payments.

## Users and permissions

One learner (the owner), no login. All data stays on the device. The hosted site serves static files only, so anyone with the URL could load an empty copy of the app, which is fine: there is nothing private on the server.

## Core flows

### Flow 1: Review a due word

1. Home shows active decks with due-review and new counts, plus a **Study** button for all active decks. Tapping a deck studies only that deck.
2. The writing screen shows the prompt card (deck name, position e.g. 12/40, English with context note and/or pinyin per the deck's prompt mode), one **slot** per character, the 田字格 grid, and **Hint** and **Reveal** buttons.
3. The learner writes the first character. Each stroke is checked as soon as it ends:
   - correct stroke: it snaps to the correct shape and stays;
   - wrong stroke: it flashes red, disappears and counts as a **mistake** for that character;
   - after 3 mistakes on the same stroke, the stroke's outline appears as a **hint** automatically.
4. When a character is complete it fills its slot and the grid clears for the next character.
5. **Hint** shows the next stroke's outline. **Reveal** animates the whole current character, then the learner traces it to continue. Both mark the word as hinted.
6. After the last character, the app proposes a grade (worst character decides):
   - no mistakes, no hints → **Good**: a brief result screen with Good preselected; tap anywhere to continue;
   - mistakes but no hints → **Hard**; any hint or reveal → **Again**: the result screen shows Again/Hard/Good/Easy with the proposed one highlighted, and one tap confirms or overrides. **Easy** is only reached by override.
7. The result screen shows the word with tone colours, a stroke-order replay for each character, and a character breakdown (each character's meaning, pinyin and components/radical).
8. The grade is saved, FSRS computes the next due time, per-character mistake counts are recorded, and the next card loads.
9. **Undo** on the following card (or at session end) reverts the last grade and returns to that word's result screen.
10. Words graded Again come back later in the same session (FSRS learning steps).
11. The session ends when nothing is due and no new words remain for today; a summary shows words reviewed and how many were Again.

Unhappy paths: the learner leaves mid-word (progress on that word is discarded, nothing graded); a character's stroke data fails to load (card is skipped with a message, not graded); the device sleeps mid-session (session resumes from the current word).

### Flow 2: Learn a new word

1. After due reviews, up to the deck's remaining new-words-per-day count are introduced.
2. For each character: the stroke-order animation plays, the learner traces over the outline (ungraded), then writes it from memory on an empty grid.
3. Only the from-memory step is graded, using the same mapping as Flow 1. The card then enters FSRS.

### Flow 3: Add a custom deck

1. The learner creates a deck: name, script (simplified/traditional), prompt mode, new-words-per-day.
2. They paste or type hanzi, one word per line.
3. Each line is looked up in CC-CEDICT: pinyin and English fill in automatically; if the word has several readings, the learner picks one (or several, making separate cards).
4. The learner can edit the English and the context note for any word before saving.
5. Rejected lines are listed with a reason: not found in the dictionary (learner may enter pinyin and English by hand), contains a character with no stroke data (cannot be added), duplicate line, or non-Chinese text.
6. Words that already exist as cards (same script + hanzi + pinyin) are linked to the deck, keeping their progress.

### Flow 4: Manage decks and settings

- Activate/deactivate any deck (inactive decks are excluded from Study and due counts).
- Edit a custom deck's name, prompt mode and new-per-day limit; add/remove words.
- Delete a custom deck: a confirm shows how many words will lose their progress; words that are also in another deck keep their card and history. Built-in HSK decks can only be deactivated.
- Edit a card's English and context note from the result screen or the deck's word list.
- Settings: stroke strictness (strict/normal/lenient).

### Flow 5: Export and import

1. **Export** downloads `hanzi-writer-backup-YYYY-MM-DD.json` with all decks, cards, review history and settings, plus a format version (character stats join in milestone 8 as format 2, #66).
2. **Import** reads a file, validates it (format version, shape), shows a summary (decks, cards, last review date) and, after confirmation, replaces all current data.
3. Invalid or newer-version files are rejected with a clear message and nothing changes.

### Flow 6 (later milestone): Weak characters

- A list of characters with mistakes or hints in the last 30 days, ranked by count.
- Practice drills them one at a time (prompt: the character's own meaning + pinyin). Practice is not graded into FSRS and does not change any schedule.

### Flow 7 (later milestone): Stats

- Reviews today, current streak (study days with at least one review), words learned per deck (cards past their first review), 7-day due forecast, and override rate.

## Data

Stored in IndexedDB via Dexie. IDs are generated strings.

- **Word data (static, shipped with the app, built by a script)**
  - HSK 3.0 word list per level, with simplified, traditional, pinyin, English and context note.
  - Character data: stroke data per character (Hanzi Writer format, from Make Me a Hanzi), plus per-character pinyin, meaning, radical and decomposition.
  - CC-CEDICT, compact JSON, used only by the add-words screen.
- **Deck**: id, name, kind (`hsk` | `custom`), hskLevel (hsk only), script (`simplified` | `traditional`), promptMode (`english+pinyin` | `english` | `pinyin`), newPerDay (int, default 10), active (bool), createdAt.
  - HSK decks are created per script on demand (e.g. "HSK 1 · traditional") when the learner activates them.
- **Card**: id, key = `script|hanzi|pinyin` (unique), script, hanzi, pinyin, english, contextNote, FSRS state as one `fsrs` object, exactly ts-fsrs's Card (due, stability, difficulty, reps, lapses, state, last_review, …; see Decision log #43), introducedAt (null until learned), createdAt.
- **DeckCard**: deckId, cardId (unique pair). A card exists while at least one DeckCard points to it.
- **ReviewLog**: id, cardId, reviewedAt, proposedGrade, finalGrade, overridden (bool), mistakes per character, hinted (bool), FSRS state before the review (for undo).
- **CharStat** (milestone 8): script + char (unique), list of mistake/hint event dates (pruned to 90 days).
- **Settings**: strictness, lastExportAt (one row; defaults when missing). The study day's 04:00 start is fixed (#27), not a setting (#68).

Deletion: deleting a deck deletes its DeckCards, then any card with no DeckCard left, together with its ReviewLogs. Import replaces every table. No existing data to migrate.

## Rules and edge cases

| Situation                                          | Expected behaviour                                                                                                                             |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Study day                                          | Runs from 04:00 to 04:00 device-local time; cards due before the next 04:00 count as due today; new-per-day counts reset at 04:00              |
| Device time zone changes                           | Day boundary follows the device's current zone; nothing is rescheduled                                                                         |
| Same word in two decks                             | One card; reviewing it counts for both decks; due once                                                                                         |
| Same word in both scripts                          | Two separate cards                                                                                                                             |
| One word, several readings (行 xíng / háng)        | Separate cards, each with its own prompt                                                                                                       |
| Valid synonym written (e.g. 能 for 会)             | Context notes on the prompt prevent most cases; otherwise Reveal, then override to Good                                                        |
| New-per-day across "Study all"                     | Each deck's own limit applies; a card new in two decks counts once                                                                             |
| Learner overrides grade                            | finalGrade used for FSRS; overridden=true logged                                                                                               |
| Undo last grade                                    | Restores the card's FSRS state from the log, deletes the log entry, returns to the result screen; only the most recent grade                   |
| Character missing stroke data                      | Can't be added to a custom deck; HSK words containing one are left out of the built-in deck at build time (count reported by the build script) |
| Pasted line with spaces, punctuation or Latin text | Trimmed; lines that aren't pure hanzi are rejected with a reason                                                                               |
| Very long word (> 8 characters)                    | Rejected as not a word                                                                                                                         |
| Empty paste / all lines rejected                   | Deck can't be saved; message explains                                                                                                          |
| Nothing due and no new words                       | Home shows "All done for today" with the next due time                                                                                         |
| Thousands of due cards after a break               | Reviews unlimited; due count shown honestly; session can be left anytime                                                                       |
| Import of invalid / newer-version file             | Rejected, nothing changes                                                                                                                      |
| Storage eviction (Safari, site not installed)      | Home shows a reminder to install to home screen, and to export if the last export is older than 7 days                                         |
| Tablet / landscape                                 | Same single column, centred, grid sized to the shorter screen side (Claude's call)                                                             |

## States and UX

- **Writing screen** (mockup C): prompt card on top, character slots, 田字格 grid as large as the screen allows, wide Hint and Reveal buttons. No scrolling, no browser gestures over the grid (touch-action disabled, no text selection, no zoom). Stroke feedback must feel instant: no perceptible lag between pen-up and the snap/red flash.
- **Result screen**: word with tone colours (1 red, 2 green, 3 blue, 4 purple, neutral grey), replay button per character, character breakdown, grade buttons (if mistakes), editable English/context note.
- **Home**: active decks with due/new counts; Study button; "All done for today" empty state; first-run empty state that invites activating HSK 1 or creating a deck.
- **Loading**: stroke data loads per character before the word shows; if it takes over 300 ms a small spinner appears in the grid.
- **Errors**: stroke data failed → skip card with a message; storage write failed → banner, nothing graded silently.
- **Theme**: light and dark, following the system.
- **Accessibility**: buttons at least 44 px; colour is never the only signal (tone numbers in the breakdown; a wrong stroke also shakes).
- **Copy tone**: short, plain, encouraging but not cute.

## Integrations and non-functional

- **No runtime external services.** Everything works offline once installed.
- **Data sources (build time)**: Make Me a Hanzi / hanzi-writer-data (stroke data, Arphic Public License; decomposition data LGPL), CC-CEDICT (CC BY-SA 4.0), an open HSK 3.0 word list. An About screen lists the sources and licences.
- **Context notes**: `npm run data:notes` groups HSK words whose English glosses overlap and writes prompts to paste into a Claude chat, which writes a short note for each word (e.g. "can (learned skill)"); the replies are imported, checked and committed as static data, then spot-checked (decision #62). No API key, in the app or the scripts. Custom words get no generated note.
- **Offline**: the service worker precaches the app, HSK word lists and stroke data for every HSK character. CC-CEDICT and stroke data for non-HSK characters are cached the first time they're used (adding custom words with non-HSK characters needs a connection the first time).
- **Performance budget**: first load on a decent connection under 5 s; app-shell JS under 300 KB gzipped; card-to-card transition under 150 ms.
- **Scale**: one user, up to ~15,000 cards and ~200,000 review logs in IndexedDB.
- **Cost**: free hosting; context notes are written in Claude chats, with no API cost (decision #62).

## Deploy and operations

- Static build hosted on a free HTTPS static host (Cloudflare Pages or GitHub Pages, chosen at `/deploy`).
- No secrets in the app or its scripts.
- Assumptions: data lives only on the device (breaks if the browser evicts storage or the learner switches devices without exporting); stroke data is served same-origin (breaks if moved to a CDN without CORS).

## Acceptance criteria

- [x] AC1: Given a due card for 老师, drawing the correct strokes of 老 then 师 completes the word, with each completed character shown in its slot. [e2e]
- [x] AC2: A wrong stroke is rejected, not kept on the grid, and counted as a mistake for that character. [e2e]
- [x] AC3: After 3 mistakes on the same stroke, that stroke's outline is shown as a hint. [e2e]
- [x] AC4: Proposed grade: no mistakes and no hints → Good; mistakes, no hints → Hard; any hint or reveal → Again; the worst character decides. [unit]
- [x] AC5: A clean word shows a brief result with Good and continues on tap; a word with mistakes shows four grade buttons with the proposed one highlighted, and tapping another saves that grade with overridden=true. [e2e]
- [x] AC6: Grading a card updates its FSRS state via ts-fsrs and writes a ReviewLog; reloading the page keeps the new due date. [unit + e2e]
- [x] AC7: Undo restores the previous FSRS state and removes the log entry. [unit]
- [x] AC8: Cards graded Again reappear later in the same session. [unit]
- [x] AC9: Study day: at 23:00 a card due at 03:00 the next morning counts as due today; at 02:00 the new-per-day count still belongs to the previous day; at 04:00 it resets. [unit]
- [x] AC10: Study shows due reviews before new words; new words per deck never exceed that deck's newPerDay for the study day, counting shared cards once. [unit]
- [x] AC11: A new word plays the animation, then a trace step, then a from-memory step; only the from-memory step produces a grade. [e2e]
- [x] AC12: Prompt mode per deck: english+pinyin shows both, english shows English with its context note only, pinyin shows pinyin only. [e2e]
- [x] AC13: Activating HSK 1 (simplified) creates the deck with its words; home shows its new count. [e2e]
- [x] AC14: Pasting words into a new custom deck auto-fills pinyin and English from CC-CEDICT; a multi-reading word asks for a reading; a word with a character lacking stroke data and a Latin line are rejected with reasons. [e2e]
- [x] AC15: A word already in another deck is linked, not duplicated, and keeps its progress. [unit]
- [x] AC16: Deleting a custom deck removes only cards not in any other deck, with their logs; HSK decks cannot be deleted. [unit]
- [x] AC17: Export then import on an empty database restores identical decks, cards, logs and settings; an invalid file is rejected with nothing changed. [unit + e2e]
- [x] AC18: The result screen shows tone-coloured pinyin, a replay control per character, and each character's meaning, pinyin and radical. [e2e]
- [x] AC19: The app works offline after first load: with the network off, a review session on an HSK deck completes. [e2e]
- [x] AC20: The strictness setting changes the stroke-matching tolerance passed to Hanzi Writer. [unit]
- [x] AC21: Simplified and traditional decks of the same HSK level create separate cards and expect the matching script's strokes. [e2e]
- [ ] AC22: The weak-characters list ranks characters by mistakes + hints in the last 30 days; practising them doesn't change any card's FSRS state. [unit + e2e]
- [ ] AC23: Stats show reviews today, streak, words learned per deck, 7-day forecast and override rate, computed from ReviewLogs. [unit]
- [x] AC24: Light and dark themes follow the system setting. [e2e]
- [x] AC25: HSK words have context notes (none containing a character of the word, decision #61), and editing a card's English or note persists and appears in its next prompt. [unit + e2e]

## Milestones

Tracer bullets: **milestone 1 is the thinnest end-to-end path** (UI → logic → data → UI) for the most important happy path. Each later milestone widens it with another flow, edge cases or a state. Every milestone is one `/build`, fully tested, and leaves the app working. A `‖` marks milestones that touch disjoint files and could run in parallel.

| #   | Step                                                                                                                                                                                                                                                                                                                                                                                            | Satisfies                   | Tests that prove it                                                                                  | Depends on |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- | ---------------------------------------------------------------------------------------------------- | ---------- |
| 1   | **Write and grade one word, end to end.** Vite + React + TS scaffold; a tiny seed deck (5 HSK 1 words, simplified, english+pinyin) in IndexedDB; writing screen (layout C) with stroke-by-stroke Hanzi Writer quiz across characters; auto-grade saved directly (no override UI yet); ts-fsrs update + ReviewLog; next due card; reload keeps state. E2E draws strokes from stroke-median data. | AC1, AC2, AC4, AC6          | unit: grade mapping, FSRS persistence; e2e: write 老师 cleanly, and with a wrong stroke              | —          |
| 2   | **Hints, reveal, result screen and override.** Auto hint after 3 misses, Hint/Reveal buttons, result screen (tone colours, replay, breakdown), grade buttons + override, undo last grade, Again cards return in session, session summary.                                                                                                                                                       | AC3, AC5, AC7, AC8, AC18    | unit: undo, learning steps; e2e: hint, override, result screen                                       | 1          |
| 3   | **Real content: HSK 3.0 data pipeline and decks.** Build script producing HSK word lists and per-script character data (CC-CEDICT JSON moved to 5, #48); activate/deactivate HSK decks per script; home with due/new counts, Study-all and per-deck study, 4 am study day, new-per-day limits, reviews before new; prompt modes; empty states.                                                  | AC9, AC10, AC12, AC13, AC21 | unit: study day, queue builder, limits; e2e: activate HSK 1, prompt modes, traditional strokes       | 2          |
| 4 ‖ | **New-word intro.** Animate → trace → write from memory; only the last step is graded.                                                                                                                                                                                                                                                                                                          | AC11                        | e2e: intro flow                                                                                      | 3          |
| 5 ‖ | **Custom decks.** Create/edit/delete decks, paste + CC-CEDICT auto-fill (builds the CC-CEDICT JSON, #48), reading picker, rejections, shared-card linking, orphan deletion, edit English/note.                                                                                                                                                                                                  | AC14, AC15, AC16            | unit: linking, deletion; e2e: paste flow                                                             | 3          |
| 6   | **Context notes.** Build-time note generation script (run only with approval and a cost estimate), notes in HSK data, shown in English prompts, editable.                                                                                                                                                                                                                                       | AC25                        | unit: loader includes notes, edit persists; e2e: note visible in english mode, edit persists         | 3          |
| 7   | **Offline PWA, backup, settings, theme.** vite-plugin-pwa precache, install reminder, export/import with validation, strictness setting, dark theme, export reminder.                                                                                                                                                                                                                           | AC17, AC19, AC20, AC24      | unit: export/import round-trip, strictness mapping; e2e: offline session, invalid import, dark theme | 3          |
| 8   | **Weak characters and minimal stats.**                                                                                                                                                                                                                                                                                                                                                          | AC22, AC23                  | unit: ranking, stats maths; e2e: practice doesn't change schedule                                    | 2          |

## Risks and assumptions

- **Stroke matching on finger input** may misjudge sloppy strokes; mitigated by the strictness setting and override. The override rate is part of the success signal.
- **Testing handwriting in e2e** relies on synthesising pointer strokes from stroke medians; if Hanzi Writer rejects synthetic strokes, tests need a calibrated stroke-path helper. Milestone 1 proves this early.
- **Safari storage eviction**: data can be lost if the app isn't installed or the device clears site data; mitigated by install and export reminders.
- **Data licences**: stroke data (Arphic Public License), CC-CEDICT (CC BY-SA). Fine for a personal, free app with attribution; revisit before any public or paid release.
- **Context-note quality**: LLM-written notes may be wrong; spot-check a sample before committing; editable in the app.
- **Precache size**: stroke data for 4,081 HSK characters, both scripts (~12.8 MB uncompressed), on first install (#70).
- **Undo is one level only** and **tablet layout is the same single column** (Claude's calls; revisit in /polish).

## Decision log

| #   | Question                          | Decision                                                                                                                                                                                                                                                                                                                                                                                                        | Decided by                     |
| --- | --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| 1   | Who is it for in v1?              | Just me (single learner, no accounts)                                                                                                                                                                                                                                                                                                                                                                           | user                           |
| 2   | Platform                          | Installable web app (PWA): iPad + Pencil, phone, desktop; offline                                                                                                                                                                                                                                                                                                                                               | user                           |
| 3   | Grading model                     | Stroke-by-stroke against the known target (Skritter-style), stroke order enforced                                                                                                                                                                                                                                                                                                                               | user                           |
| 4   | Study unit                        | Words, written character by character; each character also tracked                                                                                                                                                                                                                                                                                                                                              | user                           |
| 5   | Script                            | Simplified and traditional, chosen per deck                                                                                                                                                                                                                                                                                                                                                                     | user                           |
| 6   | Wrong stroke mid-character        | Flag red + erase; after 3 misses on the same stroke show it as a hint; learner always finishes the character                                                                                                                                                                                                                                                                                                    | user                           |
| 7   | Grade for scheduler               | Auto-graded from mistakes/hints, learner can override with one tap                                                                                                                                                                                                                                                                                                                                              | user                           |
| 8   | SRS algorithm                     | FSRS (ts-fsrs library)                                                                                                                                                                                                                                                                                                                                                                                          | user                           |
| 9   | Content source                    | Built-in HSK decks + learner's own lists (dictionary auto-fill)                                                                                                                                                                                                                                                                                                                                                 | user                           |
| 10  | Prompt                            | Configurable per deck: English + pinyin (default), English only, pinyin only                                                                                                                                                                                                                                                                                                                                    | user                           |
| 11  | Storage                           | On-device (IndexedDB), offline, manual export/import file for backup and moving devices; no server                                                                                                                                                                                                                                                                                                              | user                           |
| 12  | Scheduling unit                   | Word card is scheduled; per-character mistake stats feed a weak-characters list                                                                                                                                                                                                                                                                                                                                 | user                           |
| 13  | HSK lists                         | HSK 3.0 (2021, 9 levels) built in                                                                                                                                                                                                                                                                                                                                                                               | user                           |
| 14  | Auto-grade mapping                | No wrong strokes = Good; wrong strokes but no hint = Hard; any hint or reveal = Again; Easy only by override; worst character decides                                                                                                                                                                                                                                                                           | user                           |
| 15  | Daily limits                      | New words/day per deck (default 10, editable); reviews unlimited                                                                                                                                                                                                                                                                                                                                                | user                           |
| 16  | Result screen                     | Tone colours, stroke-order replay, character breakdown (no audio in v1)                                                                                                                                                                                                                                                                                                                                         | user                           |
| 17  | Same word in several decks        | One shared card per word+script; decks are collections                                                                                                                                                                                                                                                                                                                                                          | user                           |
| 18  | Starting a session                | Home shows due counts; "Study" covers all active decks, or tap one deck; ends when nothing due                                                                                                                                                                                                                                                                                                                  | user                           |
| 19  | Adding own words                  | Paste/type hanzi one per line, auto-fill pinyin + English from CC-CEDICT, pick reading if several, edit English; reject words with chars lacking stroke data                                                                                                                                                                                                                                                    | user                           |
| 20  | Stack                             | Vite + React + TypeScript, Hanzi Writer, ts-fsrs, Dexie (IndexedDB), vite-plugin-pwa, Vitest + Playwright                                                                                                                                                                                                                                                                                                       | user                           |
| 21  | New word intro                    | Watch animation, trace over outline, then write from memory; only the last step is graded                                                                                                                                                                                                                                                                                                                       | user                           |
| 22  | Success signal                    | Daily use for 3 weeks, 50-word session < 10 min, < 1 in 20 words overridden                                                                                                                                                                                                                                                                                                                                     | user                           |
| 23  | Weak characters                   | Practice-only list (mistakes in last 30 days), doesn't affect schedules; later milestone                                                                                                                                                                                                                                                                                                                        | user                           |
| 24  | Hosting                           | Free static HTTPS host (Cloudflare Pages / GitHub Pages)                                                                                                                                                                                                                                                                                                                                                        | user                           |
| 25  | Writing screen layout             | Mockup C: prompt card on top (deck, progress), row of word slots showing finished characters, 田字格 grid, wide buttons beneath                                                                                                                                                                                                                                                                                 | user (from mockups)            |
| 26  | Grade confirmation                | Clean word: brief result, Good preselected, tap to continue. With mistakes: result screen with 4 grade buttons, proposed highlighted. Undo last grade available                                                                                                                                                                                                                                                 | user                           |
| 27  | Day boundary                      | 4 am device-local time                                                                                                                                                                                                                                                                                                                                                                                          | user                           |
| 28  | Export/import                     | One dated JSON file with everything; import validates, summarises, then replaces all data after confirm                                                                                                                                                                                                                                                                                                         | user                           |
| 29  | Theme                             | Light + dark, follow system                                                                                                                                                                                                                                                                                                                                                                                     | user                           |
| 30  | Deleting a deck                   | Confirm with count; words also in another deck keep progress, others deleted with history. HSK decks deactivate only                                                                                                                                                                                                                                                                                            | user                           |
| 31  | Stroke strictness                 | Hanzi Writer default tolerance + strict/normal/lenient setting                                                                                                                                                                                                                                                                                                                                                  | user                           |
| 32  | Undo button on writing screen     | Dropped; only Hint and Reveal (wrong strokes are never kept)                                                                                                                                                                                                                                                                                                                                                    | user (Claude pushback)         |
| 33  | Ambiguous English prompts         | Each word gets a short English context note, e.g. 会 "can (learned skill)", 能 "can (physically able)", 可以 "can (permission)"                                                                                                                                                                                                                                                                                 | user                           |
| 34  | Context note source               | Generated once at build time by a script using Claude, spot-checked, stored as static data; editable in app; custom words get none                                                                                                                                                                                                                                                                              | user                           |
| 35  | When the note shows               | Always, as part of the English prompt                                                                                                                                                                                                                                                                                                                                                                           | user                           |
| 36  | Stats                             | Minimal stats in a later milestone                                                                                                                                                                                                                                                                                                                                                                              | user                           |
| 37  | Card identity                     | script + hanzi + pinyin                                                                                                                                                                                                                                                                                                                                                                                         | user                           |
| 38  | Session order                     | Due reviews first, then new words; Again cards return in-session                                                                                                                                                                                                                                                                                                                                                | user                           |
| 39  | Tablet/landscape layout           | Same single column centred, grid sized to shorter side                                                                                                                                                                                                                                                                                                                                                          | Claude                         |
| 40  | Undo depth                        | Last grade only                                                                                                                                                                                                                                                                                                                                                                                                 | Claude                         |
| 41  | Offline data                      | Precache HSK stroke data; CC-CEDICT and non-HSK stroke data cached on first use                                                                                                                                                                                                                                                                                                                                 | Claude                         |
| 42  | E2E handwriting                   | Tests synthesise pointer strokes from stroke-median data                                                                                                                                                                                                                                                                                                                                                        | Claude                         |
| 43  | FSRS fields on Card (milestone 1) | One nested `fsrs` object holding ts-fsrs's Card as-is, indexed as `fsrs.due`, instead of flat fields: no mapping code, and ReviewLog.before has the same shape for undo                                                                                                                                                                                                                                         | Claude                         |
| 44  | Clean-word result (milestone 2)   | Same result screen with all four grade buttons, Good highlighted; tapping anywhere outside a button continues as Good. Keeps Easy reachable from a clean word (refines #26)                                                                                                                                                                                                                                     | user                           |
| 45  | Which words return in-session     | Every card still in a (re)learning step due within 20 min (learn-ahead), not only Again: a new word written cleanly comes up twice in its first session. Home due counts don't learn ahead                                                                                                                                                                                                                      | user                           |
| 46  | Reveal (milestone 2)              | Animate the whole character, then restart it from stroke 1 over its outline for tracing; mistakes while tracing still count                                                                                                                                                                                                                                                                                     | Claude                         |
| 47  | What a hint looks like            | A slow flash (about 1 s) of the next stroke in the hint colour, Hanzi Writer's built-in highlight, not an outline that stays; pressing Hint again repeats it (refines AC3 "outline")                                                                                                                                                                                                                            | Claude                         |
| 48  | CC-CEDICT JSON (milestone 3)      | Moved to milestone 5, where the add-words screen uses and tests it (AC14); milestone 3's pipeline builds HSK lists and character data only                                                                                                                                                                                                                                                                      | user                           |
| 49  | HSK 7–9                           | One deck, "HSK 7–9", because the GF0025-2021 standard lists levels 7–9 together (spec Scope said levels 1–9)                                                                                                                                                                                                                                                                                                    | Claude (data)                  |
| 50  | HSK word data sources             | Official 2021 lists with pinyin and traditional (krmanik/HSK-3.0, CC BY-SA); English from CC-CEDICT readings whose pinyin matches (drkameleon/complete-hsk-vocabulary, MIT)                                                                                                                                                                                                                                     | Claude                         |
| 51  | Shared new word and limits (AC10) | A new word in several active decks is listed once and uses a new-per-day slot in each; it waits while any of them is full. Words introduced today use slots in every active deck they're in                                                                                                                                                                                                                     | Claude                         |
| 52  | Session order                     | Due reviews (review cards due before 04:00, learning cards due now), then new words, then learning cards in the 20-min learn-ahead window, so a word just learned doesn't come straight back                                                                                                                                                                                                                    | Claude (refines #38)           |
| 53  | Prompt mode for HSK decks         | Every deck, HSK included, has a prompt-mode select on home (Flow 4 named only custom decks)                                                                                                                                                                                                                                                                                                                     | Claude                         |
| 54  | Intro prompt                      | A new word shows English (with note) and pinyin during its intro and from-memory step, whatever the deck's prompt mode; the mode applies from its first review                                                                                                                                                                                                                                                  | Claude (milestone 4)           |
| 55  | Intro steps                       | The animation plays once over the outline and moves on to tracing by itself; tracing has no Hint/Reveal and its mistakes are not counted; one line on the prompt names the step                                                                                                                                                                                                                                 | Claude (milestone 4)           |
| 56  | Card key pinyin                   | Two readings that differ only in spacing, case, apostrophes or hyphens are the same card: the key uses a canonical pinyin (NFC, lowercase, u:→ü, those removed); the card keeps its display pinyin                                                                                                                                                                                                              | User (review 2026-12-11-m4 #2) |
| 57  | CC-CEDICT in the app              | The full dictionary (~114k words with stroke data, 3 senses each, ~10 MB) as 64 shards by the first character's code point, each row filed under its simplified and traditional first character; a lookup fetches only the shards it needs                                                                                                                                                                      | user (milestone 5)             |
| 58  | Editing English and note          | Milestone 5 edits them before saving (paste review). Editing saved cards, from the word list and the result screen, moves to milestone 6 with AC25                                                                                                                                                                                                                                                              | user (milestone 5)             |
| 59  | Readings of a pasted word         | Common readings before proper nouns (CC-CEDICT capitalises them, e.g. 水 Shuǐ); readings that are the same card merge, keeping the common pinyin. A word with one reading is chosen; with several, none until the learner picks; one card per reading picked                                                                                                                                                    | Claude (milestone 5)           |
| 60  | Pasted word not in CC-CEDICT      | Typed pinyin (tone marks or numbers, e.g. mao1) and English; it must split into one syllable per character; blank pinyin leaves the word out. Re-looking up keeps edits to words still pasted; changing the script drops looked-up words; saving needs the text to be what was last looked up; a word the dictionary has only in the other script is rejected, not typed                                        | Claude (milestone 5)           |
| 61  | Prompt never shows the answer     | A prompt's English and context note never contain any character of the word, in either script (no "erhua variant of 好玩", no "used in 家伙"). Build scripts drop such senses and `shippedData.test.ts` checks every shipped file; a word left without English gets a hand-written override. Notes from milestone 6 follow the same rule                                                                        |
| 62  | How context notes are written     | Not by a paid API run: `npm run data:notes -- prompts` writes about 28 prompts of 400 words (each with the words whose English overlaps) to paste into a Claude chat; `import` reads the replies (`pbpaste \| …`), checks each note and merges it into `scripts/data/context-notes.json`; `data:build` ships them. Every HSK word gets one; with no look-alike it's a usage hint                                | user (milestone 6)             |
| 63  | What a note may contain           | Plain English in round brackets, at most 40 characters, no Chinese characters at all, no tone-marked pinyin, no square brackets. Edited English and notes (result screen, word list) may not contain a character of the word, and English can't be empty; a learner's note is free text, saved as typed (no brackets added). English no longer names other readings ("also pr. [qǐ lái]" dropped at build time) | Claude (milestone 6)           |
| 64  | Cards made before notes shipped   | An HSK card gets its note when its deck is first created; decks activated before the notes shipped keep their cards without notes (no backfill), since a learner's edited or cleared note can't be told apart from a missing one                                                                                                                                                                                | Claude (milestone 6)           |
| 65  | Strictness values                 | Hanzi Writer `leniency`: strict 0.7, normal 1 (the library default), lenient 1.5; set on the Settings screen, reached from home, and read once per session                                                                                                                                                                                                                                                      | Claude (milestone 7)           |
| 66  | Character stats in the backup     | Backup format 1 has no character stats (CharStat arrives with milestone 8); milestone 8 adds them as format 2 and still imports format-1 files                                                                                                                                                                                                                                                                  | user (milestone 7)             |
| 67  | What an import checks             | Format version (newer is refused), every record's shape and date, deck rules (name, new words per day), unique ids, card keys recomputed (not trusted) and unique, every link and review pointing at something present, every card in a deck. Then all tables are replaced in one transaction. The file records the export time as lastExportAt                                                                 | Claude (milestone 7)           |
| 68  | Day start as a setting            | Not a setting: 04:00 stays fixed (#27), so Settings stores only strictness and lastExportAt                                                                                                                                                                                                                                                                                                                     | Claude (milestone 7)           |
| 69  | Reminders on home                 | Install reminder whenever the app runs in a browser tab (not standalone) and decks exist; export reminder when reviews exist and there has been no export, or the last was over 7 days ago, with "Back up now" to Settings. Neither on a first run                                                                                                                                                              | Claude (milestone 7)           |
| 70  | What is precached                 | App shell, HSK word lists, the character table and the stroke files of every character of every HSK word in both scripts (4,081 files, ~12.8 MB uncompressed); CC-CEDICT shards and other stroke files are cached on first use (cache-first). The service worker claims the page on the first visit                                                                                                             | Claude (milestone 7)           |

## Open questions

None.
