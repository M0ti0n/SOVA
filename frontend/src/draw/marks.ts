// What is drawn on a drawing in SOVA: dimensions, aid lines, notes and a scale. Positions in mm on the sheet, y up.
import { add, angleOf, arcLengthOf, diameterOf, dimensionOf, dist, dot, linearOf, mul, on, radiusOf, sub, unit, type Measure, type MeasureResult, type Pick, type Pt } from "./geo";
import type { Box, Sheet } from "./sheet";

export type Tool = "hand" | "dim" | "lin" | "round" | "arc" | "ang" | "aid" | "note" | "scale" | "del";
export type MarkData =
  /** k: mm on the sheet for 1 mm of the part when it was measured; off: how far the dimension line stands off;
      least: measured in a view with a piece left out, so the part is this long or longer */
  | { t: "dim" | "lin" | "round" | "arc" | "ang"; picks: Pick[]; m: Measure; k: number; off: number; least?: boolean }
  | { t: "aid"; a: Pt; b: Pt }
  | { t: "note"; at: Pt; to: Pt; text: string }
  /** the scale set by hand: of one view, or (box null) of the sheet */
  | { t: "scale"; box: Box | null; k: number };
export type Mark = MarkData & { id: number; page: number; by?: string; at_?: string };

const inside = (p: Pt, b: Box) => p.x >= b[0] && p.x <= b[2] && p.y >= b[1] && p.y <= b[3];
const area = (b: Box) => (b[2] - b[0]) * (b[3] - b[1]);
export function viewAt(s: Sheet, p: Pt) { return s.views.filter((v) => inside(p, v.box)).sort((a, b) => area(a.box) - area(b.box))[0]; }

/** The scale at a point: set by hand for its view, the view's own, set by hand for the sheet, the sheet's own. */
export function scaleAt(s: Sheet, marks: Mark[], p: Pt): number | null {
  const v = viewAt(s, p), by = marks.filter((x) => x.t === "scale");
  const last = (box: Box | null) => by.filter((x) => String(x.box) === String(box)).at(-1)?.k;
  return v ? last(v.box) ?? v.k : last(null) ?? s.scale;
}
export const pickPoint = (p: Pick): Pt => (p.kind === "point" ? p.p : p.at);
/**
 * The point that says which view was measured, so which scale counts; null: the picks lie in different views.
 * An aid line runs through all views and decides nothing.
 */
export function anchor(s: Sheet, picks: Pick[]): Pt | null {
  const on = picks.filter((p) => !(p.kind === "line" && p.id.startsWith("aid"))).map(pickPoint);
  if (!on.length) return pickPoint(picks[0]);
  return on.every((p) => viewAt(s, p) === viewAt(s, on[0])) ? on[0] : null;
}
export function measure(t: "dim" | "lin" | "round" | "arc" | "ang", p: Pick[], axis: "x" | "y" = "x"): MeasureResult {
  if (t === "lin") return linearOf(p[0], p[1], axis);
  if (t === "arc") return arcLengthOf(p[0]);
  if (t === "ang") return angleOf(p[0], p[1]);
  if (t === "dim") return dimensionOf(p[0], p[1]);
  return p[0].kind === "round" && p[0].full ? diameterOf(p[0]) : radiusOf(p[0]);
}

export const scaleText = (k: number) => { const f = (x: number) => String(+x.toFixed(x < 10 ? 2 : 0)).replace(".", ","); return k <= 1 ? `1:${f(1 / k)}` : `${f(k)}:1`; };
/** a measured number as it is written on the drawing */
export const plain = (x: number, k: number) => String(+x.toFixed(k)).replace(".", ",");
export function valueText(d: MarkData, exact: 0 | 1 | 2): string {
  if (d.t !== "dim" && d.t !== "lin" && d.t !== "round" && d.t !== "arc" && d.t !== "ang") return "";
  const n = plain, about = exact ? "" : "≈ ", m = d.m;
  if (m.kind === "angle") return `${about}${n(m.deg, exact)}°`;
  const mm = (m.kind === "distance" || m.kind === "linear" ? m.value : m.kind === "radius" ? m.r : m.kind === "arclen" ? m.len : m.d) / d.k;
  return `${d.least ? "≥ " : about}${m.kind === "radius" ? "R " : m.kind === "diameter" ? "Ø " : ""}${n(mm, exact)}`;
}

