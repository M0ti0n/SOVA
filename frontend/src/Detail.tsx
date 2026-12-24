import { useEffect, useState } from "react";
import { api, type Ev, type Item } from "./api";
import { Bar, Card, itemState, NextButtons, Prio, Progress, Proposals, SawnButton, StepButtons } from "./Bits";
import { useSova } from "./ctx";
import { DrawingDialog, OrderDialog, RouteDialog } from "./Dialogs";
import { average, eventText, groups, isParts, itemName, okN, orderOf, partsD, partsN, pName, sklopOf, skipped, stageParts, when, zoneName, zoneOf, type Group } from "./logic";

/** The drawings of a sklop in one place. With some of them ticked, everything below is about those; otherwise about all. */
export function Detail({ g }: { g: Group }) {
  const { t, s, can, open, select, move } = useSova(), o = orderOf(s, g), z = zoneOf(s, g), [ticked, setTicked] = useState<number[]>([]);
  const some = g.items.filter((i) => ticked.includes(i.id)), l = some.length ? some : g.items, ids = l.map((i) => i.id), many = g.items.length > 1;
  const rest = groups(sklopOf(s, g).filter((i) => !g.ids.includes(i.id)));
  return (
    <>
      <div className="dh"><h2>{itemName(t, g)}</h2><button className="btn" aria-label={t("orderSettings", { o: o.number })} onClick={() => open(<OrderDialog o={o} />)}>…</button><button className="btn" aria-label={t("close")} onClick={() => select(null)}>✕</button></div>
      <p><Prio o={o} />{o.number} {o.name}</p>
      <Progress x={average(s, g.items)} color={o.color} />
      <div className="cn"><span>{t("parts")} <b>{partsD(g)}/{partsN(g)}</b></span><span>{t("complete2")} <b>{okN(g)}/{g.drawings.length}</b></span></div>
      <div className="grp">{t("drawings")}{can && many ? <button className="lnk" onClick={() => setTicked(some.length ? [] : g.ids)}>{some.length ? t("tickNone") : t("tickAll")}</button> : <small>{t("completeOf", { a: okN(g), b: g.drawings.length })}</small>}</div>
      {can && many && <p className="sm">{some.length ? t("ticked", { n: some.length }) : t("tickHint")}</p>}
      <Proposals items={g.items} />
      <div className="list">{g.items.map((i) => { const [c, x] = itemState(t, s, i); return i.drawings.map((d) => (
        <div key={d.id} className="tick">{can && many && <input type="checkbox" aria-label={t("tick", { d: d.no })} checked={ticked.includes(i.id)} onChange={(e) => setTicked(e.target.checked ? [...ticked, i.id] : ticked.filter((y) => y !== i.id))} />}
          <button className={`dwg${d.ok ? " ok" : ""}`} data-c={i.id} onClick={() => open(<DrawingDialog id={d.id} />, true)}><b>{d.no}</b><span>{d.name}</span><em className={c}>{x}</em><Bar x={d.ok ? 1 : d.n ? d.d / d.n : 0} color={o.color} /></button></div>)); })}</div>
      <div className="acts">
        <StepButtons items={l} />
        <SawnButton items={l} />
        <NextButtons items={l} />
        {can && <label className="send">{some.length ? t("sendSome", { n: some.length }) : t("sendTo")}<select value="" onChange={(e) => { const v = e.target.value; if (v) move(ids, v === "-" ? null : s.zones.find((x) => x.id === +v)!); }}>
          <option value="">{z ? t("nowIn", { z: zoneName(s, z) }) : t("chooseZone")}</option>{s.zones.filter((x) => x.id !== g.zoneId).map((x) => <option key={x.id} value={x.id}>{zoneName(s, x)}</option>)}{z && <option value="-">{t("backToList")}</option>}</select></label>}
      </div>
      {rest.length > 0 && <><div className="grp">{t("elsewhere")}<small>{t("nDrawings", { n: rest.reduce((a, x) => a + x.items.length, 0) })}</small></div><div className="list">{rest.map((x) => <Card key={x.ids[0]} g={x} list />)}</div></>}
      <div className="grp">{t("route")}{can && <button className="lnk" onClick={() => open(<RouteDialog items={l} now={z?.kind} />)}>{t("editRoute")}</button>}</div>
      <Past l={l} />
      <Steps l={l} />
      <div className="grp">{t("history")}</div>
      <History path={`items=${g.ids.join()}`} />
    </>
  );
}

/** The earlier drawing this route was learned from. */
function Past({ l }: { l: Item[] }) {
  const { t } = useSova(), d = l.flatMap((i) => i.drawings).filter((x) => x.past);
  if (!d.length) return null;
  return <p className="sm">{d.length === 1 ? t("pastOne", { d: l.length > 1 ? `${d[0].no}: ` : "", n: d[0].past!.no, o: d[0].past!.order, p: Math.round(d[0].past!.alike * 100) }) : t("pastMany", { n: d.length })}</p>;
}

function Steps({ l }: { l: Item[] }) {
  const { t, s } = useSova(), o = orderOf(s, l[0]), z = zoneOf(s, l[0]), k = z?.kind, n = l.length;
  const route = n === 1 ? l[0].route : s.stages.map((x) => x.key).filter((x) => l.some((i) => i.route.includes(x)));
  return (
    <ol className="steps">{route.map((x) => {
      const has = l.filter((i) => i.route.includes(x)), done = has.filter((i) => i.done[x]), sk = has.some((i) => skipped(s, i, k).includes(x));
      const c = done.length === has.length ? "d" : sk ? "s" : x === k ? "n" : "", of = n > 1 ? `${done.length}/${has.length}` : "";
      const state = () => (isParts(x) ? t("nCut", { d: stageParts(has, x)[0], n: stageParts(has, x)[1] }) : of ? `${t("ready")} ${of}` : t(l[0].state === "work" ? "working" : "waiting"));
      return <li key={x} className={c}><b>{pName(t, s, x)}</b><small>{c === "d" ? t("done", { d: when(done.map((i) => i.done[x]).sort().at(-1)!) }) : c === "s" ? t("skippedLong") : c === "n" ? t("inZone", { z: z!.name, s: state() }) : isParts(x) && stageParts(has, x)[0] ? t("nCut", { d: stageParts(has, x)[0], n: stageParts(has, x)[1] }) : x === "post" && o.delivery === "open" ? t("notDecided") : done.length ? `${t("ready")} ${of}` : t("notYet")}</small></li>;
    })}</ol>
  );
}

export function History({ path }: { path: string }) {
  const { t, s, fail } = useSova(), [list, setList] = useState<Ev[]>([]), [end, setEnd] = useState(false);
  useEffect(() => { let on = true; api<Ev[]>("GET", `/events?${path}`).then((l) => { if (on) { setList(l); setEnd(l.length < 60); } }).catch(fail); return () => { on = false; }; }, [path, s, fail]);
  const more = () => api<Ev[]>("GET", `/events?${path}&before=${list[list.length - 1].id}`).then((l) => { setList([...list, ...l]); setEnd(l.length < 60); }).catch(fail);
  return (
    <>
      <ul className="log">{list.map((e) => <li key={e.id} className={e.undone ? "off" : ""}><small>{when(e.at)}, {e.by}{e.undone && `, ${t("undone")}`}</small>{eventText(t, e.act, e.args)}</li>)}{!list.length && <li>{t("noHistory")}</li>}</ul>
      {!end && list.length > 0 && <button className="lnk" onClick={() => void more()}>{t("more")}</button>}
    </>
  );
}
