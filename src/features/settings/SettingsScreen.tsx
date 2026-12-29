import { useEffect, useRef, useState } from "react";
import { ConfirmRow } from "../../components/ConfirmRow.tsx";
import { Icon } from "../../components/Icon.tsx";
import { ScreenHeader } from "../../components/ScreenHeader.tsx";
import type { HanziDb, Strictness, WritingMode } from "../../db/db.ts";
import type { Backup, BackupSummary } from "../../domain/backup.ts";
import {
  STRICTNESS_LABEL,
  STRICTNESS_LEVELS,
  WRITING_MODE_LABEL,
  WRITING_MODES,
} from "../../domain/settings.ts";
import { SettingRadios } from "./SettingRadios.tsx";
import { useSettings } from "./useSettings.ts";
import { voiceStopsMusic } from "../writing/deviceVoice.ts";

const STRICTNESS_HINT: Record<Strictness, string> = {
  strict: "Your writing must follow the character closely, with no strokes joined",
  normal: "The usual tolerance",
  lenient: "Accepts rougher writing, e.g. with a finger on a phone",
};

const WRITING_MODE_HINT: Record<WritingMode, string> = {
  freehand: "Write the whole character as on paper, then check it",
  strokes: "Each stroke is checked as you draw it, in order",
};

/** "Say words automatically" as the two options of a radio group. */
const AUTOPLAY_OPTIONS = ["on", "off"] as const;
const AUTOPLAY_LABEL = { on: "On", off: "Off" };
const AUTOPLAY_HINT = {
  on:
    "Say words automatically: a new word as it appears, and every word once you've written it" +
    (voiceStopsMusic()
      ? ". A word without a recording waits for a tap on its speaker button, because saying it can stop your music"
      : ""),
  off: "Say a word only when you tap its speaker button",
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
 * Settings (spec Flows 4 and 5; spec 02 Flow 3): writing mode, strictness and whether words are said
 * automatically, saved as soon as they're chosen, and backup:
 * export everything to a dated file, or import one, which replaces all data after a confirm.
 */
export function SettingsScreen({ db, focus, onAbout, onImported }: Props) {
  const { settings, loadError, retry, change, exportBackup, readFile, importBackup } = useSettings(db);
  const [status, setStatus] = useState("");
  const [error, setError] = useState<string | null>(null);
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
          <SettingRadios
            name="writingMode"
            legend="Writing"
            options={WRITING_MODES}
            labels={WRITING_MODE_LABEL}
            hints={WRITING_MODE_HINT}
            saved={settings.writingMode}
            onStart={start}
            save={(writingMode) => change({ writingMode })}
            onSaved={(label) => setStatus(`Writing: ${label}.`)}
            onFailed={(why) => setError(`Couldn't save the writing mode (${why}). Try again.`)}
          />
          <SettingRadios
            name="strictness"
            legend="Strictness"
            options={STRICTNESS_LEVELS}
            labels={STRICTNESS_LABEL}
            hints={STRICTNESS_HINT}
            saved={settings.strictness}
            onStart={start}
            save={(strictness) => change({ strictness })}
            onSaved={(label) => setStatus(`Strictness: ${label}.`)}
            onFailed={(why) => setError(`Couldn't save the strictness (${why}). Try again.`)}
          />
          <SettingRadios
            name="autoplay"
            legend="Audio"
            options={AUTOPLAY_OPTIONS}
            labels={AUTOPLAY_LABEL}
            hints={AUTOPLAY_HINT}
            saved={settings.autoplay ? "on" : "off"}
            onStart={start}
            save={(choice) => change({ autoplay: choice === "on" })}
            onSaved={(label) => setStatus(`Say words automatically: ${label}.`)}
            onFailed={(why) => setError(`Couldn't save the audio setting (${why}). Try again.`)}
          />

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
