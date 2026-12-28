import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, ApiError } from "./api";
import { errorText, useSova } from "./ctx";
import { kindOf } from "./device";
import { diag } from "./diag";
import { fileUrl, foundInfo, isStep, type FileInfo, type From } from "./draw/sheet";
import type { Key } from "./i18n";
import { at, dirOf, HOME, type B3, type E3, type Mat } from "./step/bodies";
import { delta, refPoint, relate, type MPick, type Val } from "./step/measure3d";
import { add3 as add, dot3 as dot, len3 as len, mul3 as mul, sub3 as sub, type V3 } from "./step/step";
import { fillPiece, newZView, seenAt, traceSeen, type SP, type ZView } from "./step/zbuf";

type P = [number, number];
type Tool = "spin" | "meas" | "look";
/** One piece of the model: a body in one of its places. lo, hi: its box in its own frame; c: its middle where it stands. */
interface Item { b: B3; g: number; m: Mat; lo: V3; hi: V3; c: V3 }
interface Scene { items: Item[]; /** an assembly, shown whole */ whole: boolean; c: V3; size: number; lo: V3; hi: V3 }
/** yaw, pitch: how it is turned; zoom: 1 is a model 1000 pixels big; ox, oy: moved on the screen */
interface Cam { yaw: number; pitch: number; zoom: number; ox: number; oy: number }
/** what was tapped with the measuring tool, on piece q */
interface Picked { q: number; id: string; face?: number; edges?: number[]; m: MPick }
type Gesture = { g: "tap" | "turn" | "pan"; at: P; hold?: { p: V3; at: P } } | { g: "two"; at: P; d: number };

const REACH = { mouse: 9, pen: 12, touch: 22 };
const TINT: V3[] = [[176, 200, 214], [190, 208, 178], [214, 200, 170], [200, 188, 214], [176, 210, 204], [216, 188, 186], [186, 190, 200], [206, 212, 176], [226, 176, 150], [150, 180, 222], [168, 196, 150], [222, 190, 222]];
const Q = Math.PI / 2, VIEWS: [Key, number, number][] = [["v.iso", -0.7, 0.5], ["v.front", 0, 0], ["v.rear", 2 * Q, 0], ["v.left", Q, 0], ["v.right", -Q, 0], ["v.top", 0, Q], ["v.bottom", 0, -Q]];
const ISO: Cam = { yaw: -0.7, pitch: 0.5, zoom: 1, ox: 0, oy: 0 };
const ICON: Record<Tool | "view" | "apart", ReactNode> = {
  spin: <path d="M20 12a8 4 0 1 0-8 4M12 16l3-3M12 16l3 3M12 4v16" />, meas: <path d="M4 5v14M20 5v14M4 12h16M7.500 9 4 12l3.500 3M16.500 9l3.500 3-3.500 3" />,
  look: <path d="M4 5h9v14H4zM21 12h-5M18.500 9.500 16 12l2.500 2.500" />, view: <><path d="M12 3l8 4.500v9L12 21l-8-4.500v-9z" /><path d="M4 7.500l8 4.500 8-4.500M12 12v9" /></>,
  apart: <path d="M9 9L4 4M4 8V4h4M15 9l5-5M16 4h4v4M9 15l-5 5M4 16v4h4M15 15l5 5M20 16v4h-4" />,
};
/** Many programs write every part in the same steel gray: in an assembly that says nothing, the parts get colors of their own to tell them apart. */
const gray = (c?: V3) => !c || Math.max(...c) - Math.min(...c) < 25;
const far = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const grow = (lo: V3, hi: V3, p: V3) => { for (let i = 0; i < 3; i++) { if (p[i] < lo[i]) lo[i] = p[i]; if (p[i] > hi[i]) hi[i] = p[i]; } };
const corners = (lo: V3, hi: V3): V3[] => Array.from({ length: 8 }, (_, i) => [0, 1, 2].map((k) => ((i >> k) & 1 ? hi[k] : lo[k])) as V3);

