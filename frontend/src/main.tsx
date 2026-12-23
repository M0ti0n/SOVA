import { StrictMode, useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { api, ApiError, type State, type User } from "./api";
import { C, type Choice, type Ctx } from "./ctx";
import { Detail } from "./Detail";
import { PlaceDialog } from "./Dialogs";
import { Floor } from "./Floor";
import { Flow } from "./Flow";
import { isKey, translator, type Lang, type T } from "./i18n";
import { Icon, Owl } from "./icons";
import { eventText, finds } from "./logic";
import { moveItem } from "./move";
import { OrdersPanel, PeoplePanel, WatchPanel } from "./Panels";
import { Settings } from "./Settings";
import { useDrag } from "./useDrag";
import "./styles.css";

const read = (k: string, d: string) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const keep = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private window */ } };
const errorText = (t: T, e: unknown) => {
  if (!(e instanceof ApiError)) { console.error(e); return t("e.other", { status: "?" }); }
  const k = `e.${e.code}`;
  return t(isKey(k) ? k : "e.other", e.args);
};
interface AuthState { user: User | null; fresh: boolean; version: string }

function Root() {
  const [auth, setAuth] = useState<AuthState | null>(null), [lost, setLost] = useState(false);
  const [lang, setL] = useState<Lang>(() => (read("sova.lang", "sl") === "en" ? "en" : "sl")), [theme, setTh] = useState(() => read("sova.theme", "auto"));
  const t = useMemo(() => translator(lang), [lang]);
  const load = useCallback(async () => { try { setAuth(await api<AuthState>("GET", "/auth/state")); setLost(false); } catch { setLost(true); } }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (!lost || auth) return; const h = setTimeout(() => void load(), 3000); return () => clearTimeout(h); });   // the server is starting
  useEffect(() => { document.documentElement.lang = lang; keep("sova.lang", lang); }, [lang]);
  useEffect(() => { if (theme === "auto") delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = theme; keep("sova.theme", theme); }, [theme]);
  if (!auth) return lost ? <p className="band">{t("offline")}</p> : null;
  if (!auth.user) return <SignIn t={t} fresh={auth.fresh} done={load} lang={lang} setLang={setL} />;
  return <App key={auth.user.id} me={auth.user} version={auth.version} t={t} lang={lang} setLang={setL} theme={theme} setTheme={setTh} reloadUser={load} />;
}

function SignIn({ t, fresh, done, lang, setLang }: { t: T; fresh: boolean; done: () => Promise<void>; lang: Lang; setLang: (l: Lang) => void }) {
  const [name, setName] = useState(fresh ? "Admin" : read("sova.name", "")), [password, setPw] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const go = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr("");
    try { await api("POST", "/auth/signin", { name, password }); keep("sova.name", name); await done(); } catch (x) { setErr(errorText(t, x)); setBusy(false); }
  };
  return (
    <main className="signin"><form onSubmit={(e) => void go(e)}>
      <Owl size={84} /><h1>SOVA</h1>
      {fresh && <p className="info">{t("signInFresh")}</p>}
      <label>{t("name")}<input value={name} autoComplete="username" autoFocus={!name} required onChange={(e) => setName(e.target.value)} /></label>
      <label>{t("password")}<input type="password" value={password} autoComplete="current-password" autoFocus={!!name} onChange={(e) => setPw(e.target.value)} /></label>
      {err && <p className="bad" role="alert">{err}</p>}
      <button className="btn main wide" disabled={busy}>{t("signIn")}</button>
      <button type="button" className="lnk" onClick={() => setLang(lang === "sl" ? "en" : "sl")}>{lang === "sl" ? "English" : "Slovenščina"}</button>
    </form></main>
  );
}

