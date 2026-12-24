/** Shown in the grid while strokes load; CSS keeps it hidden for the first 300 ms (spec: States). */
export function GridSpinner() {
  return <div className="grid-spinner" aria-hidden="true" />;
}
