import { useEffect, useRef, useState } from "react";
import { ConfirmRow } from "../../components/ConfirmRow.tsx";
import { Icon } from "../../components/Icon.tsx";
import { ScreenHeader } from "../../components/ScreenHeader.tsx";
import type { HanziDb, Strictness } from "../../db/db.ts";
import type { Backup, BackupSummary } from "../../domain/backup.ts";
import { STRICTNESS_LABEL, STRICTNESS_LEVELS } from "../../domain/settings.ts";
import { useSettings } from "./useSettings.ts";

const STRICTNESS_HINT: Record<Strictness, string> = {
  strict: "Strokes must follow the target closely",
  normal: "Hanzi Writer's usual tolerance",
  lenient: "Accepts rougher strokes, e.g. with a finger on a phone",
};

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function formatDate(d: Date): string {
  return d.toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** "1 deck, 5 cards, 5 reviews; last review 13 Dec 2026, 10:00." */
function summaryText(s: BackupSummary): string {
  const counts = `${plural(s.decks, "deck")}, ${plural(s.cards, "card")}, ${plural(s.reviews, "review")}`;
  return `${counts}; ${s.lastReviewAt ? `last review ${formatDate(s.lastReviewAt)}` : "no reviews yet"}.`;
}

function message(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

interface Props {
  db: HanziDb;
  /** Where focus starts: the heading, or About when coming back from it. */
  focus?: "about";
  onAbout(): void;
  /** An import replaced the data: to home, with a notice. */
  onImported(notice: string): void;
}

/**
 * Settings (spec Flows 4 and 5): stroke strictness, saved as soon as it's chosen, and backup:
 * export everything to a dated file, or import one, which replaces all data after a confirm.
 */
export function SettingsScreen({ db, focus, onAbout, onImported }: Props) {
  const { settings, loadError, retry, change, exportBackup, readFile, importBackup } = useSettings(db);
  const [status, setStatus] = useState("");
  const [error, setError] = useState<string | null>(null);
  // The strictness just chosen, shown checked while it saves; dropped (back to the saved one) after.
  const [choosing, setChoosing] = useState<Strictness | null>(null);
  // The latest strictness chosen; an earlier save that finishes after it says nothing.
  const latestChoice = useRef<Strictness | null>(null);
  const [exporting, setExporting] = useState(false);
  // A checked backup waiting for the learner's confirm.
  const [pending, setPending] = useState<{ backup: Backup; summary: BackupSummary } | null>(null);
  const [importing, setImporting] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const aboutRef = useRef<HTMLButtonElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  // Counts file choices; a read that finishes after a newer choice is dropped (spec: an action on
  // a derived result is derived again when its input changes).
  const fileChoice = useRef(0);
  const openedOn = useRef(focus);
  useEffect(() => (openedOn.current === "about" ? aboutRef : headingRef).current?.focus(), []);

  function start() {
    setStatus("");
    setError(null);
  }

  async function chooseStrictness(s: Strictness) {
    start();
    setChoosing(s);
    latestChoice.current = s;
    const failure = await change({ strictness: s });
    // A later choice is saving: leave it shown, and say nothing about this one.
    if (latestChoice.current !== s) return;
    latestChoice.current = null;
    setChoosing(null);
    if (failure) setError(`Couldn't save the strictness (${failure}). Try again.`);
    else setStatus(`Stroke strictness: ${STRICTNESS_LABEL[s]}.`);
  }

  async function exportNow() {
    if (exporting) return;
    start();
    setExporting(true);
    try {
      const { fileName, recorded } = await exportBackup();
      setStatus(`Exported ${fileName}.`);
      if (!recorded)
        setError(`Saved ${fileName}, but couldn't record when; the backup reminder may still show.`);
    } catch (e) {
      setError(`Couldn't export a backup (${message(e)}). Try again.`);
    } finally {
      setExporting(false);
    }
  }

  async function chooseFile(input: HTMLInputElement) {
    const file = input.files?.[0];
    // Cleared, so choosing the same file again (after Cancel) is a change too.
    input.value = "";
    if (!file) return;
    const mine = ++fileChoice.current;
    start();
    setPending(null);
    try {
      const result = await readFile(file);
      if (fileChoice.current !== mine) return; // another file was chosen meanwhile
      if (result.ok) setPending({ backup: result.backup, summary: result.summary });
      else setError(`${result.error} Nothing was changed.`);
    } catch (e) {
      if (fileChoice.current !== mine) return;
      setError(`Couldn't read ${file.name} (${message(e)}). Nothing was changed.`);
    }
  }

  async function importNow(p: { backup: Backup; summary: BackupSummary }) {
    if (importing) return;
    start();
    setImporting(true);
    try {
      await importBackup(p.backup);
    } catch (e) {
      setError(`Couldn't import the backup (${message(e)}). Nothing was changed. Try again.`);
      setImporting(false);
      return;
    }
    onImported(
      `Imported the backup: ${plural(p.summary.decks, "deck")}, ${plural(p.summary.cards, "card")}.`,
    );
  }

  return (
    <main className="app settings">
      <ScreenHeader title="Settings" headingRef={headingRef} />
      <p role="status" className="notice">
        {status}
      </p>
      {error && (
        <p role="alert" className="notice notice-error">
          {error}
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
        <>
          <fieldset>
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
                <span>
                  <strong>{STRICTNESS_LABEL[s]}</strong> <span>{STRICTNESS_HINT[s]}</span>
                </span>
              </label>
            ))}
          </fieldset>

          <section aria-labelledby="backup-heading" className="backup">
            <h2 id="backup-heading">Backup</h2>
            <p className="note">
              Your words and progress live only in this browser. Export a backup now and then, and to move to
              another device.
            </p>
            <p className="note">
              {settings.lastExportAt
                ? `Last exported: ${formatDate(settings.lastExportAt)}.`
                : "Never exported."}
            </p>
            <button
              type="button"
              className="row-button"
              aria-disabled={exporting}
              onClick={() => void exportNow()}
            >
              <Icon name="export" />
              Export backup
            </button>
            <label className="row-button file-row">
              <Icon name="import" />
              Import a backup
              <input
                ref={fileRef}
                type="file"
                accept="application/json,.json"
                onChange={(e) => void chooseFile(e.currentTarget)}
              />
            </label>
            {pending && (
              <ConfirmRow
                question="Replace all your data with this backup?"
                confirmLabel="Replace all data"
                opener={fileRef}
                busy={importing}
                onConfirm={() => void importNow(pending)}
                onCancel={() => setPending(null)}
              >
                It has {summaryText(pending.summary)} Everything here now is replaced.
              </ConfirmRow>
            )}
          </section>
        </>
      )}
      <button type="button" className="row-button" ref={aboutRef} onClick={onAbout}>
        About
        <Icon name="forward" />
      </button>
    </main>
  );
}
