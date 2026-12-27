// Finding a position on a drawing: its balloon, the title of its own view, or any text; and the views themselves.
import { dist, type Entity, type Pt } from "./geo";
import type { Box, Sheet } from "./sheet";

/** kind: "d" a dimension, "b" in a leader with a text, "t" any other */
export interface Text { s: string; box: Box; kind: "t" | "d" | "b" }
/** pos: the position it stands for; at: the middle of it, r: how big; to: where its line points */
export interface Spot { pos: string; how: "balloon" | "title" | "text"; at: Pt; r: number; to?: Pt }

/** "P2", "2" and "02" are the same position */
export const posKey = (x: string) => (/^(?:POZ|POS|P)?\.?\s*0*(\d+[A-Z]*)$/.exec(x.trim().toUpperCase())?.[1] ?? "");
const BARE = /^P?0*(\d{1,3}[A-Z]?)$/i, TITLE = /(?:^|[^\p{L}\d])(?:POZ(?:ICIJA)?|POS(?:ITION)?|DET(?:AJL|AIL)?|P)[.:]?\s*0*(\d{1,3}[A-Z]?)(?![\d.,-]*\d)/iu;
const mid = (b: Box): Pt => ({ x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2 });

/** The balloons and titles of a sheet. A balloon is a number alone in a circle, or in a leader. */
export function spots(sheet: Sheet): Spot[] {
  const rounds = sheet.ents.flatMap((e) => (e.kind === "circle" || e.kind === "arc" ? [{ c: e.c, r: e.r }] : [])), out: Spot[] = [];
  const lines = sheet.ents.filter((e): e is Extract<Entity, { kind: "line" }> => e.kind === "line");
  for (const x of sheet.texts) {
    if (x.kind === "d") continue;
    const c = mid(x.box), h = x.box[3] - x.box[1], w = x.box[2] - x.box[0], bare = BARE.exec(x.s.trim());
    if (bare) {
      const ring = rounds.filter((o) => dist(o.c, c) < o.r * 0.45 && o.r > Math.max(h, w) * 0.5 && o.r < Math.max(h, w * 0.7) * 3.2).sort((a, b) => a.r - b.r)[0];
      if (ring || x.kind === "b") {
        const r = ring?.r ?? Math.max(h, w), at = ring?.c ?? c, reach = (p: Pt) => { const d = dist(p, at); return d > r * 0.7 && d < r * (ring ? 1.25 : 2.5); };
        // the line that begins at the balloon: its other end is on the part
        const to = lines.flatMap((l) => (reach(l.a) && dist(l.b, at) > r * 1.4 ? [l.b] : reach(l.b) && dist(l.a, at) > r * 1.4 ? [l.a] : [])).sort((a, b) => dist(b, at) - dist(a, at))[0];
        out.push({ pos: bare[1].toUpperCase(), how: "balloon", at, r, ...(to ? { to } : {}) });
        continue;
      }
    }
    const t = TITLE.exec(x.s);
    if (t && x.s.length < 60) out.push({ pos: t[1].toUpperCase(), how: "title", at: c, r: Math.max(w, h) / 2 });
  }
  return out;
}

/** All places of a position, the best first; or of any text. */
export function find(sheet: Sheet, all: Spot[], what: string): Spot[] {
  const pos = posKey(what), q = what.trim().toLowerCase(), order = { balloon: 0, title: 1, text: 2 };
  const known = pos ? all.filter((s) => s.pos === pos) : [];
  if (known.length) return [...known].sort((a, b) => order[a.how] - order[b.how]);
  if (!q) return [];
  return sheet.texts.filter((x) => (pos ? x.kind !== "d" && posKey(x.s) === pos : x.s.toLowerCase().includes(q))).slice(0, 200).map((x) => ({ pos: "", how: "text", at: mid(x.box), r: Math.max(x.box[2] - x.box[0], x.box[3] - x.box[1]) / 2 }));
}
/** the positions a sheet names, in order */
export const positions = (all: Spot[]) => [...new Set(all.map((s) => s.pos))].sort((a, b) => parseInt(a) - parseInt(b) || (a < b ? -1 : 1));

const gap = (b: Box, p: Pt) => Math.hypot(Math.max(0, b[0] - p.x, p.x - b[2]), Math.max(0, b[1] - p.y, p.y - b[3]));
/** The view at a point, else the nearest one that is not far; the smallest when they overlap. */
export function areaAt(sheet: Sheet, p: Pt, far = 0.12): number {
  let best = -1, d = far * Math.max(sheet.w, sheet.h), size = Infinity;
  sheet.areas.forEach((b, i) => { const g = gap(b, p), s = (b[2] - b[0]) * (b[3] - b[1]); if (g < d - 1e-9 || (g <= d && s < size)) { best = i; d = g; size = s; } });
  return best;
}
/** A view with the dimensions around it. */
export const around = (sheet: Sheet, b: Box): Box => { const e = Math.max(0.14 * Math.max(b[2] - b[0], b[3] - b[1]), 0.02 * Math.max(sheet.w, sheet.h)); return [Math.max(0, b[0] - e), Math.max(0, b[1] - e), Math.min(sheet.w, b[2] + e), Math.min(sheet.h, b[3] + e)]; };
/** What to look at for a spot: it, where it points, and the view it belongs to when that one is not the whole sheet. */
export function frameOf(sheet: Sheet, s: Spot): Box {
  const q: Box = [s.at.x - s.r, s.at.y - s.r, s.at.x + s.r, s.at.y + s.r], to = s.to, i = areaAt(sheet, to ?? s.at, 0.1), a = i >= 0 ? around(sheet, sheet.areas[i]) : null;
  for (const b of [to && ([to.x, to.y, to.x, to.y] as Box), a]) if (b) { q[0] = Math.min(q[0], b[0]); q[1] = Math.min(q[1], b[1]); q[2] = Math.max(q[2], b[2]); q[3] = Math.max(q[3], b[3]); }
  if (!a) { const e = Math.max(s.r * 6, 0.1 * Math.max(sheet.w, sheet.h)); return [q[0] - e, q[1] - e, q[2] + e, q[3] + e]; }
  return q;
}
