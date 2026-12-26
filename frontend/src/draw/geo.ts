// Snapping and measuring on a drawing. The same code as in GNEZDO (frontend/src/import/measure.ts and draw.ts): both apps
// measure alike. Everything is in mm on the sheet, y up; the scale comes in later (sheet.ts).
import type { Key } from "../i18n";

const { acos, asin, atan2, cos, hypot, sin } = Math;
export interface Pt { x: number; y: number }
export type Entity =
  | { id: string; kind: "line"; a: Pt; b: Pt }
  /** counter-clockwise from start to end, degrees */
  | { id: string; kind: "arc"; c: Pt; r: number; start: number; end: number }
  | { id: string; kind: "circle"; c: Pt; r: number }
  /** points on a curve, joined by straight lines */
  | { id: string; kind: "spline"; fit: Pt[] };
/** An endless aid line. */
export type Aid = { id: string; kind: "xline"; p: Pt; d: Pt };
export type SnapKind = "end" | "mid" | "center" | "quadrant" | "intersection" | "perpendicular" | "tangent" | "nearest" | "ortho";
export interface Snap { p: Pt; kind: SnapKind }

/** What a click picked: an end point, a straight line, or an arc / circle (by its center). */
export type Pick =
  | { kind: "point"; p: Pt }
  | { kind: "line"; id: string; a: Pt; b: Pt; at: Pt }
  | { kind: "round"; id: string; c: Pt; r: number; full: boolean; at: Pt; start?: number; end?: number };

/** A drawn measurement, in mm (drawing coordinates). */
export type Measure =
  | { kind: "distance"; from: Pt; to: Pt; value: number; ext: [Pt, Pt][] }
  | { kind: "radius"; c: Pt; to: Pt; r: number }
  | { kind: "diameter"; a: Pt; b: Pt; d: number }
  | { kind: "angle"; at: Pt; u1: Pt; u2: Pt; deg: number; ext: [Pt, Pt][] }
  /** along X or Y only, as DIMLINEAR in AutoCAD */
  | { kind: "linear"; a: Pt; b: Pt; axis: "x" | "y"; value: number }
  /** length along an arc: counter-clockwise from start to end (degrees), end after start */
  | { kind: "arclen"; c: Pt; r: number; start: number; end: number; len: number };

export type MeasureResult = { ok: true; m: Measure } | { ok: false; message: Key };

export const sub = (a: Pt, b: Pt): Pt => ({ x: a.x - b.x, y: a.y - b.y });
export const add = (a: Pt, b: Pt): Pt => ({ x: a.x + b.x, y: a.y + b.y });
export const mul = (a: Pt, k: number): Pt => ({ x: a.x * k, y: a.y * k });
export const dot = (a: Pt, b: Pt) => a.x * b.x + a.y * b.y;
export const cross = (a: Pt, b: Pt) => a.x * b.y - a.y * b.x;
const len = (a: Pt) => hypot(a.x, a.y);
export const dist = (a: Pt, b: Pt) => len(sub(a, b));
export const unit = (a: Pt): Pt => { const l = len(a) || 1; return { x: a.x / l, y: a.y / l }; };

const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
const norm360 = (d: number) => ((d % 360) + 360) % 360;
export const on = (c: Pt, r: number, d: number): Pt => ({ x: c.x + r * cos(rad(d)), y: c.y + r * sin(rad(d)) });
/** Is the angle (degrees) on the arc from start counter-clockwise to end? */
export const onArc = (a: number, start: number, end: number) => norm360(a - start) <= norm360(end - start) + 1e-9;

/** Lines closer to parallel than this (degrees) count as parallel. */
const PARALLEL_DEG = 0.01;

/** Foot of the perpendicular from p to the (endless) line through a and b. */
export function foot(p: Pt, a: Pt, b: Pt): Pt {
  const d = sub(b, a);
  const t = dot(sub(p, a), d) / (dot(d, d) || 1);
  return add(a, mul(d, t));
}

/** Dashed extension from the nearer end of segment a-b to q, when q is off the segment. */
function extension(q: Pt, a: Pt, b: Pt): [Pt, Pt][] {
  const d = sub(b, a);
  const t = dot(sub(q, a), d) / (dot(d, d) || 1);
  if (t < -1e-9) return [[a, q]];
  if (t > 1 + 1e-9) return [[b, q]];
  return [];
}

