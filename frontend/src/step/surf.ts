// Curved faces as small flat pieces, for the 3D view. A face is laid out in its surface's own coordinates (a cylinder: angle and length), cut there
// into cells with its holes, and wrapped back. GNEZDO's 3D Extractor does so with cylinders only; here cones, balls, rings (a pipe's bend, a
// fillet) and B-spline, turned and swept surfaces go the same way.
import { atan2, cos, sin } from "./detMath";
import { add3, cross3, dot3, len3, mul3, sub3, unit3, type Curve, type Face, type V3 } from "./step";

export interface Cell { loops: V3[][]; n: V3 }
type UV = [number, number];
/** A surface: a point for (u, v), and back. pu, pv: where it closes on itself; low, high: v where it shrinks to a point. */
interface Map2 { at: (u: number, v: number) => V3; inv: (p: V3) => UV; pu: number; pv: number; low?: number; high?: number; /** cells for a stretch of u, of v */ nu: (d: number) => number; nv: (d: number) => number; tip: (v: number) => boolean; range?: [number, number, number, number]; /** u and v where it has a corner */ ku?: number[]; kv?: number[] }

const TAU = 2 * Math.PI;
/** cells a whole turn: fewer on a small hole (a part may have many), more on a big pipe */
const turn = (r: number) => (r < 8 ? 12 : r < 25 ? 24 : r < 100 ? 48 : 72);
const count = (r: number) => (d: number) => Math.max(1, Math.ceil((turn(r) * d) / TAU - 1e-6));
const never = () => false;

