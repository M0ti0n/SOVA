// The floor on three levels, like zooming a map: all buildings, the floor of one building, one work zone.
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import type { Hall, Item, Zone } from "./api";
import { Card, Prio, Progress, StepButtons, Who } from "./Bits";
import { useSova } from "./ctx";
import { DrawingDialog, ZoneDialog } from "./Dialogs";
import { Icon, Plan } from "./icons";
import { finds, hallOf, here, inZone, isPark, itemName, okN, orderOf, partsD, partsN, pName, progress, STEPS, zoneOf, type Place } from "./logic";

type Box = Pick<Zone, "x" | "y" | "w" | "h">;
const css = (b: Box) => ({ left: `${b.x}%`, top: `${b.y}%`, width: `${b.w}%`, height: `${b.h}%` });
const deep = (p: Place) => (p.zone ? 2 : p.hall ? 1 : 0);
const mid = (b: Box) => `${b.x + b.w / 2}% ${b.y + b.h / 2}%`;

export function Floor({ edit, hot }: { edit: boolean; hot: number | null }) {
  const { s, t, act, sel, say, place, goTo } = useSova(), was = useRef(place), zoom = useRef({ how: "", from: "50% 50%" });
  const hall = s.halls.find((h) => h.id === place.hall), zone = s.zones.find((z) => z.id === place.zone);
  const red = new Set(finds(t, s).filter((f) => f.zone && f.tone === "r").map((f) => f.zone!));
  // the new level grows out of the box that was opened, or shrinks back into it
  const key = `${place.hall ?? ""}-${place.zone ?? ""}`, old = was.current;
  if (`${old.hall ?? ""}-${old.zone ?? ""}` !== key) {
    const a = deep(old), b = deep(place), box = b > a ? (b === 2 && a === 1 ? zone : hall) : a === 2 && b === 1 ? s.zones.find((z) => z.id === old.zone) : s.halls.find((h) => h.id === old.hall);
    zoom.current = { how: b > a ? "in" : b < a ? "out" : "", from: box ? mid(box) : "50% 50%" };
    was.current = place;
  }
  useEffect(() => { document.getElementById("scroll")?.scrollTo(0, 0); }, [key]);
  useEffect(() => { document.querySelector(`.stage [data-c="${sel}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" }); }, [sel, key]);
  useZoom(place, goTo, !edit);
  const up: Place | null = zone ? { hall: zone.hallId } : hall ? {} : null;
  return (
    <>
      <nav className="lvl" aria-label={t("levels")}>
        <button className="btn sm_" disabled={!up} onClick={() => up && goTo(up)}><Icon n="zoomout" />{t("levelUp")}</button>
        <button className="cr" data-go="site" aria-current={!hall ? "page" : undefined} onClick={() => goTo({})}><Icon n="site" />{t("allHalls")}</button>
        {hall && <><i>›</i><button className="cr" data-go={`h${hall.id}`} aria-current={!zone ? "page" : undefined} onClick={() => goTo({ hall: hall.id })}><Icon n="floor" />{hall.name}</button></>}
        {zone && <><i>›</i><button className="cr" aria-current="page"><Icon n={zone.kind} />{zone.name}</button></>}
      </nav>
      {edit && !hall && <form className="row addz" onSubmit={(e) => { e.preventDefault(); const f = e.currentTarget, name = String(new FormData(f).get("name")); void act("hall.add", { name }).then((ok) => { if (ok) { f.reset(); say(t("hallAdded")); } }); }}>
        <input name="name" required maxLength={60} placeholder={t("newHall")} aria-label={t("newHall")} /><button className="btn">+ {t("addHall")}</button></form>}
      {edit && hall && !zone && <div className="row addz"><b>{t("addZone")}</b>{[...STEPS, "store", "out"].map((k) => <button key={k} className="btn" onClick={() => {
        const n = s.zones.filter((z) => z.kind === k).length;
        void act("zone.add", { hallId: hall.id, kind: k, name: pName(t, k) + (n ? ` ${n + 1}` : "") }).then((ok) => { if (ok) say(t("zoneAdded")); });
      }}>{pName(t, k)}</button>)}</div>}
      <div id="scroll"><div className="stage"><div key={key} className={`grow ${zoom.current.how}`} style={{ transformOrigin: zoom.current.from }}>
        {zone ? <ZoneView z={zone} /> : hall ? <HallView h={hall} edit={edit} red={red} hot={hot} /> : <Site edit={edit} red={red} hot={hot} />}
      </div></div></div>
    </>
  );
}

/** The wheel and two fingers change the level, as on a map. Where something scrolls under the pointer, the wheel scrolls it (Ctrl always zooms). */
function useZoom(place: Place, goTo: (p: Place) => void, on: boolean) {
  const now = useRef({ place, goTo });
  now.current = { place, goTo };
  useEffect(() => {
    const main = document.getElementById("scroll");
    if (!main || !on) return;
    const step = (dir: number, x: number, y: number) => {
      const p = now.current.place;
      if (dir < 0) { if (p.hall) now.current.goTo(p.zone ? { hall: p.hall } : {}); return; }
      if (p.zone) return;
      const at = document.elementFromPoint(x, y), z = at?.closest<HTMLElement>("[data-z]")?.dataset.z, h = at?.closest<HTMLElement>(".bld")?.dataset.go;
      if (p.hall) { if (z) now.current.goTo({ hall: p.hall, zone: +z }); } else if (h) now.current.goTo({ hall: +h.slice(1) });
    };
    const scrolls = (e: Element | null) => { for (let x = e; x; x = x === main ? null : x.parentElement) if (x.scrollHeight > x.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(x).overflowY)) return true; return false; };
    let last = 0, sum = 0;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && scrolls(e.target as Element)) return;
      e.preventDefault();
      if (e.timeStamp - last < 350 && sum === 0) { last = e.timeStamp; return; }   // the rest of a turn that already changed the level
      if (e.timeStamp - last > 350) sum = 0;
      last = e.timeStamp; sum += e.deltaMode ? e.deltaY * 30 : e.deltaY;
      if (Math.abs(sum) >= (e.ctrlKey ? 12 : 60)) { step(-Math.sign(sum), e.clientX, e.clientY); sum = 0; }
    };
    let d0 = 0;
    const span = (e: TouchEvent) => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
    const start = (e: TouchEvent) => { d0 = e.touches.length === 2 ? span(e) : 0; };
    const pinch = (e: TouchEvent) => {
      if (e.touches.length !== 2) return;
      if (e.cancelable) e.preventDefault();
      if (!d0) return;
      const r = span(e) / d0;
      if (r > 1.35 || r < 0.74) { d0 = 0; step(r > 1 ? 1 : -1, (e.touches[0].clientX + e.touches[1].clientX) / 2, (e.touches[0].clientY + e.touches[1].clientY) / 2); }
    };
    main.addEventListener("wheel", wheel, { passive: false });
    main.addEventListener("touchstart", start, { passive: true });
    main.addEventListener("touchmove", pinch, { passive: false });
    return () => { main.removeEventListener("wheel", wheel); main.removeEventListener("touchstart", start); main.removeEventListener("touchmove", pinch); };
  }, [on]);
}

/** Moving and resizing a box while the floor is edited. */
function useBox(b: Box, edit: boolean, area: RefObject<HTMLDivElement | null>, min: [number, number], save: (b: Box) => Promise<boolean>) {
  const [box, setBox] = useState<Box | null>(null);
  useEffect(() => setBox(null), [b]);
  const grab = (e: React.PointerEvent<HTMLElement>) => {
    if (!edit || (e.target as Element).closest("input,select,.del,.zn")) return;
    e.preventDefault();
    const size = !!(e.target as Element).closest(".grip"), r = area.current!.getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY;
    let n: Box = { x: b.x, y: b.y, w: b.w, h: b.h };
    const half = (v: number) => Math.round(v * 2) / 2, lim = (v: number, a: number, c: number) => Math.min(c, Math.max(a, v));
    const move = (m: PointerEvent) => {
      const dx = half(((m.clientX - x0) / r.width) * 100), dy = half(((m.clientY - y0) / r.height) * 100);
      n = size ? { ...n, w: lim(b.w + dx, min[0], 100 - b.x), h: lim(b.h + dy, min[1], 100 - b.y) } : { ...n, x: lim(b.x + dx, 0, 100 - b.w), y: lim(b.y + dy, 0, 100 - b.h) };
      setBox(n);
    };
    const up = () => {
      removeEventListener("pointermove", move); removeEventListener("pointerup", up); removeEventListener("pointercancel", up);
      if (n.x !== b.x || n.y !== b.y || n.w !== b.w || n.h !== b.h) void save(n).then((ok) => { if (!ok) setBox(null); });
    };
    addEventListener("pointermove", move); addEventListener("pointerup", up); addEventListener("pointercancel", up);
  };
  return { style: css(box ?? b), onPointerDown: grab };
}

function NameInput({ name, save }: { name: string; save: (v: string) => void }) {
  const { t } = useSova(), [v, setV] = useState(name);
  useEffect(() => setV(name), [name]);
  return <input value={v} maxLength={60} aria-label={t("name")} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} onBlur={() => { if (v.trim() && v.trim() !== name) save(v); else setV(name); }} />;
}

// ---- level 1: all buildings --------------------------------------------------------------------------------------------
function Site({ edit, red, hot }: { edit: boolean; red: Set<number>; hot: number | null }) {
  const { s } = useSova(), site = useRef<HTMLDivElement>(null);
  return (
    <div id="site" ref={site} className={edit ? "editing" : ""}>
      {s.halls.map((h) => <Building key={h.id} h={h} edit={edit} red={red} hot={hot} site={site} />)}
      {!edit && <Way at={(z) => { const h = hallOf(s, z); return [h.x + ((z.x + z.w / 2) * h.w) / 100, h.y + ((z.y + z.h / 2) * h.h) / 100]; }} />}
    </div>
  );
}

function Building({ h, edit, red, hot, site }: { h: Hall; edit: boolean; red: Set<number>; hot: number | null; site: RefObject<HTMLDivElement | null> }) {
  const { s, t, act, sel, goTo } = useSova(), box = useBox(h, edit, site, [14, 14], (b) => act("hall.set", { id: h.id, ...b }));
  const zs = s.zones.filter((z) => z.hallId === h.id), n = zs.reduce((a, z) => a + inZone(s, z).length, 0), m = zs.reduce((a, z) => a + here(s, z).length, 0), bad = zs.filter((z) => red.has(z.id)).length;
  return (
    <section className={`bld${bad ? " hot" : ""}`} data-go={`h${h.id}`} aria-label={h.name} {...box} onClick={(e) => { if (!edit && !(e.target as Element).closest("button")) goTo({ hall: h.id }); }}>
      <header>{edit ? <><NameInput name={h.name} save={(name) => void act("hall.set", { id: h.id, name })} /><button className="del" aria-label={t("deleteHall", { h: h.name })} onClick={() => void act("hall.delete", { id: h.id })}>✕</button></>
        : <><button className="zn" onClick={() => goTo({ hall: h.id })}><h3>{h.name}</h3></button><small>{t("hallSum", { n, m })}</small>{bad > 0 && <b className="badge" title={t("watch")}>{bad}</b>}</>}</header>
      <div className="mini">{zs.map((z) => {
        const its = inZone(s, z);
        return (
          <div key={z.id} className={`mz${red.has(z.id) || z.stop ? " hot" : ""}${hot === z.id ? " over" : ""}${its.some((i) => i.id === sel) ? " sel" : ""}`} data-z={edit ? undefined : z.id} style={css(z)} title={z.name}>
            <span><Icon n={z.kind} /><em>{z.name}</em>{its.length > 0 && <b>{its.length}</b>}</span>
            <div>{its.slice(0, 24).map((i) => <u key={i.id} className={i.id === sel ? "sel" : ""} style={{ background: orderOf(s, i).color }} />)}</div>
          </div>);
      })}</div>
      {edit && <span className="grip" />}
    </section>
  );
}

// ---- level 2: the floor of a building ----------------------------------------------------------------------------------
function HallView({ h, edit, red, hot }: { h: Hall; edit: boolean; red: Set<number>; hot: number | null }) {
  const { s, t } = useSova(), hall = useRef<HTMLDivElement>(null), zs = s.zones.filter((z) => z.hallId === h.id);
  return (
    <div id="hall" ref={hall} className={edit ? "editing" : ""}>
      {zs.map((z) => <ZoneBox key={z.id} z={z} edit={edit} red={red.has(z.id)} hot={hot === z.id} hall={hall} />)}
      {!zs.length && <p className="none">{t(edit ? "hallEmptyEdit" : "hallEmpty")}</p>}
      {!edit && <Way at={(z) => (z.hallId === h.id ? [z.x + z.w / 2, z.y + z.h / 2] : null)} />}
    </div>
  );
}

function StopBar({ z }: { z: Zone }) {
  const { t, can, open } = useSova();
  return z.stop ? <button className="stop" disabled={!can} onClick={() => open(<ZoneDialog z={z} />)}>{t(`st.${z.stop}` as "st.fault")}{z.note && `: ${z.note}`}</button> : null;
}

function ZoneBox({ z, edit, red, hot, hall }: { z: Zone; edit: boolean; red: boolean; hot: boolean; hall: RefObject<HTMLDivElement | null> }) {
  const { s, t, act, goTo } = useSova(), its = inZone(s, z), box = useBox(z, edit, hall, [12, 14], (b) => act("zone.set", { id: z.id, ...b })), into = () => goTo({ hall: z.hallId, zone: z.id });
  return (
    <section className={`zone${red ? " hot" : ""}${z.stop ? " off" : ""}${hot ? " over" : ""}`} data-z={z.id} {...box} aria-label={z.name} onClick={(e) => { if (!edit && !(e.target as Element).closest("button")) into(); }}>
      <Plan n={z.kind} />
      <header><Icon n={z.kind} />
        {edit ? <><NameInput name={z.name} save={(name) => void act("zone.set", { id: z.id, name })} />
          <button className="del" aria-label={t("deleteZone", { z: z.name })} onClick={() => void act("zone.delete", { id: z.id })}>✕</button></>
          : <><button className="zn" onClick={into}><h3>{z.name}</h3></button><span className="load">{its.length || ""}</span></>}
      </header>
      {edit && s.halls.length > 1 && <select className="toh" aria-label={t("hallOf", { z: z.name })} value={z.hallId} onChange={(e) => void act("zone.set", { id: z.id, hallId: +e.target.value })}>{s.halls.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</select>}
      {!edit && <StopBar z={z} />}
      <div className="ppl">{s.people.filter((p) => p.zoneId === z.id).map((p) => <Who key={p.id} p={p} />)}</div>
      <div className="cards">{its.map((i) => <Card key={i.id} i={i} />)}</div>
      {edit && <span className="grip" />}
    </section>
  );
}

// ---- level 3: one work zone --------------------------------------------------------------------------------------------
function ZoneView({ z }: { z: Zone }) {
  const { s, t, can, open } = useSova(), its = inZone(s, z), who = s.people.filter((p) => p.zoneId === z.id);
  const near = s.zones.filter((x) => x.hallId === z.hallId);
  return (
    <section id="zone" className={z.stop ? "off" : ""} data-z={z.id} aria-label={z.name}>
      <header><Icon n={z.kind} /><h2>{z.name}</h2><span className="load">{t("nCards", { n: its.length })}</span>
        {can && <button className="btn" onClick={() => open(<ZoneDialog z={z} />)}>{t("zoneState")}: {t(z.stop ? (`st.${z.stop}` as "st.fault") : "zoneWorks")}</button>}
        <Jump z={z} near={near} /></header>
      <StopBar z={z} />
      <div className="ppl">{who.map((p) => <Who key={p.id} p={p} />)}{!who.length && <span className="sm">{t(can ? "nobodyDrag" : "nobody")}</span>}</div>
      {its.length ? <div className="bigs">{its.map((i) => <Big key={i.id} i={i} z={z} />)}</div> : <p className="none">{t("zoneEmpty")}</p>}
    </section>
  );
}

/** To the zone beside this one, without going out first. */
function Jump({ z, near }: { z: Zone; near: Zone[] }) {
  const { t, goTo } = useSova(), at = near.findIndex((x) => x.id === z.id), to = (n: number): Zone => near[(at + n + near.length) % near.length];
  if (near.length < 2) return null;
  const b = (n: number, c: string, l: string): ReactNode => <button className="btn" aria-label={`${l}: ${to(n).name}`} title={to(n).name} onClick={() => goTo({ hall: z.hallId, zone: to(n).id })}>{c}</button>;
  return <span className="jump">{b(-1, "‹", t("prevZone"))}{b(1, "›", t("nextZone"))}</span>;
}

function Big({ i, z }: { i: Item; z: Zone }) {
  const { s, t, open, sel } = useSova(), o = orderOf(s, i), left = i.drawings.filter((d) => !d.ok).length;
  return (
    <article className={`big${sel === i.id ? " sel" : ""}`} style={{ "--c": o.color } as React.CSSProperties}>
      <Card i={i} />
      <p><Prio o={o} /><b>{o.number}</b> {o.name}{o.customer && `, ${o.customer}`}</p>
      <Progress x={progress(i, z.kind)} color={o.color} />
      <div className="cn"><span>{t("parts")} <b>{partsD(i)}/{partsN(i)}</b></span><span>{t("drawings")} <b>{okN(i)}/{i.drawings.length}</b></span>{left > 0 && !isPark(z.kind) && <span>{t("openDrawings", { n: left })}</span>}</div>
      <div className="chips">{i.drawings.map((d) => <button key={d.id} className={d.ok ? "ok" : ""} title={d.name} aria-label={`${itemName(t, i)}: ${d.no}`} onClick={() => open(<DrawingDialog id={d.id} />, true)}>{d.ok && "✓ "}{d.no}</button>)}</div>
      <StepButtons i={i} />
    </article>
  );
}

/** The way the chosen card still has to go; at: where a zone is on this level [%], null when it is not on it. */
function Way({ at: xy }: { at: (z: Zone) => [number, number] | null }) {
  const { s, sel } = useSova(), i = s.items.find((x) => x.id === sel);
  if (!i) return null;
  const at = zoneOf(s, i), park = isPark(at?.kind), next = i.route.findIndex((k) => !i.done[k]);
  const from = at && !park ? i.route.indexOf(at.kind) + 1 : next < 0 ? i.route.length : next;
  // the least busy zone of each step, in the same building when there is one
  const far = (z: Zone) => (at && z.hallId !== at.hallId ? 1 : 0);
  const zs = [...(at ? [at] : []), ...i.route.slice(from).map((k) => s.zones.filter((z) => z.kind === k && !z.stop).sort((a, b) => far(a) - far(b) || inZone(s, a).length - inZone(s, b).length)[0]).filter(Boolean)];
  const p = zs.map(xy).filter((q) => q !== null).map(([x, y]) => [x * 10, y * 10]), c = orderOf(s, i).color;
  return (
    <svg id="way" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">
      <polyline points={p.join(" ")} fill="none" stroke={c} strokeWidth={5} strokeDasharray="11 8" strokeLinejoin="round" opacity={0.5} vectorEffect="non-scaling-stroke" />
      {p.map((q, n) => <path key={n} d={`M${q.join(" ")}l.01 0`} stroke={c} strokeWidth={15} strokeLinecap="round" opacity={0.6} vectorEffect="non-scaling-stroke" />)}
    </svg>
  );
}
