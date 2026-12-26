// STEP (ISO 10303-21) reader of GNEZDO's 3D Extractor (frontend/src/import/step/step.ts), for SOVA's 3D view. Different here:
//  - every length unit, also feet, also in a file whose parts have different units (unitsOf);
//  - names with letters such as č, š, ž (\X2\010D\X0\);
//  - cones, balls, rings, B-spline, swept and turned surfaces with their shape (Geo), so that they can be drawn;
//  - a face that cannot be read is left out, not the whole body.
// Edges: LINE, CIRCLE, ELLIPSE, B-spline curves (sampled), SURFACE_CURVE / SEAM_CURVE (their 3D curve).

import { atan2, cos, hypot, sin } from "./detMath";
export type V3 = [number, number, number];

export const sub3 = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add3 = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const mul3 = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot3 = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross3 = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len3 = (a: V3) => hypot(a[0], a[1], a[2]);
export const unit3 = (a: V3): V3 => { const l = len3(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// ------------------------------------------------------------------ the file

export type Val = string | number | null | Ref | Enum | Val[] | Typed;
interface Ref { ref: number }
interface Enum { enum: string }
interface Typed { type: string; args: Val[] }
export interface Entity { type: string; args: Val[]; parts?: Typed[] }

export const isRef = (v: Val | undefined): v is Ref => !!v && typeof v === "object" && "ref" in v;

/** STEP writes letters outside of ASCII as \X2\010D\X0\, \X4\0000010D\X0\, \X\E8 or \S\h. */
const letters = (s: string) => whole(s
  .replace(/\\X2\\((?:[0-9A-Fa-f]{4})+)\\X0\\/g, (_, h: string) => h.match(/.{4}/g)!.map((x) => String.fromCharCode(parseInt(x, 16))).join(""))
  .replace(/\\X4\\((?:[0-9A-Fa-f]{8})+)\\X0\\/g, (_, h: string) => h.match(/.{8}/g)!.map((x) => String.fromCodePoint(Math.min(0x10ffff, parseInt(x, 16)))).join(""))
  .replace(/\\X\\([0-9A-Fa-f]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)))
  .replace(/\\S\\(.)/g, (_, c: string) => String.fromCharCode(c.charCodeAt(0) + 128))
  .replace(/\\\\/g, "\\"));
/** Some programs write UTF-8 as if each byte were a letter (PloÅ¡Ä\x8Da): put together again. Other text is never valid as UTF-8. */
const whole = (s: string) => {
  if (!/[\x80-\xff]/.test(s) || /[^\x00-\xff]/.test(s)) return s;
  try { return new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(s, (c) => c.charCodeAt(0))); } catch { return s; }
};

/** The DATA section's entities by number. */
export function parseStep(text: string): Map<number, Entity> {
  const at = text.indexOf("DATA;");
  if (at < 0 || !/ISO-10303-21/.test(text.slice(0, 200))) throw new Error("This is not a STEP file");
  const s = text;
  let i = at + 5;
  const n = s.length;
  const ws = () => { while (i < n) { const c = s[i]; if (c === " " || c === "\n" || c === "\r" || c === "\t") i++; else if (c === "/" && s[i + 1] === "*") { const e = s.indexOf("*/", i + 2); i = e < 0 ? n : e + 2; } else break; } };
  const word = () => { const b = i; while (i < n && /[A-Za-z0-9_]/.test(s[i])) i++; return s.slice(b, i); };
  const value = (): Val => {
    ws();
    const c = s[i];
    if (c === "'") {
      let out = ""; i++;
      while (i < n) { if (s[i] === "'") { if (s[i + 1] === "'") { out += "'"; i += 2; continue; } i++; break; } out += s[i++]; }
      return /[\\\x80-\uffff]/.test(out) ? letters(out) : out;
    }
    if (c === "#") { i++; const b = i; while (/[0-9]/.test(s[i])) i++; return { ref: Number(s.slice(b, i)) }; }
    if (c === "$" || c === "*") { i++; return null; }
    if (c === ".") { i++; const b = i; while (i < n && s[i] !== ".") i++; const e = s.slice(b, i); i++; return { enum: e }; }
    if (c === "(") { i++; return list(); }
    if (/[-+0-9.]/.test(c)) { const b = i; while (i < n && /[-+0-9.Ee]/.test(s[i])) i++; return Number(s.slice(b, i)); }
    if (/[A-Za-z]/.test(c)) { const t = word(); ws(); if (s[i] === "(") { i++; return { type: t, args: list() }; } return t; }
    throw new Error(`STEP: unexpected "${c}"`);
  };
  const list = (): Val[] => {
    const out: Val[] = [];
    ws();
    if (s[i] === ")") { i++; return out; }
    for (;;) {
      out.push(value());
      ws();
      if (s[i] === ",") { i++; continue; }
      if (s[i] === ")") { i++; return out; }
      throw new Error("STEP: a list is not closed");
    }
  };
  const ents = new Map<number, Entity>();
  for (;;) {
    ws();
    if (i >= n || s.startsWith("ENDSEC", i)) break;
    if (s[i] !== "#") { i++; continue; }
    i++;
    const b = i; while (/[0-9]/.test(s[i])) i++;
    const id = Number(s.slice(b, i));
    ws(); if (s[i] === "=") i++; ws();
    if (s[i] === "(") {
      // a complex entity: ( A(...) B(...) ... )
      i++;
      const parts: Typed[] = [];
      for (;;) { ws(); if (s[i] === ")") { i++; break; } const t = word(); ws(); i++; parts.push({ type: t, args: list() }); }
      ents.set(id, { type: "COMPLEX", args: [], parts });
    } else {
      const t = word(); ws(); i++;
      ents.set(id, { type: t, args: list() });
    }
    ws(); if (s[i] === ";") i++;
  }
  return ents;
}

