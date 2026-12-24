import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type { Item, Order } from "./api";
import { Prio } from "./Bits";
import { useSova } from "./ctx";
import { keep, read } from "./device";
import { DrawingDialog } from "./Dialogs";
import { average, held, isMade, isPark, itemName, itemsOf, pct, pName, stageNow, zoneName, zoneOf } from "./logic";

const Ring = ({ x }: { x: number }) => (
  <svg className="ring" viewBox="0 0 100 100" role="img" aria-label={pct(x)}><circle cx="50" cy="50" r="42" /><circle className="v" cx="50" cy="50" r="42" pathLength={100} strokeDasharray={`${x * 100} 100`} transform="rotate(-90 50 50)" /><text x="50" y="51">{pct(x)}</text></svg>
);
/** As large as it can be without scrolling. box has a fixed height; inner is all that is in it. */
function fit(box: HTMLElement, inner: HTMLElement, lo: number, hi: number) {
  for (let n = 0; n < 8; n++) { const m = (lo + hi) / 2; inner.style.zoom = String(m); if (box.scrollHeight <= box.clientHeight) lo = m; else hi = m; }
  inner.style.zoom = String(lo);
}

/** One order as its BOM: the machine, its sklopi, and in each a square for every drawing, in the color of the stage it is in. */
export function Tree({ ord, setOrd }: { ord: number | null; setOrd: (id: number) => void }) {
  const { t, s, ask } = useSova(), at = Math.max(0, s.orders.findIndex((x) => x.id === ord)), o = s.orders.at(at) as Order | undefined;
  // full: over the whole screen, for a TV or a meeting; paper: as it is printed, "plain" without what holds the order up
  const [full, setFull] = useState(false), [paper, setPaper] = useState<"" | "ours" | "plain">(""), [turn, setTurn] = useState(() => read("sova.turn", "") === "1");
  const box = useRef<HTMLElement>(null), inner = useRef<HTMLDivElement>(null), n = s.orders.length;
  const step = useCallback((d: number) => { if (n) setOrd(s.orders[(at + d + n) % n].id); }, [at, n, s.orders, setOrd]);

  const leave = useCallback(() => { setFull(false); if (document.fullscreenElement) void document.exitFullscreen().catch(() => {}); }, []);
  useEffect(() => {
    if (!full) return;
    const change = () => { if (!document.fullscreenElement) setFull(false); }, key = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector("dialog[open]")) leave(); };
    document.addEventListener("fullscreenchange", change); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("fullscreenchange", change); document.removeEventListener("keydown", key); };
  }, [full, leave]);
  useEffect(() => () => { if (document.fullscreenElement) void document.exitFullscreen().catch(() => {}); }, []);
  useEffect(() => { if (!full || !turn || n < 2) return; const h = setInterval(() => { if (!document.querySelector("dialog[open]")) step(1); }, 20_000); return () => clearInterval(h); }, [full, turn, n, step]);
  const enter = () => { setFull(true); void document.documentElement.requestFullscreen?.().catch(() => { /* not on this device: it still covers the page */ }); };

  useLayoutEffect(() => {
    const b = box.current, i = inner.current;
    if (!b || !i) return;
    if (!full && !paper) { i.style.zoom = ""; return; }
    const f = () => fit(b, i, paper ? 0.45 : 0.8, paper ? 1.15 : 3);
    f();
    if (paper) return;
    const w = new ResizeObserver(f); w.observe(b);
    return () => w.disconnect();
  });
  useEffect(() => {
    if (!paper) return;
    const done = () => setPaper("");
    window.addEventListener("afterprint", done);
    const h = setTimeout(() => window.print(), 60);
    return () => { clearTimeout(h); window.removeEventListener("afterprint", done); };
  }, [paper]);

  if (!o) return <p>{t("noOrders")}</p>;
  const print = () => ask(t("printT"), t("printQ"), [[t("printOurs"), () => setPaper("ours")], [t("printPlain"), () => setPaper("plain")], [t("cancel"), () => {}]]);
  return (
    <section id="tree" ref={box} className={paper ? "paper" : full ? "full" : ""} aria-label={t("tree")}>
      {!paper && <div className="tb">
        {n > 1 && <button className="btn" aria-label={t("prevOrder")} onClick={() => step(-1)}>‹</button>}
        <select aria-label={t("order")} value={o.id} onChange={(e) => setOrd(+e.target.value)}>{s.orders.map((x) => <option key={x.id} value={x.id}>{x.number} {x.name}</option>)}</select>
        {n > 1 && <button className="btn" aria-label={t("nextOrder")} onClick={() => step(1)}>›</button>}
        <span className="sp" />
        {full ? <>{n > 1 && <label className="chk"><input type="checkbox" checked={turn} onChange={(e) => { setTurn(e.target.checked); keep("sova.turn", e.target.checked ? "1" : ""); }} />{t("turnOrders")}</label>}<button className="btn" onClick={leave}>{t("close")}</button></>
          : <><button className="btn" onClick={enter}>{t("fullScreen")}</button><button className="btn" onClick={print}>{t("print")}</button></>}
      </div>}
      <div ref={inner}><Machine key={o.id} o={o} plain={paper === "plain"} dated={!!paper} /></div>
    </section>
  );
}

