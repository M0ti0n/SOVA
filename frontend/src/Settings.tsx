import { useEffect, useState, type FormEvent } from "react";
import { api, type Role, type User } from "./api";
import { useSova } from "./ctx";
import { History } from "./Detail";
import { device, INPUTS, setDevice, SIZES } from "./device";
import { Form } from "./Dialogs";
import { Owl } from "./icons";
import { when } from "./logic";
import type { Key } from "./i18n";

type Tab = "personal" | "thisDevice" | "administration" | "kosConnection" | "drawingsFolder" | "history" | "about";
export function Settings({ version, tab: first, reload }: { version: string; tab?: Tab; reload: () => Promise<void> }) {
  const { t, me } = useSova(), [tab, setTab] = useState<Tab>(first ?? "personal");
  const tabs: Tab[] = ["personal", "thisDevice", ...(me.role === "admin" ? ["administration", "kosConnection", "drawingsFolder"] as Tab[] : []), "history", "about"];
  return (
    <div className="set">
      <nav aria-label={t("settings")}>{tabs.map((k) => <button key={k} aria-pressed={tab === k} onClick={() => setTab(k)}>{t(k)}</button>)}</nav>
      <section>{tab === "personal" ? <Personal reload={reload} /> : tab === "thisDevice" ? <Device /> : tab === "drawingsFolder" ? <DrawingsSet /> : tab === "administration" ? <Users reload={reload} /> : tab === "kosConnection" ? <KosSet /> : tab === "history" ? <><h2>{t("history")}</h2><History path="" /></>
        : <><Owl size={72} /><h2>SOVA</h2><p>{t("version", { v: version })}</p><p>{t("aboutT")}</p></>}</section>
    </div>
  );
}

function Personal({ reload }: { reload: () => Promise<void> }) {
  const { t, me, say, fail } = useSova(), [cur, setCur] = useState(""), [pw, setPw] = useState("");
  const save = async (e: FormEvent) => {
    e.preventDefault();
    try { await api("POST", "/auth/password", { current: cur, password: pw }); setCur(""); setPw(""); await reload(); say(t("passwordSaved")); } catch (x) { fail(x); }
  };
  return (
    <>
      <h2>{t("personal")}</h2>
      <form onSubmit={(e) => void save(e)}>
        <h3>{t("yourPassword")}</h3>
        <input type="text" autoComplete="username" value={me.name} readOnly hidden />
        {me.hasPassword && <label>{t("currentPassword")}<input type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} /></label>}
        <label>{t("newPassword")}<input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></label>
        <p className="sm">{t("noPasswordHint")}</p>
        <button className="btn main">{t("save")}</button>
      </form>
    </>
  );
}

function Device() {
  const { t, theme, setTheme } = useSova(), [d, setD] = useState({ ...device });
  const set = (p: Partial<typeof device>) => { setDevice(p); setD({ ...device }); };
  return (
    <>
      <h2>{t("thisDevice")}</h2>
      <p>{t("deviceHint")}</p>
      <label>{t("input")}<select value={d.input} onChange={(e) => set({ input: e.target.value as typeof d.input })}>{INPUTS.map((k) => <option key={k} value={k}>{t(`in.${k}`)}</option>)}</select></label>
      <p className="sm">{t(`inT.${d.input}`)}</p>
      <label>{t("buttons")}<select value={d.size} onChange={(e) => set({ size: e.target.value as typeof d.size })}>{SIZES.map((k) => <option key={k} value={k}>{t(`sz.${k}`)}</option>)}</select></label>
      <label>{t("theme")}<select value={theme} onChange={(e) => setTheme(e.target.value)}>{(["auto", "light", "dark"] as const).map((k) => <option key={k} value={k}>{t(`th.${k}`)}</option>)}</select></label>
    </>
  );
}

function DrawingsSet() {
  const { t, say, fail } = useSova(), [path, setPath] = useState(""), [tools, setTools] = useState<{ dxf: boolean; dwg: boolean } | null>(null), [busy, setBusy] = useState(false);
  useEffect(() => { api<{ path: string; tools: { dxf: boolean; dwg: boolean } }>("GET", "/settings/drawings").then((r) => { setPath(r.path); setTools(r.tools); }).catch(fail); }, [fail]);
  if (!tools) return null;
  const save = async () => { setBusy(true); try { const r = await api<{ folders: number }>("PUT", "/settings/drawings", { path }); say(path.trim() ? t("drawingsOk", { n: r.folders }) : t("drawingsOff")); } catch (e) { fail(e); } setBusy(false); };
  return (
    <form onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <h2>{t("drawingsFolder")}</h2>
      <p>{t("drawingsHint")}</p>
      <label>{t("drawingsPathL")}<input value={path} placeholder="/mnt/narocila" onChange={(e) => setPath(e.target.value)} /></label>
      <button className="btn main" disabled={busy}>{t("kosTest")}</button>
      <ul className="parts">
        <li><div>PDF, PNG, JPG<small className="good">✓ {t("works")}</small></div></li>
        <li><div>DXF<small className={tools.dxf ? "good" : "bad"}>{tools.dxf ? `✓ ${t("works")}` : t("e.noEzdxf")}</small></div></li>
        <li><div>DWG<small className={tools.dwg ? "good" : "bad"}>{tools.dwg ? `✓ ${t("works")}` : t("e.noOda")}</small></div></li>
      </ul>
    </form>
  );
}