// ---- reading a file, beside the page; a file that was changed on the server is read again ----
interface Model { bodies: B3[]; failed: string[] }
const had = new Map<string, Model>();
async function modelOf(ord: From, f: FileInfo, stop: AbortSignal): Promise<Model> {
  const key = `${ord}|${f.name}|${f.size}|${f.at}`, old = had.get(key);
  if (old) return old;
  const r = await fetch(fileUrl(ord, f.name), { signal: stop }).catch((e: unknown) => { throw stop.aborted ? e : new ApiError(0, "network"); });
  if (!r.ok) throw new ApiError(r.status, r.status === 404 ? "fileGone" : "unreadable");
  const t0 = performance.now(), src = await r.arrayBuffer(), w = new Worker(new URL("./step/worker.ts", import.meta.url), { type: "module" });
  try {
    const m = await new Promise<Model>((ok, no) => {
      stop.addEventListener("abort", () => no(new Error("stopped")));
      w.onmessage = (e: MessageEvent<Partial<Model> & { error?: string }>) => { if (e.data.bodies?.length) ok(e.data as Model); else { diag("error", `3D model ${f.name} not read: ${e.data.error ?? "no bodies"}`, { bytes: f.size }); no(new ApiError(0, e.data.error ? "badStep" : "emptyStep")); } };
      w.onerror = (e) => { diag("error", `3D model ${f.name}: the reader stopped: ${e.message}`, { bytes: f.size }); no(new ApiError(0, "badStep")); };
      w.postMessage(src, [src]);
    });
    diag("3d", `3D model ${f.name} read in ${Math.round(performance.now() - t0)} ms`, { bytes: f.size, bodies: m.bodies.length, pieces: m.bodies.reduce((n, b) => n + b.places.length, 0), ...(m.failed.length ? { failed: m.failed.slice(0, 20) } : {}) });
    had.set(key, m); if (had.size > 4) had.delete(had.keys().next().value!);
    return m;
  } finally { w.terminate(); }
}

function sceneOf(bodies: B3[], only: number | null): Scene {
  const whole = only === null && bodies.reduce((n, b) => n + b.places.length, 0) > 1, lo: V3 = [1e9, 1e9, 1e9], hi: V3 = [-1e9, -1e9, -1e9];
  const items = bodies.flatMap((b, g): Item[] => {
    if (only !== null && only !== g) return [];
    const l: V3 = [1e9, 1e9, 1e9], h: V3 = [-1e9, -1e9, -1e9];
    for (const e of b.edges) for (const p of e.pts) grow(l, h, p);
    for (const f of b.faces) for (const c of f.cells) for (const q of c.loops) for (const p of q) grow(l, h, p);
    return (whole ? b.places : [HOME]).map((m) => { for (const p of corners(l, h)) grow(lo, hi, at(m, p)); return { b, g, m, lo: l, hi: h, c: at(m, mul(add(l, h), 0.5)) }; });
  });
  return { items, whole, c: mul(add(lo, hi), 0.5), size: Math.max(1e-3, len(sub(hi, lo))), lo, hi };
}

/** the axes of the screen in the model: right, down, away from the eye */
const axes = (c: Cam): [V3, V3, V3] => { const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw), cp = Math.cos(c.pitch), sp = Math.sin(c.pitch); return [[cy, -sy, 0], [-sp * sy, -sp * cy, -cp], [cp * sy, cp * cy, -sp]]; };
/** is a drawn piece one of the edge's own faces */
const ownOf = (l: [number, number, number][], i: number, e: E3) => (piece: number) => { const x = l[piece]; return x[0] === i && e.faces.includes(x[1]); };
const LIGHT: V3 = [-0.29, -0.48, -0.83];

