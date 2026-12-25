import type { ReactNode } from "react";
import { Icon } from "../../components/Icon.tsx";
import { Meter } from "../../components/Meter.tsx";

/** The top of a session: leave (✕), how far along it is, and room for one more button (Undo). */
export function SessionBar({
  leaveLabel,
  onLeave,
  done,
  position,
  total,
  children,
}: {
  leaveLabel: string;
  onLeave(): void;
  /** Words finished, of `total`: the bar. */
  done: number;
  /** The word on screen, of `total`: the numbers. */
  position: number;
  total: number;
  children?: ReactNode;
}) {
  return (
    <div className="session-bar">
      <button type="button" className="icon-button" aria-label={leaveLabel} onClick={onLeave}>
        <Icon name="close" />
      </button>
      <Meter value={done} max={total} />
      <span className="session-position">
        {position} / {total}
      </span>
      {children}
    </div>
  );
}
