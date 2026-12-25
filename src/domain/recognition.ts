/** x and y, y pointing down; any scale, since matching ignores size and place. */
export type Point = readonly [number, number];
/** What the learner drew, or a character's own strokes: one list of points per stroke. */
export type Ink = readonly (readonly Point[])[];

/** How close ink must come to a character (`toleranceFor` in settings.ts). */
export interface Tolerance {
  /** The character's cost may be at most this many times the best other character's. */
  margin: number;
  /** The highest cost accepted at all: a scribble is nearest to something, but not near it. */
  maxCost: number;
  /**
   * With fewer strokes than the character has: how many times further from the ink its
   * worst-covered stroke may be than a typical one. Joined strokes are covered; a missing one isn't.
   */
  maxGapRatio: number;
}

/** What `matches` decides on, for tuning. Costs are 0 for a perfect match. */
export interface Measure {
  cost: number;
  bestOther: number;
  /** Average distance from the ink of the character's worst-covered stroke, and of its middling one. */
  gap: number;
  typicalGap: number;
  /** The ink has fewer strokes than the character: some are joined, or missing. */
  fewerStrokes: boolean;
}

export interface Recognizer {
  /** Teach it a character, from its strokes in the usual order. */
  add(char: string, strokes: Ink): void;
  has(char: string): boolean;
  /** Whether the ink is this character, in any stroke order. Throws for a character never added. */
  matches(ink: Ink, char: string, tolerance: Tolerance): boolean;
  measure(ink: Ink, char: string): Measure;
}

// How it works (spec decision #80). Three views of the same ink, all scaled to a unit square:
// 1. direction map: how much ink runs in each of 8 directions in each of 8×8 cells. Cheap, so it
//    picks a shortlist out of every character;
// 2. pen path: the whole route of the pen, lifts included, matched elastically (dynamic time
//    warping). Joined strokes hardly change it, but another stroke order does, so its cost is capped;
// 3. point cloud: how far each point is from the nearest one running the same way, both ways round.
//    Stroke order doesn't matter to it.
// A character's cost is 3 plus PATH_WEIGHT × 2. The ink is accepted if no other character fits
// clearly better, it is close enough in itself, and none of the character's strokes is missing.

const CELLS = 8;
const DIRECTIONS = 8;
/** Characters kept after the direction map, and then by each of the map and the pen path. */
const SHORTLIST = 300;
const FINALISTS = 30;
const PATH_POINTS = 48;
/** How far the pen path match may run ahead or behind, in points. */
const PATH_BAND = 12;
const PATH_WEIGHT = 2;
const PATH_CAP = 0.2;
/** Cost of matching pen down with pen up. */
const PEN_COST = 0.08;
/** What running the opposite way costs, as a squared distance (half of it at right angles). */
const TURN_COST = 0.06;
const CLOUD_STEP = 0.06;
/** A gap this small never means a missing stroke, however well the rest is covered. */
const SMALL_GAP = 0.07;

/** Make Me a Hanzi medians (y up, 900 at the top) as ink. */
export function inkFromMedians(medians: Ink): Ink {
  return medians.map((stroke) => stroke.map(([x, y]): Point => [x, 900 - y]));
}

/** Points with the direction the pen was moving at each. */
interface Track {
  x: number[];
  y: number[];
  dx: number[];
  dy: number[];
}

interface Cloud extends Track {
  /** Which stroke each point belongs to. */
  stroke: number[];
  strokes: number;
}

interface Path extends Track {
  down: boolean[];
}

interface Template {
  ink: Ink;
  map: Float32Array;
  // Worked out when first needed: most characters never reach a shortlist.
  path?: Path;
  cloud?: Cloud;
}

export function createRecognizer(): Recognizer {
  const templates = new Map<string, Template>();
  const pathOf = (t: Template) => (t.path ??= penPath(t.ink));
  const cloudOf = (t: Template) => (t.cloud ??= pointCloud(t.ink));

  function measure(raw: Ink, char: string): Measure {
    const target = templates.get(char);
    if (!target) throw new Error(`The recognizer doesn't know ${char}`);
    const strokes = raw.filter((s) => s.length > 0);
    if (strokes.length === 0) {
      return {
        cost: Infinity,
        bestOther: Infinity,
        gap: Infinity,
        typicalGap: Infinity,
        fewerStrokes: true,
      };
    }

    const ink = toUnitSquare(strokes);
    const map = directionMap(ink);
    const path = penPath(ink);
    const cloud = pointCloud(ink);
    const cost = (t: Template, pathCost = matchPaths(path, pathOf(t))) =>
      matchClouds(cloud, cloudOf(t)) + PATH_WEIGHT * Math.min(PATH_CAP, pathCost);

    const shortlist = [...templates.values()]
      .filter((t) => t !== target)
      .map((t) => ({ t, likeness: dot(map, t.map) }))
      .sort((a, b) => b.likeness - a.likeness)
      .slice(0, SHORTLIST)
      .map(({ t }) => ({ t, pathCost: matchPaths(path, pathOf(t)) }));
    const finalists = new Set([
      ...shortlist.slice(0, FINALISTS),
      ...shortlist.toSorted((a, b) => a.pathCost - b.pathCost).slice(0, FINALISTS),
    ]);
    let bestOther = Infinity;
    for (const { t, pathCost } of finalists) bestOther = Math.min(bestOther, cost(t, pathCost));
    return {
      cost: cost(target),
      bestOther,
      ...strokeGaps(cloudOf(target), cloud),
      fewerStrokes: strokes.length < target.ink.length,
    };
  }

  return {
    add(char, strokes) {
      const ink = toUnitSquare(strokes);
      templates.set(char, { ink, map: directionMap(ink) });
    },
    has: (char) => templates.has(char),
    measure,
    matches(ink, char, { margin, maxCost, maxGapRatio }) {
      const m = measure(ink, char);
      if (m.cost > maxCost || m.cost > m.bestOther * margin) return false;
      return !m.fewerStrokes || m.gap <= Math.max(SMALL_GAP, m.typicalGap * maxGapRatio);
    },
  };
}