// ------------------------------------------------------------------ the solid

export type Surf =
  | { kind: "plane"; o: V3; n: V3; x: V3 }
  | { kind: "cyl"; a: V3; d: V3; x: V3; r: number }
  | { kind: "other"; type: string; geo?: Geo };

/** A curve as a function of its parameter. */
export interface Curve { at: (t: number) => V3; t0: number; t1: number; /** where it has a corner */ kinks?: number[] }
/** The shape of a surface that is neither flat nor a cylinder. */
export type Geo =
  | { g: "cone"; a: V3; d: V3; x: V3; r: number; /** radius for 1 mm along the axis */ k: number }
  | { g: "ball"; a: V3; d: V3; x: V3; r: number }
  | { g: "ring"; a: V3; d: V3; x: V3; R: number; r: number }
  | { g: "spline"; at: (u: number, v: number) => V3; u0: number; u1: number; v0: number; v1: number; ku: number[]; kv: number[] }
  | { g: "turned"; c: Curve; a: V3; d: V3 }
  | { g: "swept"; c: Curve; d: V3 };

export interface Edge {
  /** the EDGE_CURVE's number: two faces share it */
  id: number;
  /** points along it, in the loop's direction */
  pts: V3[];
  /** a circle arc (for a clean flat pattern: arcs stay arcs) */
  arc?: { c: V3; z: V3; r: number };
  line?: boolean;
}

export interface Face {
  id: number;
  surf: Surf;
  /** its normal points out of the material (the face's sense applied) */
  sense: boolean;
  loops: { outer: boolean; edges: Edge[] }[];
}

/** A color, 0..1 each. */
export type RGB = [number, number, number];

/** color: the body's color in the STEP file (if it has one); faceColor: faces colored on their own */
export interface Solid { faces: Face[]; unitMm: number; name: string; problems: string[]; color?: RGB; faceColor?: Record<number, RGB> }

const SI: Record<string, number> = { EXA: 1e18, PETA: 1e15, TERA: 1e12, GIGA: 1e9, MEGA: 1e6, KILO: 1e3, HECTO: 100, DECA: 10, DECI: 0.1, CENTI: 0.01, MILLI: 1e-3, MICRO: 1e-6, NANO: 1e-9, PICO: 1e-12 };
const KNOWN: [RegExp, number][] = [[/INCH/i, 25.4], [/F[OE][OE]T/i, 304.8], [/YARD/i, 914.4], [/MIL$/i, 0.0254], [/MILLI/i, 1], [/CENTI/i, 10], [/MET(RE|ER)/i, 1000]];
export interface Units { /** mm of one unit of length */ mm: number; /** radians of one unit of angle */ rad: number }

/** What the numbers of each representation (a part's shape, an assembly) are in: a file can mix parts drawn in mm and in inches. */
export function unitsOf(E: Map<number, Entity>): { first: Units; of: (rep: number | undefined) => Units } {
  const has = (e: Entity | undefined, t: string) => (e?.type === t ? e.args : e?.parts?.find((p) => p.type === t)?.args);
  const size = (id: number, depth = 0): number | null => {   // in metres or radians
    const e = E.get(id), si = has(e, "SI_UNIT"), conv = has(e, "CONVERSION_BASED_UNIT");
    if (conv) {
      const m = isRef(conv[1]) ? E.get(conv[1].ref) : undefined, w = has(m, "MEASURE_WITH_UNIT") ?? has(m, "LENGTH_MEASURE_WITH_UNIT") ?? has(m, "PLANE_ANGLE_MEASURE_WITH_UNIT");
      const v = w?.[0], n = typeof v === "number" ? v : v && typeof v === "object" && "args" in v ? Number(v.args[0]) : NaN, base = w && isRef(w[1]) && depth < 5 ? size(w[1].ref, depth + 1) : null;
      if (n > 0 && base) return n * base;
      const k = KNOWN.find(([x]) => x.test(String(conv[0])));
      return k ? k[1] / 1000 : /DEG/i.test(String(conv[0])) ? Math.PI / 180 : null;
    }
    return si ? SI[(si[0] as Enum | null)?.enum ?? ""] ?? 1 : null;
  };
  const ctx = new Map<number, Units>();
  for (const [id, e] of E) {
    const l = has(e, "GLOBAL_UNIT_ASSIGNED_CONTEXT")?.[0];
    if (!Array.isArray(l)) continue;
    const u: Units = { mm: 1, rad: 1 };
    for (const r of l) if (isRef(r)) { const w = E.get(r.ref), n = size(r.ref); if (n && has(w, "LENGTH_UNIT")) u.mm = Math.round(n * 1e12) / 1e9; else if (n && has(w, "PLANE_ANGLE_UNIT")) u.rad = n; }
    ctx.set(id, u);
  }
  const first = [...ctx.values()][0] ?? { mm: 1, rad: 1 };
  return { first, of: (rep) => { const c = rep === undefined ? undefined : E.get(rep)?.args[2]; return (c !== undefined && isRef(c) && ctx.get(c.ref)) || first; } };
}