/** The pick for an entity clicked at `at` (a point on or near it). Splines cannot be measured. */
export function pickEntity(e: Entity, at: Pt): Pick | null {
  if (e.kind === "line") return { kind: "line", id: e.id, a: e.a, b: e.b, at: foot(at, e.a, e.b) };
  if (e.kind === "arc") return { kind: "round", id: e.id, c: e.c, r: e.r, full: false, at, start: e.start, end: e.end };
  if (e.kind === "circle") return { kind: "round", id: e.id, c: e.c, r: e.r, full: true, at };
  return null;
}

/** Point on the circle in the direction of the click (or straight right when clicked at the center). */
const onCircle = (c: Pt, r: number, at: Pt) => {
  const u = dist(at, c) > 1e-9 ? unit(sub(at, c)) : { x: 1, y: 0 };
  return add(c, mul(u, r));
};

export function radiusOf(p: Pick | null): MeasureResult {
  if (!p || p.kind !== "round") return { ok: false, message: "m.round" };
  return { ok: true, m: { kind: "radius", c: p.c, to: onCircle(p.c, p.r, p.at), r: p.r } };
}

export function diameterOf(p: Pick | null): MeasureResult {
  if (!p || p.kind !== "round") return { ok: false, message: "m.round" };
  const b = onCircle(p.c, p.r, p.at);
  return { ok: true, m: { kind: "diameter", a: add(p.c, sub(p.c, b)), b, d: 2 * p.r } };
}

/** Length along an arc, as "Arc L" in GNEZDO's Import 2D. A full circle has no ends to measure between. */
export function arcLengthOf(p: Pick | null): MeasureResult {
  if (!p || p.kind !== "round" || p.full || p.start === undefined || p.end === undefined) return { ok: false, message: "m.arc" };
  const sweep = norm360(p.end - p.start) || 360;
  return { ok: true, m: { kind: "arclen", c: p.c, r: p.r, start: p.start, end: p.start + sweep, len: p.r * rad(sweep) } };
}

/**
 * Angle between two straight lines, measured at their crossing, on the side where they were
 * clicked (like AutoCAD): click near the ends that form the angle you want.
 */
export function angleOf(p1: Pick, p2: Pick): MeasureResult {
  if (p1.kind !== "line" || p2.kind !== "line") return { ok: false, message: "m.lines" };
  const d1 = sub(p1.b, p1.a), d2 = sub(p2.b, p2.a);
  const c = cross(d1, d2);
  const sin = Math.abs(c) / (len(d1) * len(d2) || 1);
  if (asin(Math.min(sin, 1)) * 180 / Math.PI < PARALLEL_DEG) return { ok: false, message: "m.parallel" };
  // crossing of the endless lines
  const t = cross(sub(p2.a, p1.a), d2) / c;
  const at = add(p1.a, mul(d1, t));
  // each arm points from the crossing towards where the line was clicked (or its far end)
  const arm = (pk: { a: Pt; b: Pt; at: Pt }) => {
    if (dist(pk.at, at) > 1e-6) return unit(sub(pk.at, at));
    return unit(sub(dist(pk.a, at) > dist(pk.b, at) ? pk.a : pk.b, at));
  };
  const u1 = arm(p1), u2 = arm(p2);
  const deg = acos(Math.max(-1, Math.min(1, dot(u1, u2)))) * 180 / Math.PI;
  return { ok: true, m: { kind: "angle", at, u1, u2, deg, ext: [...extension(at, p1.a, p1.b), ...extension(at, p2.a, p2.b)] } };
}

/** The point a pick stands for: an end point, or the center of an arc / circle. */
const pointOf = (p: Pick): Pt | null => (p.kind === "point" ? p.p : p.kind === "round" ? p.c : null);

/** From point q square onto line l (shortest distance to the endless line). */
function pointToLine(q: Pt, l: { a: Pt; b: Pt }): Measure {
  const f = foot(q, l.a, l.b);
  return { kind: "distance", from: q, to: f, value: dist(q, f), ext: extension(f, l.a, l.b) };
}

/** The distance of two points along X or along Y; of a line the spot that was tapped counts, of an arc or a circle its center. */
export function linearOf(p1: Pick, p2: Pick, axis: "x" | "y"): MeasureResult {
  const at = (p: Pick) => pointOf(p) ?? (p as Pick & { kind: "line" }).at, a = at(p1), b = at(p2), value = Math.abs(a[axis] - b[axis]);
  return value < 1e-6 ? { ok: false, message: "m.zeroAxis" } : { ok: true, m: { kind: "linear", a, b, axis, value } };
}
/** Which way a dimension placed at p measures, as in AutoCAD: above or below the points along X, beside them along Y. */
export function axisAt(p1: Pick, p2: Pick, p: Pt): "x" | "y" {
  const at = (q: Pick) => pointOf(q) ?? (q as Pick & { kind: "line" }).at, a = at(p1), b = at(p2);
  if (Math.abs(a.x - b.x) < 1e-6 || Math.abs(a.y - b.y) < 1e-6) return Math.abs(a.x - b.x) < Math.abs(a.y - b.y) ? "y" : "x";   // straight above or beside each other: only one way measures anything
  const out = (k: "x" | "y") => Math.max(Math.min(a[k], b[k]) - p[k], p[k] - Math.max(a[k], b[k]));
  return out("y") >= out("x") ? "x" : "y";
}

