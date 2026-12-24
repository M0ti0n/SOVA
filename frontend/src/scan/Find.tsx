import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import { useSova } from "../ctx";
import type { Key as TextKey } from "../i18n";

interface Hit { drawingId: number; partId: number; no: string; drawingName: string; pos: string; name: string; size: string; done: boolean; order: string; orderName: string; zone: string; off: number }
interface Answer { total: number; drawings: number; parts: Hit[]; next: { key: Key; options: { value: string; n: number }[] } | null }
type Key = "shape" | "thickness" | "material" | "zone" | "order";
const KEYS: Key[] = ["shape", "thickness", "material", "zone", "order"];

/** A part without a readable number: SOVA asks what narrows it down the most, until few are left. A person compares and picks. */
export function Find({ read, away, pick, back }: { read: string; /** one is being looked at */ away: boolean; pick: (h: Hit) => void; back: () => void }) {
  const { t, fail } = useSova(), [number, setNumber] = useState(read), [size, setSize] = useState(["", ""]), [said, setSaid] = useState<Partial<Record<Key, string>>>({}), [skip, setSkip] = useState<Key[]>([]), [a, setA] = useState<Answer | null>(null), last = useRef(0);
  const word = (k: Key, v: string) => (k === "shape" ? t(`shape.${v}` as TextKey) : k === "material" ? t(`mat.${v}` as TextKey) : k === "thickness" ? `${v.replace(".", ",")} mm` : v);
  useEffect(() => {
    const id = ++last.current, sizes = size.map((x) => parseFloat(x.replace(",", "."))).filter((x) => x > 0);
    const h = setTimeout(() => { api<Answer>("POST", "/find", { ...said, thickness: said.thickness ? +said.thickness : undefined, number: number.trim() || undefined, sizes, skip }).then((r) => { if (id === last.current) setA(r); }).catch(fail); }, 180);
    return () => clearTimeout(h);
  }, [number, size, said, skip, fail]);
  const known = KEYS.filter((k) => said[k] !== undefined), q = a?.next;
  return (
    <div className="act which" hidden={away}>
      <div className="act-h"><h2>{t("findT")}</h2><span className="sp" /><button className="btn" onClick={back}>{t("camera")}</button></div>
      <div className="fields"><label>{t("findNo")}<input type="search" value={number} placeholder="16?6-20" onChange={(e) => setNumber(e.target.value)} /></label>
        <label>{t("findSize")}<span className="two">{size.map((v, i) => <input key={i} inputMode="decimal" aria-label={t("findSizeN", { n: i + 1 })} value={v} onChange={(e) => setSize(size.map((x, j) => (j === i ? e.target.value : x)))} />)}</span></label></div>
      {(known.length > 0 || skip.length > 0) && <div className="row">{known.map((k) => <button key={k} className="btn on" aria-label={t("findDrop", { x: word(k, said[k]!) })} onClick={() => { const n = { ...said }; delete n[k]; setSaid(n); }}>{word(k, said[k]!)} ✕</button>)}{skip.length > 0 && <button className="lnk" onClick={() => setSkip([])}>{t("findAgain")}</button>}</div>}
      {q && <div className="ask"><b>{t(`ask.${q.key}` as TextKey)}</b><div className="row">{q.options.map((x) => <button key={x.value} className="btn" onClick={() => setSaid({ ...said, [q.key]: x.value })}>{word(q.key, x.value)} <small>{x.n}</small></button>)}<button className="btn" onClick={() => setSkip([...skip, q.key])}>{t("dontKnow")}</button></div></div>}
      {a && <p aria-live="polite"><b>{a.total === 0 ? t("findNone") : t("findN", { n: a.total, d: a.drawings })}</b>{a.total > a.parts.length && ` ${t("findFirst", { n: a.parts.length })}`}</p>}
      <div className="list">{a?.parts.map((h) => <button key={h.partId} className="dwg" onClick={() => pick(h)}><b>{h.no}{h.pos && ` · P${h.pos.replace(/^P/i, "")}`}</b><span>{h.name}{h.size && `, ${h.size} mm`} · {h.drawingName}</span><em>{h.order} · {h.zone || t("inNoZone")}</em></button>)}</div>
      {a && a.total > 0 && <p className="sm">{t("findBent")}</p>}
    </div>
  );
}
