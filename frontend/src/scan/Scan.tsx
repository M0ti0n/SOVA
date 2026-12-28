import { useCallback, useEffect, useRef, useState, type PointerEvent as PE } from "react";
import { diag, diagError } from "../diag";
import { api, type Drawing, type DrawingFull, type Item } from "../api";
import { itemState, NextButtons, Prio, SawnButton, SendTo, StepButtons } from "../Bits";
import { useSova } from "../ctx";
import { DrawingDialog, Files } from "../Dialogs";
import { itemName, orderOf, stageNow, pName, zoneName, zoneOf } from "../logic";
import { Find } from "./Find";
import { match, textOf, Votes } from "./match";
import { FAR, look, reader, rest, WAYS, type Box, type Probs } from "./ocr";

type Src = HTMLVideoElement | HTMLCanvasElement;
interface Found { no: string; /** the drawing itself, when it is known which one */ id?: number; pos?: string; order?: string; seen: string }
const inDialog = () => !!document.querySelector("dialog[open]");

/** The camera as a lens: it reads the drawing number from a drawing or from a part, and offers what can be done with that drawing. */
export function Scan({ close, undo }: { close: () => void; undo: (() => void) | null }) {
  const { t, s } = useSova(), state = useRef(s);
  state.current = s;
  const [live, setLive] = useState<"wait" | "on" | "off">("wait"), [why, setWhy] = useState(""), [photo, setPhoto] = useState<HTMLCanvasElement | null>(null), [found, setFound] = useState<Found | null>(null);
  const [text, setText] = useState(""), [maybe, setMaybe] = useState<string[]>([]), [orders, setOrders] = useState<string[]>([]), [torch, setTorch] = useState<boolean | null>(null), [loaded, setLoaded] = useState(false), [typed, setTyped] = useState(""), [help, setHelp] = useState<string | null>(null);
  const video = useRef<HTMLVideoElement>(null), stage = useRef<HTMLDivElement>(null), frame = useRef<HTMLDivElement>(null), track = useRef<MediaStreamTrack | null>(null), hold = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ k: 1, x: 0, y: 0 }), at = useRef(view), size = useRef({ w: 1, h: 1 }), pts = useRef(new Map<number, { x: number; y: number }>());
  at.current = view;

  // ---- the camera ----
  useEffect(() => {
    if (photo) return;
    let off = false, stream: MediaStream | null = null;
    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) { setLive("off"); setWhy(t(window.isSecureContext ? "camNone" : "camHttps")); return; }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
        if (off) { stream.getTracks().forEach((x) => x.stop()); return; }
        const v = video.current!, k = stream.getVideoTracks()[0], can = (k.getCapabilities?.() ?? {}) as { torch?: boolean; focusMode?: string[] };
        track.current = k; setTorch(can.torch ? false : null);
        if (can.focusMode?.includes("continuous")) void k.applyConstraints({ advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet] }).catch(() => {});
        k.onended = () => { if (!off) { setLive("off"); setWhy(t("camStopped")); } };
        v.srcObject = stream; await v.play().catch(() => {});
        if (!off) setLive("on");
      } catch (e) { if (!off) { diag("scan", `No camera: ${(e as Error).name}: ${(e as Error).message}`); setLive("off"); setWhy(t(e instanceof DOMException && e.name === "NotAllowedError" ? "camDenied" : "camNone")); } }
    };
    void start();
    return () => { off = true; track.current = null; stream?.getTracks().forEach((x) => { x.onended = null; x.stop(); }); };
  }, [photo, t]);
  const light = () => { const on = !torch; void track.current?.applyConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] }).then(() => setTorch(on)).catch(() => setTorch(null)); };

  // ---- the picture on the screen: it covers the whole stage; it can be moved and made larger, so that the number comes into the frame ----
  const place = useCallback(() => {
    const el: Src | null = photo ?? video.current, b = stage.current;
    if (!el || !b) return;
    const w = el instanceof HTMLVideoElement ? el.videoWidth : el.width, h = el instanceof HTMLVideoElement ? el.videoHeight : el.height;
    if (!w || !h) return;
    size.current = { w, h };
    const v = at.current, k = Math.max(b.clientWidth / w, b.clientHeight / h) * v.k;
    Object.assign(el.style, { width: `${w * k}px`, height: `${h * k}px`, left: `${b.clientWidth / 2 - (w * k) / 2 + v.x}px`, top: `${b.clientHeight / 2 - (h * k) / 2 + v.y}px` });
  }, [photo]);
  useEffect(place, [view, place, live]);
  useEffect(() => { const r = new ResizeObserver(place); r.observe(stage.current!); return () => r.disconnect(); }, [place]);
  useEffect(() => { const h = hold.current!; h.replaceChildren(...(photo ? [photo] : [])); setView({ k: 1, x: 0, y: 0 }); }, [photo]);
  const zoom = (k: number) => setView((v) => { const n = Math.min(6, Math.max(1, k)), f = n / v.k; return { k: n, x: v.x * f, y: v.y * f }; });
  const move = (e: PE) => {
    const l = pts.current, old = l.get(e.pointerId);
    if (!old) return;
    const others = [...l].filter(([id]) => id !== e.pointerId).map((x) => x[1]), now = { x: e.clientX, y: e.clientY };
    if (others.length) { const o = others[0], a = Math.hypot(old.x - o.x, old.y - o.y), b = Math.hypot(now.x - o.x, now.y - o.y); if (a > 10) zoom(at.current.k * (b / a)); }
    else if (photo) setView((v) => ({ ...v, x: v.x + now.x - old.x, y: v.y + now.y - old.y }));
    l.set(e.pointerId, now);
  };

  // ---- reading, again and again, until the number is sure ----
  const names = useCallback(() => { const st = state.current; return { d: [...new Set(st.items.flatMap((i) => i.drawings.map((d) => d.no)))], o: st.orders.map((o) => o.number) }; }, []);
  useEffect(() => {
    if (found || help !== null || (!photo && live !== "on")) return;
    let off = false; const votes = new Votes(), seenOrders = new Map<string, number>();
    setText(""); setMaybe([]); setOrders([]);
    const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const box = (): Box | null => {
      const el: Src = photo ?? video.current!, a = el.getBoundingClientRect(), f = frame.current!.getBoundingClientRect(), k = size.current.w / a.width;
      const x = Math.max(0, (f.left - a.left) * k), y = Math.max(0, (f.top - a.top) * k), r = Math.min(size.current.w, (f.right - a.left) * k), b = Math.min(size.current.h, (f.bottom - a.top) * k);
      return r - x > 20 && b - y > 10 ? { x, y, w: r - x, h: b - y } : null;
    };
    const check = (p: Probs, b: Box): boolean => {
      const n = names(), raw = textOf(p), l = match(raw, n.d); votes.add(l, p);
      for (const o of match(raw, n.o)) if (o.off === 0) seenOrders.set(o.no, (seenOrders.get(o.no) ?? 0) + 1);
      const line = raw.split("\n").map((x) => x.trim()).filter((x) => (x.match(/\d/g) ?? []).length >= 4).sort((x, y) => (y.match(/\d/g) ?? []).length - (x.match(/\d/g) ?? []).length)[0];
      if (line) setText(line.slice(0, 40));
      setMaybe(votes.maybe()); setOrders([...seenOrders].filter((x) => x[1] > 1).map((x) => x[0]));
      const sure = votes.sure();
      if (!sure) return false;
      navigator.vibrate?.(60); diag("scan", `Read ${sure.no}`, { photo: !!photo });
      setFound({ ...sure, order: [...seenOrders].sort((x, y) => y[1] - x[1])[0]?.[0], seen: picture(photo ?? video.current!, b) });
      return true;
    };
    const run = async () => {
      try { await reader(); } catch (e) { console.error(e); diagError("Scanner", e); if (!off) setWhy(t("camReader")); return; }
      if (off) return;
      setLoaded(true);
      if (photo) for (const way of FAR) for await (const r of look(photo, { x: 0, y: 0, w: photo.width, h: photo.height }, way, true)) {   // first the whole photo
        if (off || check(r.probs, r.at)) return;
        if (!match(textOf(r.probs), names().d).length) continue;
        for (const near of WAYS) if (near.light === way.light) for await (const q of look(photo, r.at, near)) if (off || check(q.probs, r.at)) return;   // the same place from close up
      }
      for (let n = 0; !off; n++) {
        const b = document.hidden || inDialog() ? null : box();
        if (!b) { await pause(300); continue; }
        for await (const r of look(photo ?? video.current!, b, WAYS[n % WAYS.length])) if (off || check(r.probs, b)) return;
        await pause(photo ? 250 : 40);
      }
    };
    void run().catch((e: unknown) => { console.error(e); diagError("Scanner", e); if (!off) setWhy(t("camReader")); });
    return () => { off = true; };
  }, [found, help, live, photo, names, t]);
  useEffect(() => rest, []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape" && !inDialog()) close(); };
    document.addEventListener("keydown", k); return () => document.removeEventListener("keydown", k);
  }, [close]);

  const take = async (f?: File) => {
    if (!f) return;
    try {
      const b = await createImageBitmap(f, { imageOrientation: "from-image" }), k = Math.min(1, 4000 / Math.max(b.width, b.height)), c = document.createElement("canvas");
      c.width = Math.round(b.width * k); c.height = Math.round(b.height * k); c.getContext("2d")!.drawImage(b, 0, 0, c.width, c.height); b.close();
      setWhy(""); setFound(null); setPhoto(c);
    } catch { setWhy(t("camPhotoBad")); }
  };
  const turn = () => { if (!photo) return; const c = document.createElement("canvas"), g = c.getContext("2d")!; c.width = photo.height; c.height = photo.width; g.translate(c.width, 0); g.rotate(Math.PI / 2); g.drawImage(photo, 0, 0); setPhoto(c); };
  const digits = typed.toLowerCase().replace(/[\s_.\-/]/g, ""), hits = digits.length < 3 ? [] : names().d.filter((n) => n.toLowerCase().replace(/[\s_.\-/]/g, "").includes(digits)).slice(0, 6);
  const pick = (no: string) => { diag("scan", `Typed ${typed}: ${no}`); const b = { x: 0, y: 0, w: size.current.w, h: size.current.h }, el = photo ?? video.current; setTyped(""); setFound({ no, seen: el && size.current.w > 1 && (photo || live === "on") ? picture(el, b) : "" }); };
  const { tree } = useSova(), looking = !!photo || live === "on";
  return (
    <section id="scan" role="dialog" aria-modal="true" aria-label={t("scan")}>
      <header><h2>{t("scan")}</h2><span className="sp" />{undo && found && <button className="btn" onClick={undo}>{t("undo")}</button>}<button className="btn" autoFocus onClick={close}>{t("close")}</button></header>
      <div className="lens2" ref={stage} onPointerDown={(e) => { if ((e.target as Element).closest("button,input,label")) return; e.currentTarget.setPointerCapture(e.pointerId); pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); }} onPointerMove={move} onPointerUp={(e) => pts.current.delete(e.pointerId)} onPointerCancel={(e) => pts.current.delete(e.pointerId)} onWheel={(e) => zoom(at.current.k * (e.deltaY < 0 ? 1.15 : 1 / 1.15))}>
        <video ref={video} playsInline muted hidden={!!photo || live === "off"} onLoadedMetadata={place} onResize={place} /><div ref={hold} />
        {looking && !found && help === null && <><div className="aim" ref={frame} /><p className="tip">{!loaded ? t("camLoading") : photo ? t("camPhotoHint") : t("camHint")}</p></>}
        {!looking && live === "wait" && <p className="tip">{t("camWait")}</p>}
        {!looking && live === "off" && <div className="noc"><p>{why}</p><p>{t("camPhotoToo")}</p></div>}
        {looking && why && <div className="noc"><p>{why}</p></div>}
      </div>
      {help !== null && <Find read={help} away={!!found} back={() => setHelp(null)} pick={(h) => setFound({ no: h.no, id: h.drawingId, pos: h.pos, order: h.order, seen: "" })} />}
      {!found && help === null && <div className="scb">
        {(maybe.length > 0 || orders.length > 0) && <div className="row"><b>{t("maybe")}</b>{maybe.map((n) => <button key={n} className="btn two-l" onClick={() => pick(n)}>{n}<small>{s.items.flatMap((i) => i.drawings).find((d) => d.no === n)?.name}</small></button>)}{orders.map((n) => <button key={n} className="btn" onClick={() => { const o = s.orders.find((x) => x.number === n); if (o) { tree(o.id); close(); } }}>{t("order")} {n}</button>)}</div>}
        {looking && loaded && <p className="sm" aria-live="off">{text ? t("reads", { x: text }) : t("readsNone")}</p>}
        <div className="row tight">
          <label className={`btn${looking ? "" : " main"}`}>{t(photo ? "otherPhoto" : "takePhoto")}<input type="file" accept="image/*" capture="environment" hidden onChange={(e) => { void take(e.target.files?.[0]); e.target.value = ""; }} /></label>
          {photo && <><button className="btn" onClick={turn}>{t("turnPhoto")}</button><button className="btn" onClick={() => { setPhoto(null); setLive("wait"); setWhy(""); }}>{t("camera")}</button></>}
          {torch !== null && !photo && <button className="btn" aria-pressed={torch} onClick={light}>{t("torch")}</button>}
          {looking && <input type="range" aria-label={t("zoomIn")} min={1} max={6} step={0.1} value={view.k} onChange={(e) => zoom(+e.target.value)} />}
        </div>
        <button className="btn wide" onClick={() => setHelp(maybe.length ? (match(text, names().d)[0] ? text.replace(/[^0-9A-Za-z?\-_./ ]/g, "").trim() : "") : "")}>{t("noNumber")}</button>
        <input type="search" value={typed} placeholder={t("typeNo")} aria-label={t("typeNo")} enterKeyHint="go" onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => { const one = hits.length === 1 ? hits[0] : hits.find((n) => n.toLowerCase() === typed.trim().toLowerCase()); if (e.key === "Enter" && one) pick(one); }} />
        {hits.length > 0 && <div className="row">{hits.map((n) => <button key={n} className="btn" onClick={() => pick(n)}>{n}</button>)}</div>}
        {digits.length >= 3 && !hits.length && <p className="sm">{t("noMatch")}</p>}
      </div>}
      {found && <Actions key={`${found.no}/${found.id}`} f={found} close={close} list={help !== null ? () => setFound(null) : undefined} again={() => { if (photo) { setPhoto(null); setLive("wait"); } setHelp(null); setFound(null); }} />}
    </section>
  );
}

