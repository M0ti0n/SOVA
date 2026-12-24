// Reading a number from a picture, on this device: nothing is sent to the server or to the internet. The reader is loaded on first use.
// It is a small neural network for lines of text that also reads handwriting (white marker on steel is how most parts are marked).

/** what the reader found in one line: for each step from left to right how likely each character is */
export interface Probs { p: Float32Array; n: number; k: number }
/** the characters of the model, in its order; 0 is "nothing" */
export const CHARS = "0123456789-_./ ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz|";

type Reader = (x: Float32Array, w: number, h: number) => Promise<Probs>;
let ready: Promise<{ read: Reader; end: () => void }> | null = null, idle = 0;
export function reader() {
  clearTimeout(idle);
  return (ready ??= new Promise<{ read: Reader; end: () => void }>((ok, bad) => {
    const w = new Worker(new URL("./read.worker.ts", import.meta.url), { type: "module" }), wait = new Map<number, [(r: Probs) => void, (e: Error) => void]>();
    let id = 0;
    const fail = (m: string) => { ready = null; w.terminate(); bad(new Error(m)); wait.forEach((x) => x[1](new Error(m))); };
    w.onerror = (e) => fail(e.message || "The reader could not be loaded");
    w.onmessage = ({ data: d }: MessageEvent<{ ready?: boolean; failed?: string; id?: number } & Probs>) => {
      if (d.ready) ok({ read: (x, width, h) => new Promise((yes, no) => { wait.set(++id, [yes, no]); w.postMessage({ id, x, w: width, h }, [x.buffer]); }), end: () => w.terminate() });
      else if (d.id === undefined) fail(d.failed ?? "");
      else { const x = wait.get(d.id); wait.delete(d.id); if (d.failed) x?.[1](new Error(d.failed)); else x?.[0]({ p: d.p, n: d.n, k: d.k }); }
    };
  }));
}
/** The reader takes a lot of memory: it goes a while after the last use. */
export function rest() { clearTimeout(idle); idle = window.setTimeout(() => { const w = ready; ready = null; void w?.then((x) => x.end()).catch(() => {}); }, 60_000); }

function blur(src: Float32Array, w: number, h: number, r: number): Float32Array {   // a box, over the rows and then over the columns
  const a = new Float32Array(src.length), b = new Float32Array(src.length), n = 2 * r + 1;
  for (let y = 0; y < h; y++) { const o = y * w; let s = 0; for (let i = -r; i <= r; i++) s += src[o + Math.min(w - 1, Math.max(0, i))]; for (let x = 0; x < w; x++) { a[o + x] = s / n; s += src[o + Math.min(w - 1, x + r + 1)] - src[o + Math.max(0, x - r)]; } }
  const s = new Float32Array(w);
  for (let i = -r; i <= r; i++) { const o = Math.min(h - 1, Math.max(0, i)) * w; for (let x = 0; x < w; x++) s[x] += a[o + x]; }
  for (let y = 0; y < h; y++) { const o = y * w, p = Math.min(h - 1, y + r + 1) * w, q = Math.max(0, y - r) * w; for (let x = 0; x < w; x++) { b[o + x] = s[x] / n; s[x] += a[p + x] - a[q + x]; } }
  return b;
}

/** How a picture is prepared: only what is darker (or lighter) than its close surroundings stays, black on white. So a number traced on steel, in shadow
 *  or in glare, looks like print. Light on dark is for dark steel. Tried on made-up pictures of prints, plots and traced steel. */
