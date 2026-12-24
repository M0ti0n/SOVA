// What was read by the camera, compared with the drawing numbers SOVA knows. A badly read digit gives a near number, never a made-up one.

import { CHARS, type Probs } from "./ocr";

/** characters that are easily taken for each other count as the same */
const SAME: Record<string, string> = { O: "0", Q: "0", D: "0", I: "1", L: "1", "|": "1", "!": "1", Z: "2", S: "5", B: "8", G: "6" };
const clean = (x: string) => { const c: string[] = [], at: number[] = []; [...x.toUpperCase()].forEach((y, i) => { const k = SAME[y] ?? y; if (/[0-9A-Z]/.test(k)) { c.push(k); at.push(i); } }); return { c, at }; };

export interface Read { no: string; /** how many characters differ */ off: number; /** the position on the drawing written after it, as in 1606-10-02_P3 */ pos?: string }

/** The place in the text that is the nearest to the number: [differences, first, last]. */
function nearest(k: string[], x: string[]): [number, number, number] {
  let d = Array.from({ length: x.length + 1 }, () => 0), from = d.map((_, i) => i);
  for (let i = 1; i <= k.length; i++) {
    const e = [i], f = [0];
    for (let j = 1; j <= x.length; j++) {
      const a = d[j - 1] + (k[i - 1] === x[j - 1] ? 0 : 1), b = d[j] + 1, c = e[j - 1] + 1;
      if (a <= b && a <= c) { e.push(a); f.push(from[j - 1]); } else if (b <= c) { e.push(b); f.push(from[j]); } else { e.push(c); f.push(f[j - 1]); }
    }
    d = e; from = f;
  }
  let at = 0;
  for (let j = 1; j < d.length; j++) if (d[j] <= d[at]) at = j;
  return [d[at], from[at], at - 1];
}

/** The known numbers in the text, the best first. off 0: read exactly. */
export function match(text: string, known: string[]): Read[] {
  const best = new Map<string, Read & { a: number; z: number; l: number }>();
  text.split("\n").forEach((line, l) => {
    const x = clean(line);
    if (x.c.length < 3) return;
    for (const no of known) {
      const k = clean(no).c, allow = k.length >= 8 ? 2 : k.length >= 6 ? 1 : 0;
      if (k.length < 3 || x.c.length < k.length - allow) continue;
      let [off, a, z] = nearest(k, x.c);
      if (off > allow) continue;
      // a longer number that only contains this one is another number
      const raw = [...line], before = raw[x.at[a] - 1] ?? "", after = raw[x.at[z] + 1] ?? "";
      if (/\d/.test(before)) off++;
      if (/\d/.test(after)) off++;
      if (k.length < 6 && /[\p{L}\d]/u.test(before + after)) continue;
      if (off > allow) continue;
      const old = best.get(no);
      if (old && old.off <= off) continue;
      const pos = /^[\s_\-–.,/]*P(?:OZ|OS)?[\s.\-:]*([0-9OIL]{1,3})(?![\d])/i.exec(raw.slice(x.at[z] + 1).join(""))?.[1];
      best.set(no, { no, off, a, z, l, pos: pos && pos.toUpperCase().replace(/O/g, "0").replace(/[IL]/g, "1") });
    }
  });
  const l = [...best.values()];
  // 1606-10-02ZR was read: 1606-10-02 is only a part of it
  return l.filter((r) => r.off > 0 || !l.some((q) => q !== r && q.off === 0 && q.l === r.l && q.a <= r.a && q.z >= r.z && q.z - q.a > r.z - r.a))
    .sort((p, q) => p.off - q.off || q.z - q.a - (p.z - p.a)).map(({ no, off, pos }) => ({ no, off, pos }));
}

