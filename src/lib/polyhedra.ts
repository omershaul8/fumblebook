// Geometry for real 3D dice drawn with CSS: each die is a convex solid whose faces are flat elements placed with
// matrix3d. Coordinates follow CSS: x right, y down, z toward the viewer. Pure math, no DOM.

export type Vec = [number, number, number];
const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: Vec): number => Math.hypot(a[0], a[1], a[2]);
const norm = (a: Vec): Vec => mul(a, 1 / len(a));
const EPS = 1e-6;

/** Faces of the convex hull of a small point set, each with its corner points in order around the face. */
export function hullFaces(points: Vec[]): Vec[][] {
  const center = mul(points.reduce(add, [0, 0, 0]), 1 / points.length);
  const planes: { n: Vec; d: number }[] = [];
  for (let i = 0; i < points.length; i++) for (let j = i + 1; j < points.length; j++) for (let k = j + 1; k < points.length; k++) {
    let n = cross(sub(points[j], points[i]), sub(points[k], points[i]));
    if (len(n) < EPS) continue;
    n = norm(n);
    let d = dot(n, points[i]);
    if (dot(n, center) > d) { n = mul(n, -1); d = -d; }
    if (points.every((p) => dot(n, p) <= d + 1e-5) && !planes.some((q) => len(sub(q.n, n)) < 1e-4)) planes.push({ n, d });
  }
  return planes.map(({ n, d }) => {
    const on = points.filter((p) => Math.abs(dot(n, p) - d) < 1e-5);
    const c = mul(on.reduce(add, [0, 0, 0]), 1 / on.length);
    const u = norm(sub(on[0], c));
    const w = cross(n, u);
    return on.sort((a, b) => Math.atan2(dot(sub(a, c), w), dot(sub(a, c), u)) - Math.atan2(dot(sub(b, c), w), dot(sub(b, c), u)));
  });
}

const PHI = (1 + Math.sqrt(5)) / 2;
const signs = (v: number[]): number[][] => v.reduce<number[][]>((acc, x) => acc.flatMap((a) => (x === 0 ? [[...a, 0]] : [[...a, x], [...a, -x]])), [[]]);
const cyclic = (v: number[]): Vec[] => signs(v).flatMap((s) => [[s[0], s[1], s[2]], [s[1], s[2], s[0]], [s[2], s[0], s[1]]] as Vec[]);

/** Corner points of each die, scaled so the farthest corner is 1 from the center. */
function vertices(sides: number): Vec[] {
  let pts: Vec[];
  switch (sides) {
    case 4: pts = [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]]; break;
    case 6: pts = signs([1, 1, 1]) as Vec[]; break;
    case 8: pts = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]; break;
    case 12: pts = [...(signs([1, 1, 1]) as Vec[]), ...cyclic([0, 1 / PHI, PHI])]; break;
    case 10: {
      // Pentagonal trapezohedron: the polar dual of a pentagonal antiprism.
      const h = 0.7;
      const anti: Vec[] = Array.from({ length: 10 }, (_, k) => [Math.cos((k * Math.PI) / 5), Math.sin((k * Math.PI) / 5), k % 2 ? -h : h]);
      pts = hullFaces(anti).map((f) => {
        const n = norm(cross(sub(f[1], f[0]), sub(f[2], f[0])));
        const d = dot(n, f[0]);
        const out = d < 0 ? mul(n, -1) : n;
        return mul(out, 1 / Math.abs(d));
      });
      break;
    }
    default: pts = cyclic([0, 1, PHI]);
  }
  const r = Math.max(...pts.map(len));
  return pts.map((p) => mul(p, 1 / r));
}

export interface Face {
  /** CSS transform for the face's element (`width × r` by `height × r` px, centered on the origin) at radius `r` px. */
  transform: (r: number) => string;
  /** clip-path polygon in percent of the element. */
  clip: string;
  width: number;
  height: number;
  /** Where the face's centroid sits in the element (percent), for its number. */
  label: { x: number; y: number };
  normal: Vec;
  /** The face turned toward the viewer, with its text upright (rows of a rotation matrix). */
  rest: [Vec, Vec, Vec];
}

const cache = new Map<number, Face[]>();

