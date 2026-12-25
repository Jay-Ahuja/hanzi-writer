/** A rounded progress bar. Decorative: the same numbers are always written next to it. */
export function Meter({ value, max }: { value: number; max: number }) {
  const part = max > 0 ? Math.min(1, value / max) : 0;
  return (
    <span className="meter" aria-hidden="true">
      <span className="meter-fill" style={{ width: `${100 * part}%` }} />
    </span>
  );
}