function mapOf(f: Face, pts: V3[]): Map2 | null {
  const s = f.surf;
  if (s.kind === "plane") return null;
  const g = s.kind === "cyl" ? null : s.geo;
  if (s.kind === "other" && !g) return null;
  if (s.kind === "cyl" || g?.g === "cone" || g?.g === "ball" || g?.g === "ring") {
    const { a, d, x } = s.kind === "cyl" ? s : (g as { a: V3; d: V3; x: V3 }), y = cross3(d, x);
    const round = (u: number): V3 => add3(mul3(x, cos(u)), mul3(y, sin(u)));
    const flat = (p: V3): [number, number, number] => { const w = sub3(p, a), i = dot3(w, x), j = dot3(w, y); return [atan2(j, i), Math.sqrt(i * i + j * j), dot3(w, d)]; };
    if (s.kind === "cyl") return { at: (u, v) => add3(add3(a, mul3(d, v)), mul3(round(u), s.r)), inv: (p) => { const [u, , h] = flat(p); return [u, h]; }, pu: TAU, pv: 0, nu: count(s.r), nv: () => 1, tip: never };
    if (g!.g === "cone") {
      const { r, k } = g as { r: number; k: number }, top = -r / k, R = (v: number) => r + v * k, big = Math.max(...pts.map((p) => flat(p)[1]));
      return { at: (u, v) => add3(add3(a, mul3(d, v)), mul3(round(u), R(v))), inv: (p) => { const [u, , h] = flat(p); return [u, h]; }, pu: TAU, pv: 0, nu: count(big), nv: () => 1, tip: (v) => Math.abs(R(v)) < 1e-5 * big, ...(k > 0 ? { low: top } : { high: top }) };
    }
    if (g!.g === "ball") {
      const { r } = g as { r: number };
      return { at: (u, v) => add3(add3(a, mul3(d, r * sin(v))), mul3(round(u), r * cos(v))), inv: (p) => { const [u, q, h] = flat(p); return [u, atan2(h, q)]; }, pu: TAU, pv: 0, nu: count(r), nv: count(r), tip: (v) => Math.abs(v) > Math.PI / 2 - 1e-6, low: -Math.PI / 2, high: Math.PI / 2 };
    }
    const { R, r } = g as { R: number; r: number };
    return { at: (u, v) => add3(add3(a, mul3(d, r * sin(v))), mul3(round(u), R + r * cos(v))), inv: (p) => { const [u, q, h] = flat(p); return [u, atan2(h, q - R)]; }, pu: TAU, pv: TAU, nu: count(R + r), nv: count(r), tip: never };
  }
  // the others: back from a point by looking for the nearest one, first on a grid, then step by step
  let at: Map2["at"], u0: number, u1: number, v0: number, v1: number, ku: number[] = [], kv: number[] = [];
  if (g!.g === "spline") ({ at, u0, u1, v0, v1, ku, kv } = g as { at: Map2["at"]; u0: number; u1: number; v0: number; v1: number; ku: number[]; kv: number[] });
  else if (g!.g === "swept") {
    const { c, d } = g as { c: Curve; d: V3 };
    ku = c.kinks ?? [];
    at = (u, v) => add3(c.at(u), mul3(d, v)); u0 = c.t0; u1 = c.t1; v0 = Infinity; v1 = -Infinity;
    const on = Array.from({ length: 33 }, (_, i) => dot3(c.at(u0 + ((u1 - u0) * i) / 32), d)), lo = Math.min(...on), hi = Math.max(...on);
    for (const p of pts) { const h = dot3(p, d); v0 = Math.min(v0, h - hi); v1 = Math.max(v1, h - lo); }
    if (v1 - v0 < 1e-6) return null;
  } else {
    const { c, a, d } = g as { c: Curve; a: V3; d: V3 };
    kv = c.kinks ?? [];
    at = (u, v) => { const w = sub3(c.at(v), a), h = mul3(d, dot3(w, d)), q = sub3(w, h); return add3(add3(a, h), add3(mul3(q, cos(u)), mul3(cross3(d, q), sin(u)))); };
    u0 = 0; u1 = TAU; v0 = c.t0; v1 = c.t1;
  }
  const N = 24, W = u1 - u0, H = v1 - v0, seeds: [V3, number, number][] = [];
  for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) { const u = u0 + (W * i) / N, v = v0 + (H * j) / N; seeds.push([at(u, v), u, v]); }
  const size = seeds.reduce((m, q) => Math.max(m, len3(sub3(q[0], seeds[0][0]))), 0), row = (i: number) => seeds.slice(i * (N + 1), (i + 1) * (N + 1)), near = (p: V3, q: V3) => len3(sub3(p, q)) < 1e-5 * size;
  const pu = row(0).every((q, j) => near(q[0], row(N)[j][0])) ? W : 0, pv = seeds.every((q, k) => k % (N + 1) !== 0 || near(q[0], seeds[k + N][0])) ? H : 0;
  const shrinks = (j: number) => row(0)[j] && Array.from({ length: N + 1 }, (_, i) => row(i)[j]).every((q) => near(q[0], row(0)[j][0])), low = !pv && shrinks(0), high = !pv && shrinks(N);
  // how much it bends decides how many cells
  const bend = (l: V3[]) => { let b = 0, was: V3 | null = null; for (let i = 1; i < l.length; i++) { const w = sub3(l[i], l[i - 1]); if (len3(w) < 1e-9) continue; const n = unit3(w); if (was) b += Math.sqrt(Math.max(0, 2 - 2 * dot3(was, n))); was = n; } return b; };
  const most = (f2: (k: number) => V3[]) => Math.max(1, Math.min(40, Math.ceil(Math.max(...[0, 6, 12, 18, 24].map((k) => bend(f2(k)))) / 0.2))), cu = most((k) => Array.from({ length: N + 1 }, (_, i) => row(i)[k][0])), cv = most((k) => row(k).map((q) => q[0]));
  const inv = (p: V3): UV => {
    let best = seeds[0], bd = Infinity;
    for (const q of seeds) { const w = sub3(q[0], p), e = dot3(w, w); if (e < bd) { bd = e; best = q; } }
    let [q, u, v] = best;
    const hu = W * 1e-5, hv = H * 1e-5;
    for (let k = 0; k < 12 && bd > 1e-16 * size * size; k++) {
      const a = mul3(sub3(at(Math.min(u + hu, u1), v), at(Math.max(u - hu, u0), v)), 1 / (Math.min(u + hu, u1) - Math.max(u - hu, u0))), b = mul3(sub3(at(u, Math.min(v + hv, v1)), at(u, Math.max(v - hv, v0))), 1 / (Math.min(v + hv, v1) - Math.max(v - hv, v0)));
      const w = sub3(p, q), aa = dot3(a, a), bb = dot3(b, b), ab = dot3(a, b), wa = dot3(w, a), wb = dot3(w, b), det = aa * bb - ab * ab;
      let du = det > 1e-12 * aa * bb ? (wa * bb - wb * ab) / det : aa > 0 ? wa / aa : 0, dv = det > 1e-12 * aa * bb ? (wb * aa - wa * ab) / det : 0, ok = false;
      for (let h = 0; h < 6; h++, du /= 2, dv /= 2) {
        const fold = (t: number, lo: number, hi: number, per: number) => (per ? (t < lo ? t + per : t > hi ? t - per : t) : Math.max(lo, Math.min(hi, t))), nu = fold(u + du, u0, u1, pu), nv = fold(v + dv, v0, v1, pv), nq = at(nu, nv), e = sub3(p, nq), ne = dot3(e, e);
        if (ne < bd) { u = nu; v = nv; q = nq; bd = ne; ok = true; break; }
      }
      if (!ok) break;
    }
    return [u, v];
  };
  const into = (t: number, lo: number, per: number) => (per ? t - per * Math.floor((t - lo) / per) : t);   // a loop may lie one turn beside the surface's own stretch
  return { at: (u, v) => at(into(u, u0, pu), into(v, v0, pv)), inv, pu, pv, nu: (d) => Math.max(1, Math.ceil((cu * d) / W - 1e-6)), nv: (d) => Math.max(1, Math.ceil((cv * d) / H - 1e-6)), tip: (v) => (low && v - v0 < 1e-4 * H) || (high && v1 - v < 1e-4 * H), ...(low ? { low: v0 } : {}), ...(high ? { high: v1 } : {}), range: [u0, u1, v0, v1], ku, kv };
}