/** The free reading: with letters, and with digits only (a handwritten 1 is often taken for a stroke or an l). Each on a line of its own. */
export function textOf(r: Probs): string {
  const best = (ok: (c: string) => boolean) => { let out = "", last = 0; for (let t = 0; t < r.n; t++) { let a = 0, v = r.p[t * r.k]; for (let j = 1; j < r.k; j++) if (r.p[t * r.k + j] > v && ok(CHARS[j - 1])) { v = r.p[t * r.k + j]; a = j; } if (a && a !== last) out += CHARS[a - 1]; last = a; } return out; };
  const a = best(() => true), b = best((c) => "0123456789-_./ PRZN".includes(c));
  return a === b ? a : `${a}\n${b}`;
}
const CLASS = [...CHARS].map((c) => clean(c).c[0] ?? ""), LETTERS = [...new Set(CLASS.filter(Boolean))];
/** The same characters together, signs as nothing, and each as how much worse it is than the best one at that place. */
function classes(r: Probs): Float32Array[] {
  return Array.from({ length: r.n }, (_, t) => {
    const v = new Float32Array(LETTERS.length + 1); v[0] = r.p[t * r.k];
    for (let j = 1; j < r.k; j++) v[CLASS[j - 1] ? LETTERS.indexOf(CLASS[j - 1]) + 1 : 0] += r.p[t * r.k + j];
    let m = -1e9; for (let i = 0; i < v.length; i++) { v[i] = Math.log(v[i] + 1e-7); if (v[i] > m) m = v[i]; } return v.map((x) => x - m);
  });
}
/** How much worse it is to read this number here than to read freely. 0: exactly this. Other text may stand before and after it. */
function score(rows: Float32Array[], no: string): number {
  const q = [0]; for (const c of clean(no).c) { const k = LETTERS.indexOf(c); if (k < 0) return -60; q.push(k + 1, 0); }
  let v: number[] = q.map((_, i) => (i ? -1e9 : 0)); const n = q.length;
  for (const p of rows) {
    const u = [0];
    for (let i = 1; i < n; i++) { let b = Math.max(v[i], v[i - 1]); if (i >= 2 && q[i] && q[i] !== q[i - 2]) b = Math.max(b, v[i - 2]); u.push(b + p[q[i]]); }
    u[n - 1] = Math.max(u[n - 1], v[n - 1], v[n - 2]); v = u;
  }
  return Math.max(-60, v[n - 1], v[n - 2]);
}

/** Collects what was read from picture to picture. The drawings of one order often differ in one digit, and a sloppy digit is easily taken for another,
 *  so a number is sure only after four lines read (two pictures), two of them exactly, and when no other known number comes near it. Otherwise a person picks. */
const LEAD = 6, LOOKS = 4;
export class Votes {
  private reads: { rows: Float32Array[]; exact: Read[]; of: Map<string, number> }[] = [];
  private known = new Set<string>();
  add(l: Read[], probs: Probs) {
    if (!l.length) return;
    this.reads.push({ rows: classes(probs), exact: l.filter((x) => x.off === 0), of: new Map() });
    if (this.reads.length > 16) this.reads.shift();
    for (const r of l.slice(0, 24)) this.known.add(r.no);
  }
  private list(): [string, number][] {
    return [...this.known].map((no): [string, number] => { let s = 0; for (const r of this.reads) { let v = r.of.get(no); if (v === undefined) { v = score(r.rows, no); r.of.set(no, v); } s += v; } return [no, s / this.reads.length]; }).sort((a, b) => b[1] - a[1]);
  }
  sure(): { no: string; pos?: string } | null {
    if (this.reads.length < LOOKS) return null;
    const n = (no: string) => this.reads.filter((r) => r.exact.some((x) => x.no === no)).length, l = this.list(), top = l[0][1], first = l.filter((x) => top - x[1] < 1e-3 && n(x[0]) >= 2).sort((a, b) => clean(b[0]).c.length - clean(a[0]).c.length)[0];
    if (!first) return null;
    const key = clean(first[0]).c.join("");   // 1606-10-02 always fits where 1606-10-02ZR stands
    if (l.some((x) => x !== first && first[1] - x[1] < LEAD && !key.includes(clean(x[0]).c.join("")))) return null;
    const pos = new Map<string, number>(); for (const r of this.reads) for (const x of r.exact) if (x.no === first[0] && x.pos) pos.set(x.pos, (pos.get(x.pos) ?? 0) + 1);
    return { no: first[0], pos: [...pos].sort((a, b) => b[1] - a[1])[0]?.[0] };
  }
  /** what it may be, to pick from */
  maybe(): string[] { return this.reads.length < 2 ? [] : this.list().filter((x) => x[1] > -45).slice(0, 4).map((x) => x[0]); }
}
