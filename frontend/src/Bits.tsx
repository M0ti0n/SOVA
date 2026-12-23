import type { Item, Order, Person } from "./api";
import { useSova } from "./ctx";
import { isAway, isPark, isSoon, itemName, okN, orderOf, partsD, partsN, pct, pName, progress, shortDay, skipped, zoneName, zoneOf, isFull } from "./logic";
import { Icon } from "./icons";
import { PersonDialog, PlaceDialog } from "./Dialogs";

export const Bar = ({ x, color }: { x: number; color: string }) => <span className="bar"><u style={{ width: `${x * 100}%`, background: color }} /></span>;
export const Progress = ({ x, color }: { x: number; color: string }) => <div className="pg"><Bar x={x} color={color} /><b>{pct(x)}</b></div>;
export function Prio({ o }: { o: Order }) {
  const { t } = useSova();
  return o.priority ? <em className="pr" title={t("priorityOf", { n: o.priority })}>★{o.priority}</em> : null;
}

/** list: in the order list the card shows where it is and its whole progress; on the floor, how it stands there. */
export function Card({ i, list }: { i: Item; list?: boolean }) {
  const { t, s, sel, select } = useSova(), o = orderOf(s, i), z = zoneOf(s, i), k = z?.kind, park = isPark(k);
  let st: [string, string] = ["", t("waiting")], x = k && i.done[k] ? 1 : i.state === "work" ? 0.5 : 0;
  if (!z) st = ["", `${partsD(i)}/${partsN(i)}`];
  else if (list) st = ["", zoneName(s, z) + (park && i.location ? `, ${i.location}` : "")];
  else if (park) st = ["", i.location || (i.done.exit ? t("finished") : t(k === "out" ? "outside" : "stored"))];
  else if (skipped(i, k).length) st = ["bad", t("skipped")];
  else if (k === "cut" && i.done.cut && !isFull(i)) st = ["", t("needsParts")];
  else if (i.done[k!]) st = ["ok", t(k === "ship" ? "delivered" : "ready")];
  else if (k === "cut") st = ["", t("nCut", { d: partsD(i), n: partsN(i) })];
  else if (i.state === "work") st = ["", t("working")];
  if (k === "cut" && !i.done.cut) x = partsN(i) ? partsD(i) / partsN(i) : 0;
  if (list || park) x = progress(i, k);
  return (
    <button className={`card${sel === i.id ? " sel" : ""}`} data-c={i.id} style={{ "--c": o.color } as React.CSSProperties} onClick={() => select(sel === i.id ? null : i.id)}>
      <b><Prio o={o} />{itemName(t, i)}</b>
      <span><i title={t("completeTip")}>{o.number.replace(/^N?\d\d-/, "")} · {okN(i)}/{i.drawings.length}</i><i className={st[0]}>{st[1]}</i></span>
      <Bar x={x} color={o.color} />
    </button>
  );
}

export function Who({ p }: { p: Person }) {
  const { t, s, can, open } = useSova(), away = isAway(s, p), soon = isSoon(s, p);
  return (
    <button className={`who${away ? " away" : ""}`} data-w={p.id} disabled={!can} onClick={() => open(<PersonDialog p={p} />)}
      title={away || soon ? t(p.absKind as "vacation") : undefined}>
      <Icon n="person" />{p.name}{away ? <small>{p.absTo ? t("until", { d: shortDay(p.absTo) }) : t("away")}</small> : soon ? <small>{t("fromD", { d: shortDay(p.absFrom!) })}</small> : null}
    </button>
  );
}

/** What can be done with a card in its zone: start, confirm, say where it is. */
export function StepButtons({ i }: { i: Item }) {
  const { t, s, can, act, ask, open } = useSova(), z = zoneOf(s, i), k = z?.kind;
  const confirm = () => {
    const n = partsN(i) - partsD(i);
    if (k === "cut" && n > 0) ask(t("partsOpenT"), t("partsOpenQ", { n }), [[t("confirmAll"), () => void act("item.confirm", { id: i.id, all: true })], [t("cancel"), () => {}]]);
    else void act("item.confirm", { id: i.id });
  };
  if (!z || !k) return null;
  if (isPark(k)) return <button className="btn main wide" disabled={!can} onClick={() => open(<PlaceDialog i={i} z={z} />)}>{i.location ? t("placeIs", { l: i.location }) : t("setPlace")}</button>;
  if (i.done[k]) return <button className="btn wide" disabled>{t("confirmed", { p: pName(t, k) })}</button>;
  if (!can) return null;
  if (i.state === "wait" && k !== "ship") return <div className="cols"><button className="btn main" onClick={() => void act("item.start", { id: i.id })}>{t("start", { p: pName(t, k) })}</button><button className="btn" onClick={confirm}>{t("confirm", { p: pName(t, k) })}</button></div>;
  return <button className="btn main wide" onClick={confirm}>{k === "ship" ? t("confirmShip") : t("confirm", { p: pName(t, k) })}</button>;
}