/**
 * Dimension between two picks:
 *   point / center  ↔ point / center: straight distance
 *   line            ↔ point or center: square (perpendicular) to the line
 *   line            ↔ line, parallel: distance between them
 *   line            ↔ line, not parallel: shortest distance (from the end point nearest to the other line)
 */
export function dimensionOf(p1: Pick, p2: Pick): MeasureResult {
  if (p1.kind === "line" && p2.kind === "line") {
    const d1 = sub(p1.b, p1.a), d2 = sub(p2.b, p2.a);
    const sin = Math.abs(cross(d1, d2)) / (len(d1) * len(d2) || 1);
    if (asin(Math.min(sin, 1)) * 180 / Math.PI < PARALLEL_DEG) {
      const m = pointToLine(p1.at, p2);
      if (m.kind === "distance" && m.value < 1e-6) return { ok: false, message: "m.zero" };
      return { ok: true, m };
    }
    // not parallel: the end point nearest to the other line, to its nearest point on that line
    // (square to it where it can be; to its end otherwise)
    const t1 = cross(sub(p2.a, p1.a), d2) / cross(d1, d2), t2 = cross(sub(p2.a, p1.a), d1) / cross(d1, d2);
    if (t1 >= -1e-9 && t1 <= 1 + 1e-9 && t2 >= -1e-9 && t2 <= 1 + 1e-9) return { ok: false, message: "m.cross" };
    const toSegment = (q: Pt, l: { a: Pt; b: Pt }): Measure => {
      const d = sub(l.b, l.a);
      const t = Math.max(0, Math.min(1, dot(sub(q, l.a), d) / (dot(d, d) || 1)));
      const f = add(l.a, mul(d, t));
      return { kind: "distance", from: q, to: f, value: dist(q, f), ext: [] };
    };
    const options = [...[p1.a, p1.b].map((q) => toSegment(q, p2)), ...[p2.a, p2.b].map((q) => toSegment(q, p1))] as (Measure & { kind: "distance" })[];
    return { ok: true, m: options.reduce((a, b) => (b.value < a.value ? b : a)) };
  }
  if (p1.kind === "line" || p2.kind === "line") {
    const l = (p1.kind === "line" ? p1 : p2) as Pick & { kind: "line" };
    const o = p1.kind === "line" ? p2 : p1;
    const q = pointOf(o)!;
    const m = pointToLine(q, l);
    if (m.kind === "distance" && m.value < 1e-6) return { ok: false, message: "m.zero" };
    return { ok: true, m };
  }
  const a = pointOf(p1)!, b = pointOf(p2)!;
  const v = dist(a, b);
  if (v < 1e-6) return { ok: false, message: "m.zero" };
  return { ok: true, m: { kind: "distance", from: a, to: b, value: v, ext: [] } };
}

/** Anything a point can snap to, as plain geometry. */
type Curve =
  | { t: "seg"; a: Pt; b: Pt }
  | { t: "inf"; p: Pt; d: Pt }
  | { t: "arc"; c: Pt; r: number; start: number; end: number }
  | { t: "circle"; c: Pt; r: number };

function curvesOf(ents: Entity[], aids: Aid[]): Curve[] {
  const out: Curve[] = [];
  for (const e of ents) {
    if (e.kind === "line") out.push({ t: "seg", a: e.a, b: e.b });
    else if (e.kind === "arc") out.push({ t: "arc", c: e.c, r: e.r, start: e.start, end: e.end });
    else if (e.kind === "circle") out.push({ t: "circle", c: e.c, r: e.r });
    else for (let i = 1; i < e.fit.length; i++) out.push({ t: "seg", a: e.fit[i - 1], b: e.fit[i] });
  }
  for (const a of aids) out.push({ t: "inf", p: a.p, d: a.d });
  return out;
}

