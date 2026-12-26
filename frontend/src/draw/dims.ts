// Which lines of a drawing belong to its dimensions and leaders. DWG and DXF dimensions are known as such and never come this far; drawings of other
// programs, exploded dimensions and PDFs have plain lines. They are found by their arrowheads: filled, slim triangles.
import { cross, dist, dot, sub, unit, type Entity, type Pt } from "./geo";

/** an arrowhead: its point, the middle of its short side, and that side's ends */
export interface Tip { p: Pt; b: Pt; c?: [Pt, Pt] }

/** A filled shape as an arrowhead; null: it is none. */
export function tipOf(l: Pt[]): Tip | null {
  const q = l.filter((p, i) => !l.slice(0, i).some((o) => dist(o, p) < 1e-3));
  if (q.length !== 3) return null;
  const side = (i: number) => dist(q[(i + 1) % 3], q[(i + 2) % 3]), i = [0, 1, 2].reduce((a, b) => (side(b) < side(a) ? b : a)), a = q[(i + 1) % 3], b = q[(i + 2) % 3], m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  // slim, and as long on both sides
  return side(i) < dist(q[i], m) * 0.9 && Math.abs(dist(q[i], a) - dist(q[i], b)) < 0.1 * dist(q[i], m) ? { p: q[i], b: m, c: [a, b] } : null;
}

/** The ids of the lines that are dimension lines, their extension lines or leaders. near: the lines around a point; big: longer is no arrowhead. */
export function dimLines(tips: Tip[], near: (p: Pt, tol: number) => Entity[], big: number): Set<string> {
  const out = new Set<string>();
  for (const { p, b, c } of tips) {
    const L = dist(p, b);
    if (L < 1e-6 || L > big) continue;
    const d = unit(sub(b, p)), tol = L * 0.08, round = near(p, L * 1.2);
    const ends = (q: Pt, not: Entity) => near(q, tol).filter((e) => e !== not && (e.kind === "line" ? dist(e.a, q) < tol || dist(e.b, q) < tol : e.kind === "arc"));
    for (const e of round) {
      if (e.kind !== "line") continue;
      const long = dist(e.a, e.b), u = unit(sub(e.b, e.a));
      if (c && long < L * 1.2 && [e.a, e.b].every((q) => [p, ...c].some((o) => dist(o, q) < tol))) { out.add(e.id); continue; }   // the arrowhead's own outline
      const s = dist(e.a, p) < dist(e.b, p) ? e.a : e.b, o = s === e.a ? e.b : e.a, v = unit(sub(o, s)), w = sub(s, p);
      if (Math.abs(cross(u, d)) < 0.03) {
        // the line of the arrow: it begins at its point or at its back
        if (Math.abs(cross(w, d)) > tol || dot(w, d) < -tol || dot(w, d) > L + tol) continue;
        const both = tips.some((x) => dist(x.p, o) < tol || dist(x.b, o) < tol);
        if (dot(v, d) < 0 && !both) continue;
        out.add(e.id);
        // a leader goes on: one more line from its other end, to the text
        const on = both ? [] : ends(o, e);
        if (on.length === 1 && on[0].kind === "line" && dist(on[0].a, on[0].b) < L * 10) { const f = on[0], z = dist(f.a, o) < tol ? f.b : f.a; if (!ends(z, f).length) out.add(f.id); }
      } else if (Math.abs(dot(u, d)) < 0.03) {
        // an extension line: square to it, touched by the point, and it ends a little behind it, at nothing. An edge of the part ends at the next edge
        const over = dist(s, p), free = (q: Pt) => ends(q, e).every((f) => f.kind === "line" && Math.abs(cross(unit(sub(f.b, f.a)), u)) < 0.03);
        if (Math.abs(cross(w, u)) > tol) continue;
        // on an edge of the part only a stub is left of it, beyond the point
        if (dot(sub(e.a, p), sub(e.b, p)) > 0) { if (dist(o, p) < L * 2 && free(e.a) && free(e.b)) out.add(e.id); }
        else if (over > tol && over < L * 2 && free(s)) out.add(e.id);
      }
    }
  }
  return out;
}
