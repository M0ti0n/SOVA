import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { api, ApiError, type DrawingFull, type Item, type KosOrder, type Order, type Person, type Zone } from "./api";
import { Proposals } from "./Bits";
import { errorText, useSova } from "./ctx";
import { facts, gzText, isBuilt, itemName, itemsOf, nr, orderOf, pName, stageOf, when, zoneName, zoneOf } from "./logic";
import { isStep } from "./draw/sheet";

export const link = (u: string) => (/^https?:\/\//.test(u) ? u : undefined);

/** A small form in a window: Save closes it when the server agreed. */
export function Form({ title, children, save, ok }: { title: string; children: ReactNode; save: () => Promise<boolean>; ok?: string }) {
  const { t, close } = useSova(), [busy, setBusy] = useState(false);
  const go = async (e: FormEvent) => { e.preventDefault(); setBusy(true); if (await save()) close(); else setBusy(false); };
  return <form onSubmit={(e) => void go(e)}><h2>{title}</h2>{children}<div className="row"><button className="btn main" disabled={busy}>{ok ?? t("save")}</button><button type="button" className="btn" onClick={close}>{t("cancel")}</button></div></form>;
}

export function PersonDialog({ p }: { p: Person }) {
  const { t, act, s, ask } = useSova(), [name, setName] = useState(p.name), [kind, setKind] = useState(p.absKind ?? ""), [from, setFrom] = useState(p.absFrom ?? s.today), [to, setTo] = useState(p.absTo ?? "");
  return (
    <Form title={p.name} save={async () => {
      if (name.trim() !== p.name && !(await act("person.rename", { id: p.id, name }))) return false;
      const same = kind === (p.absKind ?? "") && (!kind || (from === p.absFrom && to === (p.absTo ?? "")));
      return same || act("person.absence", { id: p.id, kind, from: from || s.today, to });
    }}>
      <label>{t("name")}<input value={name} maxLength={60} required onChange={(e) => setName(e.target.value)} /></label>
      <label>{t("absence")}<select value={kind} onChange={(e) => setKind(e.target.value)}><option value="">{t("none")}</option><option value="vacation">{t("vacation")}</option><option value="absent">{t("absent")}</option></select></label>
      {kind && <div className="cols"><label>{t("from")}<input type="date" value={from} required onChange={(e) => setFrom(e.target.value)} /></label><label>{t("to")}<input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></label></div>}
      <button type="button" className="lnk bad" onClick={() => ask(t("removePersonQ", { n: p.name }), "", [[t("remove"), () => void act("person.delete", { id: p.id })], [t("cancel"), () => {}]])}>{t("removePerson")}</button>
    </Form>
  );
}

export function ZoneDialog({ z }: { z: Zone }) {
  const { t, s, act } = useSova(), [stop, setStop] = useState(z.stop ?? ""), [note, setNote] = useState(z.note), [cap, setCap] = useState(z.capacity === null ? "" : String(z.capacity)), st = stageOf(s, z.kind);
  return (
    <Form title={z.name} save={async () => (cap === (z.capacity === null ? "" : String(z.capacity)) || (await act("zone.set", { id: z.id, capacity: cap ? +cap : null }))) && ((stop === (z.stop ?? "") && note === z.note) || act("zone.stop", { id: z.id, stop, note }))}>
      <label>{t("zoneState")}<select value={stop} onChange={(e) => setStop(e.target.value)}><option value="">{t("zoneWorks")}</option>{(["fault", "material", "people", "service", "other"] as const).map((k) => <option key={k} value={k}>{t(`st.${k}`)}</option>)}</select></label>
      {stop && <label>{t("note")}<input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} /></label>}
      <label>{t(st?.whole ? "capacitySklop" : "capacity")}<input type="number" inputMode="numeric" min={1} max={9999} value={cap} placeholder={t("noLimit")} onChange={(e) => setCap(e.target.value)} /></label>
      <p className="sm">{t("capacityHint")}</p>
    </Form>
  );
}

/** Where these drawings are, in storage or outside. With "to" they go there first. */
export function PlaceDialog({ ids, z, to }: { ids: number[]; z: Zone; to?: boolean }) {
  const { t, s, act } = useSova(), l = s.items.filter((i) => ids.includes(i.id)), [v, setV] = useState(to ? "" : (l[0]?.location ?? "")), out = z.kind === "out";
  if (!l.length) return null;
  return (
    <Form title={t(out ? "whereOut" : "whereStored")} save={() => (to ? act("item.move", { ids, zoneId: z.id, location: v }) : act("item.place", { ids, location: v }))}>
      <p>{orderOf(s, l[0]).number} {itemName(t, l[0])}, {l.length === 1 ? l[0].drawings[0]?.no : t("nDrawings", { n: l.length })} → {z.name}</p>
      <label>{t(out ? "companyWork" : "location")}<input autoFocus value={v} maxLength={120} placeholder={t(out ? "outPh" : "locPh")} onChange={(e) => setV(e.target.value)} /></label>
    </Form>
  );
}

