import { useEffect, useRef, useState } from "react";
import type { Zone } from "./api";
import { Card, Who } from "./Bits";
import { useSova } from "./ctx";
import { ZoneDialog } from "./Dialogs";
import { Icon, Plan } from "./icons";
import { finds, inZone, isPark, orderOf, pName, STEPS, zoneOf } from "./logic";

type Box = Pick<Zone, "x" | "y" | "w" | "h">;
const css = (b: Box) => ({ left: `${b.x}%`, top: `${b.y}%`, width: `${b.w}%`, height: `${b.h}%` });

export function Floor({ edit, hot }: { edit: boolean; hot: number | null }) {
  const { s, t, act, sel, say } = useSova(), hall = useRef<HTMLDivElement>(null);
  const red = new Set(finds(t, s).filter((f) => f.zone && f.tone === "r").map((f) => f.zone));
  useEffect(() => { document.querySelector(`#hall [data-c="${sel}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" }); }, [sel]);
  return (
    <>
      {edit && <div className="row addz"><b>{t("addZone")}</b>{[...STEPS, "store", "out"].map((k) => <button key={k} className="btn" onClick={() => {
        const n = s.zones.filter((z) => z.kind === k).length;
        void act("zone.add", { kind: k, name: pName(t, k) + (n ? ` ${n + 1}` : "") }).then((ok) => { if (ok) say(t("zoneAdded")); });
      }}>{pName(t, k)}</button>)}</div>}
      <div id="hall" ref={hall} className={edit ? "editing" : ""}>
        {s.zones.map((z) => <ZoneBox key={z.id} z={z} edit={edit} red={red.has(z.id)} hot={hot === z.id} hall={hall} />)}
        {!edit && <Way />}
      </div>
    </>
  );
}

function ZoneBox({ z, edit, red, hot, hall }: { z: Zone; edit: boolean; red: boolean; hot: boolean; hall: React.RefObject<HTMLDivElement | null> }) {
  const { s, t, can, act, open } = useSova(), [box, setBox] = useState<Box | null>(null), [name, setName] = useState(z.name), its = inZone(s, z);
  useEffect(() => { setBox(null); setName(z.name); }, [z]);
  const grab = (e: React.PointerEvent<HTMLElement>) => {
    if (!edit || (e.target as Element).closest("input,.del")) return;
    e.preventDefault();
    const size = !!(e.target as Element).closest(".grip"), r = hall.current!.getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY;
    let b: Box = { x: z.x, y: z.y, w: z.w, h: z.h };
    const half = (v: number) => Math.round(v * 2) / 2, lim = (v: number, a: number, c: number) => Math.min(c, Math.max(a, v));
    const move = (m: PointerEvent) => {
      const dx = half(((m.clientX - x0) / r.width) * 100), dy = half(((m.clientY - y0) / r.height) * 100);
      b = size ? { ...b, w: lim(z.w + dx, 12, 100 - z.x), h: lim(z.h + dy, 14, 100 - z.y) } : { ...b, x: lim(z.x + dx, 0, 100 - z.w), y: lim(z.y + dy, 0, 100 - z.h) };
      setBox(b);
    };
    const up = () => {
      removeEventListener("pointermove", move); removeEventListener("pointerup", up); removeEventListener("pointercancel", up);
      if (b.x !== z.x || b.y !== z.y || b.w !== z.w || b.h !== z.h) void act("zone.set", { id: z.id, ...b }).then((ok) => { if (!ok) setBox(null); });
    };
    addEventListener("pointermove", move); addEventListener("pointerup", up); addEventListener("pointercancel", up);
  };
  return (
    <section className={`zone${red ? " hot" : ""}${z.stop ? " off" : ""}${hot ? " over" : ""}`} data-z={z.id} style={css(box ?? z)} onPointerDown={grab} aria-label={z.name}>
      <Plan n={z.kind} />
      <header><Icon n={z.kind} />
        {edit ? <><input value={name} maxLength={60} aria-label={t("name")} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
          onBlur={() => { if (name.trim() && name.trim() !== z.name) void act("zone.set", { id: z.id, name }); else setName(z.name); }} />
          <button className="del" aria-label={t("deleteZone", { z: z.name })} onClick={() => void act("zone.delete", { id: z.id })}>✕</button></>
          : <><button className="zn" disabled={!can} onClick={() => open(<ZoneDialog z={z} />)}><h3>{z.name}</h3></button><span className="load">{its.length || ""}</span></>}
      </header>
      {z.stop && !edit && <button className="stop" disabled={!can} onClick={() => open(<ZoneDialog z={z} />)}>{t(`st.${z.stop}` as "st.fault")}{z.note && `: ${z.note}`}</button>}
      <div className="ppl">{s.people.filter((p) => p.zoneId === z.id).map((p) => <Who key={p.id} p={p} />)}</div>
      <div className="cards">{its.map((i) => <Card key={i.id} i={i} />)}</div>
      {edit && <span className="grip" />}
    </section>
  );
}

/** The way the chosen card still has to go. */
function Way() {
  const { s, sel } = useSova(), i = s.items.find((x) => x.id === sel);
  if (!i) return null;
  const at = zoneOf(s, i), park = isPark(at?.kind), next = i.route.findIndex((k) => !i.done[k]);
  const from = at && !park ? i.route.indexOf(at.kind) + 1 : next < 0 ? i.route.length : next;
  const zs = [...(at ? [at] : []), ...i.route.slice(from).map((k) => s.zones.filter((z) => z.kind === k && !z.stop).sort((a, b) => inZone(s, a).length - inZone(s, b).length)[0]).filter(Boolean)];
  const p = zs.map((z) => [(z.x + z.w / 2) * 10, (z.y + z.h / 2) * 10]), c = orderOf(s, i).color;
  return (
    <svg id="way" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">
      <polyline points={p.join(" ")} fill="none" stroke={c} strokeWidth={5} strokeDasharray="11 8" strokeLinejoin="round" opacity={0.5} vectorEffect="non-scaling-stroke" />
      {p.map((q, n) => <path key={n} d={`M${q.join(" ")}l.01 0`} stroke={c} strokeWidth={15} strokeLinecap="round" opacity={0.6} vectorEffect="non-scaling-stroke" />)}
    </svg>
  );
}