/**
 * Scale to a unit square, centred. A narrow or flat character is widened only partly, so 一 stays
 * flat and 日 stays narrower than 田.
 */
function toUnitSquare(ink: Ink): Ink {
  const points = ink.flat();
  const [left, right] = range(points.map((p) => p[0]));
  const [top, bottom] = range(points.map((p) => p[1]));
  const w = right - left || 1;
  const h = bottom - top || 1;
  const short = Math.sqrt(Math.sin((Math.PI / 2) * (Math.min(w, h) / Math.max(w, h))));
  const sx = (w >= h ? 1 : short) / w;
  const sy = (h >= w ? 1 : short) / h;
  const ox = (1 - w * sx) / 2;
  const oy = (1 - h * sy) / 2;
  return ink.map((s) => s.map(([x, y]): Point => [(x - left) * sx + ox, (y - top) * sy + oy]));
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
      // Shared between the two nearest directions, and blurred over the nearby cells.
      const turn = ((Math.atan2(dy, dx) / (2 * Math.PI)) * DIRECTIONS + DIRECTIONS) % DIRECTIONS;
      const d0 = Math.floor(turn) % DIRECTIONS;
      const part = turn - Math.floor(turn);
      const cx = ((points[i][0] + points[i - 1][0]) / 2) * CELLS - 0.5;
      const cy = ((points[i][1] + points[i - 1][1]) / 2) * CELLS - 0.5;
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

function track(points: readonly Point[]): Track {
  const t: Track = { x: [], y: [], dx: [], dy: [] };
  points.forEach(([x, y], i) => {
    const a = points[Math.max(0, i - 1)];
    const b = points[Math.min(points.length - 1, i + 1)];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    t.x.push(x);
    t.y.push(y);
    t.dx.push((b[0] - a[0]) / length);
    t.dy.push((b[1] - a[1]) / length);
  });
  return t;
}

/** From the cosine between two directions: 0 for the same way, 2 for opposite. Never below 0: rounding can make the cosine more than 1. */
function turning(cosine: number): number {
  return Math.max(0, 1 - cosine);
}

/** The pen's whole route, lifts included, as PATH_POINTS points the same distance apart. */
function penPath(ink: Ink): Path {
  const points = ink.flat();
  /** down[i]: the pen was on the paper on the way to point i. */
  const down = ink.flatMap((s) => s.map((_, i) => i > 0));
  const lengths = points.map((p, i) =>
    i === 0 ? 0 : Math.hypot(p[0] - points[i - 1][0], p[1] - points[i - 1][1]),
  );
  const total = lengths.reduce((a, b) => a + b, 0);
  const at: Point[] = [];
  const isDown: boolean[] = [];
  let next = Math.min(1, points.length - 1);
  let before = 0; // distance to point next - 1
  for (let k = 0; k < PATH_POINTS; k++) {
    const distance = (total * k) / (PATH_POINTS - 1);
    while (next < points.length - 1 && before + lengths[next] < distance) before += lengths[next++];
    const a = points[Math.max(0, next - 1)];
    const b = points[next];
    const part = Math.min(1, (distance - before) / (lengths[next] || 1));
    at.push([a[0] + (b[0] - a[0]) * part, a[1] + (b[1] - a[1]) * part]);
    isDown.push(down[next]);
  }
  return { ...track(at), down: isDown };
}

function pointCloud(ink: Ink): Cloud {
  const cloud: Cloud = { x: [], y: [], dx: [], dy: [], stroke: [], strokes: ink.length };
  ink.forEach((s, stroke) => {
    const t = track(evenly(s, CLOUD_STEP));
    for (const key of ["x", "y", "dx", "dy"] as const) cloud[key].push(...t[key]);
    for (let i = 0; i < t.x.length; i++) cloud.stroke.push(stroke);
  });
  return cloud;
}

/** Average distance between two pen paths, each allowed to run a little ahead of the other. */
function matchPaths(a: Path, b: Path): number {
  let previous = new Float64Array(PATH_POINTS).fill(Infinity);
  let current = new Float64Array(PATH_POINTS);
  for (let i = 0; i < PATH_POINTS; i++) {
    current.fill(Infinity);
    const end = Math.min(PATH_POINTS - 1, i + PATH_BAND);
    for (let j = Math.max(0, i - PATH_BAND); j <= end; j++) {
      const x = a.x[i] - b.x[j];
      const y = a.y[i] - b.y[j];
      const turn = turning(a.dx[i] * b.dx[j] + a.dy[i] * b.dy[j]);
      const here = Math.sqrt(x * x + y * y + TURN_COST * turn) + (a.down[i] === b.down[j] ? 0 : PEN_COST);
      const reached =
        i === 0 && j === 0
          ? 0
          : j === 0
            ? previous[0]
            : Math.min(previous[j], previous[j - 1], current[j - 1]);
      current[j] = reached + here;
    }
    [previous, current] = [current, previous];
  }
  return previous[PATH_POINTS - 1] / PATH_POINTS;
}

interface Nearest {
  /** Average distance per stroke, longer strokes counting more, and the worst stroke's. */
  average: number;
  worst: number;
  /** For each point of `from`, the nearest point of `to`. */
  index: number[];
}

/** From each point of one cloud to the nearest point of the other that runs the same way. */
function nearest(from: Cloud, to: Cloud): Nearest {
  const sums = new Float64Array(from.strokes);
  const counts = new Float64Array(from.strokes);
  const index: number[] = [];
  for (let i = 0; i < from.x.length; i++) {
    let best = Infinity;
    let at = 0;
    for (let j = 0; j < to.x.length; j++) {
      const x = from.x[i] - to.x[j];
      const y = from.y[i] - to.y[j];
      const turn = turning(from.dx[i] * to.dx[j] + from.dy[i] * to.dy[j]);
      const d = x * x + y * y + TURN_COST * turn;
      if (d < best) {
        best = d;
        at = j;
      }
    }
    index.push(at);
    sums[from.stroke[i]] += Math.sqrt(best);
    counts[from.stroke[i]]++;
  }
  let total = 0;
  let weights = 0;
  let worst = 0;
  for (let k = 0; k < from.strokes; k++) {
    const mean = sums[k] / counts[k];
    const weight = Math.sqrt(counts[k]);
    total += mean * weight;
    weights += weight;
    worst = Math.max(worst, mean);
  }
  return { average: total / weights, worst, index };
}

/** The ink nudged in place and size onto a character. */
function moveOnto(ink: Cloud, target: Cloud): Cloud {
  let moved = ink;
  for (let round = 0; round < 2; round++) {
    const { index } = nearest(moved, target);
    const [sx, ox] = fit(
      ink.x,
      index.map((j) => target.x[j]),
    );
    const [sy, oy] = fit(
      ink.y,
      index.map((j) => target.y[j]),
    );
    moved = { ...ink, x: ink.x.map((x) => x * sx + ox), y: ink.y.map((y) => y * sy + oy) };
  }
  return moved;
}

/** Distance between ink and a character both ways, once moved onto it. */
function matchClouds(ink: Cloud, target: Cloud): number {
  const moved = moveOnto(ink, target);
  const there = nearest(moved, target);
  const back = nearest(target, moved);
  return there.average + back.average + 0.1 * there.worst + 0.2 * back.worst;
}

/** The scale (kept near 1) and shift that best bring `from` onto `to`. */
function fit(from: number[], to: number[]): [number, number] {
  const n = from.length;
  const meanFrom = from.reduce((a, b) => a + b, 0) / n;
  const meanTo = to.reduce((a, b) => a + b, 0) / n;
  const pull = n * 0.01; // towards 1, so a flat stroke's height isn't stretched
  let both = pull;
  let own = pull;
  for (let i = 0; i < n; i++) {
    both += (from[i] - meanFrom) * (to[i] - meanTo);
    own += (from[i] - meanFrom) ** 2;
  }
  const scale = Math.min(1.3, Math.max(0.75, both / own));
  return [scale, meanTo - scale * meanFrom];
}

/**
 * How far the character's strokes are from the ink, once moved onto it: the worst-covered stroke
 * and the middling one. Which way the ink runs counts half as much as elsewhere, and not which end
 * it started from.
 */
function strokeGaps(target: Cloud, raw: Cloud): { gap: number; typicalGap: number } {
  const ink = moveOnto(raw, target);
  const sums = new Float64Array(target.strokes);
  const counts = new Float64Array(target.strokes);
  for (let i = 0; i < target.x.length; i++) {
    let best = Infinity;
    for (let j = 0; j < ink.x.length; j++) {
      const x = target.x[i] - ink.x[j];
      const y = target.y[i] - ink.y[j];
      const turn = turning(Math.abs(target.dx[i] * ink.dx[j] + target.dy[i] * ink.dy[j]));
      best = Math.min(best, x * x + y * y + (TURN_COST / 2) * turn);
    }
    sums[target.stroke[i]] += Math.sqrt(best);
    counts[target.stroke[i]]++;
  }
  const gaps = [...sums].map((sum, k) => sum / counts[k]).sort((a, b) => a - b);
  return { gap: gaps[gaps.length - 1], typicalGap: gaps[Math.floor((gaps.length - 1) / 2)] };
}
