# Architecture

Status: not initialized. Filled by /bootstrap-project.

## Preferred default stack

<!-- Optional. Fill this in once and keep it across projects so bootstrap reuses it.
Example: Next.js (App Router) + TypeScript + Tailwind + shadcn/ui, Postgres via Supabase, Vitest + Playwright, deployed on Vercel. -->

## Stack

## Structure

Main folders and what lives where.

## Data flow

How a request or user action moves through the system.

## Gotchas

Framework or library behaviour that surprised us. Read before UI or framework work. One line each, with the fix.
<!-- e.g. "Next 16 + Cache Components: synchronous DB reads are prerendered into static HTML unless the page awaits connection()." -->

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