const SEG = 0.4;   // max mm between sampled points along a curve

/** Smallest and biggest of many numbers (Math.min(...list) overflows the stack on big parts). */
export function lowHigh(list: number[]): [number, number] {
  let lo = Infinity, hi = -Infinity;
  for (const v of list) { if (v < lo) lo = v; if (v > hi) hi = v; }
  return [lo, hi];
}

/** Every body of a STEP file (an assembly: each part, with its quantity). */
export function readStep(E: Map<number, Entity>): StepModel {
  const get = (r: Val | undefined): Entity => {
    if (!r || !isRef(r)) throw new Error("STEP: a reference is missing");
    const e = E.get(r.ref);
    if (!e) throw new Error(`STEP: #${r.ref} is not in the file`);
    return e;
  };
  const part = (e: Entity, t: string) => (e.type === t ? e : e.parts?.find((p) => p.type === t));
  const units = unitsOf(E);
  let { mm: unitMm, rad } = units.first;   // those of the body being read
  const P = (r: Val): V3 => { const e = get(r); const c = e.args[1] as number[]; return [c[0] * unitMm, c[1] * unitMm, (c[2] ?? 0) * unitMm]; };
  const D = (r: Val): V3 => { const e = get(r); const c = e.args[1] as number[]; return unit3([c[0], c[1], c[2] ?? 0]); };
  const axis2 = (r: Val) => {
    const e = get(r);
    const o = P(e.args[1]);
    const z = e.args[2] ? D(e.args[2]) : [0, 0, 1] as V3;
    let x = e.args[3] ? D(e.args[3]) : (Math.abs(z[0]) < 0.9 ? [1, 0, 0] as V3 : [0, 1, 0] as V3);
    x = unit3(sub3(x, mul3(z, dot3(x, z))));
    return { o, z, x, y: cross3(z, x) };
  };

  const knotsOf = (n: number, deg: number, ka: Val[] | undefined): number[] => {
    if (ka) return (ka[0] as number[]).flatMap((m, k) => Array<number>(m).fill((ka[1] as number[])[k]));
    return Array.from({ length: n + deg + 1 }, (_, i) => Math.min(Math.max(0, i - deg), n - deg));   // the file does not say: even, from end to end
  };
  /** the knots inside where the curve may have a corner: as many equal ones as its degree */
  const kinksOf = (kn: number[], deg: number) => [...new Set(kn)].filter((k) => k > kn[deg] && k < kn[kn.length - deg - 1] && kn.filter((x) => x === k).length >= deg);
  /** The functions that weigh the points of a B-spline at t: the first one's number and their values. */
  const basis = (t: number, deg: number, kn: number[], n: number): [number, number[]] => {
    let k = deg;
    while (k < n - 1 && t >= kn[k + 1]) k++;
    const N = [1];
    for (let d = 1; d <= deg; d++) {
      N[d] = 0;
      for (let j = d; j >= 0; j--) {
        const i = k - d + j, a = j > 0 ? N[j - 1] : 0, b = j < d ? N[j] : 0, da = kn[i + d] - kn[i], db = kn[i + d + 1] - kn[i + 1];
        N[j] = (da > 0 ? (a * (t - kn[i])) / da : 0) + (db > 0 ? (b * (kn[i + d + 1] - t)) / db : 0);
      }
    }
    return [k - deg, N];
  };
  const splineCurve = (c: Entity): Curve | null => {
    const kn = part(c, "B_SPLINE_CURVE_WITH_KNOTS"), base = part(c, "B_SPLINE_CURVE") ?? kn ?? part(c, "BEZIER_CURVE") ?? part(c, "QUASI_UNIFORM_CURVE");
    if (!base) return null;
    const off = typeof base.args[0] === "string" ? 1 : 0;   // the simple entity has a name first
    const deg = base.args[off] as number, ctrl = (base.args[off + 1] as Val[]).map(P), knots = knotsOf(ctrl.length, deg, kn && (kn === base ? kn.args.slice(off + 5) : kn.args));
    const w = part(c, "RATIONAL_B_SPLINE_CURVE")?.args[0] as number[] | undefined;
    return {
      t0: knots[deg], t1: knots[ctrl.length], kinks: kinksOf(knots, deg),
      at: (t) => { const [i, N] = basis(t, deg, knots, ctrl.length); let q: V3 = [0, 0, 0], sum = 0; N.forEach((b, j) => { const f = b * (w?.[i + j] ?? 1); q = add3(q, mul3(ctrl[i + j], f)); sum += f; }); return mul3(q, 1 / (sum || 1)); },
    };
  };
  const curve = (r: Val): Curve | null => {
    const c = get(r);
    if (c.type === "SURFACE_CURVE" || c.type === "SEAM_CURVE" || c.type === "TRIMMED_CURVE") return curve(c.args[1]);
    if (c.type === "CIRCLE" || c.type === "ELLIPSE") { const ax = axis2(c.args[1]), a = (c.args[2] as number) * unitMm, b = c.type === "ELLIPSE" ? (c.args[3] as number) * unitMm : a; return { t0: 0, t1: 2 * Math.PI, at: (t) => add3(ax.o, add3(mul3(ax.x, a * cos(t)), mul3(ax.y, b * sin(t)))) }; }
    return splineCurve(c);
  };
  /** The shape of a surface that is neither flat nor a cylinder; undefined: not known. */
  const geoOf = (e: Entity): Geo | undefined => {
    const num = (v: Val) => (v as number) * unitMm;
    if (e.type === "CONICAL_SURFACE") { const x = axis2(e.args[1]), t = (e.args[3] as number) * rad; return { g: "cone", a: x.o, d: x.z, x: x.x, r: num(e.args[2]), k: sin(t) / cos(t) }; }
    if (e.type === "SPHERICAL_SURFACE") { const x = axis2(e.args[1]); return { g: "ball", a: x.o, d: x.z, x: x.x, r: num(e.args[2]) }; }
    if (e.type === "TOROIDAL_SURFACE" || e.type === "DEGENERATE_TOROIDAL_SURFACE") { const x = axis2(e.args[1]); return { g: "ring", a: x.o, d: x.z, x: x.x, R: num(e.args[2]), r: num(e.args[3]) }; }
    if (e.type === "SURFACE_OF_REVOLUTION") { const c = curve(e.args[1]), x = get(e.args[2]); return c ? { g: "turned", c, a: P(x.args[1]), d: x.args[2] ? D(x.args[2]) : [0, 0, 1] } : undefined; }
    if (e.type === "SURFACE_OF_LINEAR_EXTRUSION") { const c = curve(e.args[1]); return c ? { g: "swept", c, d: D(get(e.args[2]).args[1]) } : undefined; }
    const kn = part(e, "B_SPLINE_SURFACE_WITH_KNOTS"), base = part(e, "B_SPLINE_SURFACE") ?? kn ?? part(e, "BEZIER_SURFACE") ?? part(e, "QUASI_UNIFORM_SURFACE");
    if (!base) return undefined;
    const off = typeof base.args[0] === "string" ? 1 : 0, du = base.args[off] as number, dv = base.args[off + 1] as number, net = (base.args[off + 2] as Val[][]).map((l) => l.map(P)), n = net.length, m = net[0].length;
    const ka = kn && (kn === base ? kn.args.slice(off + 7) : kn.args), U = knotsOf(n, du, ka && [ka[0], ka[2]]), V = knotsOf(m, dv, ka && [ka[1], ka[3]]), W = part(e, "RATIONAL_B_SPLINE_SURFACE")?.args[0] as number[][] | undefined;
    return {
      g: "spline", u0: U[du], u1: U[n], v0: V[dv], v1: V[m], ku: kinksOf(U, du), kv: kinksOf(V, dv),
      at: (u, v) => {
        const [i, A] = basis(u, du, U, n), [j, B] = basis(v, dv, V, m);
        let x = 0, y = 0, z = 0, sum = 0;
        for (let a = 0; a <= du; a++) for (let b = 0; b <= dv; b++) { const f = A[a] * B[b] * (W?.[i + a][j + b] ?? 1), q = net[i + a][j + b]; x += q[0] * f; y += q[1] * f; z += q[2] * f; sum += f; }
        return [x / sum, y / sum, z / sum];
      },
    };
  };

  // a curve between two points, in its own direction or against it
  const curvePts = (cr: Val, p0: V3, p1: V3, same: boolean): { pts: V3[]; arc?: Edge["arc"]; line?: boolean } => {
    let c = get(cr);
    if (c.type === "SURFACE_CURVE" || c.type === "SEAM_CURVE") c = get(c.args[1]);
    if (c.type === "TRIMMED_CURVE") c = get(c.args[1]);
    if (c.type === "LINE") return { pts: [p0, p1], line: true };
    if (c.type === "CIRCLE" || c.type === "ELLIPSE") {
      const ax = axis2(c.args[1]);
      const ra = (c.args[2] as number) * unitMm, rb = c.type === "ELLIPSE" ? (c.args[3] as number) * unitMm : ra;
      const ang = (p: V3) => { const v = sub3(p, ax.o); return atan2(dot3(v, ax.y) / rb, dot3(v, ax.x) / ra); };
      const t0 = ang(p0), t1 = ang(p1);
      const full = len3(sub3(p0, p1)) < 1e-6;
      let dt = full ? 2 * Math.PI : t1 - t0;
      if (!full) { if (same) { while (dt <= 0) dt += 2 * Math.PI; } else { while (dt >= 0) dt -= 2 * Math.PI; } }
      else if (!same) dt = -dt;
      const m = Math.max(4, Math.min(720, Math.ceil((Math.abs(dt) * Math.max(ra, rb)) / SEG)));
      const pts: V3[] = [];
      for (let k = 0; k <= m; k++) { const t = t0 + (dt * k) / m; pts.push(add3(ax.o, add3(mul3(ax.x, ra * cos(t)), mul3(ax.y, rb * sin(t))))); }
      pts[0] = p0; pts[m] = p1;
      return { pts, ...(c.type === "CIRCLE" ? { arc: { c: ax.o, z: same ? ax.z : mul3(ax.z, -1), r: ra } } : {}) };
    }
    if (c.type === "HYPERBOLA" || c.type === "PARABOLA") {   // where a flat cut goes along a cone
      const ax = axis2(c.args[1]), k = (c.args[2] as number) * unitMm, m = c.type === "HYPERBOLA" ? (c.args[3] as number) * unitMm : 0;
      const t = (p: V3) => { const y = dot3(sub3(p, ax.o), ax.y); return m ? Math.asinh(y / m) : y / (2 * k); }, t0 = t(p0), t1 = t(p1);
      const pts = Array.from({ length: 49 }, (_, i): V3 => { const q = t0 + ((t1 - t0) * i) / 48; return add3(ax.o, add3(mul3(ax.x, m ? k * Math.cosh(q) : k * q * q), mul3(ax.y, m ? m * Math.sinh(q) : 2 * k * q))); });
      pts[0] = p0; pts[48] = p1;
      return { pts };
    }
    const sp = splineCurve(c);
    if (sp) {
      const { at, t0: u0, t1: u1 } = sp;
      const N = 400;
      const samp: V3[] = [];
      for (let k = 0; k <= N; k++) samp.push(at(u0 + ((u1 - u0) * k) / N));
      const near = (p: V3) => samp.reduce((b, q, k) => (len3(sub3(q, p)) < len3(sub3(samp[b], p)) ? k : b), 0);
      let a = near(p0), b = near(p1);
      if (a === b && len3(sub3(p0, p1)) < 1e-6) { a = 0; b = N; }
      let pts: V3[];
      if (same) pts = a <= b ? samp.slice(a, b + 1) : [...samp.slice(a), ...samp.slice(1, b + 1)];
      else pts = a >= b ? samp.slice(b, a + 1).reverse() : [...samp.slice(0, a + 1).reverse(), ...samp.slice(b).reverse().slice(1)];
      if (pts.length < 2) pts = [p0, p1];
      pts[0] = p0; pts[pts.length - 1] = p1;
      return { pts };
    }
    return { pts: [p0, p1] };
  };

  // a B-spline surface that is flat (some programs write side faces so): a plane
  const flatSpline = (se: Entity): Surf | null => {
    const bs = part(se, "B_SPLINE_SURFACE_WITH_KNOTS") ?? part(se, "B_SPLINE_SURFACE");
    if (!bs) return null;
    const base = part(se, "B_SPLINE_SURFACE") ?? bs;
    const net = base.args[typeof base.args[0] === "string" ? 3 : 2] as Val[][];
    if (!Array.isArray(net) || !net.length || !Array.isArray(net[0])) return null;
    const P3 = net.map((row) => row.map(P));
    const all = P3.flat();
    const o = P3[0][0];
    const su = sub3(P3[P3.length - 1][0], o), sv = sub3(P3[0][P3[0].length - 1], o);
    let n = cross3(su, sv);
    if (len3(n) < 1e-9) { const far = all.reduce((b, q) => (len3(sub3(q, o)) > len3(sub3(b, o)) ? q : b), o); n = cross3(sub3(far, o), su); }
    if (len3(n) < 1e-9) return null;
    n = unit3(n);
    const size = Math.max(lowHigh(all.map((q) => len3(sub3(q, o))))[1], 1);
    if (all.some((q) => Math.abs(dot3(sub3(q, o), n)) > 1e-6 * size)) return null;
    return { kind: "plane", o, n, x: unit3(len3(su) > 1e-9 ? su : sv) };
  };

  // the faces of shells (a solid's outer shell, or a surface body's shells)
  const facesOf = (shells: Val[], problems: string[]): Face[] => {
    const faces: Face[] = [];
    for (const sr of shells) {
      if (!isRef(sr)) continue;
      const shell = get(sr);
      for (const fr of shell.args[1] as Val[]) {
        if (!isRef(fr)) continue;
        try {
        const f = get(fr);
        if (f.type !== "ADVANCED_FACE" && f.type !== "FACE_SURFACE") continue;
        const se = get(f.args[2]);
        let surf: Surf;
        if (se.type === "PLANE") { const ax = axis2(se.args[1]); surf = { kind: "plane", o: ax.o, n: ax.z, x: ax.x }; }
        else if (se.type === "CYLINDRICAL_SURFACE") { const ax = axis2(se.args[1]); surf = { kind: "cyl", a: ax.o, d: ax.z, x: ax.x, r: (se.args[2] as number) * unitMm }; }
        else surf = flatSpline(se) ?? { kind: "other", type: se.type, geo: geoOf(se) };
        const sense = (f.args[3] as Enum)?.enum !== "F";
        const loops: Face["loops"] = [];
        for (const br of f.args[1] as Val[]) {
          const b = get(br);
          const loop = get(b.args[1]);
          if (loop.type !== "EDGE_LOOP") continue;
          const bsense = (b.args[2] as Enum)?.enum !== "F";
          let edges: Edge[] = [];
          for (const oer of loop.args[1] as Val[]) {
            const oe = get(oer);
            const ec = get(oe.args[3]);
            const ori = (oe.args[4] as Enum)?.enum !== "F";
            const v0 = P(get(ec.args[1]).args[1]), v1 = P(get(ec.args[2]).args[1]);
            const same = (ec.args[4] as Enum)?.enum !== "F";
            const cp = curvePts(ec.args[3], v0, v1, same);
            let pts = cp.pts;
            let arc = cp.arc;
            if (!ori) { pts = pts.slice().reverse(); if (arc) arc = { ...arc, z: mul3(arc.z, -1) }; }
            edges.push({ id: (oe.args[3] as Ref).ref, pts, ...(arc ? { arc } : {}), ...(cp.line ? { line: true } : {}) });
          }
          if (!bsense) edges = edges.reverse().map((e) => ({ ...e, pts: e.pts.slice().reverse(), ...(e.arc ? { arc: { ...e.arc, z: mul3(e.arc.z, -1) } } : {}) }));
          loops.push({ outer: b.type === "FACE_OUTER_BOUND", edges });
        }
        faces.push({ id: fr.ref, surf, sense, loops });
        } catch (e) { problems.push(`#${fr.ref}: ${(e as Error).message}`); }
      }
    }
    // no FACE_OUTER_BOUND: the biggest loop is the outer one (decided by the unfolder for planes)
    return faces;
  };

  // the bodies: solids (MANIFOLD_SOLID_BREP, BREP_WITH_VOIDS: the outer shell) and surface bodies
  const raw: { id: number; name: string; kind: "solid" | "surface"; shells: Val[] }[] = [];
  for (const [id, e] of E) {
    if (e.type === "MANIFOLD_SOLID_BREP" || e.type === "BREP_WITH_VOIDS") raw.push({ id, name: String(e.args[0] ?? ""), kind: "solid", shells: [e.args[1]] });
    else if (e.type === "SHELL_BASED_SURFACE_MODEL") raw.push({ id, name: String(e.args[0] ?? ""), kind: "surface", shells: e.args[1] as Val[] });
  }
  if (!raw.length) for (const [id, e] of E) if (e.type === "CLOSED_SHELL" || e.type === "OPEN_SHELL") raw.push({ id, name: String(e.args[0] ?? ""), kind: e.type === "CLOSED_SHELL" ? "solid" : "surface", shells: [{ ref: id }] });
  if (!raw.length) throw new Error("No solid or surface in this STEP file");

  // the product structure: which product (part) each body belongs to, how many of it the assembly has
  const pdName = new Map<number, string>();
  for (const [id, e] of E) {
    if (e.type !== "PRODUCT_DEFINITION" && e.type !== "PRODUCT_DEFINITION_WITH_ASSOCIATED_DOCUMENTS") continue;
    try {
      const form = get(e.args[2]);
      const prod = get(form.args[2]);
      // Some programs name an unsaved design "(Unsaved)": no name
      pdName.set(id, String(prod.args[1] || prod.args[0] || "").replace(/^\(unsaved\)$/i, "").trim());
    } catch { /* not a part's definition */ }
  }
  const parents = new Map<number, number[]>();
  for (const e of E.values()) if (e.type === "NEXT_ASSEMBLY_USAGE_OCCURRENCE" && isRef(e.args[3]) && isRef(e.args[4])) {
    const l = parents.get(e.args[4].ref) ?? [];
    l.push(e.args[3].ref);
    parents.set(e.args[4].ref, l);
  }
  const qtyMemo = new Map<number, number>();
  const qtyOf = (pd: number, depth = 0): number => {
    if (qtyMemo.has(pd)) return qtyMemo.get(pd)!;
    const ps = parents.get(pd);
    const q = !ps || depth > 50 ? 1 : ps.reduce((n, p) => n + qtyOf(p, depth + 1), 0);
    qtyMemo.set(pd, q);
    return q;
  };
  const repPD = new Map<number, number>();
  for (const e of E.values()) if (e.type === "SHAPE_DEFINITION_REPRESENTATION" && isRef(e.args[0]) && isRef(e.args[1])) {
    const pds = E.get(e.args[0].ref);
    if (pds && isRef(pds.args[2]) && pdName.has(pds.args[2].ref)) repPD.set(e.args[1].ref, pds.args[2].ref);
  }
  // plain links between representations (a part's shape -> its B-rep); the ones with a placement are assembly links
  const links = new Map<number, number[]>();
  const link = (a: number, b: number) => { links.set(a, [...(links.get(a) ?? []), b]); links.set(b, [...(links.get(b) ?? []), a]); };
  for (const e of E.values()) if (e.type === "SHAPE_REPRESENTATION_RELATIONSHIP" && isRef(e.args[2]) && isRef(e.args[3])) link(e.args[2].ref, e.args[3].ref);
  const itemRep = new Map<number, number>();
  for (const [id, e] of E) if (e.type.endsWith("REPRESENTATION") && Array.isArray(e.args[1])) for (const v of e.args[1] as Val[]) if (isRef(v)) itemRep.set(v.ref, id);
  const pdOfBody = (b: number): number | null => {
    const r0 = itemRep.get(b);
    if (r0 === undefined) return null;
    const seen = new Set([r0]);
    const q = [r0];
    while (q.length) {
      const r = q.shift()!;
      if (repPD.has(r)) return repPD.get(r)!;
      for (const n of links.get(r) ?? []) if (!seen.has(n)) { seen.add(n); q.push(n); }
    }
    return null;
  };
  // colors (STYLED_ITEM -> ... -> COLOUR_RGB) on bodies, shells and faces; materials on parts
  const looks = stepLooks(E);
  const shellIds = (b: { shells: Val[] }) => b.shells.filter(isRef).map((r) => r.ref);
  const perPD = new Map<number, number>();
  const withPD = raw.map((b) => { const pd = pdOfBody(b.id); if (pd !== null) perPD.set(pd, (perPD.get(pd) ?? 0) + 1); return { ...b, pd }; });
  const nth = new Map<number, number>();
  const bodies: StepBody[] = withPD.map((b, i) => {
    let name: string;
    if (b.pd !== null) {
      const pn = pdName.get(b.pd) ?? "";
      const n = (nth.get(b.pd) ?? 0) + 1; nth.set(b.pd, n);
      name = perPD.get(b.pd)! > 1 ? `${pn || "Part"} ${b.name && b.name !== pn ? b.name : n}` : pn || b.name || `Body ${i + 1}`;
    } else name = b.name || `Body ${i + 1}`;
    let solid: Solid | null = null;
    return {
      id: b.id, name: name.trim(), kind: b.kind, qty: b.pd !== null ? qtyOf(b.pd) : 1,
      ...(b.pd !== null && looks.material.get(b.pd) ? { material: looks.material.get(b.pd) } : {}),
      get solid() {
        if (!solid) {
          const problems: string[] = [];
          let faces: Face[] = [];
          ({ mm: unitMm, rad } = units.of(itemRep.get(b.id)));
          try { faces = facesOf(b.shells, problems); } catch (e) { problems.push((e as Error).message); }
          // the body's own color, its shell's, else the color most of its faces have
          let color = looks.color.get(b.id) ?? shellIds(b).map((id) => looks.color.get(id)).find(Boolean);
          const faceColor: Record<number, RGB> = {};
          for (const f of faces) { const c = looks.color.get(f.id); if (c) faceColor[f.id] = c; }
          if (!color) {
            const n = new Map<string, number>();
            for (const c of Object.values(faceColor)) n.set(c.join(), (n.get(c.join()) ?? 0) + 1);
            const top = [...n.entries()].sort((x, y) => y[1] - x[1])[0];
            if (top && top[1] * 2 >= faces.length) color = top[0].split(",").map(Number) as RGB;
          }
          solid = { faces, unitMm, name: name.trim(), problems, ...(color ? { color } : {}), ...(Object.keys(faceColor).length ? { faceColor } : {}) };
        }
        return solid;
      },
    };
  });
  return { bodies };
}