export function RouteDialog({ items: l, now }: { items: Item[]; now?: string }) {
  const { t, s, act } = useSova(), [r, setR] = useState(() => l[0].route.filter((k) => l.every((i) => i.route.includes(k)))), own = l.length === 1 ? l[0].route : [];
  // a drawing keeps the order of the stages it has now; a new one goes to its usual place
  const list = [...own];
  for (const x of s.stages) if (!list.includes(x.key)) { const at = list.findIndex((k) => nr(s, k) > nr(s, x.key)); list.splice(at < 0 ? list.length : at, 0, x.key); }
  return (
    <Form title={t("route")} save={() => act("item.route", { ids: l.map((i) => i.id), route: list.filter((k) => r.includes(k)) })}>
      <p>{l.length === 1 ? l[0].drawings[0]?.no : t("routeFor", { n: l.length })}</p><p className="sm">{t("routeHint")}</p>
      {list.map((k) => { const n = l.filter((i) => i.route.includes(k)).length; return <label key={k} className="chk"><input type="checkbox" checked={r.includes(k)} disabled={k === now} onChange={(e) => setR(e.target.checked ? [...r, k] : r.filter((x) => x !== k))} />{pName(t, s, k)}{n > 0 && n < l.length && <small>{t("nowHave", { a: n, b: l.length })}</small>}</label>; })}
    </Form>
  );
}

interface OrderFiles { folder: boolean; files: { name: string; kind: string; marks: number }[]; of: Record<string, string[]>; /** 3D models by the number of their drawing */ models: Record<string, string[]>; missing: string[]; other: string[] }
/** The drawing files of an order; of one drawing when its number is given. */
export function Files({ ord, no }: { ord: number; no?: string }) {
  const { t, s, me, view, seek } = useSova(), [r, setR] = useState<OrderFiles | string | null>(null);
  useEffect(() => { let on = true; api<OrderFiles>("GET", `/orders/${ord}/files`).then((x) => { if (on) setR(x); }).catch((e: unknown) => { if (on) setR(e instanceof ApiError && e.code === "drawingsNotSet" ? (me.role === "admin" ? t("drawingsNotSetAdmin") : "") : errorText(e)); }); return () => { on = false; }; }, [ord, t, me.role]);
  if (r === null) return <p className="sm">{t("readingFiles")}</p>;
  if (typeof r === "string") return r ? <p className="sm">{r}</p> : null;
  // not in the order: perhaps somewhere else on the file server
  const elsewhere = no !== undefined && s.sokol && <div className="row"><button type="button" className="btn" onClick={() => seek(no)}>{t("seekSokol")}</button></div>;
  if (!r.folder) return <><p className="sm">{t("noFolder")}</p>{elsewhere}</>;
  const marks = (n: string) => r.files.find((f) => f.name === n)?.marks ?? 0;
  const list = (names: string[], main: boolean) => <div className="row">{names.slice(0, 30).map((n, i) => <button key={n} type="button" className={`btn${main && !i ? " main" : ""}`} onClick={() => view(ord, n)}>{main && !i ? t("openDrawing") + ": " : ""}{n}{marks(n) > 0 && ` · ${t("nMarks", { n: marks(n) })}`}</button>)}</div>;
  const models = (names: string[]) => names.length > 0 && <div className="row">{names.slice(0, 30).map((n) => <button key={n} type="button" className="btn" onClick={() => view(ord, n)}>3D: {n}</button>)}</div>;
  if (no !== undefined) return <>{r.of[no]?.length ? list(r.of[no], true) : <><p className="bad">{t("noFile")}</p>{elsewhere}</>}{models(r.models[no] ?? [])}</>;
  const loose = r.other.filter(isStep), other = r.other.filter((n) => !isStep(n));
  return <>{r.missing.length > 0 && <p className="bad">{t("filesMissing", { l: r.missing.join(", ") })}</p>}{loose.length > 0 && <><p className="sm">{t("models3d")}</p>{models(loose)}</>}{other.length > 0 && <><p className="sm">{t("filesOther")}</p>{list(other, false)}</>}{!r.missing.length && <p className="good">{t("filesAll")}</p>}</>;
}

