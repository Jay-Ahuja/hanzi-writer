import type { Settings, Strictness, WritingMode } from "../db/db.ts";
import type { Tolerance } from "./recognition.ts";

export const STRICTNESS_LEVELS: readonly Strictness[] = ["strict", "normal", "lenient"];
export const WRITING_MODES: readonly WritingMode[] = ["freehand", "strokes"];

export const DEFAULT_SETTINGS: Settings = {
  strictness: "normal",
  writingMode: "freehand",
  lastExportAt: null,
};

/**
 * The tolerance passed to Hanzi Writer as `leniency` (AC20). Normal is the library's own default
 * (1); its distance and shape thresholds scale with it. Never 0: Hanzi Writer reads
 * `options.leniency || 1`, so 0 would silently mean normal.
 */
export function leniencyFor(strictness: Strictness): number {
  return { strict: 0.7, normal: 1, lenient: 1.5 }[strictness];
}

/**
 * How close freehand ink must come to the character (`Recognizer.matches`). Tuned on real
 * handwriting (spec decision #80).
 */
export function toleranceFor(strictness: Strictness): Tolerance {
  return {
    strict: { margin: 1, maxCost: 0.62, maxGapRatio: 2 },
    normal: { margin: 1.1, maxCost: 0.65, maxGapRatio: 2.5 },
    lenient: { margin: 1.2, maxCost: 0.66, maxGapRatio: 3 },
  }[strictness];
}

/** Labels for the settings screen. */
export const STRICTNESS_LABEL: Record<Strictness, string> = {
  strict: "Strict",
  normal: "Normal",
  lenient: "Lenient",
};

export const WRITING_MODE_LABEL: Record<WritingMode, string> = {
  freehand: "Freehand",
  strokes: "Stroke by stroke",
};

/** What the export reminder needs to know. */
export interface ExportStatus {
  lastExportAt: Date | null;
  /** Any review saved: there is progress to lose. */
  hasReviews: boolean;
}

/** Days after the last export before home reminds again (spec: storage eviction). */
export const EXPORT_REMINDER_DAYS = 7;

/**
 * Whether home should remind the learner to export: "never" (reviews saved, no export yet),
 * "old" (last export more than 7 days ago, or in the future) or null. With no reviews there is nothing to lose.
 */
export function exportReminderDue(
  { lastExportAt, hasReviews }: ExportStatus,
  now: Date,
): "never" | "old" | null {
  if (!hasReviews) return null;
  if (!lastExportAt) return "never";
  const age = now.getTime() - lastExportAt.getTime();
  // A time in the future (a clock that was ahead) can't be trusted: remind rather than stay silent.
  return age < 0 || age > EXPORT_REMINDER_DAYS * 24 * 60 * 60 * 1000 ? "old" : null;
}