/** what was read, small, to compare it with the number that was found */
function picture(el: Src, b: Box): string {
  const c = document.createElement("canvas"), k = Math.min(1, 640 / b.w); c.width = Math.max(1, Math.round(b.w * k)); c.height = Math.max(1, Math.round(b.h * k));
  c.getContext("2d")!.drawImage(el, b.x, b.y, b.w, b.h, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.8);
}

function Actions({ f, close, again, list }: { f: Found; close: () => void; again: () => void; list?: () => void }) {
  const { t, s } = useSova(), [one, setOne] = useState<number | null>(f.id ?? null);
  const l = s.items.flatMap((i) => i.drawings.filter((d) => d.no === f.no).map((d) => ({ i, d }))).sort((a, b) => +(orderOf(s, b.i).number === f.order) - +(orderOf(s, a.i).number === f.order));
  const x = l.length === 1 ? l[0] : l.find((y) => y.d.id === one);
  return (
    <div className="act">
      <div className="act-h">{f.seen && <img src={f.seen} alt={t("seen")} />}<div><h2>{f.no}</h2>{x && <p>{x.d.name}</p>}</div></div>
      {!l.length && <p>{t("goneDrawing")}</p>}
      {!x && l.length > 0 && <><p>{t("inOrders", { n: l.length })}</p><div className="list">{l.map(({ i, d }) => <button key={d.id} className="dwg" onClick={() => setOne(d.id)}><b>{orderOf(s, i).number} {orderOf(s, i).name}</b><span>{itemName(t, i)}</span><em>{place(t, s, i)}</em></button>)}</div></>}
      {x && <One i={x.i} d={x.d} pos={f.pos} close={close} />}
      <div className="row">{list && <button className="btn" onClick={list}>{t("backToFound")}</button>}<button className="btn main" onClick={again}>{t("scanNext")}</button>{x && l.length > 1 && <button className="btn" onClick={() => setOne(null)}>{t("otherOrder")}</button>}</div>
    </div>
  );
}
const place = (t: ReturnType<typeof useSova>["t"], s: ReturnType<typeof useSova>["s"], i: Item) => { const z = zoneOf(s, i), k = stageNow(s, i); return z ? zoneName(s, z) + (i.location ? `, ${i.location}` : "") : k && k !== "end" ? `✓ ${pName(t, s, k)}` : t("notStarted"); };