/** The faces of a die with this many sides (d100 uses the d10 shape; anything else falls back to a d20). */
export function dieFaces(sides: number): Face[] {
  const kind = sides === 100 ? 10 : [4, 6, 8, 10, 12, 20].includes(sides) ? sides : 20;
  const hit = cache.get(kind);
  if (hit) return hit;
  const faces = hullFaces(vertices(kind)).map((pts): Face => {
    const c = mul(pts.reduce(add, [0, 0, 0]), 1 / pts.length);
    let n = norm(cross(sub(pts[1], pts[0]), sub(pts[2], pts[0])));
    if (dot(n, c) < 0) n = mul(n, -1);
    // "Up" on the face (−y in its own plane), so numbers read upright on landing: a corner for triangles and
    // pentagons, the far tip of a d10 kite, the middle of an edge for a d6 square.
    const far = pts.reduce((a, b) => (len(sub(b, c)) > len(sub(a, c)) + 1e-6 ? b : a));
    const up = norm(sub(kind === 6 ? mul(add(pts[0], pts[1]), 0.5) : kind === 10 ? far : pts[0], c));
    const w = mul(up, -1);
    const u = cross(w, n);
    const local = pts.map((p) => [dot(sub(p, c), u), dot(sub(p, c), w)]);
    // The element is the face's bounding box (a tight box keeps the browser's 3D sorting clean).
    const xs = local.map((q) => q[0]); const ys = local.map((q) => q[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const width = (x1 - x0) * 1.01; const height = (y1 - y0) * 1.01;
    const mid = add(c, add(mul(u, (x0 + x1) / 2), mul(w, (y0 + y1) / 2)));
    const clip = `polygon(${local.map(([x, y]) => `${(50 + ((x - (x0 + x1) / 2) / width) * 100).toFixed(2)}% ${(50 + ((y - (y0 + y1) / 2) / height) * 100).toFixed(2)}%`).join(', ')})`;
    // Where the face's center (the label) sits inside the element, in percent.
    const label = { x: 50 + (-(x0 + x1) / 2 / width) * 100, y: 50 + (-(y0 + y1) / 2 / height) * 100 };
    // Columns: element x axis → u, y axis → w, z → n, then the box center (column-major for matrix3d).
    const transform = (r: number) => `matrix3d(${[...u, 0, ...w, 0, ...n, 0, ...mul(mid, r), 1].map((x) => +x.toFixed(5)).join(',')})`;
    return { transform, clip, width, height, label, normal: n, rest: [u, w, n] };
  });
  cache.set(kind, faces);
  return faces;
}

/** CSS matrix3d for a rotation given by its rows. */
export const rotationCss = (rows: [Vec, Vec, Vec]): string => {
  const [r0, r1, r2] = rows;
  return `matrix3d(${[r0[0], r1[0], r2[0], 0, r0[1], r1[1], r2[1], 0, r0[2], r1[2], r2[2], 0, 0, 0, 0, 1].map((x) => +x.toFixed(5)).join(',')})`;
};

/** A random rotation (rows), from a random unit quaternion. */
export function randomRotation(rng: () => number = Math.random): [Vec, Vec, Vec] {
  const [u1, u2, u3] = [rng(), rng(), rng()];
  const q = [Math.sqrt(1 - u1) * Math.sin(2 * Math.PI * u2), Math.sqrt(1 - u1) * Math.cos(2 * Math.PI * u2), Math.sqrt(u1) * Math.sin(2 * Math.PI * u3), Math.sqrt(u1) * Math.cos(2 * Math.PI * u3)];
  const [x, y, z, w] = q;
  return [
    [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
    [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
    [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
  ];
}

/** Apply a rotation (rows) to a vector. */
export const rotate = (rows: [Vec, Vec, Vec], v: Vec): Vec => [dot(rows[0], v), dot(rows[1], v), dot(rows[2], v)];

/** Rotation product a·b (rows). */
export function compose(a: [Vec, Vec, Vec], b: [Vec, Vec, Vec]): [Vec, Vec, Vec] {
  const col = (j: number): Vec => [b[0][j], b[1][j], b[2][j]];
  return a.map((row) => [dot(row, col(0)), dot(row, col(1)), dot(row, col(2))]) as [Vec, Vec, Vec];
}

/** A slight tilt so a landed die shows some of its sides, not just one flat face. */
export function tilt(xDeg: number, yDeg: number): [Vec, Vec, Vec] {
  const [x, y] = [(xDeg * Math.PI) / 180, (yDeg * Math.PI) / 180];
  const rx: [Vec, Vec, Vec] = [[1, 0, 0], [0, Math.cos(x), -Math.sin(x)], [0, Math.sin(x), Math.cos(x)]];
  const ry: [Vec, Vec, Vec] = [[Math.cos(y), 0, Math.sin(y)], [0, 1, 0], [-Math.sin(y), 0, Math.cos(y)]];
  return compose(rx, ry);
}

/** Rotation by `angle` radians about a unit axis (rows). */
export function axisAngle(axis: Vec, angle: number): [Vec, Vec, Vec] {
  const [x, y, z] = norm(axis);
  const c = Math.cos(angle), s = Math.sin(angle), t = 1 - c;
  return [
    [t * x * x + c, t * x * y - s * z, t * x * z + s * y],
    [t * x * y + s * z, t * y * y + c, t * y * z - s * x],
    [t * x * z - s * y, t * y * z + s * x, t * z * z + c],
  ];
}

/**
 * Orientations for a roll that slows down into `final`: spinning about a screen axis that gets less and less to
 * turn, so the result face comes into view as the die slows (no last-moment switch). Ends with a small rock.
 */
export function rollPath(final: [Vec, Vec, Vec], opts: { turns?: number; steps?: number; rng?: () => number } = {}): [Vec, Vec, Vec][] {
  const rng = opts.rng ?? Math.random;
  const turns = opts.turns ?? 3.2;
  const steps = opts.steps ?? 48;
  // Mostly a forward roll (about a horizontal axis), with some sideways spin.
  const a = rng() * Math.PI * 2;
  const axis: Vec = [Math.cos(a), Math.sin(a) * 0.6 + 0.8, (rng() - 0.5) * 0.8];
  const wobble: Vec = [rng() - 0.5, rng() - 0.5, 0.2];
  const out: [Vec, Vec, Vec][] = [];
  for (let k = 0; k <= steps; k++) {
    const p = k / steps;
    // Ease out (fast start, long slow finish), then a small rock past the face and back.
    const left = Math.pow(1 - p, 3);
    const rock = Math.sin(p * Math.PI * 3) * Math.pow(p, 3) * (1 - p) * 0.9;
    out.push(compose(axisAngle(axis, left * turns * Math.PI * 2), compose(axisAngle(wobble, rock), final)));
  }
  return out;
}
