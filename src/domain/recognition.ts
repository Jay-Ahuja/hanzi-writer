/** x and y, y pointing down; any scale, since matching ignores size and place. */
export type Point = readonly [number, number];
/** What the learner drew, or a character's own strokes: one list of points per stroke. */
export type Ink = readonly (readonly Point[])[];

/** How close ink must come to a character (`toleranceFor` in settings.ts). */
export interface Tolerance {
  /** The highest error accepted. */
  maxError: number;
  /** The error may be at most this many times that of what else it could be (`Measure.bestOther`). */
  margin: number;
  /** Refuse fewer strokes than the character has, even if two were only joined. More are always refused. */
  exactStrokes: boolean;
}

/** What `matches` decides on, for tuning. Errors are 0 for a perfect match. */
export interface Measure {
  /** Infinity when the strokes drawn can't be the character's: one too many, or none. */
  error: number;
  /** The same for what else fits best: another character, or this one with a stroke missing. */
  bestOther: number;
}

export interface Recognizer {
  /** Teach it a character, from its strokes in the usual order. */
  add(char: string, strokes: Ink): void;
  has(char: string): boolean;
  /** How many strokes the character has. Throws for a character never added. */
  strokeCount(char: string): number;
  /** Whether the ink is this character, in any stroke order. Throws for a character never added. */
  matches(ink: Ink, char: string, tolerance: Tolerance): boolean;
  measure(ink: Ink, char: string): Measure;
}

// How it works (spec decision #86). The character asked for is known, so the ink is checked against it
// stroke by stroke, not only compared with other characters:
// 1. every stroke drawn is paired with one stroke of the character, in whatever order they were drawn.
//    A stroke too many has no partner, so it is refused. With too few, either some were joined or some
//    are missing: neighbouring strokes of the character are joined up the same way, and that must fit
//    better than leaving strokes out;
// 2. the ink is moved, scaled and slanted onto the character, going by the pairs that fit. Having to go
//    far for that is a mistake too: a character on its side is not written right;
// 3. each stroke is judged on its place, its shape, and its place next to the strokes around it. What
//    counts as far off depends on how steady the rest of the character is;
// 4. the characters most like the ink go through the same: none of them may fit clearly better (未 / 末).

/** Points per stroke, the same distance apart. */
const POINTS = 16;
/** How far matching two strokes may run ahead or behind, in points. */
const BAND = 2;
/** Rounds of pairing strokes and moving the ink; early ones trust badly fitting pairs more. */
const TRUST = [0.064, 0.032, 0.016, 0.008, 0.004];
/** How much scaling and slanting the ink are held back. Without it a straight line (一) has no single best move. */
const KEEP_SCALE = 0.004;
const KEEP_UPRIGHT = 0.01;
/** Strokes about this far apart or less are next to each other. */
const NEXT_TO = 0.12;
/** How many other characters to compare with. */
const RIVALS = 24;

/**
 * What counts as far off, tuned on real handwriting (spec decision #86) so that an error of 1 is the most
 * Normal accepts. Each of these reaches it by itself. Lengths: 1 is the character's longer side.
 */
const PLACE = 0.135;
const NEIGHBOURS = 0.21;
const SHAPE = 0.047;
/** Added to SHAPE for each unit of the stroke's length. */
const SHAPE_PER_LENGTH = 0.02;
/** The average error of the writer's other strokes that makes all of those twice as large. */
const UNSTEADY = 0.029;
/** How far off one stroke is when the others alone say where it belongs, and what their own average error adds. */
const ALONE = 0.52;
const ALONE_UNSTEADY = 2.2;
/** The average error of all strokes. */
const AVERAGE = 0.185;
/** How far the whole ink is turned, slanted or mirrored: degrees, on average along its strokes. */
const TURNED = 18;
/** How much the worst stroke counts over the others: 1 adds them all up, a large number takes only the worst. */
const WORST = 3.2;

const CELLS = 8;
const DIRECTIONS = 8;

/** Make Me a Hanzi medians (y up, 900 at the top) as ink. */
export function inkFromMedians(medians: Ink): Ink {
  return medians.map((stroke) => stroke.map(([x, y]): Point => [x, 900 - y]));
}

