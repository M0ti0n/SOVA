// A sheet of a drawing file: its picture, its lines (mm on the sheet, y up) and its scale.
import type { Text } from "./find";
import { api } from "../api";
import { dimLines, type Tip } from "./dims";
import { cross, dist, sub, unit, type Entity, type Pt } from "./geo";

/** Where the sheet lies on the screen: a point x, y (mm) is at ox + x * s, oy - y * s (pixels). */
export interface View { s: number; ox: number; oy: number }
export type Box = [x0: number, y0: number, x1: number, y1: number];
export interface Sheet {
  name: string; w: number; h: number;
  /** mm on the sheet for 1 mm of the part, outside of the views; null: the file does not say */
  scale: number | null;
  /** k null: the drawing does not say; how: "distorted" (other scale along X than along Y), "others" (taken from the other views), "broken" (a piece is left out) */
  views: { box: Box; k: number | null; how?: "distorted" | "others" | "broken" }[];
  /** false: nothing in the drawing confirms the scale */
  sure?: boolean;
  ents: Entity[];
  /** the lines that belong to dimensions and leaders (ids) */
  /** the texts with their places, and the views as they lie on the sheet */
  texts: Text[]; areas: Box[];
  dims: ReadonlySet<string>;
  /** decimals its values deserve: DWG and DXF 2, a PDF 1, a scan 0 */
  exact: 0 | 1 | 2;
  /** draws the visible part; stops when the signal says so */
  paint: (c: HTMLCanvasElement, v: View, stop: AbortSignal) => Promise<void>;
}
export interface FileInfo { name: string; kind: "cad" | "pdf" | "image" | "step" | "other"; size: number; at: string; marks: number }

/** a 3D model: opened in View3d */
export const isStep = (name: string) => /\.(step|stp)$/i.test(name);

/** Where a file is from: the order (its number in the database), or a folder of SOKOL. */
export type From = number | string;
const at = (ord: From, what: string, name: string) => (typeof ord === "string" ? `/sokol/${what}?f=${encodeURIComponent(ord)}&p=${encodeURIComponent(name)}` : `/orders/${ord}/${what}?name=${encodeURIComponent(name)}`);
/** What is known of a file SOKOL found: it has no list of files beside it as an order has. */
export const foundInfo = (ord: string, name: string) => api<FileInfo>("GET", at(ord, "info", name));
export const fileUrl = (ord: From, name: string, save = false) => "/api" + at(ord, "file", name) + (save ? "&save" : "");

const picture = (src: string) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error("picture")); i.src = src; });
const paintPicture = (img: HTMLImageElement, w: number, h: number): Sheet["paint"] => (c, v) => {
  const g = c.getContext("2d")!;
  g.imageSmoothingQuality = "high";
  g.drawImage(img, v.ox, v.oy - h * v.s, w * v.s, h * v.s);
  return Promise.resolve();
};

type Raw = [string, ...number[]];
interface RawSheet { name: string; w: number; h: number; scale: number | null; sure?: boolean; views: [number, number, number, number, number | null, number?][]; ents: Raw[]; svg: string; tips?: [number, number, number, number][]; texts?: [string, number, number, number, number, Text["kind"]][]; areas?: Box[] }

export async function loadSheets(ord: From, f: FileInfo): Promise<{ sheets: Sheet[]; close: () => void } | { error: string }> {
  if (f.kind === "pdf") return (await import("./pdf")).loadPdf(fileUrl(ord, f.name));
  if (f.kind === "image") {
    const img = await picture(fileUrl(ord, f.name)), k = 420 / Math.max(img.naturalWidth, img.naturalHeight), w = img.naturalWidth * k, h = img.naturalHeight * k;
    return { sheets: [{ name: "", w, h, scale: null, views: [], ents: [], dims: new Set<string>(), texts: [], areas: [], exact: 0, paint: paintPicture(img, w, h) }], close: () => {} };
  }
  if (f.kind !== "cad") return { error: "cannotDraw" };
  const r = await api<{ sheets?: RawSheet[]; error?: string }>("GET", at(ord, "sheets", f.name));
  if (!r.sheets) return { error: r.error ?? "unreadable" };
  const urls: string[] = [];
  const sheets = await Promise.all(r.sheets.map(async (s) => {
    const u = URL.createObjectURL(new Blob([s.svg], { type: "image/svg+xml" }));
    urls.push(u);
    const img = await picture(u);
    const ents = s.ents.map(entity), tips = (s.tips ?? []).map(([a, b, c, d]): Tip => ({ p: { x: a, y: b }, b: { x: c, y: d } }));
    return { name: s.name, w: s.w, h: s.h, scale: s.scale, sure: s.sure ?? true, views: s.views.map(([a, b, c, d, k, how]) => ({ box: [a, b, c, d] as Box, k, ...(how ? { how: (["distorted", "others", "broken"] as const)[how - 1] } : {}) })), ents, dims: dimLines(tips, nearby(ents), Math.max(s.w, s.h) * 0.03), texts: (s.texts ?? []).map(([x, a, b, c, d, kind]) => ({ s: x, box: [a, b, c, d] as Box, kind })), areas: s.areas ?? [], exact: 2 as const, paint: paintPicture(img, s.w, s.h) };
  }));
  return { sheets, close: () => urls.forEach((u) => URL.revokeObjectURL(u)) };
}