type View = "floor" | "flow" | "settings";
type Panel = "orders" | "people" | "watch";
function App(p: { me: User; version: string; t: T; lang: Lang; setLang: (l: Lang) => void; theme: string; setTheme: (v: string) => void; reloadUser: () => Promise<void> }) {
  const { me, t } = p, can = me.role !== "viewer";
  const [s, setS] = useState<State | null>(null), [lost, setLost] = useState(false), [view, setView] = useState<View>("floor"), [panel, setPanel] = useState<Panel>("orders"), [edit, setEdit] = useState(false);
  const [sel, select] = useState<number | null>(null), [hot, setHot] = useState<number | null>(null), [menu, setMenu] = useState(false), [toast, setToast] = useState("");
  const [dlg, setDlg] = useState<{ n: ReactNode; wide?: boolean } | null>(null), dref = useRef<HTMLDialogElement>(null), th = useRef(0), seq = useRef(0), tr = useRef(t);
  tr.current = t;

  const say = useCallback((x: string) => { setToast(x); clearTimeout(th.current); th.current = window.setTimeout(() => setToast(""), 4500); }, []);
  const { reloadUser } = p;
  const fail = useCallback((e: unknown) => { if (e instanceof ApiError && e.status === 401) void reloadUser(); else say(errorText(tr.current, e)); }, [say, reloadUser]);
  const reload = useCallback(async () => {
    const n = ++seq.current;
    try { const x = await api<State>("GET", "/state"); if (n === seq.current) { setS(x); setLost(false); } }
    catch (e) { if (e instanceof ApiError && e.status === 401) await reloadUser(); else setLost(true); }
  }, [reloadUser]);

  // live: the server says when something changed; after a lost connection, and at midnight, everything is read again
  useEffect(() => {
    let es: EventSource, h = 0, v = "", off = false;
    const start = () => {
      es = new EventSource("/api/live");
      es.onmessage = (m: MessageEvent<string>) => { if (m.data !== v) { v = m.data; void reload(); } };
      es.onerror = () => { v = ""; setLost(true); if (es.readyState === EventSource.CLOSED && !off) { void reload(); h = window.setTimeout(start, 3000); } };
      es.onopen = () => setLost(false);
    };
    start();
    const day = setInterval(() => void reload(), 15 * 60_000);
    return () => { off = true; es.close(); clearTimeout(h); clearInterval(day); };
  }, [reload]);

  const close = useCallback(() => setDlg(null), []);
  const open = useCallback((n: ReactNode, wide?: boolean) => setDlg({ n, wide }), []);
  useEffect(() => { const d = dref.current; if (dlg && d && !d.open) d.showModal(); if (!dlg && d?.open) d.close(); }, [dlg]);

  const act = useCallback(async (name: string, params: Record<string, unknown> = {}) => {
    try { await api("POST", "/do", { act: name, ...params }); await reload(); return true; } catch (e) { fail(e); return false; }
  }, [reload, fail]);
  const ask = useCallback((title: string, text: string, choices: Choice[]) => setDlg({
    n: <div className="form"><h2>{title}</h2>{text && <p>{text}</p>}<div className="row">{choices.map(([l, f], n) => <button key={n} className={`btn${n ? "" : " main"}`} onClick={() => { setDlg(null); f(); }}>{l}</button>)}</div></div>,
  }), []);

  const undo = useCallback(async () => {
    const u = s?.undo;
    if (!u) return;
    try { await api("POST", "/undo"); await reload(); say(tr.current("undoneToast", { x: eventText(tr.current, u.act, u.args) })); } catch (e) { fail(e); }
  }, [s, reload, say, fail]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "z" && can && !dlg && !(e.target as Element).matches("input,textarea,select")) { e.preventDefault(); void undo(); } };
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, [undo, can, dlg]);

  const base = s && { t, lang: p.lang, setLang: p.setLang, theme: p.theme, setTheme: p.setTheme, s, me, can, sel, select, act, reload, open, close, ask, say, fail };
  const move: Ctx["move"] = (i, z) => { if (base) moveItem(base, i, z, (to) => open(<PlaceDialog i={i} z={to} to />)); };
  useDrag(can && view === "floor" && !edit && !dlg, (d, to) => {
    if (!s) return;
    if (d.person) { const w = s.people.find((x) => x.id === d.person); if (w && (to.zone ?? null) !== w.zoneId && (to.zone || to.list)) void act("person.zone", { id: d.person, zoneId: to.zone ?? null }); }
    else { const i = s.items.find((x) => x.id === d.item); if (i && (to.zone || to.list)) move(i, s.zones.find((z) => z.id === to.zone) ?? null); }
  });
  if (!base || !s) return lost ? <p className="band">{t("offline")}</p> : null;

  const F = finds(t, s), reds = F.filter((f) => f.tone === "r").length, item = s.items.find((i) => i.id === sel);
  return (
    <C.Provider value={{ ...base, move }}>
      <div id="app">
        <header id="top">
          <div className="menu"><button className="brand" aria-expanded={menu} onClick={() => setMenu(!menu)}><Owl /><h1>SOVA</h1><span aria-hidden="true">▾</span></button>
            {menu && <><div className="shade" onClick={() => setMenu(false)} /><div className="drop"><button onClick={() => { setView("settings"); setEdit(false); setMenu(false); }}>{t("settings")}</button><button onClick={() => { api("POST", "/auth/signout").then(reloadUser).catch(fail); }}>{t("signOut")}</button><small>{t("version", { v: p.version })}</small></div></>}</div>
          <button aria-pressed={view === "floor"} onClick={() => setView("floor")}>{t("floor")}</button><button aria-pressed={view === "flow"} onClick={() => { setView("flow"); setEdit(false); }}>{t("flow")}</button><span className="sp" />
          {can ? <><button disabled={!s.undo} title={s.undo ? eventText(t, s.undo.act, s.undo.args) : undefined} onClick={() => void undo()}>{t("undo")}</button>{view === "floor" && <button aria-pressed={edit} onClick={() => setEdit(!edit)}>{t(edit ? "doneEditing" : "editHall")}</button>}</> : <span className="note">{t("viewOnlyNote")}</span>}
          <span className="user">{me.name}</span>
        </header>
        {lost && <p className="band">{t("offline")}</p>}
        {me.role === "admin" && !me.hasPassword && view !== "settings" && <p className="band">{t("adminNoPassword")} <button className="lnk" onClick={() => setView("settings")}>{t("setPassword")}</button></p>}
        {view === "settings" ? <Settings version={p.version} reload={reloadUser} /> : (
          <div id="body">
            <nav id="rail" aria-label={t("orders")}>{(["orders", "people", "watch"] as const).map((k) => <button key={k} aria-pressed={panel === k} onClick={() => setPanel(k)}><Icon n={k} />{t(k)}{k === "watch" && reds > 0 && <b>{reds}</b>}</button>)}</nav>
            <aside id="left" className="side" data-list="">{panel === "orders" ? <OrdersPanel /> : panel === "people" ? <PeoplePanel /> : <WatchPanel list={F} show={(f) => { setView("floor"); select(f.item ?? null); setHot(f.zone ?? null); setTimeout(() => setHot(null), 2500); }} />}</aside>
            <main id="main">{view === "floor" ? <Floor edit={edit && can} hot={hot} /> : <Flow />}</main>
            {item && <aside id="det" className="side"><Detail key={item.id} i={item} /></aside>}
          </div>)}
      </div>
      <dialog ref={dref} className={dlg?.wide ? "wide" : ""} onClose={close} onClick={(e) => { if (e.target === dref.current) close(); }}>{dlg && <><button className="x" aria-label={t("close")} onClick={close}>✕</button>{dlg.n}<div className="toast" role="status">{toast}</div></>}</dialog>
      {!dlg && <div className="toast" role="status">{toast}</div>}
    </C.Provider>
  );
}

createRoot(document.getElementById("root")!).render(<StrictMode><Root /></StrictMode>);
