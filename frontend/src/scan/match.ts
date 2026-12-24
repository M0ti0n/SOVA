// What was read by the camera, compared with the drawing numbers SOVA knows. A badly read digit gives a near number, never a made-up one.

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

/** Collects what was read from picture to picture. One exact reading may still be a wrong digit that happens to be another drawing: it needs two. */
export class Votes {
  private exact = new Map<string, { n: number; pos: Map<string, number> }>();
  private near = new Map<string, number>();
  add(l: Read[]) {
    for (const r of l.filter((x) => x.off === 0)) { const v = this.exact.get(r.no) ?? { n: 0, pos: new Map<string, number>() }; v.n++; if (r.pos) v.pos.set(r.pos, (v.pos.get(r.pos) ?? 0) + 1); this.exact.set(r.no, v); }
    if (!l.some((x) => x.off === 0)) for (const r of l.slice(0, 3)) this.near.set(r.no, (this.near.get(r.no) ?? 0) + 1 / r.off);
  }
  sure(): { no: string; pos?: string } | null {
    const [a, b] = [...this.exact].sort((x, y) => y[1].n - x[1].n);
    if (!a || a[1].n < 2 || (b && b[1].n * 2 > a[1].n)) return null;
    return { no: a[0], pos: [...a[1].pos].sort((x, y) => y[1] - x[1])[0]?.[0] };
  }
  /** what it may be, to pick from */
  maybe(): string[] { return [...new Set([...[...this.exact].sort((a, b) => b[1].n - a[1].n).map((x) => x[0]), ...[...this.near].filter((x) => x[1] >= 1).sort((a, b) => b[1] - a[1]).map((x) => x[0])])].slice(0, 4); }
}
