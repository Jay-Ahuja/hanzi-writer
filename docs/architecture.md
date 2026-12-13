# Architecture

Status: scaffolded 2026-12-10 by /bootstrap-project. Spec: docs/specs/01-handwriting-srs.md.

## Preferred default stack

<!-- Optional. Fill this in once and keep it across projects so bootstrap reuses it.
Example: Next.js (App Router) + TypeScript + Tailwind + shadcn/ui, Postgres via Supabase, Vitest + Playwright, deployed on Vercel. -->

## Stack

- **App:** Vite 8 + React 19 + TypeScript 7, a static single-page app (later a PWA via vite-plugin-pwa, milestone 7). No server.
- **Data:** IndexedDB through Dexie 4 (`src/db/db.ts`). Planned: Hanzi Writer (stroke quiz), ts-fsrs (scheduling), each installed by the milestone that first needs it.
- **Tests:** Vitest 5 (Node, `fake-indexeddb`, TZ America/New_York) for unit tests; Playwright 1.66 (Chromium) for e2e.
- **Tooling:** oxlint (the create-vite default, run with `--deny-warnings`), Prettier, a git pre-commit hook in `.githooks/`. Node 22 pinned in `.nvmrc`, `engines` and CI.
- **Hosting:** free static HTTPS host (Cloudflare Pages or GitHub Pages), chosen at `/deploy`.

## Structure