export function OrderDialog({ o: o0 }: { o: Order }) {
  const { t, s, can, act, close, ask, say, fail, reload, tree } = useSova(), o = s.orders.find((x) => x.id === o0.id), [busy, setBusy] = useState(false);
  if (!o) return null;
  const refresh = async () => {
    setBusy(true);
    try { say(t("refreshed", await api<Record<string, number>>("POST", `/orders/${o.id}/refresh`, {}))); await reload(); close(); } catch (e) { fail(e); setBusy(false); }
  };
  const set = (p: Record<string, unknown>) => void act("order.set", { id: o.id, ...p });
  return (
    <div className="form">
      <h2>{o.number} {o.name}</h2>
      {o.customer && <p>{o.customer}</p>}
      <label>{t("priority")}<select disabled={!can} value={o.priority} onChange={(e) => set({ priority: +e.target.value })}><option value={0}>{t("none")}</option>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}{n === 5 ? ` (${t("first")})` : ""}</option>)}</select></label>
      {itemsOf(s, o).some((i) => isBuilt(s, i)) && <><label>{t("whenWelded")}<select disabled={!can} value={o.delivery} onChange={(e) => set({ delivery: e.target.value })}>{(["open", "asm", "weld"] as const).map((k) => <option key={k} value={k}>{t(`dl.${k}`)}</option>)}</select></label><p className="sm">{facts(t, s, o)}</p></>}
      {o.delivery === "asm" && <label className="chk"><input type="checkbox" disabled={!can} checked={o.hwReminder} onChange={(e) => set({ hwReminder: e.target.checked })} />{t("hwRemind")}</label>}
      <label>{t("due")}<input type="date" disabled={!can} defaultValue={o.due ?? ""} onBlur={(e) => { if (e.target.value !== (o.due ?? "")) set({ due: e.target.value }); }} /></label>
      <div className="grp">{t("filesTitle")}</div>
      <Files ord={o.id} />
      {o.kosChange && <p className="info"><b>{t("kosChanged")}.</b> {t(o.kosChange.added + o.kosChange.removed + o.kosChange.changed ? "kosWhat" : "kosHead", o.kosChange)}{o.kosChange.removed > 0 && <> <b>{t("kosGone")}</b></>}</p>}
      <p className="sm">{t("synced", { t: when(o.syncedAt) })}{link(o.url) && <> · <a href={link(o.url)} target="_blank" rel="noreferrer">{t("openKos")}</a></>}</p>
      <div className="row"><button className="btn main" onClick={close}>{t("close")}</button><button className="btn" onClick={() => { close(); tree(o.id); }}>{t("treePrint")}</button>
        {can && <><button className="btn" disabled={busy} onClick={() => void refresh()}>{t(busy ? "reading" : "refreshKos")}</button>
          <button className="lnk bad" onClick={() => ask(t("archiveQ", { o: o.number }), t("archiveT"), [[t("archive"), () => void act("order.archive", { id: o.id })], [t("cancel"), () => {}]])}>{t("archive")}</button></>}</div>
    </div>
  );
}

export function AddOrderDialog() {
  const { t, fail, say, reload } = useSova(), [q, setQ] = useState(""), [r, setR] = useState<{ found: number; orders: KosOrder[] } | null>(null), [busy, setBusy] = useState<number | null>(null), [bad, setBad] = useState(""), [again, setAgain] = useState(0), last = useRef(0);
  useEffect(() => {
    const n = ++last.current, h = setTimeout(() => {
      api<{ found: number; orders: KosOrder[] }>("GET", `/kos/orders?q=${encodeURIComponent(q)}`).then((x) => { if (n === last.current) { setR(x); setBad(""); } }).catch((e: unknown) => { if (n !== last.current) return; if (e instanceof ApiError && e.status === 401) fail(e); else setBad(errorText(e)); });
    }, q ? 300 : 0);
    return () => clearTimeout(h);
  }, [q, again, fail]);
  const add = async (o: KosOrder) => {
    setBusy(o.kosId);
    try { await api("POST", "/orders", { kosId: o.kosId }); await reload(); setR((x) => x && { ...x, orders: x.orders.map((y) => (y.kosId === o.kosId ? { ...y, here: true } : y)) }); say(t("orderAdded", { o: o.number })); } catch (e) { fail(e); }
    setBusy(null);
  };
  return (
    <div className="form">
      <h2>{t("addOrder")}</h2>
      <input type="search" autoFocus value={q} placeholder={t("kosFind")} aria-label={t("kosFind")} onChange={(e) => setQ(e.target.value)} />
      {bad ? <div className="row"><p className="bad" role="alert">{bad}</p><button className="btn" onClick={() => { setBad(""); setAgain(again + 1); }}>{t("tryAgain")}</button></div> : <p className="sm">{r ? t("kosFound", { n: r.found }) + (r.found > r.orders.length ? " " + t("kosShown") : "") : t("reading")}</p>}
      <ul className="parts tall">{!bad && r?.orders.map((o) => (
        <li key={o.kosId}><div><b>{o.number}</b> {o.name}<small>{[o.customer, t("lines", { n: o.lines }), !o.confirmed && t("kosDraft")].filter(Boolean).join(", ")}</small></div>
          {o.here ? <small>{t("kosHere")}</small> : <button className="btn" disabled={busy !== null} onClick={() => void add(o)}>{t(busy === o.kosId ? "reading" : "add")}</button>}</li>))}</ul>
    </div>
  );
}