function Users({ reload }: { reload: () => Promise<void> }) {
  const { t, open, ask, fail, me } = useSova(), [list, setList] = useState<User[]>([]);
  const load = () => api<User[]>("GET", "/users").then(setList).catch(fail);
  useEffect(() => { void load(); }, []);
  const after = async () => { await load(); await reload(); };
  return (
    <>
      <h2>{t("administration")}</h2>
      <p>{t("usersHint")}</p>
      <ul className="parts">{list.map((u) => (
        <li key={u.id}><div><b>{u.name}</b><small>{t(`r.${u.role}`)}, {u.lastSignInAt ? t("lastSignIn", { d: when(u.lastSignInAt) }) : t("never")}{!u.hasPassword && <span className="bad">, {t("noPassword")}</span>}</small></div>
          <button className="btn" onClick={() => open(<UserDialog u={u} done={after} />)}>…</button>
          {u.id !== me.id && <button className="lnk bad" onClick={() => ask(t("removeUserQ", { n: u.name }), t("removeUserT"), [[t("remove"), () => { api("DELETE", `/users/${u.id}`).then(load).catch(fail); }], [t("cancel"), () => {}]])}>{t("remove")}</button>}</li>))}</ul>
      <button className="btn main" onClick={() => open(<UserDialog done={after} />)}>+ {t("newUser")}</button>
    </>
  );
}

function UserDialog({ u, done }: { u?: User; done: () => Promise<void> }) {
  const { t, fail } = useSova(), [name, setName] = useState(u?.name ?? ""), [role, setRole] = useState<Role>(u?.role ?? "viewer"), [pw, setPw] = useState(""), [clear, setClear] = useState(false);
  return (
    <Form title={u?.name ?? t("newUser")} save={async () => {
      try { await api(u ? "PUT" : "POST", u ? `/users/${u.id}` : "/users", { name, role, password: pw, clearPassword: clear }); await done(); return true; } catch (e) { fail(e); return false; }
    }}>
      <label>{t("name")}<input value={name} maxLength={60} required autoFocus autoComplete="off" onChange={(e) => setName(e.target.value)} /></label>
      <label>{t("rights")}<select value={role} onChange={(e) => setRole(e.target.value as Role)}>{(["viewer", "sova", "admin"] as const).map((r) => <option key={r} value={r}>{t(`r.${r}`)}</option>)}</select></label>
      <p className="sm">{t("rightsHint")}</p>
      <label>{t(u?.hasPassword ? "newPassword" : "passwordOptional")}<input type="password" autoComplete="new-password" disabled={clear} value={pw} onChange={(e) => setPw(e.target.value)} /></label>
      {u?.hasPassword && <label className="chk"><input type="checkbox" checked={clear} onChange={(e) => setClear(e.target.checked)} />{t("clearPassword")}</label>}
    </Form>
  );
}

function KosSet() {
  const { t, say, fail } = useSova(), [url, setUrl] = useState(""), [key, setKey] = useState(""), [has, setHas] = useState(false), [busy, setBusy] = useState(false), [ready, setReady] = useState(false);
  const load = () => api<{ url: string; hasKey: boolean }>("GET", "/settings/kos").then((r) => { setUrl(r.url); setHas(r.hasKey); setKey(""); setReady(true); }).catch(fail);
  useEffect(() => { void load(); }, []);
  const save = async (u: string, k: string, msg: Key) => {
    setBusy(true);
    try { const r = await api<{ orders: number }>("PUT", "/settings/kos", { url: u, key: k }); await load(); say(t(msg, { n: r.orders })); } catch (e) { fail(e); }
    setBusy(false);
  };
  if (!ready) return null;   // what is typed must not be replaced by what is still being read
  return (
    <form onSubmit={(e) => { e.preventDefault(); void save(url, key, "kosOk"); }}>
      <h2>{t("kosConnection")}</h2>
      <p>{t("kosHint")}</p>
      <label>{t("kosAddress")}<input value={url} required placeholder="http://streznik:8080" onChange={(e) => setUrl(e.target.value)} /></label>
      <label>{t("kosKeyL")}<input type="password" autoComplete="off" value={key} placeholder={has ? "••••••••" : "kos_…"} onChange={(e) => setKey(e.target.value)} /></label>
      {has && <p className="sm">{t("kosKeySaved")}</p>}
      <div className="row"><button className="btn main" disabled={busy}>{t("kosTest")}</button>{has && <button type="button" className="lnk bad" onClick={() => void save("", "", "kosDisconnected")}>{t("kosDisconnect")}</button>}</div>
    </form>
  );
}
