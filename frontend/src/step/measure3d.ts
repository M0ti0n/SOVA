// Measuring in 3D, calculated as in GNEZDO's 3D Extractor (frontend/src/import/step/measure3d.ts), so that both apps give the same number:
// a corner, a straight edge, a circle, a flat or a round face, and what lies between two of them. Here the picks can be on two parts of an assembly.
import type { Key } from "../i18n";
import { acos, asin } from "./detMath";
import { add3, cross3, dot3, len3, mul3, sub3, unit3, type V3 } from "./step";

export type MPick =
  | { kind: "point"; p: V3 }
  | { kind: "line"; a: V3; b: V3 }
  | { kind: "circle"; c: V3; z: V3; r: number; full: boolean }
  | { kind: "plane"; o: V3; n: V3 }
  | { kind: "cyl"; c: V3; d: V3; r: number };
/** a value with what it is (a text key); deg: an angle */
export interface Val { k: Key; v?: number; deg?: boolean }

/** The point it stands for. */
export const refPoint = (m: MPick): V3 => (m.kind === "point" ? m.p : m.kind === "line" ? mul3(add3(m.a, m.b), 0.5) : m.kind === "plane" ? m.o : m.c);
const axisOf = (m: MPick): V3 | null => (m.kind === "cyl" ? unit3(m.d) : m.kind === "circle" ? unit3(m.z) : m.kind === "line" ? unit3(sub3(m.b, m.a)) : null);
type Round = Extract<MPick, { r: number }>;
const isRound = (m: MPick): m is Round => m.kind === "cyl" || m.kind === "circle";
const PAR = 1 - 1e-6, toDeg = (r: number) => (r * 180) / Math.PI, angle = (c: number) => toDeg(acos(Math.max(-1, Math.min(1, c)))), across = (w: V3, d: V3) => len3(sub3(w, mul3(d, dot3(w, d))));

/** What lies between two picks: the first value is the one asked for. */
export function relate(a: MPick, b: MPick): Val[] {
  const dv = sub3(refPoint(b), refPoint(a));
  if (a.kind === "plane" && b.kind === "plane") {
    const c = dot3(a.n, b.n);
    if (Math.abs(c) > PAR) return [{ k: "3m.planes", v: Math.abs(dot3(dv, a.n)) }, { k: c < 0 ? "3m.facing" : "3m.step" }];
    return [{ k: "3m.planesA", v: 180 - angle(c), deg: true }, { k: "3m.bendA", v: angle(c), deg: true }];
  }
  if (a.kind === "plane" || b.kind === "plane") {
    const pl = (a.kind === "plane" ? a : b) as Extract<MPick, { kind: "plane" }>, o = a.kind === "plane" ? b : a, ax = axisOf(o), out: Val[] = [];
    const along = !!ax && (o.kind === "circle" ? Math.abs(dot3(ax, pl.n)) > PAR : Math.abs(dot3(ax, pl.n)) < 1e-6);
    if (o.kind === "point" || along || o.kind === "circle") out.push({ k: o.kind === "point" ? "3m.pointFace" : o.kind === "line" ? "3m.edgeFace" : o.kind === "cyl" ? "3m.axisFace" : "3m.centerFace", v: Math.abs(dot3(sub3(refPoint(o), pl.o), pl.n)) });
    if (ax && o.kind !== "circle" && !along) out.push({ k: "3m.angleFace", v: toDeg(asin(Math.min(1, Math.abs(dot3(ax, pl.n))))), deg: true });
    if (isRound(o)) out.push({ k: "3m.dia", v: 2 * o.r });
    return out;
  }
  if (isRound(a) && isRound(b)) {
    const da = axisOf(a)!, db = axisOf(b)!, out: Val[] = [];
    if (Math.abs(dot3(da, db)) > PAR) {
      const d = across(dv, da), l = Math.abs(dot3(dv, da)), wall = d - a.r - b.r;
      if (d < 0.005) out.push({ k: "3m.coaxial" }); else out.push({ k: "3m.axes", v: d });
      if (l > 1e-3) out.push({ k: "3m.along", v: l });
      if (wall > 0) out.push({ k: "3m.wall", v: wall });
    } else out.push({ k: "3m.centers", v: len3(dv) }, { k: "3m.axesA", v: angle(Math.abs(dot3(da, db))), deg: true });
    return [...out, { k: "3m.dia", v: 2 * a.r }, { k: "3m.dia", v: 2 * b.r }];
  }
  if (a.kind === "line" && b.kind === "line") {
    const da = axisOf(a)!, db = axisOf(b)!;
    if (Math.abs(dot3(da, db)) > PAR) return [{ k: "3m.edges", v: across(sub3(b.a, a.a), da) }];
    const n = cross3(da, db), out: Val[] = [{ k: "3m.edgesA", v: angle(Math.abs(dot3(da, db))), deg: true }];
    if (len3(n) > 1e-9) { const s = Math.abs(dot3(sub3(b.a, a.a), unit3(n))); if (s > 1e-3) out.push({ k: "3m.shortest", v: s }); }
    return out;
  }
  if (isRound(a) || isRound(b)) {
    const h = (isRound(a) ? a : b) as Round, o = isRound(a) ? b : a, ax = axisOf(h)!, end: Val = { k: "3m.dia", v: 2 * h.r };
    if (o.kind === "line") {
      const d = axisOf(o)!, w = sub3(refPoint(h), o.a);
      return Math.abs(dot3(ax, d)) > PAR ? [{ k: "3m.axisEdge", v: across(w, ax) }, end] : [{ k: "3m.centerEdge", v: across(w, d) }, end];
    }
    return [{ k: "3m.axisPoint", v: across(sub3(refPoint(o), refPoint(h)), ax) }, end];
  }
  if (a.kind === "line" || b.kind === "line") {
    const l = (a.kind === "line" ? a : b) as Extract<MPick, { kind: "line" }>, p = refPoint(a.kind === "line" ? b : a);
    return [{ k: "3m.pointEdge", v: across(sub3(p, l.a), axisOf(l)!) }];
  }
  return [{ k: "3m.points", v: len3(dv) }];
}
/** How far apart two picks are along X, Y and Z; null where it says nothing (a face and an edge have no single point), as in the Extractor. */
export const delta = (a: MPick, b: MPick): V3 | null => (a.kind === "plane" || b.kind === "plane" || (a.kind === "line" && !isRound(b)) || (b.kind === "line" && !isRound(a)) ? null : sub3(refPoint(b), refPoint(a)).map(Math.abs) as V3);
