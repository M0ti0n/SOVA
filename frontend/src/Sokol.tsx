import { useEffect, useState } from "react";
import { api } from "./api";
import { errorText, useSova } from "./ctx";
import { when } from "./logic";

/** One file SOKOL knows. f, p: its folder in SOKOL and the path in it; can: SOVA's server has that folder too, so it can be opened here. */
interface Found { f: string; p: string; share: string; size: number; at: string; can: boolean }
interface Answer { found: number; listing: boolean; many: boolean; items: Found[] }
const KINDS = ["", "dwg", "dxf", "pdf", "step"] as const;
/** What stays while somebody looks at something else in between: the words, the kind, what was found. */
export interface SokolUi { q: string; kind: (typeof KINDS)[number]; r: Answer | null; bad: string }
export const SOKOL: SokolUi = { q: "", kind: "", r: null, bad: "" };

const nameOf = (p: string) => p.slice(p.lastIndexOf("/") + 1), dirOf = (p: string) => p.slice(0, Math.max(0, p.lastIndexOf("/")));
const place = (x: Found, many: boolean) => [many || !x.p.includes("/") ? x.f : "", ...dirOf(x.p).split("/")].filter(Boolean).join(" / ");
const sizeText = (n: number) => (n < 1048576 ? `${Math.max(1, Math.round(n / 1024))} kB` : `${(n / 1048576).toFixed(1).replace(".", ",")} MB`);

/** The left side: search over the whole file server, as in DETEL. A press on a file (also a long one, or a right click) says where it is and opens it. */
export function SokolPanel({ ui, set }: { ui: SokolUi; set: (u: Partial<SokolUi>) => void }) {
  const { t, open, close, view } = useSova(), [wake, setWake] = useState(0);
  // the newest files are other ones when somebody comes back to the tablet
  useEffect(() => { const f = () => { if (!document.hidden) setWake((n) => n + 1); }; document.addEventListener("visibilitychange", f); return () => document.removeEventListener("visibilitychange", f); }, []);
  useEffect(() => {
    let off = false;
    const h = setTimeout(() => { api<Answer>("POST", "/sokol/search", { q: ui.q, kind: ui.kind }).then((r) => { if (!off) set({ r, bad: "" }); }).catch((e: unknown) => { if (!off) set({ r: null, bad: errorText(e) }); }); }, ui.q ? 250 : 0);
    return () => { off = true; clearTimeout(h); };
  }, [ui.q, ui.kind, wake]);   // eslint-disable-line
  const menu = (x: Found) => open(
    <div className="form"><h2>{nameOf(x.p)}</h2><p className="path">{x.share ? `${x.share}\\${dirOf(x.p).replaceAll("/", "\\")}` : place(x, true)}</p><p className="sm">{when(x.at)} · {sizeText(x.size)}</p>
      {!x.can && <p>{t("sokolCannot")}</p>}
      <div className="row"><button className="btn main" disabled={!x.can} onClick={() => view(x.f, x.p)}>{t("openIt")}</button><button className="btn" onClick={close}>{t("cancel")}</button></div></div>);
  const r = ui.r;
  return (
    <>
      <h2>SOKOL</h2>
      <p>{t("sokolHow")}</p>
      <input type="search" enterKeyHint="search" autoComplete="off" aria-label={t("sokolFind")} placeholder={t("ph.sokol")} maxLength={300} value={ui.q} onChange={(e) => set({ q: e.target.value })} />
      <div className="seg kinds" role="group" aria-label={t("fileKind")}>{KINDS.map((k) => <button key={k} aria-pressed={ui.kind === k} onClick={() => set({ kind: k })}>{k ? k.toUpperCase() : t("allKinds")}</button>)}</div>
      {ui.bad ? <p className="bad" role="alert">{ui.bad}</p> : !r ? <p className="sm">{t("searching")}</p> : <>
        {r.listing && <p className="sm">{t("sokolListing")}</p>}
        {r.items.length > 0 && <div className="grp">{t(ui.q.trim() ? "foundN" : "newestFiles", { n: r.found })}{r.found > r.items.length && ui.q.trim() && <small>{t("shownN", { n: r.items.length })}</small>}</div>}
        <div className="list">{r.items.map((x) => <button key={`${x.f}/${x.p}`} className={`dwg fil${x.can ? "" : " far"}`} aria-haspopup="dialog" onClick={() => menu(x)} onContextMenu={(e) => { e.preventDefault(); menu(x); }}><b>{nameOf(x.p)}</b><span>{place(x, r.many)}<br />{when(x.at)}</span><em>{nameOf(x.p).split(".").pop()!.toUpperCase()}</em></button>)}</div>
        {!r.items.length && <p>{t("noMatch")}</p>}
      </>}
    </>
  );
}
