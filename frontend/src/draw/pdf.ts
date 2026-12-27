// PDF drawings. Loaded only when one is opened. A PDF made by a CAD program has its lines in it; a scan is only a picture.
import type { Text } from "./find";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import worker from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";
import { dist, type Entity, type Pt } from "./geo";
import { dimLines, tipOf, type Tip } from "./dims";
import { nearby, roundOf, type Sheet } from "./sheet";

pdfjs.GlobalWorkerOptions.workerSrc = worker;
const MM = 25.4 / 72, MAX = 60000;
type M = [number, number, number, number, number, number];
const mul = (a: M, b: M): M => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];

export async function loadPdf(url: string): Promise<{ sheets: Sheet[]; close: () => void } | { error: string }> {
  const task = pdfjs.getDocument({ url, cMapUrl: "/pdf/cmaps/", cMapPacked: true, standardFontDataUrl: "/pdf/standard_fonts/", wasmUrl: "/pdf/wasm/", iccUrl: "/pdf/iccs/" });
  let doc: pdfjs.PDFDocumentProxy;
  try { doc = await task.promise; } catch { return { error: "unreadable" }; }
  const sheets: Sheet[] = [];
  for (let n = 1; n <= Math.min(doc.numPages, 60); n++) {
    const page = await doc.getPage(n), base = page.getViewport({ scale: 1 }), w = base.width * MM, h = base.height * MM;
    const { ents, tips } = await lines(page, base.transform as M, h).catch(() => ({ ents: [] as Entity[], tips: [] as Tip[] }));
    sheets.push({
      name: String(n), w, h, scale: null, views: [], ents, dims: dimLines(tips, nearby(ents), Math.max(w, h) * 0.03), texts: await texts(page, base.transform as M, h).catch(() => []), areas: [], exact: ents.length > 3 ? 1 : 0,
      paint: async (c, v, stop) => {
        const g = c.getContext("2d")!;
        const r = page.render({ canvas: c, canvasContext: g, background: "rgba(0,0,0,0)", viewport: page.getViewport({ scale: v.s * MM, offsetX: v.ox, offsetY: v.oy - h * v.s }) });
        const end = () => r.cancel();
        stop.addEventListener("abort", end);
        try { await r.promise; } finally { stop.removeEventListener("abort", end); }
      },
    });
  }
  return { sheets, close: () => void task.destroy() };
}