/** The nearest point of a curve to p. */
function nearest(c: Curve, p: Pt): Pt {
  if (c.t === "seg") {
    const d = sub(c.b, c.a), L = dot(d, d) || 1;
    const t = Math.max(0, Math.min(1, dot(sub(p, c.a), d) / L));
    return add(c.a, mul(d, t));
  }
  if (c.t === "inf") return add(c.p, mul(c.d, dot(sub(p, c.p), c.d)));
  const u = dist(p, c.c) > 1e-12 ? unit(sub(p, c.c)) : { x: 1, y: 0 };
  if (c.t === "circle") return add(c.c, mul(u, c.r));
  const a = deg(atan2(u.y, u.x));
  if (onArc(a, c.start, c.end)) return add(c.c, mul(u, c.r));
  const s = on(c.c, c.r, c.start), e = on(c.c, c.r, c.end);
  return dist(s, p) < dist(e, p) ? s : e;
}
const curveDist = (c: Curve, p: Pt) => dist(nearest(c, p), p);

/** Where two curves cross (circles and arcs as their circles, then kept when on the arc / segment). */
function meet(a: Curve, b: Curve): Pt[] {
  const asLine = (c: Curve): { p: Pt; d: Pt } | null => (c.t === "seg" ? { p: c.a, d: unit(sub(c.b, c.a)) } : c.t === "inf" ? c : null);
  const asCircle = (c: Curve): { c: Pt; r: number } | null => (c.t === "arc" || c.t === "circle" ? c : null);
  let pts: Pt[] = [];
  const la = asLine(a), lb = asLine(b), ca = asCircle(a), cb = asCircle(b);
  if (la && lb) { const x = lineX(la.p, la.d, lb.p, lb.d); if (x) pts = [x]; }
  else if (la && cb) pts = lineCircle(la.p, la.d, cb.c, cb.r);
  else if (ca && lb) pts = lineCircle(lb.p, lb.d, ca.c, ca.r);
  else if (ca && cb) pts = circleCircle(ca.c, ca.r, cb.c, cb.r);
  const ok = (c: Curve, q: Pt) => {
    if (c.t === "seg") { const d = sub(c.b, c.a); const t = dot(sub(q, c.a), d) / (dot(d, d) || 1); return t >= -1e-9 && t <= 1 + 1e-9; }
    if (c.t === "arc") return onArc(deg(atan2(q.y - c.c.y, q.x - c.c.x)), c.start, c.end);
    return true;
  };
  return pts.filter((q) => ok(a, q) && ok(b, q));
}

/** Crossing of two endless lines (point + unit direction), or null when parallel. */
export function lineX(p: Pt, d: Pt, q: Pt, e: Pt): Pt | null {
  const den = cross(d, e);
  if (Math.abs(den) < 1e-12) return null;
  const t = cross(sub(q, p), e) / den;
  return add(p, mul(d, t));
}
function lineCircle(p: Pt, d: Pt, c: Pt, r: number): Pt[] {
  const f = sub(p, c);
  const b = dot(f, d), cc = dot(f, f) - r * r;
  const disc = b * b - cc;
  if (disc < -1e-9) return [];
  const s = Math.sqrt(Math.max(0, disc));
  return disc < 1e-12 ? [add(p, mul(d, -b))] : [add(p, mul(d, -b - s)), add(p, mul(d, -b + s))];
}
function circleCircle(c1: Pt, r1: number, c2: Pt, r2: number): Pt[] {
  const d = dist(c1, c2);
  if (d < 1e-12 || d > r1 + r2 + 1e-9 || d < Math.abs(r1 - r2) - 1e-9) return [];
  const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, r1 * r1 - a * a));
  const u = unit(sub(c2, c1)), m = add(c1, mul(u, a)), n = { x: -u.y, y: u.x };
  return h < 1e-9 ? [m] : [add(m, mul(n, h)), add(m, mul(n, -h))];
}

/** Lower is preferred when two snaps are about as near. */
const RANK: Record<SnapKind, number> = { end: 0, intersection: 1, center: 2, mid: 2, quadrant: 2, perpendicular: 3, tangent: 3, ortho: 4, nearest: 5 };

/**
 * The snap nearest the pointer (within tol mm), of the kinds allowed. `from` is the last point placed
 * (for perpendicular and tangent).
 */
