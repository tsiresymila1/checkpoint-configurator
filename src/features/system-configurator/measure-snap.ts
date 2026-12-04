/** What the pointer of the measure tool catches, the way a drawing tool infers it: the end of an edge, its middle,
 *  a point along it, one of the three axes from the first point. Plain geometry, without the 3D library. */
export type V3 = [number, number, number];
export type V2 = [number, number];
export type SnapKind = "endpoint" | "midpoint" | "edge" | "face" | "axis";

/** The axes of the model: along the beams, up, and across the depth of the frame. */
export const AXES = [
  { name: "Length", color: "#e5484d" },
  { name: "Height", color: "#3b82f6" },
  { name: "Depth", color: "#30a46c" },
] as const;

export const SNAP_NAME: Record<SnapKind, string> = { endpoint: "Endpoint", midpoint: "Midpoint", edge: "On edge", face: "On face", axis: "On axis" };

/** How close the pointer has to be, in pixels, for each of them. */
export const REACH = { endpoint: 12, midpoint: 10, edge: 7, axis: 9 };

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** The parameter on the line `origin + t * dir` that comes closest to the ray of the pointer. */
function along(rayOrigin: V3, rayDir: V3, origin: V3, dir: V3): number | null {
  const w = sub(origin, rayOrigin);
  const a = dot(dir, dir),
    b = dot(dir, rayDir),
    c = dot(rayDir, rayDir),
    d = dot(dir, w),
    e = dot(rayDir, w);
  const det = a * c - b * b;
  if (a === 0 || det <= 1e-9 * a * c) return null; // seen end on: the pointer says nothing about the distance
  return (b * e - c * d) / det;
}

/** The point of a segment under the pointer. */
export function onSegment(rayOrigin: V3, rayDir: V3, a: V3, b: V3): V3 {
  const d = sub(b, a);
  const t = along(rayOrigin, rayDir, a, d);
  return add(a, mul(d, Math.min(1, Math.max(0, t ?? 0))));
}

const unit = (axis: number): V3 => [axis === 0 ? 1 : 0, axis === 1 ? 1 : 0, axis === 2 ? 1 : 0];

/** The point of an axis from `first` that is under the pointer. */
export function onAxis(rayOrigin: V3, rayDir: V3, first: V3, axis: number): V3 | null {
  const t = along(rayOrigin, rayDir, first, unit(axis));
  return t === null ? null : add(first, mul(unit(axis), t));
}

/** A reference brought onto the locked axis: "as high as that corner". */
export function levelWith(first: V3, axis: number, reference: V3): V3 {
  const p: V3 = [...first];
  p[axis] = reference[axis];
  return p;
}

/** The axis two points lie on, or -1. */
export function axisOf(a: V3, b: V3, tolerance = 0.05): number {
  const d = sub(b, a).map(Math.abs);
  const free = [0, 1, 2].filter((i) => d[i] > tolerance);
  return free.length === 1 ? free[0] : -1;
}

/** The axis from `first` the pointer is on, when it is near enough on the screen. */
export function inferAxis(rayOrigin: V3, rayDir: V3, first: V3, cursor: V2, project: (p: V3) => V2 | null): { axis: number; point: V3 } | null {
  let best: { axis: number; point: V3; off: number } | null = null;
  for (let axis = 0; axis < 3; axis++) {
    const point = onAxis(rayOrigin, rayDir, first, axis);
    if (!point || Math.abs(point[axis] - first[axis]) < 0.5) continue;
    const s = project(point);
    if (!s) continue;
    const off = Math.hypot(s[0] - cursor[0], s[1] - cursor[1]);
    if (off <= REACH.axis && (!best || off < best.off)) best = { axis, point, off };
  }
  return best && { axis: best.axis, point: best.point };
}

export type Candidate = { kind: "endpoint" | "midpoint" | "edge"; point: V3; off: number };

/** The candidates within reach, the best first: an end before a middle, a middle before a point of an edge. */
export function rankSnaps(list: Candidate[]): Candidate[] {
  const order = { endpoint: 0, midpoint: 1, edge: 2 };
  return list.filter((c) => c.off <= REACH[c.kind]).sort((a, b) => order[a.kind] - order[b.kind] || a.off - b.off);
}

/** The distance on the screen from the pointer to a segment. */
export function offSegment(cursor: V2, a: V2, b: V2): number {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    len = dx * dx + dy * dy;
  const t = len ? Math.min(1, Math.max(0, ((cursor[0] - a[0]) * dx + (cursor[1] - a[1]) * dy) / len)) : 0;
  return Math.hypot(a[0] + dx * t - cursor[0], a[1] + dy * t - cursor[1]);
}