export interface Way { width: number; light: boolean; soft: number }
export const WAYS: Way[] = [{ width: 700, light: true, soft: 1 }, { width: 700, light: false, soft: 1 }, { width: 1100, light: true, soft: 1 }, { width: 1100, light: false, soft: 1 }];
/** for a whole photo */
export const FAR: Way[] = [{ width: 1800, light: true, soft: 1 }, { width: 1800, light: false, soft: 1 }, { width: 2600, light: true, soft: 1 }, { width: 2600, light: false, soft: 1 }];
type Src = HTMLVideoElement | HTMLCanvasElement;
export interface Box { x: number; y: number; w: number; h: number }
export function prepare(src: Src, b: Box, way: Way): HTMLCanvasElement {
  const pad = 20, w = Math.round(way.width), h = Math.max(24, Math.round((b.h / b.w) * w)), c = document.createElement("canvas");
  c.width = w; c.height = h;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.imageSmoothingQuality = "high"; g.drawImage(src, b.x, b.y, b.w, b.h, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h), p = d.data, v = new Float32Array(w * h), sign = way.light ? 1 : -1;
  for (let i = 0; i < v.length; i++) v[i] = 0.3 * p[4 * i] + 0.59 * p[4 * i + 1] + 0.11 * p[4 * i + 2];
  const near = blur(blur(v, w, h, way.soft), w, h, way.soft), r = Math.round(way.width / 40), far = blur(blur(near, w, h, r), w, h, r), hist = new Uint32Array(256);
  for (let i = 0; i < v.length; i++) { v[i] = Math.max(0, sign * (near[i] - far[i])); hist[Math.min(255, Math.floor(v[i]))]++; }
  // black is what the strongest ink is; on a nearly empty sheet that is very little of the picture
  const level = (part: number) => { let k = 255, n = 0; while (k > 6 && (n += hist[k]) < v.length * part) k--; return k; }, top = Math.max(level(0.007), 0.55 * level(0.0003));
  for (let i = 0; i < v.length; i++) { const k = 255 - Math.min(255, (v[i] * 255) / top); p[4 * i] = p[4 * i + 1] = p[4 * i + 2] = k; p[4 * i + 3] = 255; }
  c.width = w + 2 * pad; c.height = h + 2 * pad;
  g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.putImageData(d, pad, pad);
  return c;
}
/** One line of the picture to the reader: 48 pixels high, as it was taught. */
async function readLine(src: Src, x: number, y: number, w: number, h: number): Promise<Probs> {
  const W = Math.min(960, Math.max(48, Math.round((w * 48) / h))), c = document.createElement("canvas"), g = c.getContext("2d", { willReadFrequently: true })!;
  // in two steps when it is a lot smaller: otherwise thin strokes are lost
  let from: Src = src, box = [x, y, w, h];
  if (h > 130) { const m = document.createElement("canvas"); m.width = W * 2; m.height = 96; const q = m.getContext("2d")!; q.imageSmoothingQuality = "high"; q.drawImage(src, x, y, w, h, 0, 0, m.width, 96); from = m; box = [0, 0, m.width, 96]; }
  c.width = W; c.height = 48; g.fillStyle = "#fff"; g.fillRect(0, 0, W, 48); g.imageSmoothingQuality = "high"; g.drawImage(from, box[0], box[1], box[2], box[3], 0, 0, W, 48);
  const d = g.getImageData(0, 0, W, 48).data, n = W * 48, t = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) t[i] = t[n + i] = t[2 * n + i] = (0.3 * d[4 * i] + 0.59 * d[4 * i + 1] + 0.11 * d[4 * i + 2]) / 127.5 - 1;
  return (await reader()).read(t, W, 48);
}

