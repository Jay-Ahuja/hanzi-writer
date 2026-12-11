import type { PromptMode } from "../db/db.ts";

/** Which parts of a card the prompt shows for a deck's prompt mode (glossary: Prompt mode). */
export function promptParts(mode: PromptMode): { english: boolean; pinyin: boolean } {
  return { english: mode !== "pinyin", pinyin: mode !== "english" };
}

/** Prompt modes as offered in the UI, default first. */
export const PROMPT_MODES: readonly { mode: PromptMode; label: string }[] = [
  { mode: "english+pinyin", label: "English and pinyin" },
  { mode: "english", label: "English only" },
  { mode: "pinyin", label: "Pinyin only" },
];
