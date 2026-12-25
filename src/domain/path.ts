/** Words per step on a deck's path. A display choice only: it doesn't limit what is studied. */
export const PATH_STEP_WORDS = 5;

export interface PathStep {
  /** Zero-based place in the whole path; also decides how far the step sits from the middle. */
  index: number;
  kind: "done" | "current" | "ahead";
}

export interface PathView {
  /** The few steps to draw: up to one done, the current one, and up to two ahead. */
  steps: PathStep[];
  /** Whether the path's end (the trophy) comes right after the last step drawn. */
  end: boolean;
}

/**
 * The part of a deck's path to draw, around the step holding the learner's next new word. A deck
 * whose words are all learned stays on its last step, with the trophy after it.
 */
export function deckPath(words: number, learned: number): PathView {
  const total = Math.max(1, Math.ceil(words / PATH_STEP_WORDS));
  const current = Math.min(total - 1, Math.floor(learned / PATH_STEP_WORDS));
  const first = Math.max(0, current - 1);
  const last = Math.min(total - 1, current + 2);
  const steps: PathStep[] = [];
  for (let index = first; index <= last; index++) {
    steps.push({ index, kind: index < current ? "done" : index === current ? "current" : "ahead" });
  }
  return { steps, end: last === total - 1 };
}

/** Sideways place of each step, in step widths from the middle: the path winds left and right. */
const WIND = [0, -0.6, -0.9, -0.6, 0, 0.6, 0.9, 0.6];

export function pathOffset(index: number): number {
  return WIND[index % WIND.length];
}