- `src/main.tsx`: opens the database, installs test hooks in dev/e2e builds, renders `App`.
- `src/App.tsx`: app shell (home for now).
- `src/features/<flow>/`: screens and their hooks (writing, home, decks: `NewDeckScreen`, `DeckScreen`, `WordPaste` with `usePasteDrafts`).
- `src/components/`: shared presentational pieces (`ConfirmRow`: takes focus, Escape cancels, focus back to its opener).
- `src/domain/`: pure logic (grading, pinyin rules in `pinyin.ts`: `syllables`, `pinyinKey`, `toneless`, `fromNumbered`, `repairPinyin`; card key and new card in `card.ts`, the 04:00 study day in `studyDay.ts`, the queue with new-per-day limits in `queue.ts`, session bookkeeping in `session.ts`, prompt modes in `prompt.ts`, CC-CEDICT shards and readings in `dictionary.ts`, pasted words (parse, draft, validate) in `paste.ts`, HSK deck names and ids in `hsk.ts`, a new deck's defaults in `deck.ts`), unit-tested without a browser.
- `src/data/`: fetchers for the static data in `public/data/` (HSK word lists, the character table, `dictionary.ts`'s `lookUpWords` over the CC-CEDICT shards).
- `src/db/`: Dexie schema (`db.ts`), repositories (`reviews.ts` saves and undoes reviews; `queue.ts` loads the due queue and home's summary; `hsk.ts` activates HSK decks; `decks.ts` owns decks and their words: create, add-or-link by key, list (`deckWords`, with which are shared), remove words, delete with orphan cleanup, settings), sample data (`seed.ts`).
- `src/dev/testHooks.ts`: `window.__e2e` (seed/reset) and the `/?seed` dev shortcut. Only bundled when `import.meta.env.DEV` or `VITE_E2E=1`.
- `e2e/`: Playwright specs, `fixtures.ts` (automatic db reset + console-error check), `teardown.ts`.
- `scripts/`: Node scripts: `seed.mts`; `build-data.mts` (`npm run data:build`, downloads sources into `.data-cache/` and writes `public/data/`, pure transforms in `scripts/lib/hskData.ts`, unit-tested; hand-checked fixes in `scripts/lib/hskOverrides.ts`; `scripts/lib/shippedData.test.ts` checks the committed output: no blank fields, pinyin splits, stroke data, unique keys, overrides applied); `copy-strokes.mts` (runs before dev, build and e2e); `context-notes.mts` (`npm run data:notes -- prompts|import|status`: prompts to paste into a Claude chat and a checked import of the replies into `scripts/data/context-notes.json`, which `data:build` ships as `HskWord.n`; pure logic in `scripts/lib/contextNotes.ts`).
- `public/`: static files served as-is. `public/data/` (committed, generated): `hsk-<n>.json` per level (7 = levels 7–9), `characters.json`, `cedict/<0–63>.json` (CC-CEDICT shards, ~10 MB), `SOURCES.md` with licences. `public/strokes/` (gitignored): stroke files copied from `hanzi-writer-data`.

## Data flow

UI component → feature hook → `src/domain` (pure decisions) and `src/db` (Dexie reads/writes) → IndexedDB in the browser. Nothing leaves the device; static word and stroke data are fetched same-origin from `public/`.

## Gotchas

Framework or library behaviour that surprised us. Read before UI or framework work. One line each, with the fix.
<!-- e.g. "Next 16 + Cache Components: synchronous DB reads are prerendered into static HTML unless the page awaits connection()." -->

- create-vite (Vite 8) scaffolds **oxlint**, not ESLint, and **TypeScript 7**. Lint is `oxlint --deny-warnings`; there is no `eslint.config.js`.
- Dexie + TS 7 bundler resolution: `import Dexie from "dexie"` fails to typecheck ("Cannot use namespace 'Dexie' as a type"). Use `import { Dexie } from "dexie"`.
- Test-first: `npm run build` runs `tsc -p tsconfig.app.json`, which excludes `*.test.ts(x)`, so a red unit test for code that doesn't exist yet can't stop the e2e build. Tests are typechecked by `tsconfig.test.json` through `npm run typecheck` (`tsc -b`).
- E2E serves a separate build in `dist-e2e/` made with `VITE_E2E=1`, which exposes `window.__e2e` (seed/reset). Never deploy `dist-e2e/`; teardown deletes it. The production `dist/` contains no test hooks (checked: no `__e2e` in the bundle).
- Each Playwright test runs in its own browser context, so its own empty IndexedDB; that's why `fullyParallel` is safe. The `db` fixture opens "/" first because IndexedDB is per origin and needs a page.
- `npm run db:seed` runs `.mts`/`.ts` with plain `node` (Node 22.18+ type stripping). Code that Node imports must use erasable TS only (no enums, namespaces or parameter properties); `erasableSyntaxOnly` enforces it. Imports need explicit `.ts` extensions.
- The app's data lives in the browser, so `db:seed` can't fill "the" database from Node: it proves the seed on a fresh `fake-indexeddb`. To get sample data in the app, open `/?seed` on the dev server.
- `@types/node` must match the pinned runtime (22), not the newest major the scaffold picked.
- Hanzi Writer 3.7 listens to **mouse and touch events**, not pointer events, and maps clicks through the SVG's screen CTM. Playwright `page.mouse` strokes along Make Me a Hanzi medians are accepted (`e2e/strokes.ts` mirrors its Positioner: x 0..1024, y −124..900, y up).
- Hanzi Writer doesn't remove a rejected stroke's `<path>`: it fades it to `opacity="0"` and removes it later. Assert visibility, not element count.
- Hanzi Writer's `quiz()` promise never settles when stroke data fails to load; use `onLoadCharDataError`.
- E2E runs a production build, so React StrictMode's double mount never happens there. After changing effect cleanup around an imperative library (Hanzi Writer), check once on `npm run dev` (`/?seed`, write one word) with no console errors.
- Hanzi Writer adds `mouseup`/`touchend` listeners on `document` per instance and never removes them (no destroy method), so `replaceChildren()` doesn't free a writer. Two per character; fine for a session, revisit if it shows up in memory.
- Hanzi Writer calls the quiz's `onComplete` synchronously inside the last stroke's handler; unmounting then hides the final stroke's snap. `CharacterQuiz` waits 400 ms first, so e2e helpers wait for the grid's `data-char` before drawing the next character.
- `main.tsx` installs `window.__e2e` after a dynamic import, which can finish after `page.goto` resolves. The e2e `db` fixture waits for it before every call; any new hook caller must too.
- `page.clock.install()` works with Hanzi Writer's animations (time keeps flowing); use `clock.setSystemTime` to make a card come due again mid-test.
- oxlint `react(refs)` rejects writing `ref.current` during render; keep latest callbacks in a ref from `useLayoutEffect`.
- oxlint here has no `jsx-a11y` plugin (`.oxlintrc.json`: react, typescript, oxc), so `oxlint-disable` comments for jsx-a11y rules do nothing. Accessibility is checked by e2e role queries, not lint.
- Hanzi Writer's hint (`showHintAfterMisses`, `highlightStroke`) is a highlight that fades in and out, not a lasting outline; the default `strokeHighlightSpeed: 2` lasts ~0.2 s each way, so `CharacterQuiz` uses 0.5. E2E finds it by colour (`HINT_RGB`) with 50 ms polls.
- Hanzi Writer's `animateCharacter()` cancels a running quiz, and `quiz()` restarts its mistake count. Reveal restarts the quiz afterwards, so `CharacterQuiz` counts mistakes itself.
- A Hanzi Writer with `showOutline` draws every stroke twice (outline + character). Count the character's strokes as all visible paths minus `OUTLINE_RGB` ones.
- `/?seed` on the dev server can render home before the seed transaction finishes; reload `/` if home shows no decks.
- Dexie `db.transaction(mode, db.deckCards, …)` fails to typecheck: `EntityTable<DeckCard>` has no key type, so its hooks are typed `never`. Pass table names instead (`["cards", "deckCards", "decks"]`).
- Vite 8 refuses a second dev server for the same project ("Found another Vite dev process", `vite:command-lock`). To check the dev build while one is running, use that server in a fresh headless browser (own IndexedDB) rather than starting another.
- Writing a file whose text contains `\u0300`-style escapes through the Write tool can store the literal characters instead (invisible combining marks in a regex). Check with `grep -c 'u0300'` after writing such code.
- The HSK 3.0 list's pinyin leaves out apostrophes (`bǎoān`) and writes erhua as `r5`; CC-CEDICT spaces syllables and marks neutral tones differently (`bái tiān` vs `báitian`). `repairPinyin` and `toneless` matching (`src/domain/pinyin.ts`, used by `scripts/lib/hskData.ts`) handle both at build time.
- A precomposed ü with a tone mark (`ǚ`, `ǜ`) is one code point after NFC, so `/ü/` misses it. Map ü in NFD (`u\u0308`) before stripping marks, as `toneless` does; the old build-time `tonelessKey` merged nǚ with nǔ this way.
- Dexie runs every later `upgrade()` on old records, so a v1 upgrade-test fixture also goes through v4's rekey. Fixtures must carry every field a later upgrade reads (`script`, `hanzi`, `pinyin`).
- CC-CEDICT glosses join several senses with `;` inside one item; count senses after splitting on `;`, or a "three meanings" English runs to six.
- A `<select>` (or button) that gets `disabled` in the same render as its own change loses focus to `<body>` in Chromium; keyboard users then lose their place. Keep it enabled and guard the handler (home uses `aria-disabled` plus `useHome`'s `running` ref).
- The HSK source list has wrong readings (便宜 listed as biànyí); CC-CEDICT then supplies the wrong English for it. Spot-check after `data:build` and add fixes to `OVERRIDES`.
- Hanzi Writer's `pauseAnimation()` (and anything that waits for data) **throws synchronously** once the stroke data has failed to load ("Failed to load character data"). `createWriter`'s `dispose` wraps it.
- A Dexie collection from a compound-index `anyOf` (`where("[deckId+cardId]").anyOf(pairs)`) can't be reused: after `toArray()`, `delete()` on the same collection removed only one row (seen with fake-indexeddb; not checked in a browser). Build a fresh collection for each query, as `removeWords` does.
- IndexedDB leaves a record out of an index when the indexed value is null, so `where("introducedAt")` only sees introduced cards. Handy for today's new-word count; don't use it to find new words.
- CC-CEDICT writes erhua as its own syllable (`yi1 dian3 r5`), which `syllables()` can't split; `buildDictionary` joins it on (`yī diǎnr`). It lists proper-noun readings (capitalised: 水 `Shui3`) before common ones, so `readingsOf` puts common readings first.
- `getByLabel(...).getByText("lǎo shī")` also matches visually-hidden label text ("for 老师 lǎo shī"): pass `exact: true`. A pasted word missing from CC-CEDICT becomes a typed draft with blank pinyin, which is skipped, so a test that adds "a word" must pick one the dictionary has (check `public/data/cedict/`).
- A notice shown by a screen that first renders a loading view must sit in the same live-region element across both views (home keeps `{status}` second in `<main>` in every branch); a region that mounts with its text already in it is usually not announced. Unverified with a real screen reader.
- When nearly every writing test fails with `mouse.move` timeouts after minutes, check the machine's load first (a run took 1.7 h under load); the same code passed in 1.5 min once load dropped. Run one test alone on the committed code before suspecting a change.
- CC-CEDICT English reaches the app through two builds: HSK words (complete-hsk-vocabulary's copy, `buildLevel`) and the add-words dictionary (`cedict.txt`, `buildDictionary`). A cleaning rule belongs in `joinMeanings`, which both use; the milestone 5 answer-leak fix went into the dictionary only and the HSK decks kept the leak (spec decision #61).
- Chromium logs a console error for every failed fetch (a deliberate 503 in a test); the `consoleErrors` fixture then fails the test. Filter that one message, as `custom-decks.spec.ts` and `decks.spec.ts` do.
- Playwright's `fill()` focuses an input without a click, so a document-level click handler (the result screen's "tap anywhere to continue") never sees it. A test that a tap inside a form doesn't trigger such a handler must `click()` the field first.
- Hanzi Writer parses colour options itself (`colorStringToVals`): only `#hex` or `rgb()`/`rgba()`. `var(--x)` or `color-mix()` throws "Invalid color", so theme colours must be resolved (`getComputedStyle`) before they reach `createWriter`. Its defaults (`strokeColor #555`, `drawingColor #333`) are near-invisible on a dark background.
- IndexedDB starts a transaction only after every earlier-created transaction with an overlapping scope (readwrite on either side) has finished, even one still waiting. To keep one write in flight in e2e while other reads go on, hold a table only that write uses (`db.holdReviewLogs()` holds `reviewLogs` against Undo).
- Hanzi Writer reads `(options.leniency || 1)`, so a leniency of 0 silently means 1.

## Assumptions

True today, will break later. /handoff raises these when the next step crosses one.
<!-- e.g. "'Today' is the server's local date: fine locally, wrong on a UTC server. Breaks at: deploy." -->

- All learner data lives only in the device's IndexedDB; no server copy. Breaks at: browser storage eviction (Safari, site not installed) or switching devices without export/import.
- Study day is 04:00–04:00 in the device's current time zone. Breaks at: any future sync between devices in different zones.
- Stroke data and dictionary are served same-origin as static files. Breaks at: moving them to a CDN without CORS.
- Data licences (Make Me a Hanzi: Arphic/LGPL; CC-CEDICT: CC BY-SA) are fine for a free personal app with attribution. Breaks at: public or paid release.
- Context notes are written by hand-pasting prompts into Claude chats (spec decision #62); no API key anywhere. All 11,034 shipped HSK words have one (`shippedData.test.ts` checks every word). Breaks at: a new HSK word or a changed pinyin (it needs a new chat run, `npm run data:notes -- prompts`), or a deck activated before the notes ship: its cards keep no note (decision #64, no backfill).
- Context notes are keyed by shipped pinyin (`simplified|pinyin`). Breaks at: an override or source update that changes a word's pinyin: its note is orphaned (`data:build` warns, `shippedData.test.ts` fails) until re-keyed.
- A card's English and note are one per card, so an edit from a custom deck's word list also changes the card in every other deck that has it (an HSK deck included); the form doesn't say so. Breaks at: a learner who wants deck-specific wording.
- Some HSK notes state the word's length or register ("two characters", "four-character idiom"), a hint about the answer's shape. Breaks at: a prompt mode meant to give no structural hints.
- A chat reply's notes are checked only for form (length, no Chinese characters, pinyin or square brackets), not for sense. Breaks at: a wrong or misleading note; spot-check a sample after each import, and learners can edit it.
- **Unverified:** Hanzi Writer's touch handling works with finger and Apple Pencil on a real iPad/iPhone (Safari), with no scrolling or zoom over the grid. Only desktop Chromium mouse input has been tested. Breaks at: first real-device session; check before milestone 7.
- Stroke files are copied from the `hanzi-writer-data` devDependency into `public/strokes/` (gitignored, ~9,500 files, ~47 MB) by `predev`/`prebuild` and the e2e web server command. Breaks at: a deploy step that runs `vite build` without `npm run build`, or a precache (milestone 7) that tries to cache every file instead of HSK characters only.
- Review cards are due before the end of the 04:00 study day; learning cards only by the clock (plus learn-ahead). FSRS review intervals are at least a day, so a card reviewed today never comes due again today. Breaks at: FSRS settings with sub-day review intervals.
- A session pulls forward any (re)learning card due within 20 min (`LEARN_AHEAD_MS`, spec decision #45), after the due reviews and new words (decision #52); ts-fsrs's default steps (Again 1 min, Hard 6, Good 10) mean a new word comes up twice in its first session. Home's counts do not learn ahead. Breaks at: changing ts-fsrs `learning_steps`.
- The character table (`public/data/characters.json`, ~490 KB, ~160 KB gzipped) is fetched whole the first time a result screen shows. Breaks at: a slow first result screen on a poor connection before milestone 7 precaches it.
- `syllables()` needs standard pinyin with tone marks and apostrophes before a, o, e syllables inside a word (erhua "r" for 儿 is handled); anything else shows uncoloured. All 11,034 built-in HSK words split (build report: `unsplitPinyin 0`); CC-CEDICT pinyin goes through `fromNumbered` and `repairPinyin` at build time, and 8 distinct dictionary readings (vowelless 呒 ḿ, 呣, 姆妈, 哼 hng; 儿 r) still don't split (`shippedData.test.ts`); they are saved as shipped and show uncoloured. Typed pinyin for words the dictionary lacks must split before it is saved. Breaks at: pinyin entered anywhere else without that check (milestone 6's English/note editing doesn't touch pinyin).
- Undo is one level, held in memory: leaving the session or reloading drops it.
- The Undo-race e2e test (`e2e/result.spec.ts`, "a word skipped while Undo is saving…") relies on `undoReview` and `loadDueQueue` each being one IndexedDB transaction, for its ordering and its barrier. Breaks at: splitting either into several transactions; the test could then pass without exercising the race.
- Undo's "latest review of this card" check sorts by `reviewedAt` from the device clock. Breaks at: a clock change mid-session, or importing logs from a device with clock skew (milestone 7).
- `loadDueQueue` reads learned cards due by the end of the study day as objects, new cards as keys only (`[fsrs.state+fsrs.due]`), and every link of the active decks (~11k small objects with all HSK decks on), once per word load; it fetches only the new cards it chooses. Breaks at: a large review backlog after a break (thousands of due cards read per word); then the session should hold its queue instead of reloading it.
- Card identity is `script|hanzi|pinyinKey(pinyin)` (spec decision #56, schema v4): spacing, case, apostrophes and hyphens are ignored, and tone marks count. Lowercasing merges a proper noun with a common word of the same hanzi and tones (none in the HSK data: 0 collisions per script). Breaks at: a custom deck that holds such a pair, or numbered pinyin keyed without `fromNumbered` (`lao3shi1` ≠ `lǎoshī`).
- Schema upgrades call live domain code: v4's rekey uses today's `cardKey`. Breaks at: any later change to `pinyinKey`, which needs its own schema version to rekey databases already at v4.
- A key collision during a rekey upgrade aborts it and leaves the database unopenable (home shows its load error; no recovery UI). Custom decks can't create such pairs today: `cardKey` already lowercases, so "Shuǐ" and "shuǐ" are one card. Breaks at: a future rekey that makes two current keys equal.
- `fromNumbered` marks m or n in vowelless syllables (ng2 → ńg) so 嗯's readings stay distinct, and reads v as ü only after l or n. Such words can't be split by `syllables()` and show uncoloured. Pasted lines with Latin letters (V領) are rejected as not Chinese, so this only affects dictionary rows.
- Home's counts are read when home mounts and after each action, so a home screen left open past 04:00 shows the previous study day's counts. Breaks at: leaving the PWA open overnight (refresh on focus/visibility, or on a timer at the day boundary).
- Every queue read scans the keys of all New cards (up to ~22k with every HSK deck in both scripts), active or not. Breaks at: very large custom decks; then index by deck or hold the queue in the session.
- HSK new words get a fixed due time per level and list position (`hskNewWordDue`, from 2000-01-01), so levels come in order however they're activated; custom decks' new words are due at creation, after all HSK words. Each deck has its own new-per-day limit, so this changes order only, not how many. Breaks at: a feature that reads `fsrs.due` of a new card as a real date.
- English for 36 HSK words falls back to the list's own (noisier) meaning; 224 came from a reading matched only without tones (build report `tonelessMatch`), and about 380 CC-CEDICT glosses are over 80 characters. Wrong source data is fixed in `OVERRIDES` (`scripts/lib/hskOverrides.ts`, 17 words so far, e.g. 便宜 piányi "cheap"). Senses naming another reading ("also pr. [qǐ lái]") are dropped in `joinMeanings` (milestone 6). Breaks at: a long or wrong gloss; learners can now edit a card's English.
- Browser floor is Vite 8's default build target (`baseline-widely-available`: Safari/iOS 16.4, Chrome 111); `vite.config.ts` sets no `build.target`. Breaks at: an older iPad that can't update past iOS 15.
- The writing screen reserves a fixed 380 px outside the grid (`CHROME_HEIGHT` in `StudyScreen.tsx`, measured at 1280×720 with a new word's intro line). Breaks at: anything added above or below the grid (e.g. milestone 6's editable English); `e2e/screenshots.spec.ts` checks Leave is fully on screen. Reviews pay for the intro line too (a 340 px grid at 720 px high), so the grid doesn't change size between new and learned words.
- The new-word intro creates three writers per character (watch, trace, write), each fetching its stroke file; fine with the HTTP cache or the service worker's precache. Breaks at: non-HSK characters offline before first use (AC19), or `loadStrokeData` doing anything costly per call.
- The intro step line's `aria-live` region mounts with each new word, so screen readers likely announce step changes but not a word's first step (the grid's name carries it). Unverified with a real screen reader.
- Review-flow e2e tests seed learned words (`db.seed({ reviews: true })`, each with a week-old review) and read this session's logs with `db.sessionLogs()` (last 24 h). Breaks at: a test that runs the clock back more than six days.
- Every card has at least one DeckCard: `removeWords` and `deleteDeck` delete a card when its last link goes, and nothing else makes cards outside a deck. Breaks at: an import (milestone 7) or a bug that leaves a card with no deck; it would never show up in Study and nothing would clean it up.
- Adding words reads all of the deck's links and holds one read-write transaction for the whole list. Breaks at: decks of many thousands of words (an import, milestone 7); then add in batches.
- The add-words dictionary is CC-CEDICT as cached in `.data-cache/cedict.txt` on the day it was downloaded (2026-12-11); `npm run data:build` reuses that copy until it is deleted. Breaks at: wanting newer entries (delete the cache and rebuild; the shipped-data tests check the result).
- Looking up pasted words fetches the character table (~160 KB gzipped) and one ~150 KB shard per distinct first character, same-origin. Breaks at: offline before first use (milestone 7 precache: decide whether to precache shards or cache on first use, spec #41), or pasting hundreds of words with different first characters (up to all 64 shards, ~10 MB).
- Dictionary English is cleaned at build time (`englishOf` in `scripts/lib/cedict.ts`): cross-references lose their pinyin (`會水|会水[hui4 shui3]` → `会水`), an erhua variant takes the English of the word it varies, and senses that contain the word itself are dropped (a reading left with none is left out, e.g. 行 héng). About 7.4k of 113k glosses still name other hanzi (e.g. "(cf. 老师)"), which can hint at the answer. Breaks at: prompts in English for custom words whose gloss names a related word; milestone 6 can edit them.
- A pasted word is looked up in the deck's script; if the dictionary has it only in the other script, the line is rejected ("Simplified characters: this deck is traditional"), not offered for typing by hand. A word in neither script can still be typed by hand, in whatever characters were pasted. Breaks at: pasting rare words from a mixed-script source (they may become cards in the wrong script).
- Saving pasted words requires the text on screen to equal the text last looked up (`usePasteDrafts`), so the words saved are always the words shown.
- New-deck and edit-deck screens hold their state in memory; leaving them (or a reload) drops pasted words and unsaved edits. Breaks at: long paste sessions on a phone that evicts the page.
- Session progress (`src/domain/session.ts`: position, summary, Undo's bookkeeping) is in memory only and restarts from zero on remount or reload. Breaks at: the spec's "device sleeps mid-session, resumes from the current word" if iOS evicts the page.

## Decisions

One line each: date, decision, why. Only decisions worth remembering.

- 2026-12-10: Vite + React + TS + Dexie + ts-fsrs + Hanzi Writer + vite-plugin-pwa (spec decision #20). Static offline PWA, no server.
- 2026-12-10: Kept the scaffold's oxlint instead of adding ESLint: it's the official create-vite default, fast, and covers React hooks rules.
- 2026-12-10: Card keeps its FSRS state as one nested `fsrs` object, exactly ts-fsrs's `Card` (indexed as `fsrs.due`), rather than the spec's flattened field list: no mapping code, and ReviewLog.before is the same shape for undo.
- 2026-12-10: A grade is saved as soon as the last character is written (milestone 1 has no result screen); card update and ReviewLog share one Dexie transaction.
- 2026-12-11: From milestone 2, nothing is saved until the learner confirms a grade on the result screen. Undo deletes the log and restores `ReviewLog.before` in one transaction, and only the card's latest review can be undone.
- 2026-12-11: What is due is decided in one pure function, `dueQueue` (`src/domain/queue.ts`), fed by `loadDueQueue`; both the session and home use it. A card in several active decks is studied from the first by deck id. Milestone 3 adds study day, new-per-day and reviews-before-new there (architecture review 2026-12-11, #1).
- 2026-12-11: One module for decks and their words, `src/db/decks.ts`: a card exists while at least one DeckCard points to it, so `removeWords` and `deleteDeck` delete orphaned cards with their logs; adding a word links the card that already has its key. HSK activation and the sample seed build on `createDeck` (architecture review 2026-12-11-m4, #1).
- 2026-12-11: Session bookkeeping (position, summary, undo, skipped words) is a pure immutable module, `src/domain/session.ts`; React hooks hold only I/O and state (architecture review 2026-12-11, #2).
- 2026-12-11: Milestone 3 data: HSK lists, English and character data are generated by `npm run data:build` and committed (`public/data/`, ~1.4 MB); stroke files are copied from the `hanzi-writer-data` package at dev/build time, not committed. CC-CEDICT moves to milestone 5 (spec #48).
- 2026-12-11: The queue is three groups (due, new within limits, learn-ahead; spec #51, #52). New words are chosen on ids by `chooseNewWords`, so the db layer reads only the cards it introduces; home counts new words without reading any card.
- 2026-12-11: One Hanzi Writer seam, `createWriter` (`src/features/writing/writer.ts`): stroke loading, speeds, outline colour, a `loaded` promise that also settles on failure, and `dispose`. Quiz, replay and the intro animation all use it (architecture review 2026-12-11, #3).
- 2026-12-11: New-word intro (milestone 4): the step per character is a pure model (`src/domain/intro.ts`); `WordWriting` keeps only from-memory results, so tracing can never reach the grade. Watch is `StrokeAnimation`; trace is `CharacterQuiz` with `step="trace"` (outline on, no Hint/Reveal).
- 2026-12-11: Canonical pinyin (architecture review 2026-12-11-m4 #2, spec decision #56): `cardKey` uses `pinyinKey`; the card keeps its pinyin as written for display. Dexie v4 recomputes every key; the unique index fails the upgrade if two cards would merge. One `toneless` for the result screen's character readings and the data build.
- 2026-12-11: Context notes and editing (milestone 6): notes are data (`scripts/data/context-notes.json`) merged by `data:build`, not code; the chat round trip is a script with pure, tested logic (`scripts/lib/contextNotes.ts`). Edits go through one seam, `updateCardText` (`src/db/cards.ts`), checked by `cardTextErrors` (`src/domain/card.ts`), and one form, `CardTextForm` (`src/components/`), used by the result screen and a deck's word list.
- 2026-12-11: Custom decks (milestone 5): CC-CEDICT ships as 64 shards (spec #57) built by `scripts/lib/cedict.ts`; pinyin is converted and repaired at build time, so the browser stores dictionary pinyin as shipped. Paste rules are pure (`src/domain/paste.ts`: parse → draft → `toWords`), and the screens hold only state and I/O. A deck's words and their sharing come from `deckWords`; deleting counts the words that lose progress from it.
- 2026-12-13: `useStudySession` counts screen changes (`generation`): `show()` and each load bump it, and a load shows its word only if the count hasn't moved since it started (architecture review 2026-12-13 #4). Undo stays visible while a load runs, so it doesn't flicker on every word; the guard alone fixes the race.
- 2026-12-10: E2E harness translated from the Next.js + SQLite reference: "fresh temp database per run" becomes a fresh IndexedDB per browser context, plus an automatic fixture that resets it through the app's own code (`window.__e2e`, in a separate `dist-e2e` build).