export function DrawingDialog({ id }: { id: number }) {
  const { t, s, can, act, fail } = useSova(), [d, setD] = useState<DrawingFull | null>(null), i = s.items.find((x) => x.drawings.some((w) => w.id === id)), w = i?.drawings.find((x) => x.id === id);
  useEffect(() => { api<DrawingFull>("GET", `/drawings/${id}`).then(setD).catch(fail); }, [id, s, fail]);
  if (!d || !i || !w) return <p>…</p>;
  const at = zoneOf(s, i), open = d.parts.filter((p) => "LSX".includes(p.kind) && !p.done);
  return (
    <div className="form">
      <h2>{d.no} {d.name}</h2>
      <p>{orderOf(s, i).number} {itemName(t, i)}, {t("pieces", { n: d.qty })}{d.parent && ` · ${t("partOf", { p: d.parent })}`}{link(d.url) && <> · <a href={link(d.url)} target="_blank" rel="noreferrer">{t("openKos")}</a></>}</p>
      <p>{at ? t("nowIn", { z: zoneName(s, at) }) + (i.location ? `, ${i.location}` : "") : t("notStarted")}</p>
      <p className={w.ok ? "good" : ""}>{d.confirmed ? t("byHand") + " " : ""}{w.ok ? t("drawingComplete") : !d.bom ? t("drawingNoBom") : t("missing", { l: open.map((p) => p.pos || p.name).slice(0, 12).join(", ") + (open.length > 12 ? " …" : "") })}</p>
      <Files ord={i.ordId} no={d.no} />
      <ul className="parts tall">{d.parts.map((p) => (
        <li key={p.id} className={p.kind === "N" ? "off" : p.done ? "good" : ""}>
          <b className="pos">{p.pos}</b>
          <div>{p.name}{p.size && `, ${p.size}`}, {t("pieces", { n: p.qty })}<small>{p.kind === "N" ? t("kn.N") : p.done ? `✓ ${t(`kd.${p.kind}` as "kd.L")}${p.by ? ` (${p.by}, ${when(p.at!)})` : ""}` : t(`kn.${p.kind}` as "kn.L")}{p.gz && p.kind !== "N" && <i className="gz">{gzText(t, p.gz, p.done)}</i>}</small></div>
          <select aria-label={t("kindOf", { p: p.pos })} disabled={!can} value={p.kind} onChange={(e) => void act("part.kind", { id: p.id, kind: e.target.value })}>{(["L", "S", "H", "X", "N"] as const).map((k) => <option key={k} value={k}>{t(`k.${k}`)}</option>)}</select>
          {can && p.kind !== "N" && <button className="btn" onClick={() => void act("parts.done", { ids: [p.id], done: !p.done })}>{t(p.done ? "takeBack" : "markDone")}</button>}
        </li>))}</ul>
      {can && <div className="row">
        {open.length > 1 && <button className="btn main" onClick={() => void act("parts.done", { ids: open.map((p) => p.id), done: true })}>{t("markAll")}</button>}
        {(d.confirmed || !w.ok) && <button className="btn" onClick={() => void act("drawing.confirm", { id: d.id, on: !d.confirmed })}>{t(d.confirmed ? "unmarkComplete" : "markComplete")}</button>}
      </div>}
    </div>
  );
}

/** All that the AI helper proposes for an order. */
export function ProposalsDialog({ o }: { o: Order }) {
  const { t, s } = useSova(), l = itemsOf(s, o);
  return <><h2>{o.number}</h2>{l.some((i) => i.drawings.some((d) => d.ai)) ? <Proposals items={l} /> : <p>{t("aiNone")}</p>}</>;
}