/** The drawn lines of a page, in mm on the sheet, and its arrowheads. */
async function lines(page: pdfjs.PDFPageProxy, top: M, h: number): Promise<{ ents: Entity[]; tips: Tip[] }> {
  const list = await page.getOperatorList(), O = pdfjs.OPS, out: Entity[] = [], tips: Tip[] = [], stack: M[] = [];
  const strokes = new Set<number>([O.stroke, O.closeStroke, O.fillStroke, O.eoFillStroke, O.closeFillStroke, O.closeEOFillStroke]);
  const fills = new Set<number>([O.fill, O.eoFill, O.fillStroke, O.eoFillStroke, O.closeFillStroke, O.closeEOFillStroke]);
  let m = top;
  const pt = (x: number, y: number): Pt => ({ x: (m[0] * x + m[2] * y + m[4]) * MM, y: h - (m[1] * x + m[3] * y + m[5]) * MM });
  const line = (a: Pt, b: Pt) => { if (dist(a, b) > 1e-4) out.push({ id: String(out.length), kind: "line", a, b }); };
  /** short pieces in a row: a circle or an arc when they lie on one, otherwise as they are */
  const run = (p: Pt[], curved: boolean) => {
    const r = p.length >= (curved ? 4 : 8) ? roundOf(p, String(out.length)) : null;
    if (r) out.push(r);
    else if (curved && p.length > 1) out.push({ id: String(out.length), kind: "spline", fit: p });
    else for (let i = 1; i < p.length; i++) line(p[i - 1], p[i]);
  };
  for (let i = 0; i < list.fnArray.length && out.length < MAX; i++) {
    const f = list.fnArray[i], a = list.argsArray[i] as unknown[];
    if (f === O.save) stack.push(m);
    else if (f === O.restore) m = stack.pop() ?? top;
    else if (f === O.transform) m = mul(m, a as unknown as M);
    else if (f === O.paintFormXObjectBegin) { stack.push(m); if (a?.[0]) m = mul(m, a[0] as M); }
    else if (f === O.paintFormXObjectEnd) m = stack.pop() ?? top;
    else if (f === O.constructPath) {
      const d = (a[1] as (Float32Array | null)[])[0];
      if (!d) continue;
      if (fills.has(a[0] as number) && d.length < 4000) {   // filled: arrowheads, each a triangle of its own
        let l: Pt[] | null = null;
        const end = () => { const t = l && l.length < 6 ? tipOf(l) : null; if (t && tips.length < 20000) tips.push(t); l = null; };
        for (let k = 0; k < d.length;) { const op = d[k++]; if (op === 0) { end(); l = [pt(d[k], d[k + 1])]; k += 2; } else if (op === 1) { l?.push(pt(d[k], d[k + 1])); k += 2; } else if (op === 2 || op === 3) { l = null; k += op === 2 ? 6 : 4; } else if (op !== 4) break; }
        end();
      }
      if (!strokes.has(a[0] as number)) continue;
      let first: Pt = { x: 0, y: 0 }, here = first, straight: Pt[] = [], curve: Pt[] = [];
      const endS = () => { if (straight.length > 1) run(straight, false); straight = []; };
      const endC = () => { if (curve.length > 1) run(curve, true); curve = []; };
      const to = (q: Pt) => { endC(); if (!straight.length) straight = [here]; if (dist(here, q) > 1e-4) straight.push(q); here = q; };
      for (let k = 0; k < d.length;) {
        const op = d[k++];
        if (op === 0) { endS(); endC(); first = here = pt(d[k], d[k + 1]); k += 2; }
        else if (op === 1) { to(pt(d[k], d[k + 1])); k += 2; }
        else if (op === 2 || op === 3) {
          endS();
          const c1 = pt(d[k], d[k + 1]), c2 = op === 2 ? pt(d[k + 2], d[k + 3]) : c1, e = op === 2 ? pt(d[k + 4], d[k + 5]) : pt(d[k + 2], d[k + 3]), p = here;
          k += op === 2 ? 6 : 4;
          const piece = Array.from({ length: 9 }, (_, j) => { const t = j / 8, u = 1 - t; return op === 2 ? { x: u ** 3 * p.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t ** 3 * e.x, y: u ** 3 * p.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t ** 3 * e.y } : { x: u * u * p.x + 2 * u * t * c1.x + t * t * e.x, y: u * u * p.y + 2 * u * t * c1.y + t * t * e.y }; });
          // the next curve belongs to the same arc only when it lies on it
          if (curve.length && !roundOf([...curve, ...piece.slice(1)], "")) endC();
          curve = curve.length ? [...curve, ...piece.slice(1)] : piece;
          here = e;
        } else if (op === 4) { if (dist(here, first) > 1e-4) to(first); here = first; endS(); endC(); }
        else break;
      }
      endS(); endC();
    }
  }
  return { ents: out, tips };
}

/** The texts of a page with their places, when the program that made it wrote them as texts. */
async function texts(page: pdfjs.PDFPageProxy, top: M, h: number): Promise<Text[]> {
  const c = await page.getTextContent();
  return c.items.flatMap((x) => {
    if (!("str" in x) || !x.str.trim()) return [];
    const m = mul(top, x.transform as M), n = Math.hypot(m[0], m[1]) || 1, up = Math.hypot(m[2], m[3]) || 1, u = [m[0] / n, m[1] / n], v = [m[2] / up, m[3] / up], tall = up * 0.72, w = x.width;
    const p = [[0, 0], [w, 0], [0, tall], [w, tall]].map(([a, b]) => ({ x: (m[4] + u[0] * a + v[0] * b) * MM, y: h - (m[5] + u[1] * a + v[1] * b) * MM })), xs = p.map((q) => q.x), ys = p.map((q) => q.y);
    return [{ s: x.str.trim(), box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] as Text["box"], kind: "t" as const }];
  }).slice(0, 6000);
}
