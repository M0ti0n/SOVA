// Reading text from a picture, on this device: nothing is sent to the server or to the internet. The reader is loaded on first use.
import type { Worker } from "tesseract.js";

let ready: Promise<Worker> | null = null, idle = 0;
export function reader(): Promise<Worker> {
  clearTimeout(idle);
  return (ready ??= import("tesseract.js").then(({ createWorker }) => createWorker("eng", 1, { workerPath: "/ocr/worker.min.js", workerBlobURL: false, corePath: "/ocr", langPath: "/ocr", cacheMethod: "none", errorHandler: () => {} }))
    .catch((e: unknown) => { ready = null; throw e instanceof Error ? e : new Error(String(e)); }));
}
/** The reader takes a lot of memory: it goes a while after the last use. */
export function rest() { clearTimeout(idle); idle = window.setTimeout(() => { const w = ready; ready = null; void w?.then((x) => x.terminate()).catch(() => {}); }, 60_000); }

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
export const WAYS: Way[] = [{ width: 700, light: false, soft: 1 }, { width: 700, light: true, soft: 1 }, { width: 1100, light: false, soft: 1 }, { width: 1100, light: true, soft: 2 }];
/** for a whole photo */
export const FAR: Way[] = [{ width: 1800, light: false, soft: 1 }, { width: 1800, light: true, soft: 1 }, { width: 2600, light: false, soft: 1 }];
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
/** a few lines of text, as in the frame */
export async function readText(c: HTMLCanvasElement): Promise<string> {
  const w = await reader();
  await w.setParameters({ tessedit_pageseg_mode: "6" as never });
  return (await w.recognize(c)).data.text;
}
/** Rows of characters in a prepared picture, the most likely number first: at least five shapes of the same height next to each other. Frames, lines and
 *  scratches are not characters, so a number in a title block or on brushed steel is found where the reader alone gets lost. */
export function rows(c: HTMLCanvasElement): Box[] {
  const w = c.width, h = c.height, p = c.getContext("2d")!.getImageData(0, 0, w, h).data, id = new Int32Array(w * h), up: number[] = [0], box: number[][] = [[]];
  const root = (a: number) => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; };
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {   // shapes that hang together
    if (p[4 * i] > 130) continue;
    let k = 0;
    for (const j of [x ? i - 1 : -1, y && x ? i - w - 1 : -1, y ? i - w : -1, y && x < w - 1 ? i - w + 1 : -1]) if (j >= 0 && id[j]) { const r = root(id[j]); if (!k) k = r; else if (r !== k) { const a = Math.min(r, k), b = Math.max(r, k); up[b] = a; const m = box[a], n = box[b]; m[0] = Math.min(m[0], n[0]); m[1] = Math.min(m[1], n[1]); m[2] = Math.max(m[2], n[2]); m[3] = Math.max(m[3], n[3]); k = a; } }
    if (!k) { k = up.length; up.push(k); box.push([x, y, x, y]); }
    id[i] = k; const m = box[k]; if (x < m[0]) m[0] = x; if (x > m[2]) m[2] = x; m[3] = y;
  }
  const shapes = box.filter((_, i) => i && up[i] === i).map(([a, b, x, y]) => ({ x: a, y: b, w: x - a + 1, h: y - b + 1 })).filter((b) => b.h >= 11 && b.h < h * 0.8 && b.w < b.h * 1.5 && b.h < b.w * 16).sort((a, b) => a.x - b.x);
  const used = new Set<Box>(), out: (Box & { n: number })[] = [];
  for (const s of shapes) {
    if (used.has(s)) continue;
    const l = [s]; let z = s;
    for (const q of shapes) {
      if (used.has(q) || q.x <= z.x || q === s) continue;
      if (q.x - (z.x + z.w) > 2.4 * z.h) break;
      if (q.h < z.h * 0.68 || q.h > z.h * 1.47 || Math.abs(q.y + q.h / 2 - z.y - z.h / 2) > 0.4 * z.h || q.x < z.x + z.w * 0.5) continue;
      l.push(q); z = q;
    }
    if (l.length < 5) continue;
    l.forEach((q) => used.add(q));
    const x = l[0].x, y = Math.min(...l.map((q) => q.y)), r = Math.max(...l.map((q) => q.x + q.w)), b = Math.max(...l.map((q) => q.y + q.h));
    out.push({ x, y, w: r - x, h: b - y, n: l.length });
  }
  return out.sort((a, b) => Math.min(b.n, 12) * b.h - Math.min(a.n, 12) * a.h).slice(0, 8);
}
/** What stands in this part of the picture: first the rows found in it, each alone; then all of it. */
export async function* look(src: Src, b: Box, way: Way, all = true): AsyncGenerator<{ text: string; at: Box }> {
  const c = prepare(src, b, way), k = b.w / way.width;
  for (const r of rows(c)) {
    const px = Math.round(r.h * 0.9), py = Math.round(r.h * 0.22) + 2, d = document.createElement("canvas"), f = Math.min(3, Math.max(0.5, 44 / r.h)), g = d.getContext("2d", { willReadFrequently: true })!;
    d.width = Math.round((r.w + 2 * px) * f); d.height = Math.round((r.h + 2 * py) * f) + 24;
    g.fillStyle = "#fff"; g.fillRect(0, 0, d.width, d.height); g.imageSmoothingQuality = "high"; g.drawImage(c, r.x - px, r.y - py, r.w + 2 * px, r.h + 2 * py, 0, 12, d.width, d.height - 24);
    yield { text: await readText(d), at: { x: b.x + (r.x - 20 - px) * k, y: b.y + (r.y - 20 - r.h * 0.6) * k, w: (r.w + 2 * px) * k, h: r.h * 2.2 * k } };
  }
  if (all) yield { text: await readText(c), at: b };
}
