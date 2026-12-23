import type { Item, Order, Person, State } from "./api";
import type { T } from "./i18n";
import { useSova } from "./ctx";
import { average, isAway, isFull, isPark, isParts, isSoon, itemName, nos, orderOf, partsD, partsN, pct, pName, shortDay, sklopOf, skipped, stageParts, zoneName, zoneOf, type Group } from "./logic";
import { Icon } from "./icons";
import { PersonDialog, PlaceDialog } from "./Dialogs";

export const Bar = ({ x, color }: { x: number; color: string }) => <span className="bar"><u style={{ width: `${x * 100}%`, background: color }} /></span>;
export const Progress = ({ x, color }: { x: number; color: string }) => <div className="pg"><Bar x={x} color={color} /><b>{pct(x)}</b></div>;
export function Prio({ o }: { o: Order }) {
  const { t } = useSova();
  return o.priority ? <em className="pr" title={t("priorityOf", { n: o.priority })}>★{o.priority}</em> : null;
}

/** The drawings of a sklop that are together somewhere. list: in the order list the card shows where it is and its whole progress; on the floor, how it stands there. */
export function Card({ g, list }: { g: Group; list?: boolean }) {
  const { t, s, sel, select } = useSova(), o = orderOf(s, g), z = zoneOf(s, g), k = z?.kind, park = isPark(k), n = g.items.length, all = sklopOf(s, g).length, on = sel !== null && g.ids.includes(sel);
  const done = k && !park ? g.items.filter((i) => i.done[k]).length : 0, work = g.items.filter((i) => i.state === "work" && !(k && i.done[k])).length;
  const [pd, pn] = isParts(k) ? stageParts(g.items, k!) : [0, 0], of = (x: number, w: string) => (n > 1 ? `${w} ${x}/${n}` : w);
  let st: [string, string] = ["", t("waiting")], x = k ? (done + work / 2) / n : 0;
  if (!z) st = ["", t("nCut", { d: partsD(g), n: partsN(g) })];
  else if (list) st = ["", zoneName(s, z) + (park && g.location ? `, ${g.location}` : "")];
  else if (park) st = ["", g.location || t(k === "out" ? "outside" : "stored")];
  else if (g.items.some((i) => skipped(i, k).length)) st = ["bad", t("skipped")];
  else if (isParts(k) && done === n && pn > pd) st = ["", t("needsParts")];
  else if (done === n) st = ["ok", t(k === "ship" ? "delivered" : "ready")];
  else if (isParts(k)) st = ["", t("nCut", { d: pd, n: pn })];
  else if (done) st = ["", of(done, t("ready"))];
  else if (work) st = ["", of(work, t("working"))];
  if (isParts(k) && done < n) x = pn ? pd / pn : 0;
  if (list || park) x = average(s, g.items);
  return (
    <button className={`card${on ? " sel" : ""}`} data-c={g.ids.join()} style={{ "--c": o.color } as React.CSSProperties} onClick={() => select(on ? null : g.ids[0])}>
      <b><Prio o={o} />{itemName(t, g)}</b>
      <span><i title={t("ofSklop", { a: n, b: all })}>{n === 1 && all > 1 ? g.drawings[0]?.no : `${o.number.replace(/^N?\d\d-/, "")} · ${t("nOf", { a: n, b: all })}`}</i><i className={st[0]}>{st[1]}</i></span>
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

/** What can be done with these drawings where they are (all in one place): start, confirm, say where they are. */
export function StepButtons({ items }: { items: Item[] }) {
  const { t, s, can, act, ask, open } = useSova(), z = items.length ? zoneOf(s, items[0]) : undefined, k = z?.kind, ids = items.map((i) => i.id);
  if (!z || !k) return null;
  if (isPark(k)) return <button className="btn main wide" disabled={!can} onClick={() => open(<PlaceDialog ids={ids} z={z} />)}>{items[0].location ? t("placeIs", { l: items[0].location }) : t("setPlace")}</button>;
  const left = items.filter((i) => !i.done[k]), wait = left.filter((i) => i.state === "wait"), p = pName(t, s, k), of = left.length < items.length || items.length > 1 ? ` (${left.length})` : "";
  if (!left.length) return <button className="btn wide" disabled>{t("confirmed", { p })}</button>;
  if (!can) return null;
  const confirm = () => {
    const [pd, pn] = isParts(k) ? stageParts(left, k) : [0, 0], n = pn - pd, go = { ids: left.map((i) => i.id) };
    if (n > 0) ask(t("partsOpenT"), t("partsOpenQ", { n }), [[t("confirmAll"), () => void act("item.confirm", { ...go, all: true })], [t("cancel"), () => {}]]);
    else void act("item.confirm", go);
  };
  const ok = (k === "ship" ? t("confirmShip") : t("confirm", { p })) + of;
  if (wait.length && k !== "ship") return <div className="cols"><button className="btn main" onClick={() => void act("item.start", { ids: wait.map((i) => i.id) })}>{t("start", { p }) + (items.length > 1 ? ` (${wait.length})` : "")}</button><button className="btn" onClick={confirm}>{ok}</button></div>;
  return <button className="btn main wide" onClick={confirm}>{ok}</button>;
}

/** Pipes and bars of these drawings: confirmed as sawn, also while the drawings are at the laser. Nothing when none are left. */
export function SawnButton({ items }: { items: Item[] }) {
  const { t, s, can, act, ask } = useSova(), l = items.filter((i) => i.route.includes("saw") && !i.done.saw && zoneOf(s, i)?.kind !== "saw"), [d, n] = stageParts(l, "saw");
  if (!can || !l.length || n === d) return null;
  return <button className="btn wide" onClick={() => ask(t("sawnT"), t("sawnQ", { n: n - d, l: nos(l) }), [[t("confirmAll"), () => void act("item.sawn", { ids: l.map((i) => i.id), all: true })], [t("cancel"), () => {}]])}>{t("sawn", { n: n - d })}</button>;
}

/** How one drawing stands in its zone. */
export function itemState(t: T, s: State, i: Item): [cls: string, text: string] {
  const k = zoneOf(s, i)?.kind, d = i.drawings[0];
  if (k && !isPark(k) && i.done[k]) return ["ok", `✓ ${t(k === "ship" ? "delivered" : "ready")}`];
  if (k && !isPark(k) && !isParts(k) && k !== "nest" && (isFull(i) || i.state === "work")) return ["", t(i.state === "work" ? "working" : "waiting")];
  const [a, b] = isParts(k) ? stageParts([i], k!) : [d?.d ?? 0, d?.n ?? 0];
  return isFull(i) ? ["ok", `✓ ${t("complete")}`] : ["bad", !d?.bom ? t("noBom") : t("nParts", { d: a, n: b })];
}