/** The direction a dimension line stands off to. */
export const across = (m: Measure): Pt => { if (m.kind !== "distance") return { x: 0, y: 0 }; const d = unit(sub(m.to, m.from)); return { x: -d.y, y: d.x }; };
/** Where the text of a mark is. */
export function labelAt(d: MarkData): Pt | null {
  if (d.t === "note") return d.to;
  if (d.t === "aid" || d.t === "scale") return null;
  const m = d.m;
  if (m.kind === "distance") return add(mul(add(m.from, m.to), 0.5), mul(across(m), d.off));
  if (m.kind === "radius") return add(m.c, mul(unit(sub(m.to, m.c)), Math.max(m.r / 2, d.off)));
  if (m.kind === "diameter") return add(mul(add(m.a, m.b), 0.5), mul(unit(sub(m.b, m.a)), d.off));
  if (m.kind === "linear") return m.axis === "x" ? { x: (m.a.x + m.b.x) / 2, y: m.a.y + d.off } : { x: m.a.x + d.off, y: (m.a.y + m.b.y) / 2 };
  if (m.kind === "arclen") return on(m.c, m.r + d.off, (m.start + m.end) / 2);
  return add(m.at, mul(unit(add(m.u1, m.u2)), d.off));
}
/** How far a point is from the line of a mark (not its number) [mm on the sheet]. */
export function markDist(d: MarkData, p: Pt): number {
  const seg = (a: Pt, b: Pt) => { const w = sub(b, a), t = Math.max(0, Math.min(1, dot(sub(p, a), w) / (dot(w, w) || 1))); return dist(p, add(a, mul(w, t))); };
  if (d.t === "note") return seg(d.at, d.to);
  if (d.t === "aid") { const u = unit(sub(d.b, d.a)), w = sub(p, d.a); return Math.abs(w.x * u.y - w.y * u.x); }
  if (d.t === "scale") return Infinity;
  const m = d.m, o = mul(across(m), d.off);
  if (m.kind === "distance") return seg(add(m.from, o), add(m.to, o));
  if (m.kind === "linear") return m.axis === "x" ? seg({ x: m.a.x, y: m.a.y + d.off }, { x: m.b.x, y: m.a.y + d.off }) : seg({ x: m.a.x + d.off, y: m.a.y }, { x: m.a.x + d.off, y: m.b.y });
  if (m.kind === "radius") return seg(m.c, m.to);
  if (m.kind === "diameter") return seg(m.a, m.b);
  // an arc: beside its ends, the nearer end
  const [c, r, s, e] = m.kind === "arclen" ? [m.c, m.r + d.off, m.start, m.end] : (() => { const g = (u: Pt) => (Math.atan2(u.y, u.x) * 180) / Math.PI, a = g(m.u1), w = ((g(m.u2) - a + 540) % 360) - 180; return [m.at, d.off, Math.min(a, a + w), Math.max(a, a + w)] as const; })();
  const a = ((((Math.atan2(p.y - c.y, p.x - c.x) * 180) / Math.PI - s) % 360) + 360) % 360;
  return a <= e - s ? Math.abs(dist(p, c) - r) : Math.min(dist(p, on(c, r, s)), dist(p, on(c, r, e)));
}
/** The label was dragged to p. */
export function moveLabel(d: MarkData, p: Pt): MarkData {
  if (d.t === "note") return { ...d, to: p };
  if (d.t === "aid" || d.t === "scale") return d;
  const m = d.m;
  if (m.kind === "distance") return { ...d, off: dot(sub(p, m.from), across(m)) };
  if (m.kind === "radius") return { ...d, off: Math.max(0, dot(sub(p, m.c), unit(sub(m.to, m.c)))) };
  if (m.kind === "diameter") return { ...d, off: dot(sub(p, mul(add(m.a, m.b), 0.5)), unit(sub(m.b, m.a))) };
  if (m.kind === "linear") return { ...d, off: m.axis === "x" ? p.y - m.a.y : p.x - m.a.x };
  if (m.kind === "arclen") return { ...d, off: Math.max(-0.9 * m.r, dist(p, m.c) - m.r) };   // inside the arc too
  return { ...d, off: Math.max(1, dist(p, m.at)) };
}
