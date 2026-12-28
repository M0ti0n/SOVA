import { useState } from "react";
import { Card, Prio, Progress, Who } from "./Bits";
import { useSova } from "./ctx";
import { Icon } from "./icons";
import { ProposalsDialog, AddOrderDialog, DrawingDialog, OrderDialog } from "./Dialogs";
import { counts, groups, hasWords, here, itemName, itemsOf, orderProgress, zoneName, zoneOf, type Find } from "./logic";

export function OrdersPanel() {
  const { t, s, can, open, me, tree } = useSova(), [q0, setQ] = useState(""), [shown, setShown] = useState<number[]>([]);
  const q = q0.trim(), digits = q.toLowerCase().replace(/[\s_.\-/]/g, "");
  const drawings = digits.length < 3 ? [] : s.items.flatMap((i) => i.drawings.filter((d) => d.no.toLowerCase().replace(/[\s_.\-/]/g, "").includes(digits)).map((d) => ({ i, d })));
  const list = s.orders.map((o) => {
    const all = itemsOf(s, o), name = `${o.number} ${o.name} ${o.customer}`, hit = hasWords(name, q) ? all : all.filter((i) => hasWords(`${name} ${itemName(t, i)}`, q));
    return { o, all, hit };
  }).filter((x) => !q || x.hit.length);
  return (
    <>
      <h2>{t("orders")}</h2>
      <p>{t(can ? "ordersHint" : "ordersHintView")}</p>
      {can && (s.kos ? <button className="btn wide" onClick={() => open(<AddOrderDialog />)}>+ {t("addOrder")}</button> : <p className="info">{t(me.role === "admin" ? "connectKos" : "connectKosView")}</p>)}
      <input type="search" value={q0} placeholder={t("searchOrders")} aria-label={t("searchOrders")} onChange={(e) => setQ(e.target.value)} />
      {drawings.length > 0 && <><div className="grp">{t("drawings")}<small>{drawings.length}</small></div><div className="list">{drawings.slice(0, 12).map(({ i, d }) => {
        const z = zoneOf(s, i);
        return <button key={d.id} className={`dwg${d.ok ? " ok" : ""}`} data-c={i.id} onClick={() => open(<DrawingDialog id={d.id} />, true)}><b>{d.no}</b><span>{d.name}, {s.orders.find((o) => o.id === i.ordId)?.number}</span><em>{z ? zoneName(s, z) + (i.location ? `, ${i.location}` : "") : t("notStarted")}</em></button>;
      })}</div></>}
      {list.map(({ o, all, hit }) => {
        const c = counts(s, o), is = !!q || shown.includes(o.id);
        return (
          <section key={o.id} className="ord">
            <div className="oh"><button className="on" aria-expanded={is} onClick={() => setShown(is ? shown.filter((x) => x !== o.id) : [...shown, o.id])}><Prio o={o} /><b>{o.number}</b> {o.name}</button>
              <button className="more" aria-label={t("showTree", { o: o.number })} title={t("showTree", { o: o.number })} onClick={() => tree(o.id)}><Icon n="tree" /></button>
              <button className="more" aria-label={t("orderSettings", { o: o.number })} onClick={() => open(<OrderDialog o={o} />)}>…</button></div>
            <Progress x={orderProgress(s, o)} color={o.color} />
            <div className="cn"><span>{t("parts")} <b>{c.d}/{c.n}</b></span><span>{t("complete2")} <b>{c.ok}/{c.all}</b></span>{c.owns > 0 && <span>{c.last!.name} <b>{c.own}/{c.owns}</b></span>}</div>
            {o.kosChange && <button className="kch" onClick={() => open(<OrderDialog o={o} />)}>{t("kosChanged")}</button>}
            {all.some((i) => i.drawings.some((d) => d.ai)) && <button className="lnk aib" onClick={() => open(<ProposalsDialog o={o} />)}>{t("aiN", { n: all.filter((i) => i.drawings.some((d) => d.ai)).length })}</button>}
            <div className="list">{groups(is ? hit : all.filter((i) => !i.zoneId)).map((g) => <Card key={g.ids[0]} g={g} list />)}</div>
          </section>);
      })}
      {!list.length && !drawings.length && <p>{t(q ? "noMatch" : "noOrders")}</p>}
    </>
  );
}

export function PeoplePanel() {
  const { t, s, can, act } = useSova(), [name, setName] = useState("");
  return (
    <>
      <h2>{t("people")}</h2>
      {can && <><p>{t("peopleHint")}</p>
        <form className="row tight" onSubmit={(e) => { e.preventDefault(); void act("person.add", { name }).then((ok) => { if (ok) setName(""); }); }}><input value={name} maxLength={60} required placeholder={t("newPerson")} aria-label={t("newPerson")} onChange={(e) => setName(e.target.value)} /><button className="btn">{t("add")}</button></form></>}
      <div className="grp">{t("free")}</div><div className="row ppl0">{s.people.filter((p) => !p.zoneId).map((p) => <Who key={p.id} p={p} />)}</div>
      {s.zones.map((z) => { const ps = s.people.filter((p) => p.zoneId === z.id), n = here(s, z).length; return <div key={z.id}><div className="grp">{zoneName(s, z)}<small>{n || t("nobody")}</small></div><div className="row">{ps.map((p) => <Who key={p.id} p={p} />)}</div></div>; })}
    </>
  );
}

export function WatchPanel({ list, show }: { list: Find[]; show: (f: Find) => void }) {
  const { t, s, can, act, open } = useSova();
  return (
    <>
      <h2>{t("watch")}</h2>
      <p>{t("watchHint")}</p>
      {!list.length && <p>{t("allGood")}</p>}
      {list.map((f, n) => <div key={n} className={`find ${f.tone}`}><button onClick={() => show(f)}><b>{f.title}</b>{f.text}</button>
        {can && f.decide && <button className="lnk" onClick={() => open(<OrderDialog o={s.orders.find((o) => o.id === f.decide)!} />)}>{t("decide")}</button>}
        {can && f.hw && <button className="lnk" onClick={() => void act("order.set", { id: f.hw, hwReminder: false })}>{t("dismiss")}</button>}</div>)}
    </>
  );
}
