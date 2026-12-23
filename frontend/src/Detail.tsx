import { useEffect, useState } from "react";
import { api, type Ev, type Item } from "./api";
import { Bar, Prio, Progress } from "./Bits";
import { useSova } from "./ctx";
import { DrawingDialog, OrderDialog, PlaceDialog, RouteDialog } from "./Dialogs";
import { eventText, isFull, isPark, itemName, okN, orderOf, partsD, partsN, pName, progress, skipped, when, zoneOf } from "./logic";

export function Detail({ i }: { i: Item }) {
  const { t, s, can, act, ask, open, select, move } = useSova(), o = orderOf(s, i), z = zoneOf(s, i), k = z?.kind, park = isPark(k), sk = skipped(i, k);
  const confirm = () => {
    const n = partsN(i) - partsD(i);
    if (k === "cut" && n > 0) ask(t("partsOpenT"), t("partsOpenQ", { n }), [[t("confirmAll"), () => void act("item.confirm", { id: i.id, all: true })], [t("cancel"), () => {}]]);
    else void act("item.confirm", { id: i.id });
  };
  return (
    <>
      <div className="dh"><h2>{itemName(t, i)}</h2><button className="btn" aria-label={t("orderSettings", { o: o.number })} onClick={() => open(<OrderDialog o={o} />)}>…</button><button className="btn" aria-label={t("close")} onClick={() => select(null)}>✕</button></div>
      <p><Prio o={o} />{o.number} {o.name}</p>
      <Progress x={progress(i, k)} color={o.color} />
      <div className="cn"><span>{t("parts")} <b>{partsD(i)}/{partsN(i)}</b></span><span>{t("drawings")} <b>{okN(i)}/{i.drawings.length}</b></span></div>
      {park && z ? <button className="btn main wide" disabled={!can} onClick={() => open(<PlaceDialog i={i} z={z} />)}>{i.location ? t("placeIs", { l: i.location }) : t("setPlace")}</button>
        : z && k && (i.done[k] ? <button className="btn wide" disabled>{t("confirmed", { p: pName(t, k) })}</button>
          : can && (i.state === "wait" && k !== "ship" ? <div className="cols"><button className="btn main" onClick={() => void act("item.start", { id: i.id })}>{t("start", { p: pName(t, k) })}</button><button className="btn" onClick={confirm}>{t("confirm", { p: pName(t, k) })}</button></div>
            : <button className="btn main wide" onClick={confirm}>{k === "ship" ? t("confirmShip") : t("confirm", { p: pName(t, k) })}</button>))}
      {can && <label className="send">{t("sendTo")}<select value="" onChange={(e) => { const v = e.target.value; if (v) move(i, v === "-" ? null : s.zones.find((x) => x.id === +v)!); }}>
        <option value="">{z ? t("nowIn", { z: z.name }) : t("chooseZone")}</option>{s.zones.filter((x) => x.id !== i.zoneId).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}{z && <option value="-">{t("backToList")}</option>}</select></label>}
      <div className="grp">{t("drawings")}<small>{t("completeOf", { a: okN(i), b: i.drawings.length })}</small></div>
      <div className="list">{i.drawings.map((d) => <button key={d.id} className={`dwg${d.ok ? " ok" : ""}`} onClick={() => open(<DrawingDialog id={d.id} />, true)}><b>{d.no}</b><span>{d.name}</span><em>{d.ok ? `✓ ${t("complete")}` : !d.bom ? t("noBom") : t("nParts", { d: d.d, n: d.n })}</em><Bar x={d.ok ? 1 : d.n ? d.d / d.n : 0} color={o.color} /></button>)}</div>
      <div className="grp">{t("route")}{can && <button className="lnk" onClick={() => open(<RouteDialog i={i} now={k} />)}>{t("editRoute")}</button>}</div>
      <ol className="steps">{i.route.map((x) => {
        const c = i.done[x] ? "d" : sk.includes(x) ? "s" : x === k ? "n" : "";
        return <li key={x} className={c}><b>{pName(t, x)}</b><small>{c === "d" ? t("done", { d: when(i.done[x]) }) : c === "s" ? t("skippedLong") : c === "n" ? t("inZone", { z: z!.name, s: x === "cut" && !isFull(i) ? t("nCut", { d: partsD(i), n: partsN(i) }) : t(i.state === "work" ? "working" : "waiting") }) : x === "post" && o.delivery === "open" ? t("notDecided") : t("notYet")}</small></li>;
      })}</ol>
      <div className="grp">{t("history")}</div>
      <History path={`item=${i.id}`} />
    </>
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