function entity(e: Raw, i: number): Entity {
  const id = String(i), n = e.slice(1) as number[];
  if (e[0] === "l") return { id, kind: "line", a: { x: n[0], y: n[1] }, b: { x: n[2], y: n[3] } };
  if (e[0] === "c") return { id, kind: "circle", c: { x: n[0], y: n[1] }, r: n[2] };
  if (e[0] === "a") return { id, kind: "arc", c: { x: n[0], y: n[1] }, r: n[2], start: n[3], end: n[4] };
  return { id, kind: "spline", fit: Array.from({ length: n.length / 2 }, (_, k) => ({ x: n[2 * k], y: n[2 * k + 1] })) };
}

// ---- which lines are near a point --------------------------------------------------------------------------------
/** Finds the lines near the pointer without going through all of a big drawing each time in detail. */
export function nearby(ents: Entity[]) {
  const b = new Float64Array(ents.length * 6);
  ents.forEach((e, i) => {
    const pts: Pt[] = e.kind === "line" ? [e.a, e.b] : e.kind === "spline" ? e.fit : [{ x: e.c.x - e.r, y: e.c.y - e.r }, { x: e.c.x + e.r, y: e.c.y + e.r }];
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of pts) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
    b.set([x0, y0, x1, y1, "r" in e ? 1 : 0, 0], i * 6);
  });
  return (p: Pt, tol: number) => ents.filter((e, i) => {
    const k = i * 6;
    if (p.x < b[k] - tol || p.y < b[k + 1] - tol || p.x > b[k + 2] + tol || p.y > b[k + 3] + tol) return false;
    // a big circle around the pointer counts only at its line or its center
    if (b[k + 4] && "r" in e) { const d = dist(p, e.c); return d <= tol || Math.abs(d - e.r) <= tol; }
    return true;
  });
}

// ---- circles out of short lines ----------------------------------------------------------------------------------
function circle3(p: Pt, q: Pt, r: Pt): { c: Pt; r: number } | null {
  const a = sub(q, p), b = sub(r, p), d = 2 * cross(a, b), la = a.x * a.x + a.y * a.y, lb = b.x * b.x + b.y * b.y;
  if (Math.abs(d) < 1e-9 * (la + lb) || !d) return null;
  const x = (b.y * la - a.y * lb) / d, y = (a.x * lb - b.x * la) / d;
  return { c: { x: p.x + x, y: p.y + y }, r: Math.hypot(x, y) };
}
/** The arc or circle through points that follow each other, when they all lie on one; null otherwise. */
export function roundOf(pts: Pt[], id: string): Entity | null {
  const n = pts.length, closed = dist(pts[0], pts[n - 1]) < 1e-6, k = circle3(pts[0], pts[Math.floor(n / 3)], pts[Math.floor((2 * n) / 3)]);
  if (!k || k.r > 1e4) return null;
  const tol = Math.max(0.02, k.r * 0.004);
  if (pts.some((p) => Math.abs(dist(p, k.c) - k.r) > tol)) return null;
  let turn = 0;
  for (let i = 1; i < n; i++) { const a = unit(sub(pts[i - 1], k.c)), b = unit(sub(pts[i], k.c)); turn += Math.atan2(cross(a, b), a.x * b.x + a.y * b.y); }
  if (closed || Math.abs(turn) > 2 * Math.PI - 0.01) return { id, kind: "circle", c: k.c, r: k.r };
  const ang = (p: Pt) => ((Math.atan2(p.y - k.c.y, p.x - k.c.x) * 180) / Math.PI + 360) % 360;
  const [s, e] = turn > 0 ? [pts[0], pts[n - 1]] : [pts[n - 1], pts[0]];
  return { id, kind: "arc", c: k.c, r: k.r, start: ang(s), end: ang(e) };
}