const area = (l: UV[]) => { let s = 0; for (let i = 0; i < l.length; i++) { const a = l[i], b = l[(i + 1) % l.length]; s += a[0] * b[1] - a[1] * b[0]; } return s / 2; };
const span = (l: UV[], k: 0 | 1): [number, number] => { let lo = Infinity, hi = -Infinity; for (const q of l) { if (q[k] < lo) lo = q[k]; if (q[k] > hi) hi = q[k]; } return [lo, hi]; };
const move = (l: UV[], du: number, dv: number): UV[] => (du || dv ? l.map(([u, v]) => [u + du, v + dv]) : l);

/** A loop in (u, v), followed round the surface; net: how far it goes round it. `other`: the other way round a tip. */
function layOut(pts: V3[], m: Map2, other: boolean): { l: UV[]; nu: number; nv: number; tips: boolean } | null {
  const raw = pts.map(m.inv), first = raw.findIndex((q) => !m.tip(q[1]));
  if (first < 0) return null;
  const q = [...raw.slice(first), ...raw.slice(0, first), raw[first]], l: UV[] = [];
  const by = (d: number, per: number) => (per ? d - per * Math.round(d / per) : d);
  let [u, v] = q[0], tip: number | null = null, tips = false;
  l.push([u, v]);
  for (let i = 1; i < q.length; i++) {
    if (m.tip(q[i][1])) { if (tip === null) l.push([u, q[i][1]]); tip = q[i][1]; tips = true; continue; }
    let d = by(q[i][0] - u, m.pu);
    // at a tip every angle is the same point: the way round it cannot be seen from the points
    if (tip !== null) { if (other && Math.abs(d) > 1e-6) d -= Math.sign(d) * m.pu; l.push([u + d, tip]); tip = null; }
    u += d; v += by(q[i][1] - v, m.pv);
    l.push([u, v]);
  }
  const nu = u - l[0][0], nv = v - l[0][1];
  return { l: l.slice(0, -1), nu: m.pu ? Math.round(nu / m.pu) : 0, nv: m.pv ? Math.round(nv / m.pv) : 0, tips };
}