/** A stroke as POINTS points: x0, y0, x1, y1, … */
interface Stroke {
  at: Float64Array;
  /** Middle of the points. */
  x: number;
  y: number;
  length: number;
}

interface Template {
  ink: Ink;
  map: Float32Array;
  // Worked out when first needed: most characters never reach a shortlist.
  strokes?: Stroke[];
}

export function createRecognizer(): Recognizer {
  const templates = new Map<string, Template>();

  const strokesOf = (t: Template) => (t.strokes ??= t.ink.map(sample));

  /** The template has at least as many strokes as were drawn. */
  const errorAs = (template: Template, drawn: Stroke[]) =>
    errorOf(
      align(drawn, drawn.length < template.ink.length ? joinUp(drawn, template.ink) : strokesOf(template)),
    );

  /** With fewer strokes than the character: the error if none are joined and the rest were left out. */
  const errorIfMissing = (template: Template, drawn: Stroke[]) =>
    drawn.length < template.ink.length ? errorOf(align(drawn, strokesOf(template))) : Infinity;

  function templateOf(char: string): Template {
    const target = templates.get(char);
    if (!target) throw new Error(`The recognizer doesn't know ${char}`);
    return target;
  }

  function measure(raw: Ink, char: string): Measure {
    const target = templateOf(char);
    const ink = toUnitSize(raw.filter((s) => s.length > 0));
    if (ink.length === 0 || ink.length > target.ink.length) return { error: Infinity, bestOther: Infinity };
    const drawn = ink.map(sample);
    const map = directionMap(ink);
    const counts = [drawn.length, target.ink.length];
    const rivals = [...templates.values()]
      .filter((t) => t !== target && counts.includes(t.ink.length))
      .map((t) => ({ t, likeness: dot(map, t.map) }))
      .sort((a, b) => b.likeness - a.likeness)
      .slice(0, RIVALS);
    return {
      error: errorAs(target, drawn),
      bestOther: Math.min(errorIfMissing(target, drawn), ...rivals.map(({ t }) => errorAs(t, drawn))),
    };
  }

  return {
    add(char, strokes) {
      const ink = toUnitSize(strokes);
      templates.set(char, { ink, map: directionMap(ink) });
    },
    has: (char) => templates.has(char),
    strokeCount: (char) => templateOf(char).ink.length,
    measure,
    matches(ink, char, { maxError, margin, exactStrokes }) {
      const { error, bestOther } = measure(ink, char);
      const strokes = ink.filter((s) => s.length > 0).length;
      if (exactStrokes && strokes !== templateOf(char).ink.length) return false;
      return error <= maxError && error <= bestOther * margin;
    },
  };
}

/** Centred on 0, the longer side 1 long. */
function toUnitSize(ink: Ink): Ink {
  const points = ink.flat();
  const [left, right] = range(points.map((p) => p[0]));
  const [top, bottom] = range(points.map((p) => p[1]));
  const size = Math.max(right - left, bottom - top) || 1;
  return ink.map((s) =>
    s.map(([x, y]): Point => [(x - (left + right) / 2) / size, (y - (top + bottom) / 2) / size]),
  );
}

function range(values: number[]): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of values) {
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  return [lo, hi];
}

/** The stroke as points a fixed distance apart, plus its last point. */
function evenly(stroke: readonly Point[], step: number): Point[] {
  const out: Point[] = [stroke[0]];
  let since = 0; // distance walked since the last point put out
  for (let i = 1; i < stroke.length; i++) {
    const [x0, y0] = stroke[i - 1];
    const [x1, y1] = stroke[i];
    const length = Math.hypot(x1 - x0, y1 - y0);
    if (length === 0) continue;
    let at = step - since;
    for (; at <= length; at += step) {
      out.push([x0 + ((x1 - x0) * at) / length, y0 + ((y1 - y0) * at) / length]);
    }
    since = length - (at - step);
  }
  out.push(stroke[stroke.length - 1]);
  return out;
}