function One({ i, d, pos, close }: { i: Item; d: Drawing; pos?: string; close: () => void }) {
  const { t, s, can, act, open, fail, select, goTo, floor } = useSova(), o = orderOf(s, i), z = zoneOf(s, i), [x, setX] = useState<DrawingFull | null>(null), [cls, how] = itemState(t, s, i);
  useEffect(() => { let on = true; api<DrawingFull>("GET", `/drawings/${d.id}`).then((r) => { if (on) setX(r); }).catch(fail); return () => { on = false; }; }, [d.id, s, fail]);
  const num = (v: string) => v.replace(/^0+/, ""), p = pos ? x?.parts.find((y) => num(y.pos) === num(pos)) : undefined, left = x?.parts.filter((y) => "LSX".includes(y.kind) && !y.done) ?? [];
  return (
    <>
      <p><Prio o={o} /><b>{o.number}</b> {o.name}, {itemName(t, i)}</p>
      <p>{place(t, s, i)} · <span className={cls}>{how}</span></p>
      {p && <div className="part"><div><b>{t("partN", { p: p.pos })}</b> {p.name}{p.size && `, ${p.size}`}, {t("pieces", { n: p.qty })}<small className={p.done ? "good" : ""}>{p.kind === "N" ? t("kn.N") : p.done ? `✓ ${t(`kd.${p.kind}` as "kd.L")}` : t(`kn.${p.kind}` as "kn.L")}</small></div>{can && p.kind !== "N" && <button className="btn" onClick={() => void act("parts.done", { ids: [p.id], done: !p.done })}>{t(p.done ? "takeBack" : "markDone")}</button>}</div>}
      <Files ord={i.ordId} no={d.no} />
      {can && z && <StepButtons items={[i]} />}
      <SawnButton items={[i]} />
      {can && !d.ok && (left.length > 0 ? <button className="btn wide" onClick={() => void act("parts.done", { ids: left.map((y) => y.id), done: true })}>{t("markAll")} ({left.length})</button> : x && !x.bom && <button className="btn wide" onClick={() => void act("drawing.confirm", { id: d.id, on: true })}>{t("markComplete")}</button>)}
      <NextButtons items={[i]} />
      <SendTo items={[i]} />
      <div className="row"><button className="btn" onClick={() => open(<DrawingDialog id={d.id} />, true)}>{t("allParts")}</button><button className="btn" onClick={() => { floor(); if (z) goTo({ hall: z.hallId }); select(i.id); close(); }}>{t("showFloor")}</button></div>
    </>
  );
}
