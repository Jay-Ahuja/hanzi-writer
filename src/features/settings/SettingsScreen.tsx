import { useEffect, useRef, useState } from "react";
import type { HanziDb, Strictness } from "../../db/db.ts";
import { STRICTNESS_LABEL, STRICTNESS_LEVELS } from "../../domain/settings.ts";
import { useSettings } from "./useSettings.ts";

const STRICTNESS_HINT: Record<Strictness, string> = {
  strict: "strokes must follow the target closely",
  normal: "Hanzi Writer's usual tolerance",
  lenient: "accepts rougher strokes, e.g. with a finger on a phone",
};

/** Settings (spec Flow 4): stroke strictness. Changes save as soon as they're chosen. */
export function SettingsScreen({ db, onDone }: { db: HanziDb; onDone(): void }) {
  const { settings, loadError, retry, change } = useSettings(db);
  const [status, setStatus] = useState("");
  const [saveError, setSaveError] = useState<string | null>(null);
  // The strictness just chosen, shown checked while it saves; dropped (back to the saved one) after.
  const [choosing, setChoosing] = useState<Strictness | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headingRef.current?.focus(), []);

  async function chooseStrictness(s: Strictness) {
    setStatus("");
    setChoosing(s);
    const error = await change({ strictness: s });
    setChoosing(null);
    setSaveError(error && `Couldn't save the strictness (${error}). Try again.`);
    if (!error) setStatus(`Stroke strictness: ${STRICTNESS_LABEL[s]}.`);
  }

  return (
    <main className="app settings">
      <h1 tabIndex={-1} ref={headingRef}>
        Settings
      </h1>
      <p role="status" className="notice">
        {status}
      </p>
      {saveError && (
        <p role="alert" className="notice notice-error">
          {saveError}
        </p>
      )}
      {loadError && !settings ? (
        <div className="study-row">
          <p role="alert" className="notice notice-error">
            Couldn't read your settings: {loadError}
          </p>
          <button type="button" onClick={() => void retry()}>
            Try again
          </button>
        </div>
      ) : !settings ? (
        <p aria-busy="true">Loading…</p>
      ) : (
        <fieldset className="field">
          <legend>Stroke strictness</legend>
          {STRICTNESS_LEVELS.map((s) => (
            <label key={s} className="radio">
              <input
                type="radio"
                name="strictness"
                value={s}
                checked={(choosing ?? settings.strictness) === s}
                onChange={() => void chooseStrictness(s)}
              />
              {STRICTNESS_LABEL[s]}: {STRICTNESS_HINT[s]}
            </label>
          ))}
        </fieldset>
      )}
      <div className="actions">
        <button type="button" onClick={onDone}>
          Back
        </button>
      </div>
    </main>
  );
}