export function findSnap(p: Pt, tol: number, ents: Entity[], aids: Aid[], allowed: ReadonlySet<SnapKind>, from?: Pt | null, reach = tol): Snap | null {
  let best: (Snap & { d: number }) | null = null;
  const take = (q: Pt, kind: SnapKind) => {
    if (!allowed.has(kind)) return;
    const d = dist(q, p);
    if (d > tol) return;
    // a preferred kind wins over a slightly nearer one (a third of the tolerance)
    const score = d + RANK[kind] * tol * 0.12;
    if (!best || score < best.d) best = { p: { ...q }, kind, d: score };
  };
  for (const e of ents) {
    if (e.kind === "line") { take(e.a, "end"); take(e.b, "end"); take(mul(add(e.a, e.b), 0.5), "mid"); }
    else if (e.kind === "arc") {
      take(on(e.c, e.r, e.start), "end"); take(on(e.c, e.r, e.end), "end");
      take(on(e.c, e.r, e.start + norm360(e.end - e.start) / 2), "mid");
      take(e.c, "center");
      for (const q of [0, 90, 180, 270]) if (onArc(q, e.start, e.end)) take(on(e.c, e.r, q), "quadrant");
    } else if (e.kind === "circle") {
      take(e.c, "center");
      for (const q of [0, 90, 180, 270]) take(on(e.c, e.r, q), "quadrant");
    } else { take(e.fit[0], "end"); take(e.fit[e.fit.length - 1], "end"); }
  }
  // crossings among what passes near the pointer
  const curves = curvesOf(ents, aids);
  const near = curves.filter((c) => curveDist(c, p) <= tol);
  if (allowed.has("intersection")) for (let i = 0; i < near.length; i++) for (let j = i + 1; j < near.length; j++) for (const q of meet(near[i], near[j])) take(q, "intersection");
  if (from) {
    for (const c of near) {
      if (c.t === "seg" || c.t === "inf") {
        // square onto the line (on the segment)
        const d = c.t === "seg" ? unit(sub(c.b, c.a)) : c.d, o = c.t === "seg" ? c.a : c.p;
        const f = add(o, mul(d, dot(sub(from, o), d)));
        if (c.t === "inf" || dist(nearest(c, f), f) < 1e-6) take(f, "perpendicular");
      } else {
        const r = dist(from, c.c);
        if (r > 1e-9) {
          // straight onto the circle (both sides), on the arc when it is one
          const u = unit(sub(from, c.c));
          for (const q of [add(c.c, mul(u, c.r)), add(c.c, mul(u, -c.r))]) if (c.t === "circle" || onArc(deg(atan2(q.y - c.c.y, q.x - c.c.x)), c.start, c.end)) take(q, "perpendicular");
        }
        if (r > c.r + 1e-9) {
          // the two points where a line from `from` touches the circle
          const a0 = atan2(from.y - c.c.y, from.x - c.c.x), b = acos(c.r / r);
          for (const a of [a0 + b, a0 - b]) {
            const q = { x: c.c.x + c.r * cos(a), y: c.c.y + c.r * sin(a) };
            if (c.t === "circle" || onArc(deg(a), c.start, c.end)) take(q, "tangent");
          }
        }
      }
    }
  }
  const b = best as (Snap & { d: number }) | null;
  if (b) return { p: b.p, kind: b.kind };
  // nothing else: onto the nearest line, arc, circle or aid line within reach
  if (allowed.has("nearest")) {
    let on: Pt | null = null, dn = reach;
    for (const c of curves) { const q = nearest(c, p), d = dist(q, p); if (d <= dn) { on = q; dn = d; } }
    if (on) return { p: { ...on }, kind: "nearest" };
  }
  return null;
}

/** The part of an endless line inside a box (screen or mm), for drawing it; null when it misses the box. */
export function clipLine(p: Pt, d: Pt, box: { minX: number; minY: number; maxX: number; maxY: number }): [Pt, Pt] | null {
  let t0 = -Infinity, t1 = Infinity;
  const slab = (o: number, v: number, lo: number, hi: number) => {
    if (Math.abs(v) < 1e-12) return o >= lo && o <= hi;
    let a = (lo - o) / v, b = (hi - o) / v;
    if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, b);
    return t0 <= t1;
  };
  if (!slab(p.x, d.x, box.minX, box.maxX) || !slab(p.y, d.y, box.minY, box.maxY)) return null;
  if (!isFinite(t0) || !isFinite(t1)) return null;
  return [add(p, mul(d, t0)), add(p, mul(d, t1))];
}

/** Within maxDeg of horizontal or vertical seen from `from`: the point put exactly level ("h") or plumb ("v"). */
export function orthoSnap(from: Pt, p: Pt, maxDeg = 3): { p: Pt; dir: "h" | "v" } | null {
  const dx = p.x - from.x, dy = p.y - from.y;
  if (hypot(dx, dy) < 1e-9) return null;
  const a = Math.abs((atan2(dy, dx) * 180) / Math.PI);   // 0 … 180
  if (Math.min(a, 180 - a) <= maxDeg) return { p: { x: p.x, y: from.y }, dir: "h" };
  if (Math.abs(90 - a) <= maxDeg) return { p: { x: from.x, y: p.y }, dir: "v" };
  return null;
}
