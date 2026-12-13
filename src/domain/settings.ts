import type { Settings, Strictness } from "../db/db.ts";

export const STRICTNESS_LEVELS: readonly Strictness[] = ["strict", "normal", "lenient"];

export const DEFAULT_SETTINGS: Settings = { strictness: "normal", lastExportAt: null };

/**
 * The tolerance passed to Hanzi Writer as `leniency` (AC20). Normal is the library's own default
 * (1); its distance and shape thresholds scale with it. Never 0: Hanzi Writer reads
 * `options.leniency || 1`, so 0 would silently mean normal.
 */
export function leniencyFor(strictness: Strictness): number {
  return { strict: 0.7, normal: 1, lenient: 1.5 }[strictness];
}

/** Labels for the settings screen. */
export const STRICTNESS_LABEL: Record<Strictness, string> = {
  strict: "Strict",
  normal: "Normal",
  lenient: "Lenient",
};