/** A curved face cut into flat pieces; null: draw it as one piece. over: how much a cell covers its neighbors (no hairline between them). */
export function cells(f: Face, over = 0.1): Cell[] | null {
  const seam = f.loops.map((l) => new Set(l.edges.map((e) => e.id)).size < l.edges.length);   // the same edge there and back: once round the surface, this loop is the face's outline
  const loops = f.loops.map((l) => {
    const pts: V3[] = [];
    for (const e of l.edges) for (const p of e.pts) { const q = pts[pts.length - 1]; if (!q || len3(sub3(q, p)) > 1e-7) pts.push(p); }
    while (pts.length > 1 && len3(sub3(pts[0], pts[pts.length - 1])) < 1e-7) pts.pop();
    return f.sense ? pts : pts.reverse();   // so that the face is always on the left
  });
  if (loops.some((l) => l.length < 2)) return null;
  let m = mapOf(f, loops.flat());
  if (!m) return null;
  let laid = loops.map((l) => layOut(l, m!, false));
  if (laid.some((l) => !l)) return null;
  let L = laid as { l: UV[]; nu: number; nv: number; tips: boolean }[];
  if (L.some((l) => l.nv) && L.every((l) => !l.nu)) {   // loops that go round the other way (a slice of a pipe's bend): u and v change places
    const o = m;
    m = { at: (u, v) => o.at(v, u), inv: (p) => { const [u, v] = o.inv(p); return [v, u]; }, pu: o.pv, pv: o.pu, nu: o.nv, nv: o.nu, tip: never, ku: o.kv, kv: o.ku, ...(o.range ? { range: [o.range[2], o.range[3], o.range[0], o.range[1]] as [number, number, number, number] } : {}) };
    laid = loops.map((l) => layOut(l.slice().reverse(), m!, false)); L = laid as typeof L;
  }
  if (L.some((l) => l.nv || Math.abs(l.nu) > 1)) return null;
  const { pu, pv } = m, polys: UV[][] = [];
  let lo = 0, hi = 0, v0 = Infinity, v1 = -Infinity;
  const bands = L.filter((l) => l.nu), closed = L.filter((l) => !l.nu);
  const three = (l: { l: UV[]; nu: number }) => [-1, 0, 1].flatMap((k) => move(l.l, k * l.nu * pu, 0)), mean = (l: { l: UV[] }) => l.l.reduce((s, q) => s + q[1], 0) / l.l.length;
  const holes = (list: UV[][]) => { for (const l of list) for (const i of pu ? [-1, 0, 1] : [0]) for (const j of pv ? [-1, 0, 1] : [0]) polys.push(move(l, i * pu, j * pv)); };
  if (bands.length) {
    // between a loop that goes round forward and the next one above that goes back; none: up to the tip
    const up = bands.filter((l) => l.nu > 0), down = bands.filter((l) => l.nu < 0).map((l) => ({ ...l, used: false }));
    lo = bands[0].l[0][0]; hi = lo + pu;
    const strip = (a: UV[], b: UV[]) => { const c = (l: UV[]) => { const d = Math.round((lo - l[Math.floor(l.length / 2)][0]) / pu) * pu; return move(l, d, 0); }; polys.push([...c(a), ...c(b)]); for (const q of [...a, ...b]) { v0 = Math.min(v0, q[1]); v1 = Math.max(v1, q[1]); } };
    const flat = (v: number, back: boolean): UV[] => { const l: UV[] = [[lo - 1.5 * pu, v], [lo, v], [lo + 2.5 * pu, v]]; return back ? l.reverse() : l; };
    for (const a of up) {
      const h = mean(a), list = down.filter((b) => !b.used).map((b) => { let k = mean(b) - h; if (pv) k = ((k % pv) + pv) % pv || pv; return { b, k }; }).filter((x) => x.k > 0).sort((x, y) => x.k - y.k)[0];
      if (list) { list.b.used = true; strip(three(a), move(three(list.b), 0, h + list.k - mean(list.b))); } else if (m.high !== undefined) strip(three(a), flat(m.high, true)); else return null;
    }
    for (const b of down) if (!b.used) { if (m.low === undefined) return null; strip(flat(m.low, false), three(b)); }
    holes(closed.map((l) => l.l));
  } else {
    if (L.length === 1 && L[0].tips && area(L[0].l) < 0) { const o = layOut(loops[0], m, true); if (o && !o.nu && area(o.l) > 0) L[0] = o; }
    const eps = 1e-6 * (pu || 1), sized = L.filter((l) => Math.abs(area(l.l)) > eps * 1e-3), outer = sized.filter((l) => area(l.l) > 0);
    const whole = !seam.some((x, i) => { const [a, b] = span(L[i].l, 0); return x && b - a > 0.99 * pu && sized.includes(L[i]); }) && ((m.pu && m.pv) || (m.low !== undefined && m.high !== undefined));
    if (!outer.length && whole) {   // all of a ball or a ring, with holes in it
      [lo, hi] = [0, pu]; v0 = m.low ?? 0; v1 = m.high ?? pv;
      if (m.range) { [lo, hi, v0, v1] = m.range; }
      polys.push([[lo - pu, v0 - pv], [hi + pu, v0 - pv], [hi + pu, v1 + pv], [lo - pu, v1 + pv]]);
      holes(sized.map((l) => l.l));
    } else {
      const main = (outer.length ? outer : sized).reduce<UV[] | null>((b, l) => (!b || Math.abs(area(l.l)) > Math.abs(area(b)) ? l.l : b), null);
      if (!main) return null;
      [lo, hi] = span(main, 0); [v0, v1] = span(main, 1);
      if (pu && hi - lo > pu * 1.001) return null;
      polys.push(main); holes(sized.filter((l) => l.l !== main).map((l) => l.l));
    }
  }
  /** the borders of the cells: evenly, and at every corner of the surface */
  const lines = (a: number, b: number, kinks: number[] | undefined, per: number, n: (d: number) => number) => {
    const tiny = (b - a) * 1e-6, at = [a, ...(kinks ?? []).flatMap((k) => (per ? [-2, -1, 0, 1, 2].map((i) => k + i * per) : [k])).filter((k) => k > a + tiny && k < b - tiny).sort((x, y) => x - y), b];
    return at.slice(1).flatMap((e, i) => { const s = at[i], c = Math.min(200, n(e - s)); return Array.from({ length: c }, (_, j) => s + ((e - s) * j) / c); }).concat(b);
  };
  const lu = lines(lo, hi, m.ku, pu, m.nu), lv = lines(v0, v1, m.kv, pv, m.nv), nu = lu.length - 1, nv = lv.length - 1, out: Cell[] = [];
  for (let i = 0; i < nu; i++) {
    const a = lu[i], w = lu[i + 1] - a, strip = polys.map((p) => clip(clip(p, 0, i ? a - w * over : a, 1), 0, i < nu - 1 ? a + w * (1 + over) : a + w, -1)).filter((p) => p.length > 2);
    for (let j = 0; j < nv; j++) {
      const b = lv[j], h = lv[j + 1] - b, part = nv === 1 ? strip : strip.map((p) => clip(clip(p, 1, j ? b - h * over : b, 1), 1, j < nv - 1 ? b + h * (1 + over) : b + h, -1)).filter((p) => p.length > 2);
      if (!part.length) continue;
      const u = a + w / 2, v = b + h / 2, n = cross3(sub3(m.at(u + w * 0.05, v), m.at(u - w * 0.05, v)), sub3(m.at(u, v + h * 0.05), m.at(u, v - h * 0.05)));
      out.push({ loops: part.map((p) => p.map(([x, y]) => m!.at(x, y))), n: mul3(unit3(n), f.sense ? 1 : -1) });
    }
  }
  return out.length ? out : null;
}

/** Sutherland–Hodgman: the part of a polygon on one side of a line (side 1: above `at`, -1: below). */
function clip(p: UV[], k: 0 | 1, at: number, side: 1 | -1): UV[] {
  const out: UV[] = [];
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length], ia = (a[k] - at) * side >= 0, ib = (b[k] - at) * side >= 0;
    if (ia) out.push(a);
    if (ia !== ib) { const t = (at - a[k]) / (b[k] - a[k]); out.push(k ? [a[0] + (b[0] - a[0]) * t, at] : [at, a[1] + (b[1] - a[1]) * t]); }
  }
  return out;
}
