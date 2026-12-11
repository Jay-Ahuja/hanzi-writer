import type { HanziDb } from "../db/db.ts";
import { reset, seed } from "../db/seed.ts";

/** Hooks e2e tests call through `window.__e2e`. Only bundled in dev and e2e builds. */
export interface E2eHooks {
  seed(): Promise<void>;
  reset(): Promise<void>;
}

declare global {
  interface Window {
    __e2e?: E2eHooks;
  }
}

export async function installTestHooks(db: HanziDb): Promise<void> {
  window.__e2e = { seed: () => seed(db), reset: () => reset(db) };
  // Dev convenience: open /?seed to load sample data.
  const url = new URL(window.location.href);
  if (url.searchParams.has("seed")) {
    await seed(db);
    url.searchParams.delete("seed");
    window.history.replaceState(null, "", url);
  }
}
