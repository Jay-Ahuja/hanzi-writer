/**
 * Room the writing screen needs outside the grid: prompt card (with a new word's intro line),
 * slots, Hint/Reveal and Undo/Leave. Measured at 1280×720; checked by e2e/screenshots.spec.ts.
 */
const CHROME_HEIGHT = 380;

/** Grid side: as large as the screen allows, leaving room for the prompt and slots. */
export function gridSize(): number {
  return Math.round(Math.max(200, Math.min(480, window.innerWidth - 32, window.innerHeight - CHROME_HEIGHT)));
}
