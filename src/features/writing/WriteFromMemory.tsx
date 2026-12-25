import type { Settings } from "../../db/db.ts";
import type { CharacterResult } from "../../domain/grade.ts";
import { leniencyFor, toleranceFor } from "../../domain/settings.ts";
import { CharacterQuiz } from "./CharacterQuiz.tsx";
import { FreehandGrid } from "./FreehandGrid.tsx";

/** The settings that decide how a character is written from memory. */
export type WritingSettings = Pick<Settings, "writingMode" | "strictness">;

interface Props {
  writing: WritingSettings;
  char: string;
  /** Grid side in CSS pixels. */
  size: number;
  label: string;
  onComplete(result: CharacterResult): void;
  onLoadError(char: string): void;
}

/** The from-memory step for one character, in the learner's writing mode. Remount (via `key`) for the next. */
export function WriteFromMemory({ writing: { writingMode, strictness }, ...props }: Props) {
  return writingMode === "freehand" ? (
    <FreehandGrid {...props} tolerance={toleranceFor(strictness)} />
  ) : (
    <CharacterQuiz {...props} leniency={leniencyFor(strictness)} />
  );
}
