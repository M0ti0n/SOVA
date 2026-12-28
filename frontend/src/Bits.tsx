import type { Item, Order, Person, State } from "./api";
import type { T } from "./i18n";
import { useSova } from "./ctx";
import { average, isAway, isFull, isPark, isParts, isSoon, itemName, nextStep, nos, nr, orderOf, partsD, partsN, pct, pName, shortDay, sklopOf, skipped, stageOf, stageParts, zoneFor, zoneName, zoneOf, type Group } from "./logic";
import { Icon } from "./icons";
import { PersonDialog, PlaceDialog } from "./Dialogs";
import { lacking } from "./move";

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
  else if (g.items.some((i) => skipped(s, i, k).length)) st = ["bad", t("skipped")];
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
      <Icon n="person" /><span>{p.name}</span>{away ? <small>{p.absTo ? t("until", { d: shortDay(p.absTo) }) : t("away")}</small> : soon ? <small>{t("fromD", { d: shortDay(p.absFrom!) })}</small> : null}
    </button>
  );
}

/** Confirms the stage these drawings are in. Asks when some of their parts are not confirmed yet. */
export function useConfirm(): (l: Item[], k: string) => void {
  const { t, s, act, ask } = useSova();
  return (l, k) => {
    const [pd, pn] = isParts(k) ? stageParts(l, k) : [0, 0], n = pn - pd, go = { ids: l.map((i) => i.id) }, st = stageOf(s, k), part = st?.ready && !st.whole ? l.filter((i) => !isFull(i)) : [];
    if (n > 0) ask(t("partsOpenT"), t("partsOpenQ", { n }), [[t("confirmAll"), () => void act("item.confirm", { ...go, all: true })], [t("cancel"), () => {}]]);
    else if (part.length) void lacking(t, part).then((x) => ask(t("notCompleteT"), t("confirmOpenQ", { p: st!.name, l: x }), [[t("confirmStill"), () => void act("item.confirm", go)], [t("cancel"), () => {}]]));
    else void act("item.confirm", go);
  };
}

/** What can be done with these drawings where they are (all in one place): start, confirm, say where they are. */
export function StepButtons({ items }: { items: Item[] }) {
  const { t, s, can, act, open } = useSova(), sure = useConfirm(), z = items.length ? zoneOf(s, items[0]) : undefined, k = z?.kind, ids = items.map((i) => i.id);
  if (!z || !k) return null;
  if (isPark(k)) return <button className="btn main wide" disabled={!can} onClick={() => open(<PlaceDialog ids={ids} z={z} />)}>{items[0].location ? t("placeIs", { l: items[0].location }) : t("setPlace")}</button>;
  const left = items.filter((i) => !i.done[k]), wait = left.filter((i) => i.state === "wait"), p = pName(t, s, k), of = left.length < items.length || items.length > 1 ? ` (${left.length})` : "";
  if (!left.length) return <button className="btn wide" disabled>{t("confirmed", { p })}</button>;
  if (!can) return null;
  const confirm = (e: React.MouseEvent) => { if (e.detail < 2) sure(left, k); };   // the second half of a double click on Začni is not Potrdi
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

/** Where SOVA would take these drawings next: one button for each stage they are waiting for. */
export function NextButtons({ items }: { items: Item[] }) {
  const { t, s, can, move } = useSova(), by = new Map<string, Item[]>();
  if (!can || !items.length) return null;
  for (const i of items) { const k = nextStep(s, i); if (k) by.set(k, [...(by.get(k) ?? []), i]); }
  const l = [...by].sort((a, b) => nr(s, a[0]) - nr(s, b[0]));
  if (!l.length) return null;
  return <div className="next"><small>{t("suggested")}</small>{l.map(([k, x]) => { const z = zoneFor(s, k, zoneOf(s, x[0])), n = by.size > 1 || items.length > 1 ? ` (${x.length})` : ""; return z ? <button key={k} className="btn" onClick={() => move(x.map((i) => i.id), z)}>→ {zoneName(s, z)}{n}</button> : <span key={k} className="sm">{t("noZoneFor", { p: pName(t, s, k) })}</span>; })}</div>;
}

/** These drawings (all in one place) to any zone, or back to the list. many: only the ticked ones. */
export function SendTo({ items: l, many }: { items: Item[]; many?: boolean }) {
  const { t, s, can, move } = useSova(), z = zoneOf(s, l[0]);
  if (!can) return null;
  return <label className="send">{many ? t("sendSome", { n: l.length }) : t("sendTo")}<select value="" onChange={(e) => { const v = e.target.value; if (v) move(l.map((i) => i.id), v === "-" ? null : s.zones.find((x) => x.id === +v)!); }}>
    <option value="">{z ? t("nowIn", { z: zoneName(s, z) }) : t("chooseZone")}</option>{s.zones.filter((x) => x.id !== z?.id).map((x) => <option key={x.id} value={x.id}>{zoneName(s, x)}</option>)}{z && <option value="-">{t("backToList")}</option>}</select></label>;
}

/** What the AI helper proposes for these drawings. Nothing changes until somebody takes it. */
export function Proposals({ items }: { items: Item[] }) {
  const { t, s, can, act } = useSova(), l = items.flatMap((i) => i.drawings.filter((d) => d.ai));
  if (!l.length) return null;
  const say = (d: (typeof l)[number]) => [...d.ai!.add.map((k) => `+ ${pName(t, s, k)}`), ...d.ai!.remove.map((k) => `− ${pName(t, s, k)}`)].join(", ");
  return (
    <section className="ai" aria-label={t("aiProposals")}>
      <h4>{t("aiProposals")}{can && l.length > 1 && <button className="lnk" onClick={() => void act("advice.take", { ids: l.map((d) => d.id) })}>{t("aiTakeAll", { n: l.length })}</button>}</h4>
      {l.map((d) => <div key={d.id}><p><b>{d.no}</b> {d.name}<br /><b className="ch">{say(d)}</b><br />{d.ai!.reason}</p>{can && <span><button className="btn sm_" aria-label={`${t("aiTake")}: ${d.no}`} onClick={() => void act("advice.take", { ids: [d.id] })}>{t("aiTake")}</button><button className="btn sm_" aria-label={`${t("aiNo")}: ${d.no}`} onClick={() => void act("advice.no", { ids: [d.id] })}>{t("aiNo")}</button></span>}</div>)}
    </section>
  );
}
