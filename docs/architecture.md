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
- `src/components/`: presentational UI (no data access).
- `src/features/<flow>/`: screens and their hooks (writing, home, decks, …).
- `src/domain/`: pure logic (grading, pinyin, the due queue in `queue.ts`, session bookkeeping in `session.ts`; later study day and new-per-day), unit-tested without a browser.
- `src/db/`: Dexie schema (`db.ts`), repositories (`reviews.ts` saves and undoes reviews; `queue.ts` loads the due queue and home's summary), sample data (`seed.ts`).
- `src/dev/testHooks.ts`: `window.__e2e` (seed/reset) and the `/?seed` dev shortcut. Only bundled when `import.meta.env.DEV` or `VITE_E2E=1`.
- `e2e/`: Playwright specs, `fixtures.ts` (automatic db reset + console-error check), `teardown.ts`.
- `scripts/`: Node scripts (`seed.mts`; later the HSK/CC-CEDICT data build and the context-note generator).
- `public/`: static files served as-is (later stroke data, word lists, dictionary).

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

## Assumptions

True today, will break later. /handoff raises these when the next step crosses one.
<!-- e.g. "'Today' is the server's local date: fine locally, wrong on a UTC server. Breaks at: deploy." -->

- All learner data lives only in the device's IndexedDB; no server copy. Breaks at: browser storage eviction (Safari, site not installed) or switching devices without export/import.
- Study day is 04:00–04:00 in the device's current time zone. Breaks at: any future sync between devices in different zones.
- Stroke data and dictionary are served same-origin as static files. Breaks at: moving them to a CDN without CORS.
- Data licences (Make Me a Hanzi: Arphic/LGPL; CC-CEDICT: CC BY-SA) are fine for a free personal app with attribution. Breaks at: public or paid release.
- The context-note script needs an API key in a local .env, only when it is run. Breaks at: running it in CI.
- **Unverified:** Hanzi Writer's touch handling works with finger and Apple Pencil on a real iPad/iPhone (Safari), with no scrolling or zoom over the grid. Only desktop Chromium mouse input has been tested. Breaks at: first real-device session; check before milestone 7.
- Stroke data exists only for the 10 seed characters (copied from `hanzi-writer-data`, Arphic licence in `public/strokes/ARPHICPL.TXT`). Breaks at: any other word. Milestone 3 replaces it with the data pipeline.
- "Due" is `fsrs.due <= now`, not the 4 am study day yet. Breaks at: milestone 3 (AC9).
- A session pulls forward any (re)learning card due within 20 min (`LEARN_AHEAD_MS`, spec decision #45); ts-fsrs's default steps (Again 1 min, Hard 6, Good 10) mean a new word comes up twice in its first session, each time at a new position. Home's due count does not learn ahead. Breaks at: changing ts-fsrs `learning_steps`, or milestone 3's queue builder, which must keep learn-ahead for cards seen in the session.
- Character breakdown data (meaning, pinyin, radical) exists only for the 10 seed characters (`src/data/characters.ts`); others show "No details for this character yet." Breaks at: milestone 3, which must build it for every character.
- `syllables()` needs standard pinyin with tone marks and apostrophes before a, o, e syllables inside a word (erhua "r" for 儿 is handled); anything else shows uncoloured. Breaks at: milestone 3 if the HSK list or CC-CEDICT gives numbered or apostrophe-less pinyin (convert at build time).
- Undo is one level, held in memory: leaving the session or reloading drops it.
- Undo's "latest review of this card" check sorts by `reviewedAt` from the device clock. Breaks at: a clock change mid-session, or importing logs from a device with clock skew (milestone 7).
- `loadDueQueue` (`src/db/queue.ts`) reads every candidate card (due, plus learning cards in the learn-ahead window) as full objects, their links in one `anyOf` query and all decks, once per word load. New cards are due from creation, so with all HSK decks active that is still ~11k card objects per word (no longer ~11k queries). Breaks at: milestone 3 with HSK decks; new-per-day limits will shrink the candidates, or the session should hold its queue instead of reloading it.
- Browser floor is Vite 8's default build target (`baseline-widely-available`: Safari/iOS 16.4, Chrome 111); `vite.config.ts` sets no `build.target`. Breaks at: an older iPad that can't update past iOS 15.
- Session progress (`src/domain/session.ts`: position, summary, Undo's bookkeeping) is in memory only and restarts from zero on remount or reload. Breaks at: the spec's "device sleeps mid-session, resumes from the current word" if iOS evicts the page.

## Decisions

One line each: date, decision, why. Only decisions worth remembering.

- 2026-12-10: Vite + React + TS + Dexie + ts-fsrs + Hanzi Writer + vite-plugin-pwa (spec decision #20). Static offline PWA, no server.
- 2026-12-10: Kept the scaffold's oxlint instead of adding ESLint: it's the official create-vite default, fast, and covers React hooks rules.
- 2026-12-10: Card keeps its FSRS state as one nested `fsrs` object, exactly ts-fsrs's `Card` (indexed as `fsrs.due`), rather than the spec's flattened field list: no mapping code, and ReviewLog.before is the same shape for undo.
- 2026-12-10: A grade is saved as soon as the last character is written (milestone 1 has no result screen); card update and ReviewLog share one Dexie transaction.
- 2026-12-11: From milestone 2, nothing is saved until the learner confirms a grade on the result screen. Undo deletes the log and restores `ReviewLog.before` in one transaction, and only the card's latest review can be undone.
- 2026-12-11: What is due is decided in one pure function, `dueQueue` (`src/domain/queue.ts`), fed by `loadDueQueue`; both the session and home use it. A card in several active decks is studied from the first by deck id. Milestone 3 adds study day, new-per-day and reviews-before-new there (architecture review 2026-12-11, #1).
- 2026-12-11: Session bookkeeping (position, summary, undo, skipped words) is a pure immutable module, `src/domain/session.ts`; React hooks hold only I/O and state (architecture review 2026-12-11, #2).
- 2026-12-10: E2E harness translated from the Next.js + SQLite reference: "fresh temp database per run" becomes a fresh IndexedDB per browser context, plus an automatic fixture that resets it through the app's own code (`window.__e2e`, in a separate `dist-e2e` build).
