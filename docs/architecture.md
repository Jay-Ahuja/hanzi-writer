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
- `src/domain/`: pure logic (grading, study day, queue builder), unit-tested without a browser.
- `src/db/`: Dexie schema (`db.ts`), repositories, sample data (`seed.ts`).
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

## Assumptions

True today, will break later. /handoff raises these when the next step crosses one.
<!-- e.g. "'Today' is the server's local date: fine locally, wrong on a UTC server. Breaks at: deploy." -->

- All learner data lives only in the device's IndexedDB; no server copy. Breaks at: browser storage eviction (Safari, site not installed) or switching devices without export/import.
- Study day is 04:00–04:00 in the device's current time zone. Breaks at: any future sync between devices in different zones.
- Stroke data and dictionary are served same-origin as static files. Breaks at: moving them to a CDN without CORS.
- Data licences (Make Me a Hanzi: Arphic/LGPL; CC-CEDICT: CC BY-SA) are fine for a free personal app with attribution. Breaks at: public or paid release.
- The context-note script needs an API key in a local .env, only when it is run. Breaks at: running it in CI.

## Decisions

One line each: date, decision, why. Only decisions worth remembering.

- 2026-12-10: Vite + React + TS + Dexie + ts-fsrs + Hanzi Writer + vite-plugin-pwa (spec decision #20). Static offline PWA, no server.
- 2026-12-10: Kept the scaffold's oxlint instead of adding ESLint: it's the official create-vite default, fast, and covers React hooks rules.
- 2026-12-10: E2E harness translated from the Next.js + SQLite reference: "fresh temp database per run" becomes a fresh IndexedDB per browser context, plus an automatic fixture that resets it through the app's own code (`window.__e2e`, in a separate `dist-e2e` build).