function directionMap(ink: Ink): Float32Array {
  const map = new Float32Array(CELLS * CELLS * DIRECTIONS);
  for (const stroke of ink) {
    const points = evenly(stroke, 0.03);
    for (let i = 1; i < points.length; i++) {
      const dx = points[i][0] - points[i - 1][0];
      const dy = points[i][1] - points[i - 1][1];
      const length = Math.hypot(dx, dy);
      if (length < 1e-6) continue;
      // Shared between the two nearest directions, and blurred over the nearby cells. To and fro are one
      // direction, or a look-alike drawn from the other end would be missing from the shortlist.
      const turn = ((Math.atan2(dy, dx) / Math.PI) * DIRECTIONS + DIRECTIONS) % DIRECTIONS;
      const d0 = Math.floor(turn) % DIRECTIONS;
      const part = turn - Math.floor(turn);
      const cx = ((points[i][0] + points[i - 1][0]) / 2 + 0.5) * CELLS - 0.5;
      const cy = ((points[i][1] + points[i - 1][1]) / 2 + 0.5) * CELLS - 0.5;
      for (let row = Math.floor(cy) - 1; row <= Math.floor(cy) + 2; row++) {
        if (row < 0 || row >= CELLS) continue;
        for (let col = Math.floor(cx) - 1; col <= Math.floor(cx) + 2; col++) {
          if (col < 0 || col >= CELLS) continue;
          const weight = length * Math.exp(-((col - cx) ** 2 + (row - cy) ** 2) / 0.98);
          const cell = (row * CELLS + col) * DIRECTIONS;
          map[cell + d0] += weight * (1 - part);
          map[cell + ((d0 + 1) % DIRECTIONS)] += weight * part;
        }
      }
    }
  }
  let sum = 0;
  for (let i = 0; i < map.length; i++) {
    sum += map[i];
    map[i] = Math.sqrt(map[i]);
  }
  const norm = Math.sqrt(sum) || 1;
  for (let i = 0; i < map.length; i++) map[i] /= norm;
  return map;
}

function dot(a: Float32Array, b: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i] * b[i];
  return sum;
}

