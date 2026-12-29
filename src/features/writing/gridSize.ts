/**
 * Room the writing screen needs outside the grid: prompt card (with a new word's intro line),
 * slots, Hint/Reveal and Undo/Leave. Measured at 1280×720; checked by e2e/screenshots.spec.ts.
 */
const CHROME_HEIGHT = 380;

/** Grid side: as large as the screen allows, leaving room for the prompt and slots. */
export function gridSize(): number {
  return Math.round(Math.max(200, Math.min(480, window.innerWidth - 32, window.innerHeight - CHROME_HEIGHT)));
}

/**
 * Room the result screen needs outside its characters: the progress bar, the word, each character's
 * details and the grades. Checked by e2e/result-layout.spec.ts.
 */
const RESULT_CHROME_HEIGHT = 435;
/** From this width the grades float this far above the window's foot (`.feedback`'s media query). */
const WIDE = 672;
const WIDE_FOOT = 16;
/** Between characters side by side; the `gap` of `.breakdown-columns` (1rem). */
const COLUMN_GAP = 16;
/** Narrower than this, a character's meaning no longer fits under it. */
const MIN_COLUMN = 130;

export interface ResultLayout {
  /** Side by side, each with its details under it; or one per row, with its details beside it. */
  columns: boolean;
  /** Each character's grid side in CSS pixels. */
  size: number;
}

/** How large a word's characters can be on the result screen, all of them in view if they fit. */
export function resultLayout(count: number, viewport: { width: number; height: number }): ResultLayout {
  const width = Math.min(viewport.width, 640) - 40; // .app's column and padding
  const column = Math.floor((width - COLUMN_GAP * (count - 1)) / count);
  if (column < MIN_COLUMN) return { columns: false, size: 80 };
  const height = viewport.height - RESULT_CHROME_HEIGHT - (viewport.width >= WIDE ? WIDE_FOOT : 0);
  return { columns: true, size: Math.max(120, Math.min(480, column, height)) };
}
