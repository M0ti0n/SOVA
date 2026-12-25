import { Fragment, useState } from "react";
import type { Item } from "./api";
import { itemState, Prio, Progress } from "./Bits";
import { useSova } from "./ctx";
import { average, counts, groups, isParts, itemName, itemsOf, okN, orderProgress, partsD, partsN, pName, skipped, stageParts, zoneName, zoneOf } from "./logic";

/** The same picture as a table: each sklop, and opened, each of its drawings. */
export function Flow() {
  const { t, s, sel, select } = useSova(), used = s.stages.map((x) => x.key).filter((k) => s.items.some((i) => i.route.includes(k))), [open, setOpen] = useState<string[]>([]);
  if (!s.orders.length) return <p>{t("noOrders")}</p>;
  const pip = (i: Item, x: string) => {
    const k = zoneOf(s, i)?.kind;
    return !i.route.includes(x) ? null : i.done[x] ? <span className="pip d">✓</span> : skipped(s, i, k).includes(x) ? <span className="pip s">{t("skipped")}</span> : x === k ? <span className="pip n">{isParts(x) ? stageParts([i], x).join("/") : t(i.state === "work" ? "working" : "waiting")}</span> : <span className="pip t">{isParts(x) && stageParts([i], x)[0] ? stageParts([i], x).join("/") : "–"}</span>;
  };
  return (
    <table id="flow">
      <thead><tr><th>{t("order")} / {t("sklop")}</th><th>{t("where")}</th><th>{t("progress")}</th><th>{t("parts")}</th><th>{t("complete2")}</th>{used.map((k) => <th key={k}>{pName(t, s, k)}</th>)}</tr></thead>
      {s.orders.map((o) => {
        const c = counts(s, o), sk = new Map<string, Item[]>();
        for (const i of itemsOf(s, o)) sk.set(i.sklop, [...(sk.get(i.sklop) ?? []), i]);
        return (
          <tbody key={o.id}>
            <tr className="o"><td><Prio o={o} />{o.number} {o.name}</td><td /><td><Progress x={orderProgress(s, o)} color={o.color} /></td><td>{c.d}/{c.n}</td><td>{c.ok}/{c.all}</td><td colSpan={used.length} /></tr>
            {[...sk.values()].map((l) => {
              const key = `${o.id}|${l[0].sklop}`, is = open.includes(key), ds = { drawings: l.flatMap((i) => i.drawings) };
              return (
                <Fragment key={key}>
                  <tr className={l.some((i) => i.id === sel) ? "sel" : ""} onClick={() => select((l.find((i) => i.zoneId) ?? l[0]).id)}>
                    <td><div className="skn"><button aria-expanded={is} aria-label={t("showDrawings", { s: itemName(t, l[0]) })} className="tg" onClick={(e) => { e.stopPropagation(); setOpen(is ? open.filter((x) => x !== key) : [...open, key]); }}>{is ? "▾" : "▸"}</button><button>{itemName(t, l[0])}</button></div></td>
                    <td className="at">{groups(l).map((g) => { const z = zoneOf(s, g); return <div key={g.ids[0]}>{z ? zoneName(s, z) + (g.location ? `, ${g.location}` : "") : t("notStarted")}{l.length > 1 && <small> ({g.items.length})</small>}</div>; })}</td>
                    <td><Progress x={average(s, l)} color={o.color} /></td><td>{partsD(ds)}/{partsN(ds)}</td><td>{okN(ds)}/{l.length}</td>
                    {used.map((x) => { const has = l.filter((i) => i.route.includes(x)), d = has.filter((i) => i.done[x]).length, now = has.some((i) => zoneOf(s, i)?.kind === x), bad = has.some((i) => skipped(s, i, zoneOf(s, i)?.kind).includes(x));
                      return <td key={x}>{!has.length ? null : l.length === 1 ? pip(l[0], x) : <span className={`pip ${d === has.length ? "d" : bad ? "s" : now ? "n" : "t"}`}>{d === has.length ? "✓" : `${d}/${has.length}`}</span>}</td>; })}
                  </tr>
                  {is && l.map((i) => <tr key={i.id} className={`dr${i.id === sel ? " sel" : ""}`} onClick={() => select(i.id)}><td><b>{i.drawings[0]?.no}</b> {i.drawings[0]?.name}</td><td className="at">{zoneOf(s, i)?.name ?? t("notStarted")}</td><td>{itemState(t, s, i)[1]}</td><td>{partsD(i)}/{partsN(i)}</td><td />{used.map((x) => <td key={x}>{pip(i, x)}</td>)}</tr>)}
                </Fragment>);
            })}
          </tbody>);
      })}
    </table>
  );
}
