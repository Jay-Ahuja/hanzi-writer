import { useRef, useState, type PointerEvent } from "react";
import type { Point } from "../../domain/recognition.ts";

interface Active {
  id: number;
  type: string;
  points: Point[];
}

const prevent = (e: Event) => e.preventDefault();

/**
 * Keeps touches on the element from the browser's own gestures; pointer events still arrive. In
 * Safari on an iPad two quick strokes are otherwise a double tap, which selects the nearest text on
 * the page and takes the stroke away; `touch-action` and `user-select` on the element don't stop
 * that. Added by hand because React's touch listeners are passive and can't cancel.
 */
function keepTouches(element: Element | null) {
  if (!element) return;
  element.addEventListener("touchstart", prevent, { passive: false });
  element.addEventListener("touchmove", prevent, { passive: false });
  return () => {
    element.removeEventListener("touchstart", prevent);
    element.removeEventListener("touchmove", prevent);
  };
}

/**
 * Strokes drawn on an element with a pen, finger or mouse: one at a time, from pointer down to up.
 * A pen beats a resting palm: it takes over from a touch already drawing, and once a pen has been
 * used touches are ignored, until the component is mounted again (the next character).
 */
export function usePen(enabled: boolean, onStroke: (stroke: Point[]) => void) {
  // The one stroke being drawn. Set on pointer down, cleared on up, cancel or a pen taking over;
  // any other pointer meanwhile is ignored. A ref, since moves come faster than renders.
  const active = useRef<Active | null>(null);
  const penUsed = useRef(false);
  const [stroke, setStroke] = useState<Point[] | null>(null);

  function add(e: PointerEvent<Element>, a: Active) {
    const box = e.currentTarget.getBoundingClientRect();
    // Browsers merge fast moves into one event; the points in between keep curves smooth.
    const merged = e.type === "pointermove" ? (e.nativeEvent.getCoalescedEvents?.() ?? []) : [];
    for (const p of merged.length ? merged : [e]) a.points.push([p.clientX - box.left, p.clientY - box.top]);
    setStroke([...a.points]);
  }

  function drop() {
    active.current = null;
    setStroke(null);
  }

  const handlers = {
    onPointerDown(e: PointerEvent<Element>) {
      if (!enabled || e.button !== 0) return;
      if (e.pointerType === "pen") penUsed.current = true;
      else if (e.pointerType === "touch" && penUsed.current) return;
      if (active.current && !(active.current.type === "touch" && e.pointerType === "pen")) return;
      // Keeps the stroke going when it runs off the grid.
      e.currentTarget.setPointerCapture(e.pointerId);
      active.current = { id: e.pointerId, type: e.pointerType, points: [] };
      add(e, active.current);
    },
    onPointerMove(e: PointerEvent<Element>) {
      if (active.current?.id === e.pointerId) add(e, active.current);
    },
    onPointerUp(e: PointerEvent<Element>) {
      const a = active.current;
      if (a?.id !== e.pointerId) return;
      drop();
      onStroke(a.points);
    },
    onPointerCancel(e: PointerEvent<Element>) {
      if (active.current?.id === e.pointerId) drop();
    },
  };

  return {
    /** Put both on the element that is drawn on. */
    ref: keepTouches,
    handlers,
    /** The stroke being drawn, or null. */
    stroke,
    isDown: () => active.current !== null,
    /** Drop the stroke being drawn. Call it before the element goes, since its pointer up won't arrive. */
    cancel: drop,
  };
}
