import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api } from "./api";
import { errorText, useSova } from "./ctx";
import { kindOf, device, keep, read } from "./device";
import { diag } from "./diag";
import { add, clipLine, dist, findSnap, foot, mul, orthoSnap, pickEntity, sub, unit, on as onRound, axisAt, type Aid, type Pick, type Pt, type SnapKind } from "./draw/geo";
import { around, areaAt, find as findSpots, frameOf, positions, spots, type Spot } from "./draw/find";
import { across, labelAt, markDist, measure, moveLabel, pickPoint, plain, anchor, scaleAt, scaleText, valueText, viewAt, type Mark, type MarkData, type Tool } from "./draw/marks";
import { fileUrl, foundInfo, isStep, loadSheets, nearby, type Box, type FileInfo, type From, type Sheet, type View } from "./draw/sheet";
import type { Key } from "./i18n";
import { when } from "./logic";

/** What a point can snap to, as it is switched on and off: a snap of its own, or (aids, dims) the lines it goes for. */
const SNAPS = { end: ["end"], mid: ["mid"], center: ["center"], quadrant: ["quadrant"], intersection: ["intersection"], across: ["perpendicular", "tangent"], nearest: ["nearest"], aids: [], dims: [] } satisfies Record<string, SnapKind[]>;
type Snaps = keyof typeof SNAPS;
const snapsOff = (): Snaps[] => read("sova.snapoff", "dims").split(",").filter((x): x is Snaps => x in SNAPS);
/** How near a point the pointer has to be [px]: a fingertip covers more than an arrow. */
const REACH = { mouse: 11, pen: 13, touch: 26 };
const HOLD = 220, LOUPE = 150, ZOOM = 3;
type Kind = keyof typeof REACH;
interface Hit { p: Pt; snap: SnapKind | null; pick: Pick }
type Gesture =
  | { g: "pan" }
  | { g: "pinch"; d: number; at: Pt }
  /** pressed; not known yet whether it is a tap, a drag or a rest */
  | { g: "press"; at: Pt; hold: number; grab?: Grab }
  /** a point is being placed (tool) or corrected (grab): lifting sets it */
  | { g: "aim"; grab?: Grab }
  | { g: "label"; id: number };
interface Grab { id: number; i: number }

const ICON: Record<Tool, ReactNode> = {
  hand: <path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V11m0-6.5a1.5 1.5 0 0 1 3 0V11m0-5a1.5 1.5 0 0 1 3 0v6m0-3.500a1.5 1.5 0 0 1 3 0V15c0 4-2.500 6-6 6-3.500 0-4.800-1.500-6.500-4.500L5.300 14c-1-1.800 1-3 2.200-1.600L8 13" />,
  dim: <path transform="rotate(-38 12 12)" d="M4 7v9M20 7v9M4 12h16M7.500 9 4 12l3.500 3M16.500 9l3.500 3-3.500 3" />,
  lin: <path d="M4 5v14M20 5v14M4 12h16M7.500 9 4 12l3.500 3M16.500 9l3.500 3-3.500 3" />,
  round: <><circle cx="12" cy="12" r="7" /><path d="M5 19 19 5" /></>,
  arc: <><path d="M9 21a10 10 0 0 1 12-12" strokeWidth="2.6" /><path d="M4 21.300A15 15 0 0 1 21.300 4M20.800 7.200 21.700 2M7.200 20.800 2 21.700M18.700 1.900 21.300 4l-3.200 1M1.900 18.700 4 21.300l1-3.200" /></>,
  ang: <path d="M5 19 17 5M5 19h15M13.500 19a8.500 8.500 0 0 0-3-6.500" />,
  aid: <path d="M3 20 21 4" strokeDasharray="4 2.500" />,
  del: <path d="M4 7h16M9 7V4h6v3M6.500 7l1 13h9l1-13M10 11v5M14 11v5" />,
  note: <path d="M9 4h11v9h-8l-3 0zM9 13l-5 7M4 20l.500-4M4 20l3.500-1.500" />,
  scale: <path d="M3 9h18v7H3zM7 9v3M11 9v4M15 9v3M19 9v0" />,
};
const TOOLS: Tool[] = ["hand", "dim", "lin", "round", "arc", "ang", "aid", "note", "scale", "del"];

