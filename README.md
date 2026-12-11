# Hanzi Writer

A personal, offline-first web app for practising handwritten Chinese. You write each word stroke by stroke with a finger or Apple Pencil, every stroke is checked against the real character as you draw, and FSRS schedules the next review. Everything stays on your device.

The full spec is in [docs/specs/01-handwriting-srs.md](docs/specs/01-handwriting-srs.md).

## Run it

Needs Node 22 (`nvm use`).

```sh
npm install                      # also installs the pre-commit hook
npx playwright install chromium  # once, for browser tests
npm run dev                      # http://localhost:5173 (open /?seed for sample data)
```

| Command           | What it does                                      |
| ----------------- | ------------------------------------------------- |
| `npm run check`   | format check, lint, typecheck and unit tests      |
| `npm test`        | unit tests (Vitest)                               |
| `npm run e2e`     | browser tests (Playwright), on a fresh build      |
| `npm run build`   | production build into `dist/`                     |
| `npm run db:seed` | runs the sample-data seed on a brand-new database |
| `npm run format`  | formats everything with Prettier                  |

Built with [jay-ahuja-framework](https://github.com/Jay-Ahuja/jay-ahuja-framework).