function sample(points: readonly Point[]): Stroke {
  const at = new Float64Array(2 * POINTS);
  const upTo = [0]; // distance from the start to each point
  for (let i = 1; i < points.length; i++) {
    upTo.push(upTo[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  }
  const total = upTo[upTo.length - 1];
  let next = 0;
  for (let k = 0; k < POINTS; k++) {
    const distance = (total * k) / (POINTS - 1);
    while (next < points.length - 1 && upTo[next] < distance) next++;
    const a = points[Math.max(0, next - 1)];
    const b = points[next];
    const step = next ? upTo[next] - upTo[next - 1] : 0;
    const part = step ? Math.min(1, (distance - upTo[next - 1]) / step) : 1;
    at[2 * k] = a[0] + (b[0] - a[0]) * part;
    at[2 * k + 1] = a[1] + (b[1] - a[1]) * part;
  }
  return withMiddle(at, total);
}

function withMiddle(at: Float64Array, length: number): Stroke {
  let x = 0;
  let y = 0;
  for (let k = 0; k < POINTS; k++) {
    x += at[2 * k] / POINTS;
    y += at[2 * k + 1] / POINTS;
  }
  return { at, x, y, length };
}

/** Average squared distance between two strokes put on top of each other, matched elastically. */
function shapeGap(a: Stroke, b: Stroke): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  let previous = new Float64Array(POINTS).fill(Infinity);
  let current = new Float64Array(POINTS);
  for (let i = 0; i < POINTS; i++) {
    current.fill(Infinity);
    for (let j = Math.max(0, i - BAND); j <= Math.min(POINTS - 1, i + BAND); j++) {
      const x = a.at[2 * i] - b.at[2 * j] - dx;
      const y = a.at[2 * i + 1] - b.at[2 * j + 1] - dy;
      const reached =
        i === 0 && j === 0
          ? 0
          : j === 0
            ? previous[0]
            : Math.min(previous[j], previous[j - 1], current[j - 1]);
      current[j] = reached + x * x + y * y;
    }
    [previous, current] = [current, previous];
  }
  return previous[POINTS - 1] / POINTS;
}

/**
 * How badly two strokes go together: squared distance in place, and in shape point by point. Rougher
 * than shapeGap but far quicker, and pairing strokes takes thousands of these.
 */
function pairCost(drawn: Stroke, stroke: Stroke): number {
  const { forwards, backwards } = pointGaps(drawn, stroke);
  const place = (drawn.x - stroke.x) ** 2 + (drawn.y - stroke.y) ** 2;
  return place / 2 + Math.min(forwards, backwards);
}

/** The average squared distance point by point, put on top of each other: from the same end, or the other. */
function pointGaps(drawn: Stroke, stroke: Stroke): { forwards: number; backwards: number } {
  const dx = drawn.x - stroke.x;
  const dy = drawn.y - stroke.y;
  let forwards = 0;
  let backwards = 0;
  for (let k = 0; k < 2 * POINTS; k += 2) {
    const x = stroke.at[k] + dx;
    const y = stroke.at[k + 1] + dy;
    const last = 2 * POINTS - 2 - k;
    forwards += (drawn.at[k] - x) ** 2 + (drawn.at[k + 1] - y) ** 2;
    backwards += (drawn.at[last] - x) ** 2 + (drawn.at[last + 1] - y) ** 2;
  }
  return { forwards: forwards / POINTS, backwards: backwards / POINTS };
}

/** The character's stroke, from its other end if that is how it was drawn. */
function drawnWay(stroke: Stroke, drawn: Stroke): Stroke {
  const { forwards, backwards } = pointGaps(drawn, stroke);
  if (forwards <= backwards) return stroke;
  const at = new Float64Array(2 * POINTS);
  for (let k = 0; k < 2 * POINTS; k += 2) {
    at[k] = stroke.at[2 * POINTS - 2 - k];
    at[k + 1] = stroke.at[2 * POINTS - 1 - k];
  }
  return { ...stroke, at };
}

/**
 * The cheapest way to give each row a column of its own (the Hungarian algorithm; at least as many
 * columns as rows): the column of each row.
 */
function assign(cost: number[][]): number[] {
  const rows = cost.length;
  const columns = cost[0].length;
  const u = new Float64Array(rows + 1);
  const v = new Float64Array(columns + 1);
  const rowOf = new Int32Array(columns + 1); // from 1; 0 is none, and column 0 holds the row being placed
  const cameFrom = new Int32Array(columns + 1);
  for (let row = 1; row <= rows; row++) {
    rowOf[0] = row;
    let column = 0;
    const least = new Float64Array(columns + 1).fill(Infinity);
    const seen = new Uint8Array(columns + 1);
    do {
      seen[column] = 1;
      const r = rowOf[column];
      let step = Infinity;
      let nextColumn = 0;
      for (let j = 1; j <= columns; j++) {
        if (seen[j]) continue;
        const reduced = cost[r - 1][j - 1] - u[r] - v[j];
        if (reduced < least[j]) {
          least[j] = reduced;
          cameFrom[j] = column;
        }
        if (least[j] < step) {
          step = least[j];
          nextColumn = j;
        }
      }
      for (let j = 0; j <= columns; j++) {
        if (seen[j]) {
          u[rowOf[j]] += step;
          v[j] -= step;
        } else least[j] -= step;
      }
      column = nextColumn;
    } while (rowOf[column] !== 0);
    while (column) {
      rowOf[column] = rowOf[cameFrom[column]];
      column = cameFrom[column];
    }
  }
  const result = new Array<number>(rows).fill(-1);
  for (let j = 1; j <= columns; j++) if (rowOf[j]) result[rowOf[j] - 1] = j - 1;
  return result;
}

/** x' = a·x + b·y + c, y' = d·x + e·y + f */
type Move = [a: number, b: number, c: number, d: number, e: number, f: number];

interface Aligned {
  /**
   * The strokes drawn, moved onto the character, and the character's stroke each is paired with, from the
   * end it was drawn from.
   */
  drawn: Stroke[];
  target: Stroke[];
  /** How many degrees the move turned the ink (`turnedBy`). */
  turned: number;
  /** The strokes drawn, moved onto the character going by all of them but stroke i. */
  without(i: number): Stroke[];
}

/** Pair the strokes drawn with the character's (at least as many) and move them onto it, in turns. */
function align(ink: Stroke[], character: Stroke[]): Aligned {
  let move: Move = [1, 0, 0, 0, 1, 0];
  let drawn = ink;
  let target = character;
  let weights: number[] = [];
  for (const trust of TRUST) {
    const cost = drawn.map((d) => character.map((c) => pairCost(d, c)));
    const pairs = assign(cost);
    // A pair that fits badly hardly counts, or a stroke in the wrong place would drag the rest along.
    weights = pairs.map((k, i) => Math.sqrt(character[k].length) / (1 + cost[i][k] / trust) ** 2);
    target = pairs.map((k, i) => drawnWay(character[k], drawn[i]));
    move = bestMove(ink, target, weights);
    drawn = ink.map((s) => moved(s, move));
  }
  return {
    drawn,
    target,
    turned: turnedBy(move, ink),
    without(i) {
      const others = bestMove(ink, target, weights.with(i, 0));
      return ink.map((s) => moved(s, others));
    },
  };
}

/**
 * How many degrees the move turns the strokes, on average along them. Narrow or flat writing hardly turns;
 * in a mirrored character whole lines turn round.
 */
function turnedBy([a, b, , d, e]: Move, strokes: Stroke[]): number {
  let turned = 0;
  let length = 0;
  for (const { at } of strokes) {
    for (let k = 2; k < 2 * POINTS; k += 2) {
      const x = at[k] - at[k - 2];
      const y = at[k + 1] - at[k - 1];
      const [X, Y] = [a * x + b * y, d * x + e * y];
      const piece = Math.hypot(x, y);
      turned += piece * Math.abs(Math.atan2(x * Y - y * X, x * X + y * Y));
      length += piece;
    }
  }
  return length ? ((turned / length) * 180) / Math.PI : 0;
}

function moved(s: Stroke, [a, b, c, d, e, f]: Move): Stroke {
  const at = new Float64Array(2 * POINTS);
  let length = 0;
  for (let k = 0; k < POINTS; k++) {
    at[2 * k] = a * s.at[2 * k] + b * s.at[2 * k + 1] + c;
    at[2 * k + 1] = d * s.at[2 * k] + e * s.at[2 * k + 1] + f;
    if (k) length += Math.hypot(at[2 * k] - at[2 * k - 2], at[2 * k + 1] - at[2 * k - 1]);
  }
  return withMiddle(at, length);
}

/** The move that best brings each stroke onto its partner (weighted least squares). */
function bestMove(from: Stroke[], to: Stroke[], weights: number[]): Move {
  const all = sum(weights) || 1;
  const middle = (strokes: Stroke[], axis: "x" | "y") =>
    strokes.reduce((sum, s, i) => sum + (weights[i] / all) * s[axis], 0);
  const [fx, fy, tx, ty] = [middle(from, "x"), middle(from, "y"), middle(to, "x"), middle(to, "y")];
  let [xx, xy, yy, xX, yX, xY, yY] = [0, 0, 0, 0, 0, 0, 0];
  from.forEach((s, i) => {
    const w = weights[i] / all / POINTS;
    for (let k = 0; k < POINTS; k++) {
      const x = s.at[2 * k] - fx;
      const y = s.at[2 * k + 1] - fy;
      const X = to[i].at[2 * k] - tx;
      const Y = to[i].at[2 * k + 1] - ty;
      xx += w * x * x;
      xy += w * x * y;
      yy += w * y * y;
      xX += w * x * X;
      yX += w * y * X;
      xY += w * x * Y;
      yY += w * y * Y;
    }
  });
  const solve = (keepX: number, keepY: number, forX: number, forY: number) => {
    const det = (xx + keepX) * (yy + keepY) - xy * xy;
    return [((yy + keepY) * forX - xy * forY) / det, ((xx + keepX) * forY - xy * forX) / det];
  };
  const [a, b] = solve(KEEP_SCALE, KEEP_UPRIGHT, xX + KEEP_SCALE, yX);
  const [d, e] = solve(KEEP_UPRIGHT, KEEP_SCALE, xY, yY + KEEP_SCALE);
  return [a, b, tx - a * fx - b * fy, d, e, ty - d * fx - e * fy];
}

/** The character in as many strokes as were drawn: neighbours joined, wherever that fits the ink best. */
function joinUp(drawn: Stroke[], character: Ink): Stroke[] {
  let ink = character;
  while (ink.length > drawn.length) {
    const strokes = ink.map(sample);
    const placed = align(drawn, strokes).drawn;
    const cost = placed.map((d) => strokes.map((s) => pairCost(d, s)));
    let best = Infinity;
    let at = 0;
    for (let k = 0; k < ink.length - 1; k++) {
      const joined = sample([...ink[k], ...ink[k + 1]]);
      const joinedCost = cost.map((row, i) => row.toSpliced(k, 2, pairCost(placed[i], joined)));
      const total = assign(joinedCost).reduce((sum, c, i) => sum + joinedCost[i][c], 0);
      if (total < best) [best, at] = [total, k];
    }
    ink = ink.toSpliced(at, 2, [...ink[at], ...ink[at + 1]]);
  }
  return ink.map(sample);
}

/** One number for how wrong the strokes are, mostly the worst one's. */
function errorOf({ drawn, target, turned, without }: Aligned): number {
  const n = drawn.length;
  const placeOf = (d: Stroke, i: number) => Math.hypot(d.x - target[i].x, d.y - target[i].y);
  const shapeOf = (d: Stroke, i: number) => Math.sqrt(shapeGap(d, target[i]));
  const offBy = (d: Stroke, i: number) => Math.hypot(placeOf(d, i), shapeOf(d, i));
  const beside = besideNeighbours(drawn, target);
  const offs = drawn.map(offBy);
  const total = sum(offs);
  const strokes = drawn.map((d, i) => {
    const error = Math.hypot(
      placeOf(d, i) / PLACE,
      shapeOf(d, i) / (SHAPE + SHAPE_PER_LENGTH * target[i].length),
      beside[i] / NEIGHBOURS,
    );
    return error / (1 + (total - offs[i]) / n / UNSTEADY);
  });
  // A stroke in the wrong place pulls the ink off the character, which makes the writer look unsteady.
  // Going by the other strokes alone shows it.
  const alone = drawn.map((_, i) => {
    if (n === 1) return 0;
    const others = without(i).map(offBy);
    return others[i] / (ALONE + (ALONE_UNSTEADY * (sum(others) - others[i])) / (n - 1));
  });
  const error = Math.hypot(
    sum(strokes.map((e) => e ** WORST)) ** (1 / WORST),
    Math.max(...alone),
    total / n / AVERAGE,
  );
  return Math.max(error, turned / TURNED);
}

function sum(values: number[]): number {
  return values.reduce((a, b) => a + b, 0);
}

/**
 * For each stroke, the most it is off compared with a stroke next to it, where the two are closest in
 * the character. A part written higher or wider as a whole moves together, so this stays small; a
 * line that should touch or cross another and doesn't is caught.
 */
function besideNeighbours(drawn: Stroke[], target: Stroke[]): number[] {
  const worst = drawn.map(() => 0);
  /** How far point k of the character's stroke i is from where it was drawn. */
  const off = (i: number, k: number) => [
    drawn[i].at[2 * k] - target[i].at[2 * k],
    drawn[i].at[2 * k + 1] - target[i].at[2 * k + 1],
  ];
  for (let i = 0; i < target.length; i++) {
    for (let j = i + 1; j < target.length; j++) {
      const a = target[i].at;
      const b = target[j].at;
      let nearest = Infinity;
      let atA = 0;
      let atB = 0;
      for (let p = 0; p < POINTS; p++) {
        for (let q = 0; q < POINTS; q++) {
          const d = (a[2 * p] - b[2 * q]) ** 2 + (a[2 * p + 1] - b[2 * q + 1]) ** 2;
          if (d < nearest) {
            nearest = d;
            atA = p;
            atB = q;
          }
        }
      }
      const [ax, ay] = off(i, atA);
      const [bx, by] = off(j, atB);
      const apart = Math.hypot(ax - bx, ay - by) * Math.exp(-nearest / NEXT_TO ** 2);
      worst[i] = Math.max(worst[i], apart);
      worst[j] = Math.max(worst[j], apart);
    }
  }
  return worst;
}