/** A 3D model (STEP) of an order: turned, zoomed, measured, taken apart. Read and drawn in the browser as in GNEZDO's 3D Extractor. */
export function View3d({ ord, name, on, busy, closing, close, named }: { ord: From; name: string; on: boolean; busy: boolean; closing: number; close: () => void; named: (file: string) => void }) {
  const { t, ask, view: openFile, s: state } = useSova(), o = state.orders.find((x) => x.id === ord);
  const [files, setFiles] = useState<FileInfo[]>([]), [of, setOf] = useState<Record<string, string[]>>({}), [model, setModel] = useState<Model | null>(null), [bad, setBad] = useState("");
  const [only, setOnly] = useState<number | null>(null), [sel, setSel] = useState<number | null>(null), [apart, setApart] = useState(false), [tool, setTool] = useState<Tool>("spin"), [picks, setPicks] = useState<Picked[]>([]), [hover, setHover] = useState<Picked | null>(null);
  const box = useRef<HTMLDivElement>(null), cv = useRef<HTMLCanvasElement>(null), [size, setSize] = useState({ w: 0, h: 0 }), [cam, setCam] = useState<Cam>(ISO), [quick, setQuick] = useState(false), rest = useRef(0);
  const down = useRef(new Map<number, P>()), ges = useRef<Gesture | null>(null), zv = useRef<ZView | null>(null), zNext = useRef<ZView | null>(null), /** the picture shown has all pieces */ ready = useRef(false), ids = useRef<[item: number, face: number, cell: number][]>([]), img = useRef(document.createElement("canvas"));
  const info = files.find((f) => f.name === name), W = size.w, H = size.h;

  // ---- the file ----
  useEffect(() => { if (on) (typeof ord === "string" ? foundInfo(ord, name).then((f) => ({ files: [f], of: {} as Record<string, string[]> })) : api<{ files: FileInfo[]; of: Record<string, string[]> }>("GET", `/orders/${ord}/files`)).then((r) => { setFiles(r.files); setOf(r.of); if (!r.files.some((f) => f.name === name)) setBad(t("e.fileGone")); }).catch((e: unknown) => setBad(errorText(e))); }, [ord, on, name]);   // eslint-disable-line
  useEffect(() => {
    setModel(null); setOnly(null); setSel(null); setApart(false); setPicks([]); setHover(null); setTool("spin"); setCam(ISO);
    if (!info) return;
    const stop = new AbortController();
    setBad("");
    modelOf(ord, info, stop.signal).then((m) => { if (!stop.signal.aborted) setModel(m); }).catch((e: unknown) => { if (!stop.signal.aborted) setBad(errorText(e)); });
    return () => stop.abort();
  }, [ord, name, info?.size, info?.at]);   // eslint-disable-line
  const sc = useMemo(() => (model ? sceneOf(model.bodies, only) : null), [model, only]);
  useEffect(() => { const b = box.current!, r = new ResizeObserver(() => { if (b.clientWidth) setSize({ w: b.clientWidth, h: b.clientHeight }); }); r.observe(b); return () => r.disconnect(); }, []);

  // ---- where a point of the model is on the screen ----
  const off = useCallback((q: Item): V3 => (apart && sc?.whole ? mul(sub(q.c, sc.c), 0.7) : [0, 0, 0]), [apart, sc]);
  /** the whole model in the window, turned this way */
  const fit = useCallback((c: Cam): Cam => {
    if (!sc || !W) return c;
    const [r, d] = axes(c), l = [1e9, 1e9, -1e9, -1e9], base = 1000 / sc.size;
    for (const q of sc.items) { const w = off(q); for (const p0 of corners(q.lo, q.hi)) { const p = sub(add(at(q.m, p0), w), sc.c), u = dot(r, p), v = dot(d, p); l[0] = Math.min(l[0], u); l[1] = Math.min(l[1], v); l[2] = Math.max(l[2], u); l[3] = Math.max(l[3], v); } }
    const s = Math.min((W - 40) / (l[2] - l[0] || 1), (H - 40) / (l[3] - l[1] || 1));
    return { ...c, zoom: s / base, ox: (-(l[0] + l[2]) / 2) * s, oy: (-(l[1] + l[3]) / 2) * s };
  }, [sc, off, W, H]);
  const fitted = useRef<unknown>(null), wide = Math.round(W / 80);   // a window of another width: all of it again; a line more below the picture changes nothing
  useEffect(() => { if (sc && W && fitted.current !== `${sc.items.length}|${only}|${name}|${apart}|${wide}`) { fitted.current = `${sc.items.length}|${only}|${name}|${apart}|${wide}`; setCam(fit); } }, [sc, W, fit, only, name, apart]);
  /** for each piece, its point -> the screen (x, y, depth) */
  const pr = useMemo(() => {
    if (!sc || !W || !H) return null;
    const k = (1000 / sc.size) * cam.zoom, [r, d, a] = axes(cam), X = W / 2 + cam.ox, Y = H / 2 + cam.oy;
    return { k, a, of: sc.items.map((q) => {
      const m = q.m, w = sub(add(m.o, off(q)), sc.c), [ax, ay, az] = [dot(r, m.x) * k, dot(r, m.y) * k, dot(r, m.z) * k], [bx, by, bz] = [dot(d, m.x) * k, dot(d, m.y) * k, dot(d, m.z) * k], [cx, cy, cz] = [dot(a, m.x), dot(a, m.y), dot(a, m.z)], u = X + dot(r, w) * k, v = Y + dot(d, w) * k, z = dot(a, w);
      return (p: V3): SP => [u + ax * p[0] + ay * p[1] + az * p[2], v + bx * p[0] + by * p[1] + bz * p[2], z + cx * p[0] + cy * p[1] + cz * p[2]];
    }) };
  }, [sc, cam, off, W, H]);
  /** how big a piece is on the screen [px]; 0: outside of the window or too small to be seen */
  const sizeOf = (i: number, more = 0) => {
    const q = sc!.items[i], f = pr!.of[i]; let a = 1e9, b = -1e9, d = 1e9, e = -1e9;
    for (const c of corners(q.lo, q.hi)) { const p = f(c); a = Math.min(a, p[0]); b = Math.max(b, p[0]); d = Math.min(d, p[1]); e = Math.max(e, p[1]); }
    const s = Math.max(b - a, e - d);
    return b >= -more && a <= W + more && e >= -more && d <= H + more && s > 0.7 ? s : 0;
  };
  const eps = sc ? Math.max(sc.size * 2e-5, 0.02, pr ? 0.3 / pr.k : 0) : 0;

  // ---- the picture ----
  useEffect(() => {
    const c = cv.current!, dpr = Math.min(2, window.devicePixelRatio || 1);
    if (!W || !on) return;
    if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
    const g = c.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!sc || !pr) { g.clearRect(0, 0, W, H); return; }
    // the biggest pieces first. While the model moves, only what is ready in time; at rest all of it, in short turns so that the page never stands still
    const list = sc.items.map((_, i): [number, number] => [i, sizeOf(i)]).filter((x) => x[1]).sort((x, y) => y[1] - x[1]).map((x) => x[0]);
    const spare = quick ? null : zNext.current, z = newZView(W, H, quick ? 1 : Math.max(1.5, dpr), quick ? zv.current : spare), l: [number, number, number][] = [], [r, d, a] = axes(cam);
    const chosen = sc.whole && sel !== null ? sc.items[sel].g : null, path = new Path2D(), hidden = new Path2D();
    let n = 0, m = 0, later = 0, seen = performance.now();
    const face = (i: number) => {
      const q = sc.items[i], f = pr.of[i], dim = chosen !== null && chosen !== q.g, col: V3 = chosen === q.g ? [242, 190, 48] : dim ? [205, 212, 214] : (sc.whole && gray(q.b.color) ? undefined : q.b.color) ?? (sc.whole ? TINT[q.g % TINT.length] : [190, 203, 209]);
      q.b.faces.forEach((x, fi) => x.cells.forEach((cell, ci) => {
        const w = dirOf(q.m, cell.n), away = dot(a, w);
        if (quick && q.b.solid && away > 0.05) return;
        const k = 0.42 + 0.58 * Math.abs(dot(r, w) * LIGHT[0] + dot(d, w) * LIGHT[1] + away * LIGHT[2]);
        fillPiece(z, cell.loops.map((p) => p.map(f)), l.length, [col[0] * k, col[1] * k, col[2] * k]); l.push([i, fi, ci]);
      }));
    };
    const edges = (i: number) => { const f = pr.of[i], mine = chosen !== null && sc.items[i].g === chosen; for (const e of sc.items[i].b.edges) traceSeen(z, e.pts.map(f), eps, path, mine ? hidden : null, ownOf(l, i, e)); };
    const show = () => {
      if (zv.current !== z) { if (!quick) zNext.current = zv.current?.k === z.k ? zv.current : null; zv.current = z; }
      ready.current = n === list.length; ids.current = l;
      const im = img.current;
      if (im.width !== z.w || im.height !== z.h) { im.width = z.w; im.height = z.h; }
      im.getContext("2d")!.putImageData(new ImageData(z.rgba, z.w, z.h), 0, 0);
      g.clearRect(0, 0, W, H); g.drawImage(im, 0, 0, W, H);
      g.lineJoin = g.lineCap = "round"; g.strokeStyle = "#2b3a40"; g.lineWidth = 1.1; g.stroke(path);
      if (chosen !== null) { g.strokeStyle = "#a86400"; g.lineWidth = 1.6; g.stroke(hidden); }   // the chosen part is seen through what stands before it
    };
    const turn = (ms: number) => {
      const end = performance.now() + ms;
      while (n < list.length && performance.now() < end) face(list[n++]);
      while (n === list.length && m < list.length && performance.now() < end) edges(list[m++]);
      if (m === list.length) show(); else if (quick) { for (const t1 = performance.now() + 12; m < n && performance.now() < t1;) edges(list[m++]); show(); } else { if (!ready.current && performance.now() - seen > 350) { show(); seen = performance.now(); } later = window.setTimeout(() => turn(30), 0); }
    };
    turn(quick ? 40 : 80);
    return () => clearTimeout(later);
  }, [sc, pr, sel, quick, W, H, on]);   // eslint-disable-line
  // coarse while it moves, sharp when it rests
  const moving = () => { setQuick(true); setHover(null); clearTimeout(rest.current); rest.current = window.setTimeout(() => setQuick(false), 200); };
  useEffect(() => () => clearTimeout(rest.current), []);
  const zoom = (q: P, f: number, to = q) => { moving(); setCam((c) => { const z = Math.max(0.1, Math.min(c.zoom * f, 2000)), k = z / c.zoom, X = W / 2, Y = H / 2; return { ...c, zoom: z, ox: to[0] - X - (q[0] - X - c.ox) * k, oy: to[1] - Y - (q[1] - Y - c.oy) * k }; }); };

  // ---- what is under a point ----
  const here = (e: { clientX: number; clientY: number }): P => { const r = box.current!.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const pixel = (q: P) => { const z = zv.current; if (!z) return -1; const c = Math.floor(q[0] * z.k), r = Math.floor(q[1] * z.k); return c < 0 || r < 0 || c >= z.w || r >= z.h ? -1 : r * z.w + c; };
  /** the face under a point */
  const faceAt = (q: P) => { const n = pixel(q), id = n < 0 ? -1 : zv.current!.id[n]; return id < 0 ? null : ids.current[id] ?? null; };
  /** the point of the model there (without the shift of a model taken apart) */
  const pointAt = (q: P): V3 | null => {
    const n = pixel(q), z = n < 0 ? Infinity : zv.current!.z[n];
    if (!sc || !pr || !Number.isFinite(z)) return null;
    const [r, d, a] = axes(cam);
    return add(add(mul(r, (q[0] - W / 2 - cam.ox) / pr.k), mul(d, (q[1] - H / 2 - cam.oy) / pr.k)), mul(a, z));
  };
  /** what can be measured there: a corner, an edge, the hole looked into, else the face */
  const under = (q: P, reach: number): Picked | null => {
    const z = zv.current;
    if (!z || !sc || !pr) return null;
    let best: { d: number; z: number; i: number; e: number } | null = null, hole: { r: number; i: number; e: number } | null = null;
    const n = pixel(q), deep = n < 0 ? Infinity : z.z[n];
    sc.items.forEach((it, i) => {
      const f = pr.of[i];
      if (!sizeOf(i, reach)) return;
      it.b.edges.forEach((e, ei) => {
        let a: SP | null = null;
        const s = e.pts.map(f);
        for (const b of s) {
          if (a) {
            const dx = b[0] - a[0], dy = b[1] - a[1], u = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))), x = a[0] + dx * u, y = a[1] + dy * u, w = a[2] + (b[2] - a[2]) * u, d = far(q, [x, y]);
            if (d < reach && (!best || d < best.d - 0.5 || (d < best.d + 0.5 && w < best.z - eps)) && seenAt(z, x, y, w, eps, ownOf(ids.current, i, e))) best = { d, z: w, i, e: ei };
          }
          a = b;
        }
        // inside of a whole circle, looking through it: the hole
        const ring = e.ring, arc = e.arc;
        if (!ring || !arc || ring[0] !== ei || (hole && hole.r <= arc.r)) return;
        const c = f(arc.c), nz = dot(pr.a, dirOf(it.m, arc.z)), R = arc.r * pr.k;
        if (far(q, [c[0], c[1]]) > R || Math.abs(nz) < 0.05) return;
        let odd = false;
        for (const j of ring) { const l = it.b.edges[j].pts.map(f); for (let k = 1; k < l.length; k++) { const [xi, yi] = l[k], [xj, yj] = l[k - 1]; if (yi > q[1] !== yj > q[1] && q[0] < ((xj - xi) * (q[1] - yi)) / (yj - yi) + xi) odd = !odd; } }
        if (!odd) return;
        const ax = axes(cam), nw = dirOf(it.m, arc.z), plane = c[2] - ((q[0] - c[0]) * dot(ax[0], nw) + (q[1] - c[1]) * dot(ax[1], nw)) / pr.k / nz;
        if (deep > plane + Math.max(eps * 2, arc.r * 0.02) && s.some((p) => seenAt(z, p[0], p[1], p[2], eps, ownOf(ids.current, i, e)))) hole = { r: arc.r, i, e: ei };
      });
    });
    const edge = (i: number, ei: number): Picked => {
      const it = sc.items[i], e = it.b.edges[ei], A = e.pts[0], B = e.pts[e.pts.length - 1];
      if (e.arc) return { q: i, id: `e${e.ring?.[0] ?? ei}`, edges: e.ring ?? [ei], m: { kind: "circle", c: at(it.m, e.arc.c), z: dirOf(it.m, e.arc.z), r: e.arc.r, full: !!e.ring } };
      return { q: i, id: `e${ei}`, edges: [ei], m: { kind: "line", a: at(it.m, A), b: at(it.m, B) } };
    };
    const b = best as { i: number; e: number } | null, h = hole as { i: number; e: number } | null, f = faceAt(q);
    if (b) {
      const it = sc.items[b.i], e = it.b.edges[b.e], A = e.pts[0], B = e.pts[e.pts.length - 1];
      // near an end of the edge: the corner itself; on a short edge only right at it
      if (len(sub(A, B)) > 1e-6) {
        const pa = pr.of[b.i](A), pb = pr.of[b.i](B), da = far(q, [pa[0], pa[1]]), db = far(q, [pb[0], pb[1]]), p = da < db ? A : B;
        if (Math.min(da, db) < Math.min(reach * 0.75, far([pa[0], pa[1]], [pb[0], pb[1]]) * 0.25) && !e.ring) { const w = at(it.m, p); return { q: b.i, id: `p${w.map((v) => v.toFixed(3)).join()}`, m: { kind: "point", p: w } }; }
      }
      if (e.arc || e.line || e.pts.length === 2) return edge(b.i, b.e);
    }
    if (h) return edge(h.i, h.e);
    if (!f) return null;
    const it = sc.items[f[0]], face = it.b.faces[f[1]];
    if (face.kind === "other") return null;   // a cone, a ball: nothing to measure
    const at0 = at(it.m, face.o!), dir = dirOf(it.m, face.n!);
    return { q: f[0], id: `f${f[1]}`, face: f[1], m: face.kind === "cyl" ? { kind: "cyl", c: at0, d: dir, r: face.r! } : { kind: "plane", o: at0, n: dir } };
  };
  /** turned to look straight at a face, that spot in the middle */
  const look = (q: P) => {
    const f = faceAt(q), p = pointAt(q);
    if (!f || !p || !sc || !pr) return;
    let n = dirOf(sc.items[f[0]].m, sc.items[f[0]].b.faces[f[1]].cells[f[2]].n);
    if (dot(n, pr.a) > 0) n = mul(n, -1);
    const flat = Math.hypot(n[0], n[1]), c = { ...cam, yaw: flat > 1e-6 ? Math.atan2(-n[0], -n[1]) : Math.round(cam.yaw / Q) * Q, pitch: Math.asin(Math.max(-1, Math.min(1, n[2]))) }, [r, d] = axes(c);
    setCam({ ...c, ox: -dot(r, p) * pr.k, oy: -dot(d, p) * pr.k });
  };

  // ---- mouse, fingers, pen ----
  const onDown = (e: React.PointerEvent) => {
    if (!sc) return;
    const q = here(e);
    cv.current!.setPointerCapture(e.pointerId); down.current.set(e.pointerId, q); setHover(null);
    if (down.current.size === 2) { const [a, b] = [...down.current.values()]; ges.current = { g: "two", d: Math.max(20, far(a, b)), at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] }; return; }
    if (down.current.size > 2) return;
    // zoomed in, it turns round the spot under the pointer: what is looked at stays in the window
    const p = pr && cam.zoom > fit(cam).zoom * 1.4 ? pointAt(q) ?? pointAt([W / 2, H / 2]) : null;
    ges.current = e.button > 0 || e.shiftKey ? { g: "pan", at: q } : { g: "tap", at: q, ...(p ? { hold: { p, at: q } } : {}) };
  };
  const onMove = (e: React.PointerEvent) => {
    const old = down.current.get(e.pointerId), g = ges.current, q = here(e), k = kindOf(e.nativeEvent);
    if (!old) { if (tool === "meas" && k !== "touch" && !quick) setHover(under(q, REACH[k])); return; }
    if (!g) return;
    down.current.set(e.pointerId, q);
    if (g.g === "two") { const [a, b] = [...down.current.values()], d = Math.max(20, far(a, b)), m: P = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; zoom(g.at, d / g.d, m); ges.current = { g: "two", d, at: m }; return; }
    if (g.g === "tap") { if (far(q, g.at) <= (k === "mouse" ? 4 : 9)) return; ges.current = { ...g, g: "turn" }; }
    const dx = q[0] - old[0], dy = q[1] - old[1];
    moving();
    if (g.g === "pan") { setCam((c) => ({ ...c, ox: c.ox + dx, oy: c.oy + dy })); return; }
    const p = g.hold?.p, s = pr!.k;
    setCam((c) => {
      const n = { ...c, yaw: c.yaw + dx * 0.009, pitch: Math.max(-Q, Math.min(Q, c.pitch + dy * 0.009)) };
      if (!p) return n;
      const [r, d] = axes(c), [r2, d2] = axes(n);
      return { ...n, ox: c.ox + (dot(r, p) - dot(r2, p)) * s, oy: c.oy + (dot(d, p) - dot(d2, p)) * s };
    });
  };
  const onUp = (e: React.PointerEvent) => {
    if (!down.current.delete(e.pointerId)) return;
    const g = ges.current;
    ges.current = g?.g === "two" && down.current.size ? { g: "turn", at: here(e) } : null;
    if (g?.g !== "tap" || e.type === "pointercancel") return;
    if (tool === "look") { look(g.at); return; }
    if (tool === "meas") { const p = under(g.at, REACH[kindOf(e.nativeEvent)]); setHover(null); if (p) setPicks((l) => { const i = l.findIndex((x) => x.q === p.q && x.id === p.id); return i >= 0 ? l.filter((_, n) => n !== i) : l.length === 2 ? [p] : [...l, p]; }); return; }
    if (sc?.whole) { const f = faceAt(g.at); setSel(f && (sel === null || sc.items[sel].g !== sc.items[f[0]].g) ? f[0] : null); }
  };
  useEffect(() => { const b = cv.current!, wheel = (e: WheelEvent) => { e.preventDefault(); if (sc) zoom(here(e), Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0015))); }; b.addEventListener("wheel", wheel, { passive: false }); return () => b.removeEventListener("wheel", wheel); });
  const choose = (x: Tool) => { setTool(x); setPicks([]); setHover(null); };
  const back = () => { if (picks.length) setPicks([]); else if (tool !== "spin") choose("spin"); else if (sel !== null) setSel(null); else if (only !== null) setOnly(null); };
  useEffect(() => {
    if (!on || busy) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); back(); } };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  });
  useEffect(() => { if (closing) close(); }, [closing]);   // eslint-disable-line

  // ---- what was measured ----
  const f2 = (v: number) => (Math.round(v * 100) / 100).toString().replace(".", ",");
  const one = (m: MPick) => m.kind === "line" ? t("3.edge", { v: f2(len(sub(m.a, m.b))) }) : m.kind === "circle" ? t(m.full ? "3.circle" : "3.arc", { v: f2(m.full ? m.r * 2 : m.r) }) : m.kind === "cyl" ? t("3.cyl", { v: f2(m.r), d: f2(m.r * 2) }) : t(m.kind === "point" ? "3.corner" : "3.plane");
  const measured = (): ReactNode => {
    const [a, b] = picks;
    if (!a) return t("3.hint");
    if (!b) return <><b className="res">{one(a.m)}</b> {t("3.second")}</>;
    const [first, ...more] = relate(a.m, b.m), say = (x: Val) => (x.v === undefined ? t(x.k) : `${t(x.k)} ${f2(x.v)}${x.deg ? "°" : " mm"}`), d = delta(a.m, b.m);
    return <><b className="res">{say(first)}</b> {[...more.map(say), ...(d ? [`ΔX ${f2(d[0])}  ΔY ${f2(d[1])}  ΔZ ${f2(d[2])}`] : []), ...(apart && a.q !== b.q ? [t("3.together")] : [])].join(" · ")}</>;
  };
  const mark = (p: Picked, cls: string) => {
    const f = pr!.of[p.q], b = sc!.items[p.q].b, d = (l: V3[], end: string) => l.map((v, i) => { const s = f(v); return `${i ? "L" : "M"}${s[0].toFixed(1)} ${s[1].toFixed(1)}`; }).join("") + end;
    if (p.m.kind === "point") { const w = p.m.p, s = screen(p.q, w); return <circle key={p.id + p.q} className={cls} cx={s[0]} cy={s[1]} r={7} />; }
    if (p.face !== undefined) return <g key={p.id + p.q} className={`${cls} f`}><path d={b.faces[p.face].cells.flatMap((c) => c.loops.map((l) => d(l, "Z"))).join("")} fillRule={b.faces[p.face].kind === "plane" ? "evenodd" : "nonzero"} /></g>;
    return <path key={p.id + p.q} className={cls} d={p.edges!.map((i) => d(b.edges[i].pts, "")).join("")} />;
  };
  /** a point where the model stands -> the screen, on piece i (taken apart, it is moved) */
  const screen = (i: number, w: V3): P => { const p = sub(add(w, off(sc!.items[i])), sc!.c), [r, d] = axes(cam); return [W / 2 + cam.ox + dot(r, p) * pr!.k, H / 2 + cam.oy + dot(d, p) * pr!.k]; };

  // ---- the parts ----
  const groups = useMemo(() => (sc?.whole ? model!.bodies.map((b, g) => ({ g, b, n: b.places.length, i: sc.items.findIndex((q) => q.g === g) })) : []), [sc, model]);
  const chosen = sc?.whole && sel !== null ? sc.items[sel] : only !== null && sc ? sc.items[0] : null;
  /** the drawing of a part: the longest number its name starts with, or the name of the file when the model is one part */
  const drawingOf = (n: string) => { const norm = (x: string) => x.toUpperCase().replace(/[\s_\-.]+/g, "-").replace(/^-|-$/g, ""), p = norm(n), no = Object.keys(of).filter((k) => p === norm(k) || p.startsWith(norm(k) + "-")).sort((a, b) => b.length - a.length)[0]; return no === undefined ? undefined : of[no].find((x) => !isStep(x)); };
  const drawing = sc && (chosen ? drawingOf(chosen.b.name) : drawingOf(name.replace(/^.*\//, "").replace(/\.\w+$/, "")));
  const pieces = sc?.items.length ?? 0;
  return (
    <section className={`view d3${sc?.whole ? " asm" : ""}${tool === "meas" ? " meas" : ""}`} hidden={!on} aria-label={name}>
      <header>
        <b>{typeof ord === "string" ? "SOKOL" : o?.number}</b>
        {typeof ord === "string" ? <span className="sc fnm" title={name}>{name.split("/").reverse().join(" · ")}</span> : <select aria-label={t("file")} value={name} onChange={(e) => named(e.target.value)}>{!info && <option>{name}</option>}{files.map((f) => <option key={f.name}>{f.name}</option>)}</select>}
        {sc && <span className="sc">{sc.whole ? t("3.pieces", { n: pieces, k: groups.length }) : `${[0, 1, 2].map((i) => f2(Math.round((sc.hi[i] - sc.lo[i]) * 10) / 10)).join(" × ")} mm`}</span>}
        <span className="sp" />
        <button disabled={!sc} onClick={() => zoom([W / 2, H / 2], 1 / 1.4)} aria-label={t("zoomOut")}>−</button><button disabled={!sc} onClick={() => zoom([W / 2, H / 2], 1.4)} aria-label={t("zoomIn")}>+</button><button disabled={!sc} onClick={() => setCam(fit)}>{t("3.fit")}</button>
        <a href={fileUrl(ord, name, true)} download>{t("download")}</a>
      </header>
      <nav aria-label={t("tools")}>
        {(["spin", "meas", "look"] as const).map((x) => <button key={x} aria-pressed={tool === x} disabled={!sc} onClick={() => choose(x)}><svg viewBox="0 0 24 24" aria-hidden="true">{ICON[x]}</svg>{t(`3.${x}`)}</button>)}
        <button disabled={!sc} onClick={() => ask(t("3.view"), "", VIEWS.map(([k, yaw, pitch]) => [t(k), () => setCam((c) => fit({ ...c, yaw, pitch }))]))}><svg viewBox="0 0 24 24" aria-hidden="true">{ICON.view}</svg>{t("3.view")}</button>
        {sc?.whole && <button aria-pressed={apart} onClick={() => { setPicks([]); setApart(!apart); }}><svg viewBox="0 0 24 24" aria-hidden="true">{ICON.apart}</svg>{t("3.apart")}</button>}
      </nav>
      <div ref={box} className={`sheet${tool === "spin" ? "" : " cross"}`}>
        <canvas ref={cv} aria-hidden="true" onContextMenu={(e) => e.preventDefault()} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onPointerLeave={() => setHover(null)} />
        {sc && pr && <svg className="over" width={W} height={H}>
          {hover && !picks.some((p) => p.q === hover.q && p.id === hover.id) && mark(hover, "h3")}{picks.map((p) => mark(p, "p3"))}
          {picks.length === 2 && (() => { const [a, b] = picks.map((p) => screen(p.q, refPoint(p.m))); return <line className="l3" x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />; })()}
        </svg>}
        {!sc && <div className="wait">{bad ? <><p>{bad}</p>{info && <a className="btn main" href={fileUrl(ord, name, true)} download>{t("download")}</a>}</> : <p>{info && info.size > 3e6 ? t("3.readingBig", { n: Math.round(info.size / 1e6) }) : t("3.reading")}</p>}</div>}
      </div>
      {sc?.whole && <ul className="list3" aria-label={t("parts")}>{groups.map(({ g, i, b, n }) => <li key={g}><button aria-pressed={chosen?.g === g} onClick={() => { choose("spin"); setSel(chosen?.g === g ? null : i); }}><b>{b.name}</b>{(n > 1 || b.material) && <span>{[n > 1 ? `${n}×` : "", b.material].filter(Boolean).join(" · ")}</span>}</button></li>)}</ul>}
      <footer>
        <p role="status">{!sc ? "" : tool === "meas" ? measured() : tool === "look" ? t("3.lookHint") : chosen ? <b>{chosen.b.name}</b> : `${t("3.move")}${sc.whole ? ` ${t("3.tap")}` : ""}`}{model && model.failed.length > 0 && tool === "spin" && !chosen && ` ${t("3.failed", { n: model.failed.length })}`}</p>
        {tool === "meas" && picks.length > 0 && <button className="btn" onClick={() => setPicks([])}>{t("cancel")}</button>}
        {only !== null && <button className="btn" onClick={() => { choose("spin"); setOnly(null); setSel(null); }}>{t("3.back")}</button>}
        {tool === "spin" && sc?.whole && chosen && <button className="btn" onClick={() => { setOnly(chosen.g); setSel(null); setApart(false); }}>{t("3.only")}</button>}
        {drawing && <button className="btn main" onClick={() => openFile(ord, drawing)}>{t("openDrawing")}</button>}
      </footer>
    </section>
  );
}