/** Shapes that hang together: for each pixel its shape, and for each shape [left, top, right, bottom, pixels]. */
function shapes(on: Uint8Array, w: number, h: number): { id: Int32Array; box: Map<number, number[]> } {
  const id = new Int32Array(w * h), up = [0], b: number[][] = [[]], root = (a: number) => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; };
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    if (!on[i]) continue;
    let k = 0;
    for (const j of [x ? i - 1 : -1, y && x ? i - w - 1 : -1, y ? i - w : -1, y && x < w - 1 ? i - w + 1 : -1]) if (j >= 0 && id[j]) { const r = root(id[j]); if (!k) k = r; else if (r !== k) { const a = Math.min(r, k), z = Math.max(r, k), m = b[a], n = b[z]; up[z] = a; m[0] = Math.min(m[0], n[0]); m[1] = Math.min(m[1], n[1]); m[2] = Math.max(m[2], n[2]); m[3] = Math.max(m[3], n[3]); m[4] += n[4]; k = a; } }
    if (!k) { k = up.length; up.push(k); b.push([x, y, x, y, 0]); }
    id[i] = k; const m = b[k]; if (x < m[0]) m[0] = x; if (x > m[2]) m[2] = x; m[3] = y; m[4]++;
  }
  for (let i = 0; i < id.length; i++) if (id[i]) id[i] = root(id[i]);
  return { id, box: new Map(b.map((x, i) => [i, x] as const).filter(([i]) => i && up[i] === i)) };
}
/** Where a number may stand in a prepared picture, the most likely place first. Frames, lines and scratches are not characters. */
export function places(c: HTMLCanvasElement, far: boolean): Box[] {
  const w = c.width, h = c.height, p = c.getContext("2d")!.getImageData(0, 0, w, h).data, on = new Uint8Array(w * h);
  for (let i = 0; i < on.length; i++) on[i] = p[4 * i] <= 130 ? 1 : 0;
  const { id, box } = shapes(on, w, h), out: (Box & { v: number })[] = [];
  // rows: at least five shapes of the same height next to each other
  const l = [...box.values()].map(([a, b, x, y]) => ({ x: a, y: b, w: x - a + 1, h: y - b + 1 })).filter((b) => b.h >= 11 && b.h < h * 0.8 && b.w < b.h * 1.5 && b.h < b.w * 16).sort((a, b) => a.x - b.x), used = new Set<Box>();
  for (const s of l) {
    if (used.has(s)) continue;
    const r = [s]; let z = s;
    for (const q of l) {
      if (used.has(q) || q.x <= z.x || q === s) continue;
      if (q.x - (z.x + z.w) > 2.4 * z.h) break;
      if (q.h < z.h * 0.68 || q.h > z.h * 1.47 || Math.abs(q.y + q.h / 2 - z.y - z.h / 2) > 0.4 * z.h || q.x < z.x + z.w * 0.5) continue;
      r.push(q); z = q;
    }
    if (r.length < 5) continue;
    r.forEach((q) => used.add(q));
    const x = r[0].x, y = Math.min(...r.map((q) => q.y));
    out.push({ x, y, w: Math.max(...r.map((q) => q.x + q.w)) - x, h: Math.max(...r.map((q) => q.y + q.h)) - y, v: Math.min(r.length, 12) * z.h });
  }
  const rows = out.sort((a, b) => b.v - a.v).slice(0, far ? 6 : 2);
  // handwriting: digits touch each other and are of different heights, so whatever stands close together is one place
  const keep = new Uint8Array(w * h), wide = new Uint8Array(w * h), reach = far ? 16 : Math.round(h * 0.13);
  for (let i = 0; i < keep.length; i++) { const b = id[i] ? box.get(id[i]) : undefined; if (b && b[4] >= 25 && b[3] - b[1] >= 8 && b[3] - b[1] < h * 0.8 && b[2] - b[0] < w * (far ? 0.4 : 0.7)) keep[i] = 1; }
  for (let y = 0; y < h; y++) for (let x = 0, last = -1e9, o = y * w; x < w; x++) { if (keep[o + x]) { if (x - last <= 2 * reach) wide.fill(1, o + Math.max(0, last), o + x); wide[o + x] = 1; last = x; } }
  const g = shapes(wide, w, h), ink = new Map<number, number[]>();
  for (let i = 0; i < keep.length; i++) if (keep[i]) { const x = i % w, y = (i - x) / w, m = ink.get(g.id[i]); if (!m) ink.set(g.id[i], [x, y, x, y, 1]); else { if (x < m[0]) m[0] = x; if (x > m[2]) m[2] = x; m[3] = y; m[4]++; } }
  const near = [...ink.values()].filter((m) => m[4] >= 60 && m[2] - m[0] > 1.8 * (m[3] - m[1]) && m[3] - m[1] >= 11).sort((a, b) => b[4] - a[4]).slice(0, far ? 6 : 1).map(([a, b, x, y]) => ({ x: a, y: b, w: x - a + 1, h: y - b + 1 }));
  const same = (a: Box, b: Box) => { const x = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), y = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y); return x > 0 && y > 0 && x * y > 0.85 * Math.max(a.w * a.h, b.w * b.h); };
  return [...rows, ...near.filter((n) => !rows.some((r) => same(r, n)))];
}
/** What stands in this part of the picture: each place in it, cleaned and as it is; from close up also all of it. */
export async function* look(src: Src, b: Box, way: Way, far = false): AsyncGenerator<{ probs: Probs; at: Box }> {
  const c = prepare(src, b, way), k = b.w / way.width, W = src instanceof HTMLVideoElement ? src.videoWidth : src.width, H = src instanceof HTMLVideoElement ? src.videoHeight : src.height;
  const inside = (x: number, y: number, w: number, h: number, mw: number, mh: number): [number, number, number, number] => { const a = Math.max(0, x), t = Math.max(0, y); return [a, t, Math.max(1, Math.min(mw, x + w) - a), Math.max(1, Math.min(mh, y + h) - t)]; };
  for (const r of places(c, far)) {
    const px = r.h * 0.5, py = r.h * 0.25, real = inside(b.x + (r.x - 20 - px) * k, b.y + (r.y - 20 - py) * k, (r.w + 2 * px) * k, (r.h + 2 * py) * k, W, H);
    const [ax, ay, aw, ah] = inside(real[0] - r.h * k, real[1] - r.h * k * 0.5, real[2] + 2 * r.h * k, real[3] + r.h * k, W, H), at = { x: ax, y: ay, w: aw, h: ah };
    yield { probs: await readLine(c, ...inside(r.x - px, r.y - py, r.w + 2 * px, r.h + 2 * py, c.width, c.height)), at };
    yield { probs: await readLine(src, ...real), at };
  }
  if (!far) yield { probs: await readLine(src, ...inside(b.x, b.y + b.h * 0.15, b.w, b.h * 0.7, W, H)), at: b };
}
