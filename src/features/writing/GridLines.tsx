/** The 田字格 lines behind a writing grid. */
export function GridLines() {
  return (
    <svg className="grid-lines" viewBox="0 0 100 100" aria-hidden="true" preserveAspectRatio="none">
      <line x1="50" y1="0" x2="50" y2="100" />
      <line x1="0" y1="50" x2="100" y2="50" />
      {/* The diagonals stop short of the rounded corners. */}
      <line x1="4" y1="4" x2="96" y2="96" />
      <line x1="96" y1="4" x2="4" y2="96" />
    </svg>
  );
}
