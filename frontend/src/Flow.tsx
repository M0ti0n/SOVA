import { Prio, Progress } from "./Bits";
import { useSova } from "./ctx";
import { counts, itemName, itemsOf, okN, orderProgress, partsD, partsN, pName, progress, skipped, STEPS, zoneName, zoneOf } from "./logic";

export function Flow() {
  const { t, s, sel, select } = useSova(), used = STEPS.filter((k) => s.items.some((i) => i.route.includes(k)));
  if (!s.orders.length) return <p>{t("noOrders")}</p>;
  return (
    <table id="flow">
      <thead><tr><th>{t("order")} / {t("sklop")}</th><th>{t("where")}</th><th>{t("progress")}</th><th>{t("parts")}</th><th>{t("drawings")}</th>{used.map((k) => <th key={k}>{pName(t, k)}</th>)}</tr></thead>
      {s.orders.map((o) => {
        const c = counts(s, o);
        return (
          <tbody key={o.id}>
            <tr className="o"><td><Prio o={o} />{o.number} {o.name}</td><td /><td><Progress x={orderProgress(s, o)} color={o.color} /></td><td>{c.d}/{c.n}</td><td>{c.ok}/{c.all}</td><td colSpan={used.length} /></tr>
            {itemsOf(s, o).map((i) => {
              const z = zoneOf(s, i), k = z?.kind, sk = skipped(i, k);
              return (
                <tr key={i.id} className={sel === i.id ? "sel" : ""} onClick={() => select(i.id)}>
                  <td><button>{itemName(t, i)}</button></td><td>{z ? zoneName(s, z) + (i.location ? `, ${i.location}` : "") : "–"}</td><td><Progress x={progress(i, k)} color={o.color} /></td><td>{partsD(i)}/{partsN(i)}</td><td>{okN(i)}/{i.drawings.length}</td>
                  {used.map((x) => <td key={x}>{!i.route.includes(x) ? null : i.done[x] ? <span className="pip d">✓</span> : sk.includes(x) ? <span className="pip s">{t("skipped")}</span> : x === k ? <span className="pip n">{x === "cut" ? `${partsD(i)}/${partsN(i)}` : t(i.state === "work" ? "working" : "waiting")}</span> : <span className="pip t">–</span>}</td>)}
                </tr>);
            })}
          </tbody>);
      })}
    </table>
  );
}
