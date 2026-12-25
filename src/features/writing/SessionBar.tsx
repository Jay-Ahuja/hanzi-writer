import type { ReactNode } from "react";
import { Icon } from "../../components/Icon.tsx";
import { Meter } from "../../components/Meter.tsx";

/** From how many reviews in a row the bar turns gold and says so. */
const SHOW_IN_A_ROW = 3;

/** The top of a session: leave (✕), how far along it is, and room for one more button (Undo). */
export function SessionBar({
  leaveLabel,
  onLeave,
  value,
  max,
  inARow = 0,
  children,
}: {
  leaveLabel: string;
  onLeave(): void;
  /** Words finished, of `max`. The prompt says the same in numbers. */
  value: number;
  max: number;
  inARow?: number;
  children?: ReactNode;
}) {
  const hot = inARow >= SHOW_IN_A_ROW;
  return (
    <div className={hot ? "session-bar session-hot" : "session-bar"}>
      <button type="button" className="icon-button" aria-label={leaveLabel} onClick={onLeave}>
        <Icon name="cross" />
      </button>
      <div className="session-meter">
        {hot && <span className="in-a-row">{inARow} in a row</span>}
        <Meter value={value} max={max} />
      </div>
      {children}
    </div>
  );
}