/** One body of a STEP file: a solid or a surface body, with its part's name and how many the assembly has. */
export interface StepBody { id: number; name: string; kind: "solid" | "surface"; qty: number; readonly solid: Solid; /** its part's material, when the file has it */ material?: string }
export interface StepModel { bodies: StepBody[] }

/** The face's outward normal at a point on it (null: a surface not handled). */
export function normalAt(f: Face, p: V3): V3 | null {
  const s = f.surf;
  const k = f.sense ? 1 : -1;
  if (s.kind === "plane") return mul3(s.n, k);
  if (s.kind === "cyl") { const v = sub3(p, s.a); return mul3(unit3(sub3(v, mul3(s.d, dot3(v, s.d)))), k); }
  return null;
}

const NAMED: Record<string, RGB> = {
  red: [1, 0, 0], green: [0, 1, 0], blue: [0, 0, 1], yellow: [1, 1, 0], magenta: [1, 0, 1], cyan: [0, 1, 1], black: [0, 0, 0], white: [1, 1, 1],
};

/**
 * What a STEP file says about how its parts look and what they are made of:
 *  - colors: STYLED_ITEM / OVER_RIDING_STYLED_ITEM (styles -> ... -> COLOUR_RGB or a predefined color) by the item
 *    they color (a body, a shell, a face); the surface's fill color, not the edges' (curve style);
 *  - materials, by product definition: MATERIAL_DESIGNATION, or a "material" property (PROPERTY_DEFINITION ->
 *    PROPERTY_DEFINITION_REPRESENTATION -> DESCRIPTIVE_REPRESENTATION_ITEM), as some programs write it.
 */
