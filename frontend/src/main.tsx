import { lazy, StrictMode, Suspense, useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { api, ApiError, type State, type User } from "./api";
import { C, errorText, type Choice, type Ctx } from "./ctx";
import { Bar, type FileTab } from "./Bar";
import { Detail } from "./Detail";
import { keep, read, setDevice } from "./device";
import { DrawingDialog, PlaceDialog } from "./Dialogs";
import { Floor } from "./Floor";
import { Flow } from "./Flow";
import { t } from "./i18n";
import { Icon, Owl } from "./icons";
import { eventText, finds, groupOf, placeIn, type Place } from "./logic";
import { moveItems } from "./move";
import { OrdersPanel, PeoplePanel, WatchPanel } from "./Panels";
import { Settings, type SetTab } from "./Settings";
import { SOKOL, SokolPanel, type SokolUi } from "./Sokol";
import { useDrag } from "./useDrag";
import { Tree } from "./Tree";
import { Viewer } from "./Viewer";
import { isStep, type From } from "./draw/sheet";
import { diag, flush, startDiag } from "./diag";
import "./styles.css";

setDevice({});
const View3d = lazy(() => import("./View3d").then((m) => ({ default: m.View3d })));
const Scan = lazy(() => import("./scan/Scan").then((m) => ({ default: m.Scan })));
interface AuthState { user: User | null; fresh: boolean; version: string }

function Root() {
  const [auth, setAuth] = useState<AuthState | null>(null), [lost, setLost] = useState(false);
  const [theme, setTh] = useState(() => read("sova.theme", "auto"));
  const load = useCallback(async () => { try { setAuth(await api<AuthState>("GET", "/auth/state")); setLost(false); } catch { setLost(true); } }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (!lost || auth) return; const h = setTimeout(() => void load(), 3000); return () => clearTimeout(h); });   // the server is starting
  useEffect(() => { if (theme === "auto") delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = theme; keep("sova.theme", theme); }, [theme]);
  if (!auth) return lost ? <p className="band">{t("offline")}</p> : null;
  if (!auth.user) return <SignIn fresh={auth.fresh} done={load} />;
  return <App key={auth.user.id} me={auth.user} version={auth.version} theme={theme} setTheme={setTh} reloadUser={load} />;
}

function SignIn({ fresh, done }: { fresh: boolean; done: () => Promise<void> }) {
  const [name, setName] = useState(fresh ? "Admin" : read("sova.name", "")), [password, setPw] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const go = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr("");
    try { await api("POST", "/auth/signin", { name, password }); keep("sova.name", name); await done(); } catch (x) { setErr(errorText(x)); setBusy(false); }
  };
  return (
    <main className="signin"><form onSubmit={(e) => void go(e)}>
      <Owl size={84} /><h1>SOVA</h1>
      {fresh && <p className="info">{t("signInFresh")}</p>}
      <label>{t("name")}<input value={name} autoComplete="username" autoFocus={!name} required onChange={(e) => setName(e.target.value)} /></label>
      <label>{t("password")}<input type="password" value={password} autoComplete="current-password" autoFocus={!!name} onChange={(e) => setPw(e.target.value)} /></label>
      {err && <p className="bad" role="alert">{err}</p>}
      <button className="btn main wide" disabled={busy}>{t("signIn")}</button>
    </form></main>
  );
}