function Machine({ o, plain, dated }: { o: Order; plain: boolean; dated: boolean }) {
  const { t, s, open } = useSova(), [shown, setShown] = useState<string[]>([]), its = itemsOf(s, o);
  const used = s.stages.map((x) => x.key).filter((k) => its.some((i) => i.route.includes(k) || stageNow(s, i) === k)), rank = (k: string) => (k === "end" ? used.length : used.indexOf(k));
  // from the first stage to the last one the color only grows stronger; finished is green, not started gray
  const color = (k: string) => (k === "end" ? "var(--ok)" : k === "" ? "var(--dot)" : `color-mix(in oklab, var(--g1) ${Math.round((rank(k) / Math.max(1, used.length - 1)) * 100)}%, var(--g0))`);
  const sk = new Map<string, Item[]>();
  for (const i of its) sk.set(i.sklop, [...(sk.get(i.sklop) ?? []), i]);
  const rows = [...sk.values()].map((l) => ({ l: [...l].sort((a, b) => rank(stageNow(s, b)) - rank(stageNow(s, a))), bad: plain ? [] : l.flatMap((i) => { const why = held(t, s, i); return why ? [{ i, why }] : []; }) }));
  const last = rows.reduce((a, r, n) => (r.bad.length ? n : a), -1), stops = rows.flatMap((r) => why(r.bad).map(([w, l]) => ({ name: itemName(t, r.l[0]), w, l })));
  const now = ["", ...used, "end"].map((k) => [k, its.filter((i) => stageNow(s, i) === k).length] as const).filter(([, n]) => n), most = [...now].filter(([k]) => k && k !== "end").sort((a, b) => b[1] - a[1])[0];
  const label = (k: string) => (k === "" ? t("notStartedCap") : k === "end" ? t("allDone") : pName(t, s, k));
  return (
    <>
      <p className="lgd">{now.map(([k, n]) => <span key={k}><i style={{ background: color(k) }} />{label(k)} <b>{n}</b></span>)}<span>{t("oneSquare")}</span></p>
      <div className={`mtop${last >= 0 ? " r" : ""}`}>
        <div className="root"><Ring x={average(s, its)} /><div><h2>{!plain && <Prio o={o} />}{o.number}</h2><b>{o.name}</b><p>{t("madeOf", { a: its.filter((i) => isMade(s, i)).length, b: its.length })}</p>{dated && <p>{t("stateOn", { d: new Date().toLocaleDateString("sl-SI") })}</p>}</div></div>
        {!plain && <div className="stops"><h3>{t("holdsUp")}</h3>{stops.slice(0, 4).map((x, n) => <p key={n} className="bad"><b>{x.name}</b> {x.l.length === 1 ? `${x.l[0].drawings[0]?.no}, ${x.w}` : `${x.w} (${x.l.length})`}</p>)}{stops.length > 4 && <p className="bad">{t("moreN", { n: stops.length - 4 })}</p>}{!stops.length && <p className="good">{t("nothingHolds")}</p>}{most && <p>{t("mostAt", { p: pName(t, s, most[0]), n: most[1] })}</p>}</div>}
      </div>
      <ul className="tree">{rows.map(({ l, bad }, n) => {
        const key = l[0].sklop, is = shown.includes(key), x = average(s, l), name = itemName(t, l[0]);
        return (
          <li key={key} className={bad.length ? "r" : ""} style={{ "--up": n <= last ? "var(--hot)" : "var(--ln)", "--dn": n < last ? "var(--hot)" : n < rows.length - 1 ? "var(--ln)" : "transparent" } as CSSProperties}>
            <button className="sk" aria-expanded={is} aria-label={`${name}, ${pct(x)}`} onClick={() => setShown(is ? shown.filter((y) => y !== key) : [...shown, key])}>
              <span className="nd"><span><b><i aria-hidden="true">{is ? "▾" : "▸"}</i>{name}</b><b>{pct(x)}</b></span><small>{t("madeOf", { a: l.filter((i) => isMade(s, i)).length, b: l.length })}</small>{bad.length > 0 && <small className="bad">{why(bad).map(([w, y]) => (y.length > 1 ? `${w} (${y.length})` : w)).join(", ")}</small>}</span>
              <span className="sq" aria-hidden="true">{l.map((i) => <i key={i.id} title={`${i.drawings[0]?.no} ${i.drawings[0]?.name}: ${label(stageNow(s, i))}`} className={bad.some((b) => b.i === i) ? "w" : ""} style={{ background: color(stageNow(s, i)) }} />)}</span>
            </button>
            {is && <div className="ds">{l.map((i) => {
              const d = i.drawings[0], z = zoneOf(s, i), w = bad.find((b) => b.i === i)?.why;
              return <button key={i.id} className={w ? "w" : ""} style={{ "--c": color(stageNow(s, i)) } as CSSProperties} onClick={() => open(<DrawingDialog id={d.id} />, true)}><b>{d.no}</b><span>{d.name}</span>
                <small className={w ? "bad" : ""}>{stageNow(s, i) === "end" ? t("allDone") : !z ? label(stageNow(s, i)) : zoneName(s, z) + (isPark(z.kind) && i.location ? `, ${i.location}` : i.done[z.kind] ? " ✓" : "")}{w && `, ${w}`}</small>{d.parent && <small>{t("inside", { p: d.parent })}</small>}</button>;
            })}</div>}
          </li>);
      })}</ul>
    </>
  );
}
/** what is held up, together by reason */
const why = (l: { i: Item; why: string }[]) => { const m = new Map<string, Item[]>(); for (const x of l) m.set(x.why, [...(m.get(x.why) ?? []), x.i]); return [...m]; };