function stepLooks(E: Map<number, Entity>): { color: Map<number, RGB>; material: Map<number, string> } {
  const color = new Map<number, RGB>();
  const colorOf = (v: Val, depth: number): RGB | null => {
    if (depth > 10) return null;
    if (Array.isArray(v)) { for (const x of v) { const c = colorOf(x, depth); if (c) return c; } return null; }
    if (!isRef(v)) return null;
    const e = E.get(v.ref);
    if (!e || e.type === "CURVE_STYLE" || e.type === "POINT_STYLE" || e.type === "TEXT_STYLE") return null;
    if (e.type === "COLOUR_RGB") return [Number(e.args[1]), Number(e.args[2]), Number(e.args[3])];
    if (e.type === "DRAUGHTING_PRE_DEFINED_COLOUR") return NAMED[String(e.args[0]).toLowerCase()] ?? null;
    for (const a of e.args) { const c = colorOf(a, depth + 1); if (c) return c; }
    return null;
  };
  const overriding: [number, RGB][] = [];
  for (const e of E.values()) {
    if (e.type !== "STYLED_ITEM" && e.type !== "OVER_RIDING_STYLED_ITEM") continue;
    const item = e.args[2];
    if (!isRef(item)) continue;
    const c = colorOf(e.args[1], 0);
    if (!c || c.some((x) => !Number.isFinite(x))) continue;
    if (e.type === "OVER_RIDING_STYLED_ITEM") overriding.push([item.ref, c]); else if (!color.has(item.ref)) color.set(item.ref, c);
  }
  for (const [id, c] of overriding) color.set(id, c);

  // materials: by product definition (a PRODUCT_DEFINITION_SHAPE points to its definition)
  const material = new Map<number, string>();
  const pdOf = (v: Val): number | null => {
    if (!isRef(v)) return null;
    const e = E.get(v.ref);
    if (!e) return null;
    if (e.type === "PRODUCT_DEFINITION" || e.type === "PRODUCT_DEFINITION_WITH_ASSOCIATED_DOCUMENTS") return v.ref;
    if (e.type === "PRODUCT_DEFINITION_SHAPE") return pdOf(e.args[2]);
    return null;
  };
  const clean = (x: Val) => (typeof x === "string" ? x.trim() : "");
  for (const e of E.values()) if (e.type === "MATERIAL_DESIGNATION" && clean(e.args[0])) {
    const items = Array.isArray(e.args[1]) ? e.args[1] : [e.args[1]];
    for (const it of items) { const pd = pdOf(it); if (pd !== null && !material.has(pd)) material.set(pd, clean(e.args[0])); }
  }
  const repOfProp = new Map<number, number>();
  for (const e of E.values()) if (e.type === "PROPERTY_DEFINITION_REPRESENTATION" && isRef(e.args[0]) && isRef(e.args[1])) repOfProp.set(e.args[0].ref, e.args[1].ref);
  for (const [id, e] of E) {
    if (e.type !== "PROPERTY_DEFINITION" || /density|mass/i.test(clean(e.args[1])) || !/material/i.test(clean(e.args[1]) || clean(e.args[0]))) continue;
    const pd = pdOf(e.args[2]);
    const rep = repOfProp.get(id);
    if (pd === null || rep === undefined || material.has(pd)) continue;
    const r = E.get(rep);
    const items = r && Array.isArray(r.args[1]) ? r.args[1] : [];
    for (const it of items) {
      const d = isRef(it) ? E.get(it.ref) : undefined;
      if (d?.type !== "DESCRIPTIVE_REPRESENTATION_ITEM") continue;
      // ('material name', 'AISI 304') or ('AISI 304', 'AISI 304'): the description is the material
      const m = clean(d.args[1]) || clean(d.args[0]);
      if (m && !/^(material( name)?|density)$/i.test(m)) { material.set(pd, m); break; }
    }
  }
  return { color, material };
}
