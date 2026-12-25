import { inkFromMedians, type Ink, type Point } from "./recognition.ts";

/**
 * A character's strokes as shipped for recognition (`/strokes/shapes.json`, written by
 * scripts/copy-strokes.mts): per stroke x, y, x, y, … with y down, in units of SHAPE_UNIT, since
 * recognition doesn't need the full detail.
 */
export type Shape = number[][];

const SHAPE_UNIT = 8;

/** From Make Me a Hanzi medians. */
export function toShape(medians: Ink): Shape {
  return inkFromMedians(medians).map((stroke) =>
    stroke.flatMap(([x, y]) => [Math.round(x / SHAPE_UNIT), Math.round(y / SHAPE_UNIT)]),
  );
}

export function fromShape(shape: Shape): Ink {
  return shape.map((flat) => {
    const stroke: Point[] = [];
    for (let i = 0; i < flat.length; i += 2) stroke.push([flat[i], flat[i + 1]]);
    return stroke;
  });
}