/** what is on the screen; a number: that open drawing */
export type View = "floor" | "flow" | "tree" | "settings" | number;
const tabsKey = (u: User) => `sova.tabs.${u.id}`;
function savedTabs(u: User): FileTab[] {
  try { return (JSON.parse(read(tabsKey(u), "[]")) as { ord: From; name: string }[]).map((x, i) => ({ id: i + 1, ord: x.ord, name: x.name, seen: false, dirty: 0, closing: 0 })); } catch { return []; }
}
type Panel = "orders" | "people" | "watch" | "sokol";
function App(p: { me: User; version: string; theme: string; setTheme: (v: string) => void; reloadUser: () => Promise<void> }) {
  const { me } = p, can = me.role !== "viewer";
  const [s, setS] = useState<State | null>(null), [lost, setLost] = useState(false), [view, setView] = useState<View>("floor"), [panel0, setPanel] = useState<Panel>("orders"), [su, setSu0] = useState<SokolUi>(SOKOL), [edit, setEdit] = useState(false);
  const [sel, select] = useState<number | null>(null), [hot, setHot] = useState<number | null>(null), [toast, setToast] = useState("");
  const [setTab, setSetTab] = useState<SetTab>("personal"), [tabs, setTabs] = useState<FileTab[]>(() => savedTabs(me)), [home, setHome] = useState<"floor" | "flow" | "tree">("floor");
  const [want, setWant] = useState<Place | null>(() => { try { return JSON.parse(read("sova.place", "null")) as Place | null; } catch { return null; } });
  const goTo = useCallback((x: Place) => { setWant(x); keep("sova.place", JSON.stringify(x)); }, []);
  const place = useMemo(() => (s ? placeIn(s, want) : {}), [s, want]);
  const [ord, setOrd0] = useState(() => +read("sova.order", "0")), setOrd = useCallback((id: number) => { setOrd0(id); keep("sova.order", String(id)); }, []);
  const [scan, setScan] = useState(false), endScan = useCallback(() => setScan(false), []);
  const file = typeof view === "number", panel = panel0 === "sokol" && s && !s.sokol ? "orders" : panel0, setSu = useCallback((u: Partial<SokolUi>) => setSu0((x) => ({ ...x, ...u })), []);
  const [dlg, setDlg] = useState<{ n: ReactNode; wide?: boolean } | null>(null), dref = useRef<HTMLDialogElement>(null), th = useRef(0), seq = useRef(0);

  useEffect(startDiag, []);
  // every message shown is in the log too: it is what the user saw
  const say = useCallback((x: string) => { diag("toast", x); setToast(x); clearTimeout(th.current); th.current = window.setTimeout(() => setToast(""), 4500); }, []);
  const { reloadUser } = p;
  const fail = useCallback((e: unknown) => { if (e instanceof ApiError && e.status === 401) void reloadUser(); else say(errorText(e)); }, [say, reloadUser]);
  const reload = useCallback(async () => {
    const n = ++seq.current;
    try { const x = await api<State>("GET", "/state"); if (n === seq.current) { setS(x); setLost(false); } }
    catch (e) { if (e instanceof ApiError && e.status === 401) await reloadUser(); else setLost(true); }
  }, [reloadUser]);
  const was = useRef(false);
  useEffect(() => { if (was.current !== lost) { was.current = lost; diag("live", lost ? "Connection with the server lost" : "Connected again"); } }, [lost]);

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

  // open drawings: remembered on this device, read again only when their tab is shown; an order that is gone takes its tabs along
  useEffect(() => keep(tabsKey(me), JSON.stringify(tabs.map(({ ord, name }) => ({ ord, name })))), [tabs, me]);
  const go = useCallback((v: View) => {
    diag("view", typeof v === "number" ? "Tab with a drawing" : v);
    setView(v);
    if (v === "floor" || v === "flow" || v === "tree") setHome(v);
    if (v !== "floor") setEdit(false);
    if (typeof v === "number") setTabs((x) => x.map((y) => (y.id === v && !y.seen ? { ...y, seen: true } : y)));
  }, []);
  const tab = useCallback((id: number, c: Partial<FileTab>) => setTabs((x) => x.map((y) => (y.id === id ? { ...y, ...c } : y))), []);
  const closeTab = (id: number) => {
    const i = tabs.findIndex((x) => x.id === id), next = tabs[i + 1] ?? tabs[i - 1];
    setTabs((x) => x.filter((y) => y.id !== id));
    if (view === id) go(next?.id ?? home);
  };
  useEffect(() => { if (!s) return; const there = (y: FileTab) => (typeof y.ord === "string" ? s.sokol : s.orders.some((o) => o.id === y.ord)); setTabs((x) => (x.every(there) ? x : x.filter(there))); }, [s]);
  useEffect(() => { if (file && !tabs.some((x) => x.id === view)) go(home); }, [file, tabs, view, home, go]);
  useEffect(() => {
    if (!can || !tabs.some((x) => x.dirty)) return;
    const f = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", f);
    return () => window.removeEventListener("beforeunload", f);
  }, [tabs, can]);
  const show = (ord: From, name: string) => {
    diag("file", `Opened ${name}`, { order: typeof ord === "string" ? "SOKOL" : s?.orders.find((o) => o.id === ord)?.number });
    const here = tabs.find((x) => x.ord === ord && x.name === name), id = here?.id ?? Math.max(0, ...tabs.map((x) => x.id)) + 1;
    if (!here) setTabs((x) => [...x, { id, ord, name, seen: true, dirty: 0, closing: 0 }]);
    setDlg(null); go(id);
  };

  const close = useCallback(() => setDlg(null), []);
  const open = useCallback((n: ReactNode, wide?: boolean) => setDlg({ n, wide }), []);
  useEffect(() => { const d = dref.current; if (dlg && d && !d.open) d.showModal(); if (!dlg && d?.open) d.close(); }, [dlg]);

  const doing = useRef(new Map<string, Promise<boolean>>());
  const act = useCallback((name: string, params: Record<string, unknown> = {}) => {
    // pressed twice: the second press is the first one, until the screen shows what it did and the field is empty
    const key = JSON.stringify([name, params]), now = doing.current.get(key);
    if (now) return now;
    const p = (async () => { try { await api("POST", "/do", { act: name, ...params }); await reload(); return true; } catch (e) { fail(e); return false; } })();
    doing.current.set(key, p);
    void p.finally(() => setTimeout(() => doing.current.delete(key), 50));
    return p;
  }, [reload, fail]);
  const ask = useCallback((title: string, text: string, choices: Choice[]) => setDlg({
    n: <div className="form"><h2>{title}</h2>{text && <p>{text}</p>}<div className="row">{choices.map(([l, f], n) => <button key={n} className={`btn${n ? "" : " main"}`} onClick={() => { setDlg(null); f(); }}>{l}</button>)}</div></div>,
  }), []);

  const undo = useCallback(async () => {
    const u = s?.undo;
    if (!u) return;
    try { await api("POST", "/undo"); await reload(); say(t("undoneToast", { x: eventText(t, u.act, u.args) })); } catch (e) { fail(e); }
  }, [s, reload, say, fail]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "z" && can && !dlg && !file && !(e.target as Element).matches("input,textarea,select")) { e.preventDefault(); void undo(); } };
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, [undo, can, dlg, file]);

  const base = s && { t, theme: p.theme, setTheme: p.setTheme, s, me, can, sel, select, act, reload, open, close, ask, say, fail, view: (o: From, f: string) => { setScan(false); show(o, f); }, seek: (q: string) => { setSu({ q, kind: "" }); setPanel("sokol"); setDlg(null); setScan(false); if (typeof view === "number" || view === "settings") go(home); scrollTo(0, 0); }, floor: () => go("floor"), tree: (id: number) => { setOrd(id); go("tree"); } };
  const move: Ctx["move"] = (ids, z) => { if (base) void moveItems(base, ids, z, (l, to) => open(<PlaceDialog ids={l} z={to} to />)); };
  useDrag(can && view === "floor" && !edit && !dlg && !file && !scan, (d, to) => {
    if (!s) return;
    if (d.person) { const w = s.people.find((x) => x.id === d.person); if (w && (to.zone ?? null) !== w.zoneId && (to.zone || to.list)) void act("person.zone", { id: d.person, zoneId: to.zone ?? null }); }
    else if (d.items && (to.zone || to.list)) { move(d.items, s.zones.find((z) => z.id === to.zone) ?? null); }
  }, (key) => goTo(key === "site" ? {} : { hall: +key.slice(1) }));
  // a card chosen in a list: its building is shown, unless all of them are
  useEffect(() => {
    const z = s?.zones.find((x) => x.id === s.items.find((i) => i.id === sel)?.zoneId);
    if (z && place.hall && (place.zone ? z.id !== place.zone : z.hallId !== place.hall)) goTo({ hall: z.hallId });
  }, [sel]);
  // Back (the browser's button, on a phone the one people press first) closes what is on top, one after the other, before it leaves SOVA. One entry of
  // the browser's history stands for "something is open"; an open drawing stays in its tab
  const up: (() => void) | null = dlg ? close : scan ? endScan : file ? () => go(home) : view !== "floor" ? () => go("floor") : sel !== null ? () => select(null) : place.zone ? () => goTo({ hall: place.hall }) : null;
  const upRef = useRef(up), quiet = useRef(false), [, back] = useState(0);
  upRef.current = up;
  const deep = !!up && !!s;
  useEffect(() => {
    if (!s || quiet.current) return;
    const has = !!(history.state as { sova?: boolean } | null)?.sova;
    if (deep && !has) history.pushState({ sova: true }, "");
    else if (!deep && has) { quiet.current = true; history.back(); }
  });
  useEffect(() => {
    const f = () => { if (quiet.current) quiet.current = false; else if (!(history.state as { sova?: boolean } | null)?.sova) upRef.current?.(); back((n) => n + 1); };
    history.scrollRestoration = "manual";   // closing a window must not scroll the page to where it was when the window opened
    addEventListener("popstate", f);
    return () => removeEventListener("popstate", f);
  }, []);
  if (!base || !s) return lost ? <p className="band">{t("offline")}</p> : null;

  const F = finds(t, s), reds = F.filter((f) => f.tone === "r").length, card = groupOf(s, sel);
  return (
    <C.Provider value={{ ...base, move, place, goTo }}>
      <div id="app" className={file ? "fix" : undefined}>
        <Bar view={view} go={go} tabs={tabs} closeTab={(id) => { const x = tabs.find((y) => y.id === id); if (x?.dirty && can) { go(id); tab(id, { closing: x.closing + 1 }); } else closeTab(id); }} settings={(k) => { setSetTab(k); go("settings"); }} setTab={view === "settings" ? setTab : null} version={p.version}
          signOut={() => { flush().then(() => api("POST", "/auth/signout")).then(reloadUser).catch(fail); }}>
          {/* what is not on every tab stands on the left of what is, so that nothing jumps when another tab is chosen */}
          {can ? !file && <>{view === "floor" && (edit || !place.zone) && <button className="edt" aria-pressed={edit} onClick={() => setEdit(!edit)}>{t(edit ? "doneEditing" : place.hall ? "editHall" : "editSite")}</button>}<button className="und" disabled={!s.undo} title={s.undo ? eventText(t, s.undo.act, s.undo.args) : undefined} onClick={() => void undo()}>{t("undo")}</button></> : <span className="note">{t("viewOnlyNote")}</span>}
          <button className="scn" aria-label={t("scan")} title={t("scan")} onClick={() => { diag("view", "scan"); setDlg(null); setScan(true); }}><Icon n="camera" /><span>{t("scan")}</span></button>
        </Bar>
        {lost && <p className="band">{t("offline")}</p>}
        {view === "settings" ? <Settings version={p.version} reload={reloadUser} tab={setTab} setTab={setSetTab} /> : !file && (
          <div id="body">
            <nav id="rail" aria-label={t("orders")}>{(["orders", "people", "watch"] as const).map((k) => <button key={k} aria-pressed={panel === k} onClick={() => setPanel(k)}><Icon n={k} />{t(k)}{k === "watch" && reds > 0 && <b>{reds}</b>}</button>)}{s.sokol && <button aria-pressed={panel === "sokol"} onClick={() => setPanel("sokol")}><img src="/sokol.png" alt="" />SOKOL</button>}</nav>
            <aside id="left" className="side" data-list="">{panel === "orders" ? <OrdersPanel /> : panel === "people" ? <PeoplePanel /> : panel === "sokol" ? <SokolPanel ui={su} set={setSu} /> : <WatchPanel list={F} show={(f) => { go("floor"); select(f.item ?? null); const z = s.zones.find((x) => x.id === f.zone); if (z && place.hall) goTo({ hall: z.hallId }); setHot(f.zone ?? null); setTimeout(() => setHot(null), 2500); if (f.drawing) open(<DrawingDialog id={f.drawing} />, true); }} />}</aside>
            <main id="main" className={view === "floor" ? "fl" : undefined}>{view === "floor" ? <Floor edit={edit && can} hot={hot} /> : view === "tree" ? <Tree ord={ord} setOrd={setOrd} /> : <Flow />}</main>
            {card && <aside id="det" className="side"><Detail key={`${card.ordId}|${card.sklop}|${card.zoneId}`} g={card} /></aside>}
          </div>)}
        {tabs.filter((x) => x.seen).map((x) => isStep(x.name) ? <Suspense key={x.id} fallback={null}><View3d ord={x.ord} name={x.name} on={view === x.id} busy={!!dlg} closing={x.closing} close={() => closeTab(x.id)} named={(n) => tab(x.id, { name: n })} /></Suspense> : <Viewer key={x.id} ord={x.ord} first={x.name} on={view === x.id} busy={!!dlg} closing={x.closing} close={() => closeTab(x.id)} named={(n) => tab(x.id, { name: n })} dirty={(n) => tab(x.id, { dirty: n })} />)}
      </div>
      {scan && <Suspense fallback={null}><Scan close={endScan} undo={can && s.undo ? () => void undo() : null} /></Suspense>}
      <dialog ref={dref} className={dlg?.wide ? "wide" : ""} onClose={() => { if (!dref.current?.open) close(); /* else the next question is already in it */ }} onClick={(e) => { if (e.target === dref.current) close(); }}>{dlg && <><button className="x" aria-label={t("close")} onClick={close}>✕</button>{dlg.n}<div className="toast" role="status" onClick={() => setToast("")}>{toast}</div></>}</dialog>
      {!dlg && <div className="toast" role="status" onClick={() => setToast("")}>{toast}</div>}
    </C.Provider>
  );
}

createRoot(document.getElementById("root")!).render(<StrictMode><Root /></StrictMode>);