/** One open drawing. It stays as it is while another tab is shown (`on` false), with what is drawn and not saved yet. */
export function Viewer({ ord, first, on, busy, closing, close, named, dirty }: { ord: From; first: string; on: boolean; busy: boolean; closing: number; close: () => void; named: (file: string) => void; dirty: (n: number) => void }) {
  const { t, can: can0, s: state } = useSova(), o = state.orders.find((x) => x.id === ord);
  // found by SOKOL: it belongs to no order, so what is measured on it cannot be saved
  const found = typeof ord === "string", can = can0 && !found;
  const [files, setFiles] = useState<FileInfo[]>([]), [name, setName] = useState(first), [sheets, setSheets] = useState<Sheet[] | null>(null), [bad, setBad] = useState(""), [page, setPage] = useState(0);
  const [saved, setSaved] = useState<Mark[]>([]), [own, setOwn] = useState<Mark[]>([]), [sel, setSel] = useState<number | null>(null);
  const [tool, setTool] = useState<Tool>("hand"), [picks, setPicks] = useState<Hit[]>([]), [hit, setHit] = useState<Hit | null>(null), [lens, setLens] = useState<Pt | null>(null);
  const [msg, setMsg] = useState(""), [form, setForm] = useState<{ kind: "note"; at: Pt; id?: number } | { kind: "scale"; mm: number; at: Pt } | { kind: "leave"; go: () => void } | null>(null), [text, setText] = useState(""), [wrong, setWrong] = useState(false);
  const [v, setV] = useState<View | null>(null), [size, setSize] = useState({ w: 0, h: 0 }), [penSeen, setPenSeen] = useState(false);
  const box = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), glass = useRef<HTMLCanvasElement>(null), next = useRef(-1);
  const sheet = sheets?.[page], info = files.find((f) => f.name === name);

  const marks = useMemo(() => [...saved, ...own].filter((m) => m.page === page), [saved, own, page]);
  const [off, setOff] = useState(snapsOff), [snapping, setSnapping] = useState(false);   // kept on this device
  const allowed = useMemo(() => new Set<SnapKind>((Object.keys(SNAPS) as Snaps[]).filter((x) => !off.includes(x)).flatMap((x) => SNAPS[x])), [off]);
  const turn = (x: Snaps) => { const l = off.includes(x) ? off.filter((y) => y !== x) : [...off, x]; setOff(l); keep("sova.snapoff", l.join() || "-"); };
  const near = useMemo(() => nearby((sheet?.ents ?? []).filter((e) => !off.includes("dims") || !sheet!.dims.has(e.id))), [sheet, off]);
  const say = (k: Key, a?: Record<string, unknown>) => setMsg(t(k, a));

  // ---- a position or a text on the drawing, and one view alone: as in DETEL ----
  const [bar, setBar] = useState(false), [seek, setSeek] = useState(""), [hits, setHits] = useState<{ page: number; s: Spot }[]>([]), [hitNo, setHitNo] = useState(0), [area, setArea] = useState<number | null>(null);
  const known = useMemo(() => (sheets ?? []).map(spots), [sheets]), titled = useMemo(() => positions(known.flat()), [known]);
  const look = useCallback((b: Box) => {
    if (!size.w) return;
    const top = bar ? 68 : 0, w = b[2] - b[0], h = b[3] - b[1], s = Math.min((size.w - 24) / w, (size.h - top - 24) / h, 400);   // below the open search
    setV({ s, ox: size.w / 2 - ((b[0] + b[2]) / 2) * s, oy: (size.h + top) / 2 + ((b[1] + b[3]) / 2) * s });
  }, [size, bar]);
  const goHit = (l: { page: number; s: Spot }[], i: number) => { setHits(l); setHitNo(i); setArea(null); setPage(l[i].page); look(frameOf(sheets![l[i].page], l[i].s)); };
  const seekFor = (what: string) => {
    // the sheet in sight first, then the others
    const l = (sheets ?? []).flatMap((x, p) => findSpots(x, known[p], what).map((s) => ({ page: p, s }))).sort((a, b) => +(a.page !== page) - +(b.page !== page));
    diag("file", `Looked for "${what}" in ${name}: ${l.length}`); setSeek(what); setSel(null);
    if (l.length) { goHit(l, 0); setMsg(""); return; }
    setHits([]); say("find.none", { w: what });
  };
  const showArea = (i: number | null) => { setHits([]); setArea(i); if (i === null) fit(); else look(around(sheet!, sheet!.areas[i])); };

  // ---- the file ----
  useEffect(() => { (typeof ord === "string" ? foundInfo(ord, first).then((f) => ({ files: [f] })) : api<{ files: FileInfo[] }>("GET", `/orders/${ord}/files`)).then((r) => setFiles(r.files)).catch((e: unknown) => setBad(errorText(e))); }, [ord]);
  const readMarks = useCallback(() => typeof ord === "string" ? Promise.resolve() : api<Mark[]>("GET", `/orders/${ord}/marks?name=${encodeURIComponent(name)}`).then(setSaved).catch((e: unknown) => setMsg(errorText(e))), [ord, name]);
  const kind = info?.kind;
  useEffect(() => {
    if (!info) return;
    let off = false, end = () => {};
    setSheets(null); setBad(""); setPage(0); setV(null); setOwn([]); setSaved([]); setSel(null); setPicks([]); setHit(null); setMsg(""); setHits([]); setArea(null); setSeek("");
    loadSheets(ord, info).then((r) => {
      if ("error" in r) { if (!off) { diag("api", `Drawing ${name} not shown: ${r.error}`); const k = `e.${r.error}`; setBad(t(k as Key)); } return; }
      if (off) { r.close(); return; }
      end = r.close; setSheets(r.sheets);
      if (r.sheets[0]?.exact === 0) setMsg(t("scanNote"));
    }).catch((e: unknown) => { if (!off) setBad(errorText(e)); });
    void readMarks();
    return () => { off = true; end(); };
  }, [ord, name, kind]);   // eslint-disable-line

  // ---- the picture ----
  const fit = useCallback(() => {
    if (!sheet || !size.w) return;
    const s = Math.min((size.w - 16) / sheet.w, (size.h - 16) / sheet.h);
    setV({ s, ox: (size.w - sheet.w * s) / 2, oy: (size.h + sheet.h * s) / 2 });
  }, [sheet, size]);
  useEffect(() => { const b = box.current!; const r = new ResizeObserver(() => setSize({ w: b.clientWidth, h: b.clientHeight })); r.observe(b); return () => r.disconnect(); }, []);
  useEffect(() => { if (!v) fit(); }, [v, fit]);
  const shown = useRef<{ whole?: { c: HTMLCanvasElement; s: number }; part?: { c: HTMLCanvasElement; v: View } }>({}), dpr = Math.min(2, window.devicePixelRatio || 1), [drawn, setDrawn] = useState(0);
  // once the whole sheet small, then the visible part sharp each time the view comes to rest
  useEffect(() => {
    shown.current = {};
    if (!sheet) return;
    const stop = new AbortController(), k = Math.min(1600 / Math.max(sheet.w, sheet.h), 8), c = document.createElement("canvas");
    c.width = Math.ceil(sheet.w * k); c.height = Math.ceil(sheet.h * k);
    sheet.paint(c, { s: k, ox: 0, oy: sheet.h * k }, stop.signal).then(() => { if (!stop.signal.aborted) { shown.current.whole = { c, s: k }; setDrawn((n) => n + 1); } }).catch(() => {});
    return () => stop.abort();
  }, [sheet]);
  useEffect(() => {
    if (!sheet || !v || !size.w) return;
    const stop = new AbortController(), h = setTimeout(() => {
      const c = document.createElement("canvas");
      c.width = size.w * dpr; c.height = size.h * dpr;
      sheet.paint(c, { s: v.s * dpr, ox: v.ox * dpr, oy: v.oy * dpr }, stop.signal).then(() => { if (!stop.signal.aborted) { shown.current.part = { c, v }; setDrawn((n) => n + 1); } }).catch(() => {});
    }, 140);
    return () => { clearTimeout(h); stop.abort(); };
  }, [sheet, v, size, dpr]);
  useEffect(() => {
    const c = canvas.current;
    if (!c || !size.w) return;
    if (c.width !== size.w * dpr || c.height !== size.h * dpr) { c.width = size.w * dpr; c.height = size.h * dpr; }
    const g = c.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, size.w, size.h);
    if (!sheet || !v) return;
    g.fillStyle = "#fff"; g.fillRect(v.ox, v.oy - sheet.h * v.s, sheet.w * v.s, sheet.h * v.s);
    const { whole, part } = shown.current;
    if (part && part.v === v) { g.drawImage(part.c, 0, 0, size.w, size.h); return; }
    if (whole) g.drawImage(whole.c, v.ox, v.oy - sheet.h * v.s, sheet.w * v.s, sheet.h * v.s);
    if (part) {
      const k = v.s / part.v.s, x = v.ox - part.v.ox * k, y = v.oy - part.v.oy * k;
      g.fillStyle = "#fff"; g.save(); g.beginPath(); g.rect(v.ox, v.oy - sheet.h * v.s, sheet.w * v.s, sheet.h * v.s); g.clip();
      g.fillRect(x, y, size.w * k, size.h * k); g.drawImage(part.c, x, y, size.w * k, size.h * k); g.restore();
    }
  }, [v, size, sheet, drawn, dpr]);

  // ---- points ----
  const px = useCallback((p: Pt) => ({ x: v!.ox + p.x * v!.s, y: v!.oy - p.y * v!.s }), [v]);
  const mm = (q: Pt): Pt => ({ x: (q.x - v!.ox) / v!.s, y: (v!.oy - q.y) / v!.s });
  const aids = useMemo<Aid[]>(() => (off.includes("aids") ? [] : marks).flatMap((m) => (m.t === "aid" ? [{ id: `aid${m.id}`, kind: "xline" as const, p: m.a, d: unit(sub(m.b, m.a)) }] : [])), [marks, off]);

  /** What is under a screen point, for the tool in use. */
  const find = (q: Pt, k: Kind, use: Tool, from?: Pt): Hit | null => {
    const p = mm(q), tol = REACH[k] / v!.s, ents = near(p, tol);
    const line = () => {   // the nearest line, arc or circle; or an aid line
      let best: Pick | null = null, d = tol;
      for (const e of ents) {
        const s = findSnap(p, tol, [e], [], new Set(["nearest"]));
        if (s && dist(s.p, p) <= d) { const x = pickEntity(e, s.p); if (x && ((use !== "round" && use !== "arc") || x.kind === "round") && (use !== "ang" || x.kind === "line")) { d = dist(s.p, p); best = x; } }
      }
      if (use !== "round" && use !== "arc") for (const a of aids) { const b = add(a.p, a.d), f = foot(p, a.p, b); if (dist(f, p) < d) { d = dist(f, p); best = { kind: "line", id: a.id, a: a.p, b, at: f }; } }
      return best;
    };
    if (use === "round" || use === "arc" || use === "ang") { const x = line(); return x && { p: pickPoint(x), snap: "nearest", pick: x }; }
    // a hole smaller than the reach is meant as a whole: its center, not one of the points around it
    const hole = (allowed.has("center") ? ents : []).flatMap((e) => (e.kind === "circle" && e.r < tol && dist(e.c, p) <= tol ? [e.c] : [])).sort((x, y) => dist(x, p) - dist(y, p))[0];
    const s = hole ? { p: hole, kind: "center" as SnapKind } : findSnap(p, tol, ents, aids, allowed, from);
    if (use === "dim" && s?.kind === "nearest") { const x = line(); if (x) return { p: pickPoint(x), snap: "nearest", pick: x }; }
    if (use === "lin" && s?.kind === "nearest") { const x = line(); if (x?.kind === "round") return { p: pickPoint(x), snap: "nearest", pick: x }; }
    const o = !s && from ? orthoSnap(from, p) : null, at = s?.p ?? o?.p ?? p;
    return { p: at, snap: s?.kind ?? (o ? "ortho" : null), pick: { kind: "point", p: at } };
  };

  // ---- marks ----
  const put = (d: MarkData) => { const id = next.current--; setOwn((x) => [...x, { ...d, id, page }]); return id; };
  const change = (id: number, f: (m: Mark) => MarkData | null) => setOwn((x) => x.map((m) => { const n = m.id === id ? f(m) : null; return n ? { ...n, id, page: m.page } : m; }));
  const reset = () => { setPicks([]); setHit(null); setLens(null); };
  const choose = (x: Tool) => {
    reset(); setSel(null); setMsg(""); gone.current = []; sure.current = null;
    const scaled = sheet && (sheet.scale !== null || sheet.views.some((w) => w.k !== null || w.how === "distorted") || marks.some((m) => m.t === "scale"));
    if ((x === "dim" || x === "lin" || x === "round" || x === "arc") && !scaled) { setTool("scale"); say("scaleFirst"); return; }
    setTool(x); if (x !== "hand") say(`t.${x}Hint`);
  };
  const place = (h: Hit) => {
    if (!sheet) return;
    setMsg("");
    if (tool === "note") { setText(""); setForm({ kind: "note", at: h.p }); return; }
    const got = [...picks, h];
    if (tool === "aid") {
      if (got.length < 2) { setPicks(got); return; }
      if (dist(got[0].p, h.p) < 1e-6) return;
      put({ t: "aid", a: got[0].p, b: h.p }); reset(); return;
    }
    if (tool === "lin" && got.length === 2) {   // the points are known; now where the dimension goes, which decides its direction
      const a = anchor(sheet, got.map((x) => x.pick)), w = a && viewAt(sheet, a);
      if (!a) { say("m.views"); reset(); } else if (w && w.how === "distorted") { say("m.distorted"); reset(); } else if (scaleAt(sheet, marks, a) === null) { reset(); setTool("scale"); say("m.noScale"); } else if (dist(got[0].p, h.p) > 1e-6) { setPicks(got); say("m.where"); }
      return;
    }
    if (tool === "lin" && got.length === 3) {
      const l = picks.map((x) => x.pick), axis = axisAt(l[0], l[1], h.p), r = measure("lin", l, axis), a = anchor(sheet, l)!, w = viewAt(sheet, a), broken = w?.how === "broken";
      if (!r.ok || r.m.kind !== "linear") { if (!r.ok) say(r.message); return; }   // nothing between them that way: another place can be shown
      if (broken) say("m.broken"); else if (!marks.some((m) => m.t === "scale") && (w ? w.how === "others" : sheet.sure === false)) say("m.unsure");
      put({ t: "lin", picks: l, m: r.m, k: scaleAt(sheet, marks, a)!, ...(broken ? { least: true } : {}), off: axis === "x" ? h.p.y - r.m.a.y : h.p.x - r.m.a.x }); reset(); return;
    }
    if (got.length < (tool === "round" || tool === "arc" ? 1 : 2)) { setPicks(got); return; }
    const at = anchor(sheet, got.map((x) => x.pick));
    if (!at && tool !== "ang") { say("m.views"); reset(); return; }
    const use = tool === "scale" ? "dim" : (tool as "dim" | "round" | "arc" | "ang"), one = got[0].pick;
    if (tool === "arc" && one.kind === "round" && one.full) {   // no ends to measure between: its circumference is said instead
      const k = at && scaleAt(sheet, marks, at), w = at && viewAt(sheet, at);
      reset(); if (w && w.how === "distorted") say("m.distorted"); else if (!k) { setTool("scale"); say("m.noScale"); } else say("m.circle", { n: plain((2 * Math.PI * one.r) / k, sheet.exact) }); return;
    }
    const r = measure(use, got.map((x) => x.pick));
    if (!r.ok) { say(r.message); reset(); return; }
    if (tool === "scale") { if (r.m.kind === "distance") { setText(""); setWrong(false); setForm({ kind: "scale", mm: r.m.value, at: at! }); } return; }
    const w = at && viewAt(sheet, at), known = at && scaleAt(sheet, marks, at), sized = use !== "ang";
    if (w && w.how === "distorted") { say("m.distorted"); reset(); return; }   // no single scale is right there, and angles are not true either
    if (sized && known === null) { reset(); setTool("scale"); say("m.noScale"); return; }   // never a size in a scale that is only guessed
    if (use === "dim" && w?.how === "broken") say("m.broken");
    else if (sized && !marks.some((m) => m.t === "scale") && (w ? w.how === "others" : sheet.sure === false)) say("m.unsure");
    else if (use === "dim" && r.m.kind === "distance" && got.some((x) => x.pick.kind === "round" || x.snap === "center")) {   // a round thing is measured from its center: said, because the hint promises the shortest way
      const rs = got.map((x) => { if (x.pick.kind === "round") return x.pick.r; const l = x.snap === "center" ? sheet.ents.flatMap((e) => (e.kind === "circle" && dist(e.c, x.p) < 1e-6 ? [e.r] : [])) : []; return l.length === 1 ? l[0] : 0; }), gap = (r.m.value - rs[0] - rs[1]) / known!;
      if (rs[0] && rs[1] && gap > 0.005) say("m.centers", { n: plain(gap, sheet.exact) }); else say("m.center");
    }
    else if (r.m.kind === "arclen") say("m.arcIs", { n: plain(r.m.len / known!, sheet.exact), r: plain(r.m.r / known!, sheet.exact), a: plain(r.m.end - r.m.start, sheet.exact) });
    const k = known ?? 1, away = 26 / v!.s;
    put({ t: use, picks: got.map((x) => x.pick), m: r.m, k, ...(use === "dim" && w?.how === "broken" ? { least: true } : {}), off: r.m.kind === "distance" ? away : r.m.kind === "angle" ? away * 2 : r.m.kind === "radius" ? r.m.r + away : r.m.kind === "arclen" ? away * 1.6 : r.m.kind === "diameter" ? r.m.d / 2 + away : away }); reset();
  };
  const setScale = (value: number) => {
    if (form?.kind !== "scale" || !sheet) return;
    const w = viewAt(sheet, form.at), k = form.mm / value, b = w?.box ?? null;
    setOwn((x) => [...x.filter((m) => !(m.t === "scale" && m.page === page && String(m.box) === String(b))).map((m) => ((m.t === "dim" || m.t === "lin" || m.t === "round" || m.t === "arc") && m.page === page && viewAt(sheet, anchor(sheet, m.picks)!) === w ? { ...m, k } : m)), { t: "scale", box: b, k, id: next.current--, page }]);
    setForm(null); reset(); setTool("dim"); setMsg(t("scaleSet", { s: scaleText(k) }));
  };
  const save = async () => {
    try {
      const now = new Set(own.map((m) => m.id));   // what is drawn while it is being saved stays
      for (const pg of new Set(own.map((m) => m.page))) {
        await api("POST", `/orders/${ord}/marks`, { file: name, page: pg, marks: own.filter((m) => m.page === pg).map(({ id: _i, page: _p, ...d }) => d) });
        setOwn((x) => x.filter((m) => m.page !== pg || !now.has(m.id)));
      }
      await readMarks(); setSel(null); say("marksSaved"); return true;
    } catch (e) { setMsg(errorText(e)); return false; }
  };
  const chosen = marks.find((m) => m.id === sel);
  const remove = async () => {
    if (!chosen) return;
    if (chosen.id < 0) setOwn((x) => x.filter((m) => m.id !== chosen.id));
    else try { await api("DELETE", `/marks/${chosen.id}`); await readMarks(); } catch (e) { setMsg(errorText(e)); }
    setSel(null);
  };
  /** What was deleted last, for the undo button; saved: tapped once, the second tap deletes it for everyone. */
  const gone = useRef<{ m: Mark }[]>([]), sure = useRef<number | null>(null);
  const erase = async (q: Pt, k: Kind) => {
    const p = mm(q), near = marks.map((m) => ({ m, d: markDist(m, p) * v!.s })).filter((x) => x.d <= REACH[k]).sort((a, b) => a.d - b.d)[0]?.m, m = markAt(q, k) ?? near;
    if (!m) { sure.current = null; setSel(null); say("del.none"); return; }
    if (m.id < 0) { gone.current.push({ m }); setOwn((x) => x.filter((o) => o.id !== m.id)); setSel(null); say("del.done"); return; }
    if (!can) { say("del.notYours"); return; }
    if (sure.current !== m.id) { sure.current = m.id; setSel(m.id); return; }
    sure.current = null;
    try { await api("DELETE", `/marks/${m.id}`); await readMarks(); say("del.done"); } catch (e) { setMsg(errorText(e)); }
    setSel(null);
  };
  const undo = () => {
    const l = gone.current.at(-1);
    if (tool === "del" && l) { gone.current.pop(); setOwn((x) => [...x, l.m]); setMsg(""); return; }
    undoLast();
  };
  const undoLast = () => { if (picks.length) reset(); else { setOwn((x) => x.slice(0, -1)); setSel(null); } };
  const leave = (go: () => void) => { if (can && own.length) setForm({ kind: "leave", go }); else go(); };

  // ---- mouse, fingers, pen ----
  const down = useRef(new Map<number, Pt>()), ges = useRef<Gesture | null>(null);
  const fingersMove = device.input === "pen" || (device.input === "auto" && penSeen);   // with a pen in hand, fingers only move the sheet
  const here = (e: { clientX: number; clientY: number }): Pt => { const r = box.current!.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const from = () => (picks.length && (tool === "aid" || tool === "dim" || tool === "lin" || tool === "scale") ? picks[picks.length - 1].p : undefined);
  /** both points of an X/Y dimension are set: the next tap shows where it goes, and snaps to nothing */
  const placing = tool === "lin" && picks.length === 2;
  const target = (q: Pt, k: Kind): Hit | null => (placing ? { p: mm(q), snap: null, pick: { kind: "point", p: mm(q) } } : find(q, k, tool, from()));
  const aim = (q: Pt, k: Kind, g?: Grab) => {
    const m = g && own.find((x) => x.id === g.id);
    const h = m ? find(q, k, m.t === "round" || m.t === "arc" || m.t === "ang" || m.t === "dim" || m.t === "lin" ? m.t : "aid") : target(q, k);
    setHit(h); setLens(k === "touch" && !placing ? q : null);
    if (m && h) change(m.id, (x) => {
      if (x.t === "aid") return g!.i ? { ...x, b: h.p } : { ...x, a: h.p };
      if (x.t === "note") return { ...x, at: h.p };
      if (x.t === "scale") return null;
      const p = x.picks.map((y, i) => (i === g!.i ? h.pick : y)), r = measure(x.t, p, x.m.kind === "linear" ? x.m.axis : undefined);
      const to = anchor(sheet!, p);
      return r.ok && (to || x.t === "ang") ? { ...x, picks: p, m: r.m, k: (to && scaleAt(sheet!, marks, to)) ?? x.k } : null;
    });
    return h;
  };
  const handles = (m: Mark): Pt[] => (m.id > 0 ? [] : m.t === "aid" ? [m.a, m.b] : m.t === "note" ? [m.at] : m.t === "scale" ? [] : m.picks.map(pickPoint));
  /** the mark under a screen point */
  const markAt = (q: Pt, k: Kind) => {
    const r = REACH[k] + 5;
    return [...marks].reverse().find((m) => {
      const l = labelAt(m);
      if (l) { const w = px(l), half = m.t === "note" ? Math.min(110, 12 + m.text.length * 4) : 34; if (Math.abs(q.x - w.x) < half && Math.abs(q.y - w.y) < r) return true; }
      if (m.t === "aid") return dist(foot(mm(q), m.a, m.b), mm(q)) * v!.s < r / 2;
      return false;
    });
  };
  const zoom = (at: Pt, k: number, to = at) => setV((w) => {
    if (!w || !sheet) return w;
    const low = Math.min(size.w / sheet.w, size.h / sheet.h) * 0.5, s = Math.max(low, Math.min(w.s * k, 400)), f = s / w.s;
    return { s, ox: to.x - (at.x - w.ox) * f, oy: to.y - (at.y - w.oy) * f };
  });

  const onDown = (e: React.PointerEvent) => {
    if (!v || !sheet || form) return;
    if (snapping) setSnapping(false);
    const k = kindOf(e.nativeEvent), q = here(e);
    if (k === "pen" && !penSeen) setPenSeen(true);
    box.current!.setPointerCapture(e.pointerId);
    down.current.set(e.pointerId, q);
    const g = ges.current;
    if (g?.g === "press") clearTimeout(g.hold);
    if (down.current.size === 2) {   // a second finger: nothing is placed, both move the sheet
      const [a, b] = [...down.current.values()];
      setHit(null); setLens(null);
      ges.current = { g: "pinch", d: Math.max(20, dist(a, b)), at: mul(add(a, b), 0.5) };
      return;
    }
    if (down.current.size > 2) return;
    if (e.button === 1 || e.button === 2) { ges.current = { g: "pan" }; return; }
    let grab: Grab | undefined;
    if (tool === "hand") {
      const m = chosen;
      if (m && m.id < 0) {
        const i = handles(m).findIndex((p) => dist(px(p), q) < REACH[k] + 3);
        if (i >= 0) grab = { id: m.id, i };
        else if (markAt(q, k)?.id === m.id && labelAt(m) && dist(px(labelAt(m)!), q) < 110) { ges.current = { g: "label", id: m.id }; return; }
      }
    }
    const draws = (tool !== "hand" && tool !== "del") || !!grab;
    if (draws && k === "pen") { ges.current = { g: "aim", grab }; aim(q, k, grab); return; }
    if (grab) { ges.current = { g: "aim", grab }; aim(q, k, grab); return; }
    const rests = draws && k === "touch" && !fingersMove;
    ges.current = { g: "press", at: q, hold: rests ? window.setTimeout(() => { ges.current = { g: "aim" }; aim(q, k); navigator.vibrate?.(12); }, HOLD) : 0 };
  };
  const onMove = (e: React.PointerEvent) => {
    if (!v || !sheet || form) return;
    const k = kindOf(e.nativeEvent), q = here(e), old = down.current.get(e.pointerId), g = ges.current;
    if (!old) { if (tool !== "hand" && tool !== "del" && k !== "touch" && !down.current.size) setHit(target(q, k)); return; }   // a mouse or a pen above the sheet: the point shows before the press
    down.current.set(e.pointerId, q);
    if (g?.g === "pinch") {
      const [a, b] = [...down.current.values()], d = Math.max(20, dist(a, b)), at = mul(add(a, b), 0.5);
      zoom(g.at, d / g.d, at); ges.current = { g: "pinch", d, at };
    } else if (g?.g === "press") {
      if (dist(q, g.at) > (k === "mouse" ? 5 : 10)) { clearTimeout(g.hold); ges.current = { g: "pan" }; const a = g.at; setV((w) => w && { ...w, ox: w.ox + q.x - a.x, oy: w.oy + q.y - a.y }); }
    } else if (g?.g === "pan") setV((w) => w && { ...w, ox: w.ox + q.x - old.x, oy: w.oy + q.y - old.y });
    else if (g?.g === "aim") aim(q, k, g.grab);
    else if (g?.g === "label") change(g.id, (m) => moveLabel(m, mm(q)));
  };
  const onUp = (e: React.PointerEvent) => {
    if (!down.current.delete(e.pointerId)) return;
    const g = ges.current, k = kindOf(e.nativeEvent), q = here(e);
    if (g?.g === "press") clearTimeout(g.hold);
    ges.current = g?.g === "pinch" && down.current.size ? { g: "pan" } : null;
    setLens(null);
    if (e.type === "pointercancel" || !g || !sheet || !v) { setHit(null); return; }
    if (g.g === "aim") { const h = aim(q, k, g.grab); setLens(null); setHit(null); if (!g.grab) { if (h) place(h); else say("m.nothing"); } return; }
    if (g.g !== "press") return;
    if (tool === "del") { void erase(q, k); return; }   // with a finger too, when a pen draws
    if (tool !== "hand" && !(k === "touch" && fingersMove)) { const h = target(q, k); setHit(null); if (h) place(h); else say(tool === "round" ? "m.round" : tool === "arc" ? "m.arc" : "m.lines"); return; }
    const m = markAt(q, k), two = tapped.current && e.timeStamp - tapped.current.t < 350 && dist(tapped.current.q, q) < 30;
    tapped.current = two ? null : { t: e.timeStamp, q };
    // twice on a view: that view alone; twice again: the whole sheet
    if (two && !m && sheet.areas.length > 1) { const i = areaAt(sheet, mm(q), 0.04); if (area !== null) showArea(null); else if (i >= 0) showArea(i); return; }
    setSel(m?.id ?? null);
  };
  const tapped = useRef<{ t: number; q: Pt } | null>(null);
  useEffect(() => {
    const b = box.current!, wheel = (e: WheelEvent) => { e.preventDefault(); zoom(here(e), Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0015))); };
    b.addEventListener("wheel", wheel, { passive: false });
    return () => b.removeEventListener("wheel", wheel);
  });
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") { e.preventDefault(); back(); return; }
    if ((e.target as Element).matches("input,select,textarea")) return;
    if (e.key === "Delete" || e.key === "Backspace") void remove();
    else if (e.key === "Enter" && tool !== "hand" && !(e.target as Element).matches("button")) choose("hand");
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") undo();
    else return;
    e.preventDefault(); e.stopPropagation();
  };
  const back = () => { if (snapping) setSnapping(false); else if (form) { setForm(null); reset(); } else if (picks.length) reset(); else if (tool !== "hand") choose("hand"); else if (sel !== null) setSel(null); else if (bar) { setBar(false); setHits([]); setSeek(""); } else if (area !== null) showArea(null); };
  useEffect(() => {
    if (!on || busy) return;
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  const told = useRef({ named, dirty }); told.current = { named, dirty };
  useEffect(() => told.current.dirty(found ? 0 : own.length), [own.length, found]);
  useEffect(() => told.current.named(name), [name]);
  useEffect(() => { if (closing) leave(close); }, [closing]);   // eslint-disable-line

  // the magnifier: what is under the finger, above it
  useEffect(() => {
    const c = glass.current, b = canvas.current;
    if (!c || !b || !lens) return;
    const g = c.getContext("2d")!, r = LOUPE / ZOOM, m = hit ? px(hit.p) : lens;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = "#e3eae9"; g.fillRect(0, 0, LOUPE, LOUPE);
    g.drawImage(b, (lens.x - r / 2) * dpr, (lens.y - r / 2) * dpr, r * dpr, r * dpr, 0, 0, LOUPE, LOUPE);
    const x = (m.x - lens.x) * ZOOM + LOUPE / 2, y = (m.y - lens.y) * ZOOM + LOUPE / 2;
    g.strokeStyle = "#c2188f"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x - 22, y); g.lineTo(x + 22, y); g.moveTo(x, y - 22); g.lineTo(x, y + 22); if (hit?.snap) g.rect(x - 7, y - 7, 14, 14); g.stroke();
  }, [lens, hit, px, dpr]);

  const scales = sheet ? [...new Set((sheet.views.length ? sheet.views.map((w) => scaleAt(sheet, marks, { x: (w.box[0] + w.box[2]) / 2, y: (w.box[1] + w.box[3]) / 2 }) ?? w.k).concat(sheet.name === "Model" && sheet.ents.some((e) => e.kind === "circle" && !viewAt(sheet, e.c)) ? sheet.scale : []) : [scaleAt(sheet, marks, { x: 0, y: 0 })]).filter((k) => k !== null).map(scaleText))] : [];
  const edge = v && { minX: -20, minY: -20, maxX: size.w + 20, maxY: size.h + 20 };
  const endless = (a: Pt, b: Pt) => { const p = px(a), q = px(b), l = edge && dist(p, q) > 0.01 ? clipLine(p, unit(sub(q, p)), edge) : null; return l && <line x1={l[0].x} y1={l[0].y} x2={l[1].x} y2={l[1].y} />; };

  return (
    <section className="view" hidden={!on} aria-label={name}>
      <header>
        <b>{found ? "SOKOL" : o?.number}</b>
        {found ? <span className="sc fnm" title={name}>{name.split("/").reverse().join(" · ")}</span> : <select aria-label={t("file")} value={name} onChange={(e) => { const n = e.target.value; leave(() => { if (isStep(n)) { dirty(0); named(n); } else setName(n); }); }}>{files.map((f) => <option key={f.name} value={f.name}>{f.name}{f.marks ? ` (${t("nMarks", { n: f.marks })})` : ""}</option>)}</select>}
        {sheets && sheets.length > 1 && <select className="pg_" aria-label={t("sheet")} value={page} onChange={(e) => { setPage(+e.target.value); setV(null); setSel(null); setHits([]); setArea(null); reset(); }}>{sheets.map((x, i) => <option key={i} value={i}>{t("sheetN", { n: x.name })}</option>)}</select>}
        {sheet && <span className="sc">{t("t.scale")}: {scales.length ? scales.slice(0, 4).join(", ") : t("notSet")}</span>}
        <span className="sp" />
        {sheet && sheets!.some((x) => x.texts.length > 0) && <button aria-pressed={bar} aria-label={t("find.open")} onClick={() => { setBar(!bar); if (bar) { setHits([]); setSeek(""); } }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10.500a6.500 6.500 0 1013 0a6.500 6.500 0 10-13 0M15.300 15.300L21 21" /></svg></button>}
        {sheet && sheet.areas.length > 1 && (area === null ? <button onClick={() => showArea(Math.max(0, areaAt(sheet, mm({ x: size.w / 2, y: size.h / 2 }), 9)))}>{t("oneView")}</button>
          : <span className="vw"><button aria-label={t("prevView")} onClick={() => showArea((area + sheet.areas.length - 1) % sheet.areas.length)}>‹</button><b>{t("viewN", { a: area + 1, b: sheet.areas.length })}</b><button aria-label={t("nextView")} onClick={() => showArea((area + 1) % sheet.areas.length)}>›</button></span>)}
        <button onClick={() => zoom({ x: size.w / 2, y: size.h / 2 }, 1 / 1.4)} aria-label={t("zoomOut")}>−</button><button onClick={() => zoom({ x: size.w / 2, y: size.h / 2 }, 1.4)} aria-label={t("zoomIn")}>+</button><button onClick={() => { setArea(null); fit(); }}>{t("fit")}</button>
        <a href={fileUrl(ord, name, true)} download>{t("download")}</a>
      </header>
      <nav aria-label={t("tools")}>{TOOLS.map((x) => <button key={x} aria-pressed={tool === x} disabled={!sheet} onClick={() => choose(x)}><svg viewBox="0 0 24 24" aria-hidden="true">{ICON[x]}</svg>{t(`t.${x}`)}</button>)}</nav>
      <div ref={box} className={`sheet${tool === "hand" ? "" : " cross"}`} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onPointerLeave={() => { if (!down.current.size) setHit(null); }} onContextMenu={(e) => e.preventDefault()}>
        <canvas ref={canvas} />
        {v && sheet && <svg className="over" width={size.w} height={size.h}>
          {area !== null && sheet.areas[area] && (() => { const b = around(sheet, sheet.areas[area]), p = px({ x: b[0], y: b[3] }), q = px({ x: b[2], y: b[1] }); return <path className="veil" fillRule="evenodd" d={`M0 0H${size.w}V${size.h}H0ZM${p.x} ${p.y}H${q.x}V${q.y}H${p.x}Z`} />; })()}
          {hits.map((h, i) => { if (h.page !== page) return null; const p = px(h.s.at), r = Math.max(h.s.r * v.s * (h.s.how === "balloon" ? 1.25 : 1.1), 14), q = h.s.to && px(h.s.to); return <g key={i} className={`hit${i === hitNo ? " on" : ""}`}><circle cx={p.x} cy={p.y} r={r} />{q && i === hitNo && <><line x1={p.x} y1={p.y} x2={q.x} y2={q.y} /><circle className="pt" cx={q.x} cy={q.y} r={9} /></>}</g>; })}
          {marks.map((m) => <MarkView key={m.id} m={m} exact={sheet.exact} px={px} endless={endless} on={m.id === sel} handles={m.id === sel ? handles(m) : []} />)}
          <g className="now">{picks.map((h, i) => { const p = px(h.p); return <circle key={i} cx={p.x} cy={p.y} r={5} />; })}
            {picks.length === 1 && hit && (tool === "aid" ? endless(picks[0].p, hit.p) : <line x1={px(picks[0].p).x} y1={px(picks[0].p).y} x2={px(hit.p).x} y2={px(hit.p).y} />)}
            {placing && hit && (() => { const l = picks.map((x) => x.pick), axis = axisAt(l[0], l[1], hit.p), r = measure("lin", l, axis), a = anchor(sheet, l); return r.ok && r.m.kind === "linear" && a && <MarkView m={{ t: "lin", id: 0, page, picks: l, m: r.m, k: scaleAt(sheet, marks, a) ?? 1, off: axis === "x" ? hit.p.y - r.m.a.y : hit.p.x - r.m.a.x }} exact={sheet.exact} px={px} endless={endless} on={false} handles={[]} />; })()}
            {hit && !placing && <g transform={`translate(${px(hit.p).x} ${px(hit.p).y})`}><path d="M-12 0H12M0-12V12" />{hit.snap && <><rect x={-6} y={-6} width={12} height={12} />{!lens && <text x={13} y={-10}>{t(`sn.${hit.snap}`)}</text>}</>}</g>}</g>
        </svg>}
        {lens && <div className="lens" style={{ left: Math.max(4, Math.min(size.w - LOUPE - 4, lens.x - LOUPE / 2)), top: lens.y > LOUPE + 60 ? lens.y - LOUPE - 50 : lens.y + 70 }}><canvas ref={glass} width={LOUPE * dpr} height={LOUPE * dpr} /><b>{hit?.snap ? t(`sn.${hit.snap}`) : t("sn.free")}</b></div>}
        {!sheet && <div className="wait">{bad ? <><p>{bad}</p><a className="btn main" href={fileUrl(ord, name, true)} download>{t("download")}</a></> : <p>{t("openingDrawing")}</p>}</div>}
      </div>
      {bar && sheet && <div className="fnd">
        <form onSubmit={(e) => { e.preventDefault(); (e.currentTarget.elements[0] as HTMLInputElement).blur(); if (seek.trim()) seekFor(seek); }}><input type="search" enterKeyHint="search" autoComplete="off" aria-label={t("find.open")} placeholder={t("find.ph")} value={seek} onChange={(e) => setSeek(e.target.value)} /></form>
        {titled.map((x) => <button key={x} aria-pressed={hits.length > 0 && hits[hitNo].s.pos === x} onClick={() => (hits.length > 1 && hits[hitNo].s.pos === x ? goHit(hits, (hitNo + 1) % hits.length) : seekFor(x))}>{/^\d/.test(x) ? `P${x}` : x}</button>)}
        {hits.length > 1 && <button onClick={() => goHit(hits, (hitNo + 1) % hits.length)}>{t("find.next", { a: hitNo + 1, b: hits.length })}</button>}
      </div>}
      {form && <form className="ask" onSubmit={(e) => {
        e.preventDefault();
        if (form.kind === "scale") { const n = Number(text.trim().replace(",", ".")); if (n >= 0.01 && n <= 1e6) setScale(n); else setWrong(true); }
        else if (form.kind === "note" && text.trim()) { const x = text.trim(); if (form.id) change(form.id, (m) => (m.t === "note" ? { ...m, text: x } : null)); else setSel(put({ t: "note", at: form.at, to: add(form.at, { x: 60 / v!.s, y: 50 / v!.s }), text: x })); setForm(null); reset(); choose("hand"); }
      }}>
        {form.kind === "leave" ? <><p>{t("unsaved", { n: own.length })}</p><div className="row"><button type="button" className="btn main" onClick={() => { const go = form.go; void save().then((ok) => { setForm(null); if (ok) go(); }); }}>{t("save")}</button><button type="button" className="btn" onClick={() => { const go = form.go; setOwn([]); setForm(null); go(); }}>{t("dontSave")}</button><button type="button" className="btn" onClick={() => setForm(null)}>{t("cancel")}</button></div></>
          : <><label>{t(form.kind === "scale" ? "realSize" : "t.note")}<input autoFocus inputMode={form.kind === "scale" ? "decimal" : "text"} maxLength={form.kind === "scale" ? 12 : 200} value={text} onChange={(e) => { setText(e.target.value); setWrong(false); }} /></label>{wrong && form.kind === "scale" && <p className="bad" role="alert">{t("badSize")}</p>}
            <div className="row"><button className="btn main">{t("ok")}</button><button type="button" className="btn" onClick={() => { setForm(null); reset(); }}>{t("cancel")}</button></div></>}
      </form>}
      {snapping && tool !== "hand" && tool !== "del" && <div className="ask snp" role="group" aria-label={t("snap.title")}><b>{t("snap.title")}</b>
        <div>{(Object.keys(SNAPS) as Snaps[]).map((x) => <button key={x} aria-pressed={!off.includes(x)} onClick={() => turn(x)}><i aria-hidden="true">{off.includes(x) ? "" : "✓"}</i>{t(`snap.${x}`)}</button>)}</div>
        <button className="btn" onClick={() => setSnapping(false)}>{t("snap.close")}</button></div>}
      <footer>
        <p role="status">{chosen && tool === "del" ? t("del.sure") : chosen ? (chosen.id > 0 ? t("markBy", { n: chosen.by, d: when(chosen.at_ ?? "") }) : t(found ? "markFound" : "markOwn")) : msg || (sheet ? t(tool === "hand" ? (found && own.length ? "markFound" : "t.handHint") : `t.${tool}Hint`) : "")}</p>
        {chosen?.t === "note" && chosen.id < 0 && <button className="btn" onClick={() => { setText(chosen.text); setForm({ kind: "note", at: chosen.at, id: chosen.id }); }}>{t("editText")}</button>}
        {chosen && tool !== "del" && (chosen.id < 0 || can) && <button className="btn" onClick={() => void remove()}>{t("delete")}</button>}
        {tool !== "hand" && tool !== "note" && tool !== "del" && <button className="btn" aria-expanded={snapping} onClick={() => setSnapping(!snapping)}>{t(off.some((x) => x !== "dims") ? "snap.some" : "snap.open")}</button>}
        {picks.length > 0 && <button className="btn" onClick={reset}>{t("cancel")}</button>}
        {tool !== "hand" && <button className="btn" onClick={() => choose("hand")}>{t("finish")}</button>}
        <button className="btn" disabled={!own.length && !picks.length && !(tool === "del" && gone.current.length)} onClick={undo}>{t("undo")}</button>
        {can && <button className="btn main" disabled={!own.length} onClick={() => void save()}>{t("save")}{own.length > 0 && ` (${own.length})`}</button>}
      </footer>
    </section>
  );
}

function MarkView({ m, exact, px, endless, on, handles }: { m: Mark; exact: 0 | 1 | 2; px: (p: Pt) => Pt; endless: (a: Pt, b: Pt) => ReactNode; on: boolean; handles: Pt[] }) {
  const { t } = useSova(), L = (a: Pt, b: Pt, c = "") => { const p = px(a), q = px(b); return <line className={c} x1={p.x} y1={p.y} x2={q.x} y2={q.y} />; };
  const arrow = (tip: Pt, tail: Pt) => { const p = px(tip), q = px(tail); if (dist(p, q) < 1) return null; const u = unit(sub(q, p)), n = { x: -u.y, y: u.x }, b = add(p, mul(u, 11)); return <polygon points={[p, add(b, mul(n, 3.5)), add(b, mul(n, -3.5))].map((x) => `${x.x},${x.y}`).join(" ")} />; };
  const l = labelAt(m), w = l && px(l);
  let body: ReactNode = null;
  if (m.t === "scale") return null;
  if (m.t === "aid") body = endless(m.a, m.b);
  else if (m.t === "note") body = <>{L(m.to, m.at)}{arrow(m.at, m.to)}</>;
  else if (m.m.kind === "distance") {
    const o = mul(across(m.m), m.off), a = add(m.m.from, o), b = add(m.m.to, o);
    body = <>{m.m.ext.map(([p, q], i) => <g key={i}>{L(p, q, "thin")}</g>)}{L(m.m.from, a, "thin")}{L(m.m.to, b, "thin")}{L(a, b)}{arrow(a, b)}{arrow(b, a)}</>;
  } else if (m.m.kind === "linear") {
    const { a, b, axis } = m.m, p = axis === "x" ? { x: a.x, y: a.y + m.off } : { x: a.x + m.off, y: a.y }, q = axis === "x" ? { x: b.x, y: p.y } : { x: p.x, y: b.y };
    body = <>{L(a, p, "thin")}{L(b, q, "thin")}{L(p, q)}{arrow(p, q)}{arrow(q, p)}</>;
  } else if (m.m.kind === "radius") body = <>{L(m.m.c, m.m.to)}{L(m.m.to, l!)}{arrow(m.m.to, m.m.c)}</>;
  else if (m.m.kind === "diameter") body = <>{L(m.m.a, m.m.b)}{L(m.m.b, l!)}{arrow(m.m.a, m.m.b)}{arrow(m.m.b, m.m.a)}</>;
  else if (m.m.kind === "arclen") {
    // beside the arc, with extension lines from its ends
    const { c, r, start, end } = m.m, R = r + m.off, a = onRound(c, R, start), b = onRound(c, R, end), p = px(a), q = px(b), s = R * (px({ x: 1, y: 0 }).x - px({ x: 0, y: 0 }).x), step = Math.min((end - start) / 3, (11 / s) * (180 / Math.PI));
    body = <>{L(onRound(c, r, start), a, "thin")}{L(onRound(c, r, end), b, "thin")}<path d={`M${p.x} ${p.y}A${s} ${s} 0 ${end - start > 180 ? 1 : 0} 0 ${q.x} ${q.y}`} />{arrow(a, onRound(c, R, start + step))}{arrow(b, onRound(c, R, end - step))}</>;
  } else {
    const c = px(m.m.at), r = m.off * (px({ x: 1, y: 0 }).x - px({ x: 0, y: 0 }).x), a = { x: c.x + m.m.u1.x * r, y: c.y - m.m.u1.y * r }, b = { x: c.x + m.m.u2.x * r, y: c.y - m.m.u2.y * r }, side = m.m.u1.x * m.m.u2.y - m.m.u1.y * m.m.u2.x > 0 ? 0 : 1;
    body = <>{m.m.ext.map(([p, q], i) => <g key={i}>{L(p, q, "thin")}</g>)}<line className="thin" x1={c.x} y1={c.y} x2={a.x} y2={a.y} /><line className="thin" x1={c.x} y1={c.y} x2={b.x} y2={b.y} /><path d={`M${a.x} ${a.y}A${r} ${r} 0 0 ${side} ${b.x} ${b.y}`} /></>;
  }
  const words = m.t === "note" ? m.text : valueText(m, exact);
  return <g className={`mk ${m.t}${m.id < 0 ? " own" : ""}${on ? " on" : ""}`}>{body}
    {w && <foreignObject x={w.x - 115} y={w.y - 60} width={230} height={120}><div><span title={m.by && t("markBy", { n: m.by, d: when(m.at_ ?? "") })}>{words}</span></div></foreignObject>}
    {handles.map((h, i) => <circle key={i} className="hd" cx={px(h).x} cy={px(h).y} r={8} />)}</g>;
}
