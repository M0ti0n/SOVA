import { useEffect, useState, type FormEvent } from "react";
import { api, ApiError, RULES, type Role, type Rule, type Stage, type User } from "./api";
import { useSova } from "./ctx";
import { History } from "./Detail";
import { diag, diagHeaders, flush, logIs, type LogState } from "./diag";
import { device, INPUTS, setDevice, SIZES } from "./device";
import { Form } from "./Dialogs";
import { Icon, Owl, STAGE_ICONS } from "./icons";
import { when } from "./logic";
import { isKey, type Key } from "./i18n";

export type SetTab = "personal" | "thisDevice" | "stages" | "administration" | "links" | "drawingsFolder" | "aiHelper" | "history" | "diagLog" | "about";
/** Settings as in KOSOVNICE: sections on the left, each saying whom it is for; what everybody shares only admins see. */
export function Settings({ version, tab: want, setTab, reload }: { version: string; tab: SetTab; setTab: (k: SetTab) => void; reload: () => Promise<void> }) {
  const { t, me, can } = useSova(), admin = me.role === "admin";
  const tabs: [SetTab, Key][] = [["personal", "s.you"], ["thisDevice", "s.device"], ...(can ? [["stages", "s.shared"]] as [SetTab, Key][] : []), ...(admin ? [["links", "s.links"], ["drawingsFolder", "s.shared"], ["aiHelper", "s.shared"], ["administration", "s.admins"]] as [SetTab, Key][] : []), ["history", "s.floor"], ["diagLog", "s.faults"], ["about", "s.version"]];
  const tab = tabs.some(([k]) => k === want) ? want : "personal";
  return (
    <div className="set">
      <nav aria-label={t("settings")}>{tabs.map(([k, sub]) => <button key={k} aria-pressed={tab === k} onClick={() => setTab(k)}>{t(k)}<small>{t(sub, { v: version })}</small></button>)}</nav>
      <main>{tab === "administration" ? <Administration reload={reload} /> : tab === "links" ? <>{[KosSet, GnezdoSet, DetelSet, SokolSet].map((X, n) => <section key={n} className="cardx"><X /></section>)}</> : <section className="cardx">{tab === "personal" ? <Personal reload={reload} /> : tab === "thisDevice" ? <Device /> : tab === "drawingsFolder" ? <DrawingsSet /> : tab === "stages" ? <Stages /> : tab === "aiHelper" ? <AiSet /> : tab === "diagLog" ? <DiagLog /> : tab === "history" ? <><h2>{t("history")}</h2><History path="" /></>
        : <><Owl size={72} /><h2>SOVA</h2><p>{t("version", { v: version })}</p><p>{t("aboutT")}</p></>}</section>}</main>
    </div>
  );
}

/** A choice of a few, all in sight: easier to hit than a list that opens. */
function Seg<V extends string>({ label, hint, value, options, set }: { label: string; hint?: string; value: V; options: [V, string][]; set: (v: V) => void }) {
  return <div className="opt"><div><b>{label}</b>{hint && <small>{hint}</small>}</div><div className="seg" role="group" aria-label={label}>{options.map(([v, l]) => <button key={v} aria-pressed={v === value} onClick={() => set(v)}>{l}</button>)}</div></div>;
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
      <Seg label={t("input")} hint={t(`inT.${d.input}`)} value={d.input} options={INPUTS.map((k) => [k, t(`in.${k}`)])} set={(input) => set({ input })} />
      <Seg label={t("buttons")} value={d.size} options={SIZES.map((k) => [k, t(`sz.${k}`)])} set={(size) => set({ size })} />
      <Seg label={t("theme")} hint={t("themeHint")} value={theme} options={(["light", "dark", "auto"] as const).map((k) => [k, t(`th.${k}`)])} set={setTheme} />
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

/** The stages of work, in their order: the user's own list. */
function Stages() {
  const { t, s, act, open, ask, say } = useSova(), last = s.stages.length - 1;
  return (
    <>
      <h2>{t("stages")}</h2><p>{t("stagesIntro")}</p>
      <div className="tbl stg"><table>
        <thead><tr><th>{t("order2")}</th><th>{t("name")}</th><th>{t("goes")}</th><th>{t("needsFull")}</th><th>{t("must")}</th><th>{t("inRoute")}</th><th /></tr></thead>
        <tbody>{s.stages.map((x, n) => (
          <tr key={x.id}>
            <td><span className="inl"><button className="btn sm_" disabled={!n} aria-label={t("earlier", { n: x.name })} onClick={() => void act("stage.move", { id: x.id, by: -1 })}>▲</button><button className="btn sm_" disabled={n === last} aria-label={t("later", { n: x.name })} onClick={() => void act("stage.move", { id: x.id, by: 1 })}>▼</button></span></td>
            <td><span className="inl ic"><Icon n={x.icon} /><b>{x.name}</b>{x.rule !== "never" && !s.zones.some((z) => z.kind === x.key) && <small>{t("noZone")}</small>}</span></td>
            <td data-l={t("goes")}><select aria-label={`${t("goes")}: ${x.name}`} value={x.whole ? "1" : ""} onChange={(e) => void act("stage.set", { id: x.id, whole: !!e.target.value })}><option value="">{t("goesOwn")}</option><option value="1">{t("goesWhole")}</option></select></td>
            <td data-l={t("needsFull")}><label className="chk"><input type="checkbox" aria-label={`${t("needsFull")}: ${x.name}`} checked={x.ready} onChange={(e) => void act("stage.set", { id: x.id, ready: e.target.checked })} />{t(x.ready ? "yes" : "no")}</label></td>
            <td data-l={t("must")}><label className="chk"><input type="checkbox" aria-label={`${t("must")}: ${x.name}`} checked={x.must} onChange={(e) => void act("stage.set", { id: x.id, must: e.target.checked })} />{t(x.must ? "yes" : "no")}</label></td>
            <td data-l={t("inRoute")}><select aria-label={`${t("inRoute")}: ${x.name}`} value={x.rule} onChange={(e) => void act("stage.set", { id: x.id, rule: e.target.value })}>{RULES.map((k) => <option key={k} value={k}>{t(`ru.${k}`)}</option>)}</select></td>
            <td><span className="inl"><button className="btn sm_" aria-label={t("editX", { n: x.name })} onClick={() => open(<StageDialog x={x} />)}>{t("edit")}</button>{!["nest", "cut", "saw", "post", "ship"].includes(x.key) && <button className="btn sm_ bad" aria-label={t("removeX", { n: x.name })} onClick={() => ask(t("removeStageQ", { n: x.name }), t("removeStageT"), [[t("remove"), () => void act("stage.delete", { id: x.id })], [t("cancel"), () => {}]])}>{t("remove")}</button>}</span></td>
          </tr>))}</tbody>
      </table></div>
      <div className="row"><button className="btn main" onClick={() => open(<StageDialog />)}>+ {t("addStage")}</button>
        <button className="btn" onClick={() => ask(t("applyQ"), t("applyT"), [[t("apply"), () => void act("stage.apply").then((ok) => { if (ok) say(t("applied")); })], [t("cancel"), () => {}]])}>{t("applyStages")}</button></div>
      <p className="sm">{t("stagesHelp")}</p><p className="sm">{t("stagesFixed")}</p>
    </>
  );
}

function StageDialog({ x }: { x?: Stage }) {
  const { t, act } = useSova(), [name, setName] = useState(x?.name ?? ""), [icon, setIcon] = useState(x?.icon ?? "blast"), [whole, setWhole] = useState(x?.whole ?? false), [ready, setReady] = useState(x?.ready ?? false), [must, setMust] = useState(x?.must ?? false), [rule, setRule] = useState<Rule>(x?.rule ?? "never");
  const v = { name, icon, whole, ready, must, rule };
  return (
    <Form title={x ? x.name : t("addStage")} save={() => (x ? act("stage.set", { id: x.id, ...v }) : act("stage.add", v))}>
      <label>{t("name")}<input autoFocus required maxLength={40} value={name} placeholder={t("stagePh")} onChange={(e) => setName(e.target.value)} /></label>
      <div className="icons" role="group" aria-label={t("icon")}>{STAGE_ICONS.map((k) => <button key={k} type="button" aria-pressed={k === icon} aria-label={k} onClick={() => setIcon(k)}><Icon n={k} /></button>)}</div>
      <label>{t("goes")}<select value={whole ? "1" : ""} onChange={(e) => setWhole(!!e.target.value)}><option value="">{t("goesOwn")}</option><option value="1">{t("goesWhole")}</option></select></label>
      <label className="chk"><input type="checkbox" checked={ready} onChange={(e) => setReady(e.target.checked)} />{t("needsFull")}</label>
      <label className="chk"><input type="checkbox" checked={must} onChange={(e) => setMust(e.target.checked)} />{t("must")}</label>
      <label>{t("inRoute")}<select value={rule} onChange={(e) => setRule(e.target.value as Rule)}>{RULES.map((k) => <option key={k} value={k}>{t(`ru.${k}`)}</option>)}</select></label>
    </Form>
  );
}

const day = (x: string) => new Date(x).toLocaleDateString("sl-SI");
const ROLES: Role[] = ["viewer", "sova", "admin"];

function Administration({ reload }: { reload: () => Promise<void> }) {
  return <><Users reload={reload} /><McpAccess /><Backups /></>;
}

function Users({ reload }: { reload: () => Promise<void> }) {
  const { t, ask, say, fail, me } = useSova(), [list, setList] = useState<User[] | null>(null);
  const [edit, setEdit] = useState<{ id: number; what: "name" | "pw" } | null>(null), [text, setText] = useState("");
  const [name, setName] = useState(""), [pw, setPw] = useState(""), [role, setRole] = useState<Role>("viewer");
  const load = () => api<User[]>("GET", "/users").then(setList).catch(fail);
  useEffect(() => { void load(); }, []);
  const change = async (u: User, c: { name?: string; role?: Role; password?: string; clearPassword?: boolean }, done?: string) => {
    try { await api("PUT", `/users/${u.id}`, c); setEdit(null); if (done) say(done); } catch (e) { fail(e); }
    await load(); if (u.id === me.id) await reload();
  };
  const add = async (e: FormEvent) => {
    e.preventDefault();
    try { await api("POST", "/users", { name, role, password: pw }); say(t("userAdded", { n: name.trim() })); setName(""); setPw(""); setRole("viewer"); } catch (x) { fail(x); }
    await load();
  };
  const start = (u: User, what: "name" | "pw") => { setEdit({ id: u.id, what }); setText(what === "name" ? u.name : ""); };
  const field = (u: User, what: "name" | "pw") => (
    <form className="inl" onSubmit={(e) => { e.preventDefault(); if (what === "pw") { if (text) void change(u, { password: text }, t("passwordSet", { n: u.name })); } else if (text.trim() && text.trim() !== u.name) void change(u, { name: text }); else setEdit(null); }}>
      <input autoFocus type={what === "pw" ? "password" : "text"} autoComplete={what === "pw" ? "new-password" : "off"} maxLength={what === "pw" ? 200 : 60} placeholder={what === "pw" ? t("newPassword") : ""} aria-label={t(what === "pw" ? "newPasswordFor" : "newNameFor", { n: u.name })} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") setEdit(null); }} />
      <button className="btn sm_ main">{t("save")}</button><button type="button" className="btn sm_" onClick={() => setEdit(null)}>{t("cancel")}</button>
    </form>
  );
  const is = (u: User, what: "name" | "pw") => edit?.id === u.id && edit.what === what;
  return (
    <section className="cardx">
      <h2>{t("administration")}</h2><p>{t("adminIntro")}</p>
      <h3>{t("users")}</h3>
      <div className="tbl"><table>
        <thead><tr><th>{t("name")}</th><th>{t("rights")}</th><th>{t("password")}</th><th>{t("lastSignIn")}</th><th>{t("added")}</th><th /></tr></thead>
        <tbody>{(list ?? []).map((u) => (
          <tr key={u.id}>
            <td>{is(u, "name") ? field(u, "name") : <span className="inl"><b>{u.name}</b>{u.id === me.id && <small>{t("you")}</small>}<button className="btn sm_" aria-label={t("renameX", { n: u.name })} onClick={() => start(u, "name")}>{t("rename")}</button></span>}</td>
            <td><select aria-label={t("rightsOf", { n: u.name })} value={u.role} onChange={(e) => void change(u, { role: e.target.value as Role })}>{ROLES.map((k) => <option key={k} value={k}>{t(`r.${k}`)}</option>)}</select></td>
            <td data-l={t("password")}>{is(u, "pw") ? field(u, "pw") : <span className="inl">{t(u.hasPassword ? "yes" : "no")}<button className="btn sm_" aria-label={t("passwordOf", { n: u.name })} onClick={() => start(u, "pw")}>{t(u.hasPassword ? "change" : "set")}</button>
              {u.hasPassword && <button className="btn sm_" aria-label={t("clearPasswordOf", { n: u.name })} onClick={() => ask(t("clearPasswordQ"), t("clearPasswordT", { n: u.name }), [[t("clearPassword"), () => void change(u, { clearPassword: true })], [t("cancel"), () => {}]])}>{t("remove")}</button>}</span>}</td>
            <td data-l={t("lastSignIn")}>{u.lastSignInAt ? when(u.lastSignInAt) : t("never")}</td><td data-l={t("added")}>{day(u.createdAt)}</td>
            <td><button className="btn sm_ bad" disabled={u.id === me.id} title={u.id === me.id ? t("notYourself") : undefined} aria-label={t("removeX", { n: u.name })} onClick={() => ask(t("removeUserQ", { n: u.name }), t("removeUserT"), [[t("remove"), () => { api("DELETE", `/users/${u.id}`).then(load).catch(fail); }], [t("cancel"), () => {}]])}>{t("remove")}</button></td>
          </tr>))}</tbody>
      </table></div>
      <form className="addu" onSubmit={(e) => void add(e)}>
        <b>{t("addUser")}</b>
        <input placeholder={t("name")} aria-label={t("newUserName")} value={name} maxLength={60} required autoComplete="off" onChange={(e) => setName(e.target.value)} />
        <input type="password" placeholder={t("passwordOptional")} aria-label={t("newUserPassword")} value={pw} autoComplete="new-password" onChange={(e) => setPw(e.target.value)} />
        <select aria-label={t("newUserRights")} value={role} onChange={(e) => setRole(e.target.value as Role)}>{ROLES.map((k) => <option key={k} value={k}>{t(`r.${k}`)}</option>)}</select>
        <button className="btn main">{t("add")}</button>
      </form>
      <p className="sm">{t("rightsHint")}</p><p className="sm">{t("usersHelp")}</p>
    </section>
  );
}

interface McpKey { id: number; name: string; user: string; prefix: string; createdAt: string; createdBy: string; lastUsedAt: string | null }
interface McpState { on: boolean; propose: boolean; keys: McpKey[] }
/** Access for AI agents, as in KOS: on or off, a key for each program, and what a program needs to connect. */
function McpAccess() {
  const { t, say, fail, ask, me } = useSova(), [st, setSt] = useState<McpState | null>(null), [users, setUsers] = useState<User[]>([]), [name, setName] = useState(""), [user, setUser] = useState(me.id), [key, setKey] = useState<{ name: string; key: string } | null>(null);
  const load = () => Promise.all([api<McpState>("GET", "/settings/mcp").then(setSt), api<User[]>("GET", "/users").then(setUsers)]).catch(fail);
  useEffect(() => { void load(); }, []);
  if (!st) return null;
  const put = (x: { on?: boolean; propose?: boolean }, msg: Key) => { api<McpState>("PUT", "/settings/mcp", x).then((r) => { setSt(r); say(t(msg)); }).catch(fail); };
  const url = `${location.origin}/mcp`, conf = JSON.stringify({ mcpServers: { sova: { command: "py", args: ["C:\\SOVA\\sova_mcp_bridge.py", url], env: { SOVA_KEY: key?.key ?? "" } } } }, null, 2);
  const copy = async (v: string, id: string) => {
    // the clipboard needs https; on plain http the text is selected and copied the old way
    try { await navigator.clipboard.writeText(v); } catch { const e = document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement; e.select(); document.execCommand("copy"); }
    say(t("copied"));
  };
  return (
    <section className="cardx mcp">
      <h3>{t("mcp")}</h3><p>{t("mcpIntro")}</p>
      <label className="chk"><input type="checkbox" checked={st.on} onChange={(e) => put({ on: e.target.checked }, e.target.checked ? "mcpOnOk" : "mcpOffOk")} /><b>{t("mcpOn")}</b></label>
      <label className="chk"><input type="checkbox" checked={st.propose} disabled={!st.on} onChange={(e) => put({ propose: e.target.checked }, e.target.checked ? "mcpMayOk" : "mcpMayNotOk")} /><span><b>{t("mcpPropose")}</b><br /><small>{t("mcpProposeHint")}</small></span></label>
      {key && <div className="newkey" role="status">
        <b>{t("mcpNewKey", { n: key.name })}</b>
        <div className="row"><input id="mcpkey" readOnly value={key.key} aria-label={t("mcpKey")} /><button className="btn main" onClick={() => void copy(key.key, "mcpkey")}>{t("copy")}</button><button className="btn" onClick={() => setKey(null)}>{t("hide")}</button></div>
        <p className="sm">{t("mcpByUrl")}</p><code>{url}</code><code>Authorization: Bearer {key.key.slice(0, 10)}…</code>
        <p className="sm">{t("mcpByBridge")} <a href="/sova_mcp_bridge.py" download>{t("mcpBridge")}</a></p>
        <textarea id="mcpconf" readOnly rows={14} value={conf} aria-label={t("mcpConf")} /><button className="btn sm_" onClick={() => void copy(conf, "mcpconf")}>{t("copy")}: {t("mcpConf")}</button>
      </div>}
      {st.keys.length > 0 && <div className="tbl"><table>
        <thead><tr><th>{t("mcpKey")}</th><th>{t("mcpAs")}</th><th>{t("mcpStarts")}</th><th>{t("added")}</th><th>{t("mcpUsed")}</th><th /></tr></thead>
        <tbody>{st.keys.map((k) => <tr key={k.id}><td><b>{k.name}</b></td><td data-l={t("mcpAs")}>{k.user}</td><td data-l={t("mcpStarts")}>{k.prefix}…</td><td data-l={t("added")}>{day(k.createdAt)}, {k.createdBy}</td><td data-l={t("mcpUsed")}>{k.lastUsedAt ? when(k.lastUsedAt) : t("never")}</td>
          <td><button className="btn sm_ bad" aria-label={t("mcpRevokeX", { n: k.name })} onClick={() => ask(t("mcpRevokeQ", { n: k.name }), t("mcpRevokeT"), [[t("mcpRevoke"), () => { api("DELETE", `/settings/mcp/keys/${k.id}`).then(load).catch(fail); }], [t("cancel"), () => {}]])}>{t("mcpRevoke")}</button></td></tr>)}</tbody>
      </table></div>}
      <form className="addu" onSubmit={(e) => { e.preventDefault(); api<{ key: string }>("POST", "/settings/mcp/keys", { name, userId: user }).then((r) => { setKey({ name: name.trim() || "AI", key: r.key }); setName(""); void load(); }).catch(fail); }}>
        <b>{t("mcpNew")}</b><input placeholder={t("mcpNamePh")} aria-label={t("mcpName")} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
        <select aria-label={t("mcpUser")} value={user} onChange={(e) => setUser(+e.target.value)}>{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
        <button className="btn main">{t("mcpMake")}</button>
      </form>
      <p className="sm">{t("mcpHelp")}</p>
    </section>
  );
}

/** What the server and the browsers did, to find out afterwards what went wrong: as in GNEZDO and KOS. Everybody can report and download, an admin switches it. */
function DiagLog() {
  const { t, me, say, fail } = useSova(), [r, setR] = useState<LogState | null>(null), [text, setText] = useState(""), [days, setDays] = useState(3), [busy, setBusy] = useState(false);
  const got = (x: LogState) => { setR(x); logIs(x.enabled); };
  useEffect(() => { api<LogState>("GET", "/logs/settings").then(got).catch(fail); }, [fail]);
  if (!r) return null;
  const turn = async (enabled: boolean) => { setBusy(true); if (!enabled) await flush(); try { got(await api<LogState>("PUT", "/logs/settings", { enabled })); say(t(enabled ? "logOnOk" : "logOffOk")); } catch (e) { fail(e); } setBusy(false); };
  const report = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true);
    try {
      await flush();   // what was done just before comes before the report
      await api("POST", "/logs/report", { text, context: { screen: `${innerWidth}x${innerHeight}`, browser: navigator.userAgent, ...device } });
      setText(""); say(t("reported")); got(await api<LogState>("GET", "/logs/settings"));
    } catch (x) { fail(x); }
    setBusy(false);
  };
  const download = async () => {
    setBusy(true);
    try {
      await flush();   // the last things done here are in it
      const x = await fetch(`/api/logs/download?days=${days}`, { headers: diagHeaders });
      if (!x.ok) throw new ApiError(x.status, "other", { status: x.status });
      const a = document.createElement("a"), url = URL.createObjectURL(await x.blob());
      a.href = url; a.download = /filename="?([^";]+)/.exec(x.headers.get("Content-Disposition") ?? "")?.[1] ?? "sova-dnevnik.zip"; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30_000); diag("log", `Log downloaded, ${days} days`);
    } catch (e) { fail(e); }
    setBusy(false);
  };
  return (
    <div className="dlog">
      <h2>{t("diagLog")}</h2><p>{t("logIntro", { n: r.keepDays })}</p>
      <h3>{t("logKeep")}</h3>
      <label className="chk"><input type="checkbox" checked={r.enabled} disabled={busy || me.role !== "admin"} onChange={(e) => void turn(e.target.checked)} />{t("logOn")}</label>
      {me.role !== "admin" && <p className="sm">{t("logAdmin")}</p>}
      <p className="sm">{r.oldest ? t("logSize", { n: r.files, m: r.bytes < 104858 ? "0,1" : (r.bytes / 1048576).toFixed(1).replace(".", ","), d: day(r.oldest), p: r.dir }) : t("logEmpty")}</p>
      <form onSubmit={(e) => void report(e)}>
        <h3>{t("logReport")}</h3><p className="sm">{t("logReportHint")}</p>
        <textarea rows={3} maxLength={3000} value={text} disabled={!r.enabled || busy} placeholder={t("logReportPh")} aria-label={t("logReportL")} onChange={(e) => setText(e.target.value)} />
        <button className="btn main" disabled={!r.enabled || busy || !text.trim()}>{t("logSend")}</button>
        {!r.enabled && <p className="sm">{t("e.logOff")}</p>}
      </form>
      <h3>{t("logGet")}</h3>
      <div className="row"><select aria-label={t("logDays")} value={days} onChange={(e) => setDays(+e.target.value)}>{[1, 3, 7, 30].map((n) => <option key={n} value={n}>{n === 1 ? t("logToday") : t("logLast", { n })}</option>)}</select>
        <button className="btn" disabled={busy || !r.files} onClick={() => void download()}>{t("logZip")}</button></div>
    </div>
  );
}

interface Copy { name: string; size: number; at: string }
function Backups() {
  const { t, say, fail } = useSova(), [r, setR] = useState<{ folder: string; keep: number; files: Copy[] } | null>(null), [busy, setBusy] = useState(false);
  const load = () => api<{ folder: string; keep: number; files: Copy[] }>("GET", "/admin/backups").then(setR).catch(fail);
  useEffect(() => { void load(); }, []);
  const now = async () => { setBusy(true); try { await api("POST", "/admin/backups"); say(t("backupDone")); } catch (e) { fail(e); } setBusy(false); await load(); };
  return (
    <section className="cardx">
      <h3>{t("backup")}</h3><p>{t("backupHint")}</p>
      <button className="btn main" disabled={busy} onClick={() => void now()}>{t(busy ? "backingUp" : "backupNow")}</button>
      {r && r.files.length > 0 && <div className="tbl"><table>
        <thead><tr><th>{t("backupFile")}</th><th>{t("size")}</th><th>{t("made")}</th><th /></tr></thead>
        <tbody>{r.files.map((f) => <tr key={f.name}><td>{f.name}</td><td>{f.size < 1048576 ? `${Math.max(1, Math.round(f.size / 1024))} kB` : `${(f.size / 1048576).toFixed(1).replace(".", ",")} MB`}</td><td>{when(f.at)}</td><td><a className="btn sm_" href={`/api/admin/backups/${f.name}`} download={f.name}>{t("download")}</a></td></tr>)}</tbody>
      </table></div>}
      {r && <p className="sm">{t("backupHelp", { p: r.folder, n: r.keep })}</p>}
    </section>
  );
}

// ---- Povezave: the other apps, each in a card of its own ----
/** the name of the app, and how the connection is */
function Linked({ n, on, bad }: { n: string; on: boolean; bad: boolean }) {
  const { t } = useSova();
  return <h2>{n} <small className={on ? (bad ? "bad" : "good") : ""}>{t(on ? (bad ? "linkBad" : "linkOk") : "linkNo")}</small></h2>;
}
/** SOKOL finds files on the whole file server. A key only when that SOKOL wants one; what SOVA can open is what this server has connected as well. */
interface SokolFolder { name: string; share: string; path: string; orders: string | null }
function SokolSet() {
  const { t, say, fail } = useSova(), [url, setUrl] = useState(""), [key, setKey] = useState(""), [paths, setPaths] = useState<Record<string, string>>({}), [busy, setBusy] = useState(false), [r, setR] = useState<{ url: string; hasKey: boolean; problem: string | null; folders: SokolFolder[] } | null>(null);
  const load = () => api<NonNullable<typeof r>>("GET", "/settings/sokol").then((x) => { setR(x); setUrl(x.url); setKey(""); setPaths(Object.fromEntries(x.folders.map((f) => [f.name, f.path]))); }).catch(fail);
  useEffect(() => { void load(); }, []);
  const save = async (u: string, msg: Key) => { setBusy(true); try { await api("PUT", "/settings/sokol", { url: u, key, folders: paths }); await load(); say(t(msg)); } catch (e) { fail(e); } setBusy(false); };
  if (!r) return null;   // what is typed must not be replaced by what is still being read
  return (
    <form aria-label="SOKOL" onSubmit={(e) => { e.preventDefault(); void save(url, "sokolOk"); }}>
      <Linked n="SOKOL" on={!!r.url} bad={!!r.problem} />
      <p>{t("sokolHint")}</p>
      <label>{t("sokolAddress")}<input value={url} required placeholder="http://streznik:8098" onChange={(e) => setUrl(e.target.value)} /></label>
      <label>{t("sokolKeyL")}<input type="password" autoComplete="off" value={key} placeholder={r.hasKey ? "••••••••" : ""} onChange={(e) => setKey(e.target.value)} /></label>
      {r.hasKey && <p className="sm">{t("kosKeySaved")}</p>}
      {r.problem && <p className="bad">{t(isKey(`e.${r.problem}`) ? `e.${r.problem}` as Key : "e.other", { url: r.url, status: r.problem })}</p>}
      {r.folders.map((f) => <label key={f.name}>{t("sokolFolderL", { n: f.name })}<input value={paths[f.name] ?? ""} placeholder={f.orders === null ? `/mnt/sova/${f.name}` : ""} onChange={(e) => setPaths({ ...paths, [f.name]: e.target.value })} />
        <small className="sm">{f.share && `${f.share} · `}{t(f.path ? "sokolAll" : f.orders !== null ? "sokolOrders" : "sokolNone")}</small></label>)}
      {r.folders.length > 0 && <p className="sm">{t("sokolMore")}</p>}
      <div className="row"><button className="btn main" disabled={busy}>{t("kosTest")}</button>{r.url && <button type="button" className="lnk bad" onClick={() => void save("", "sokolDisconnected")}>{t("kosDisconnect")}</button>}</div>
    </form>
  );
}
function GnezdoSet() {
  const { t, say, fail } = useSova(), [url, setUrl] = useState(""), [key, setKey] = useState(""), [busy, setBusy] = useState(false), [r, setR] = useState<{ url: string; hasKey: boolean; problem: string | null; lists: boolean } | null>(null);
  const load = () => api<NonNullable<typeof r>>("GET", "/settings/gnezdo").then((x) => { setR(x); setUrl(x.url); setKey(""); }).catch(fail);
  useEffect(() => { void load(); }, []);
  const save = async (u: string, k: string, msg: Key) => { setBusy(true); try { const x = await api<{ orders: number; of: number }>("PUT", "/settings/gnezdo", { url: u, key: k }); await load(); say(t(msg, { n: x.orders, m: x.of })); } catch (e) { fail(e); } setBusy(false); };
  if (!r) return null;   // what is typed must not be replaced by what is still being read
  return (
    <form aria-label="GNEZDO" onSubmit={(e) => { e.preventDefault(); void save(url, key, "gnezdoOk"); }}>
      <Linked n="GNEZDO" on={r.hasKey} bad={!!r.problem} />
      <p>{t("gnezdoHint")}</p><p>{t("gnezdoHint2")}</p>
      <label>{t("gnezdoAddress")}<input value={url} required placeholder="http://streznik:8090" onChange={(e) => setUrl(e.target.value)} /></label>
      <label>{t("kosKeyL")}<input type="password" autoComplete="off" value={key} placeholder={r.hasKey ? "••••••••" : "gz_…"} onChange={(e) => setKey(e.target.value)} /></label>
      {r.hasKey && <p className="sm">{t("kosKeySaved")}</p>}
      {r.url && !r.problem && !r.lists && <p className="sm">{t("gnezdoOld")}</p>}
      {r.url && r.problem && <p className="bad">{t(isKey(`e.${r.problem}`) ? `e.${r.problem}` as Key : "e.other", { url: r.url, status: r.problem })}</p>}
      <div className="row"><button className="btn main" disabled={busy}>{t("kosTest")}</button>{r.hasKey && <button type="button" className="lnk bad" onClick={() => void save("", "", "gnezdoDisconnected")}>{t("kosDisconnect")}</button>}</div>
    </form>
  );
}
function DetelSet() {
  const { t, say, fail } = useSova(), [url, setUrl] = useState(""), [key, setKey] = useState(""), [busy, setBusy] = useState(false), [r, setR] = useState<{ url: string; hasKey: boolean; problem: string | null; parts: number } | null>(null);
  const load = () => api<NonNullable<typeof r>>("GET", "/settings/detel").then((x) => { setR(x); setUrl(x.url); setKey(""); }).catch(fail);
  useEffect(() => { void load(); }, []);
  const save = async (u: string, k: string, msg: Key) => { setBusy(true); try { const x = await api<{ parts: number }>("PUT", "/settings/detel", { url: u, key: k }); await load(); say(t(msg, { n: x.parts })); } catch (e) { fail(e); } setBusy(false); };
  if (!r) return null;   // what is typed must not be replaced by what is still being read
  return (
    <form aria-label="DETEL" onSubmit={(e) => { e.preventDefault(); void save(url, key, "detelOk"); }}>
      <Linked n="DETEL" on={r.hasKey} bad={!!r.problem} />
      <p>{t("detelHint")}</p>
      <label>{t("detelAddress")}<input value={url} required placeholder="http://streznik:8097" onChange={(e) => setUrl(e.target.value)} /></label>
      <label>{t("kosKeyL")}<input type="password" autoComplete="off" value={key} placeholder={r.hasKey ? "••••••••" : "detel_…"} onChange={(e) => setKey(e.target.value)} /></label>
      {r.hasKey && <p className="sm">{t("kosKeySaved")}</p>}
      {r.url && r.problem && <p className="bad">{t(isKey(`e.${r.problem}`) ? `e.${r.problem}` as Key : "e.other", { url: r.url, status: r.problem })}</p>}
      <div className="row"><button className="btn main" disabled={busy}>{t("kosTest")}</button>{r.hasKey && <button type="button" className="lnk bad" onClick={() => void save("", "", "detelDisconnected")}>{t("kosDisconnect")}</button>}</div>
    </form>
  );
}
function KosSet() {
  const { t, s, say, fail } = useSova(), [url, setUrl] = useState(""), [key, setKey] = useState(""), [has, setHas] = useState(false), [busy, setBusy] = useState(false), [ready, setReady] = useState(false);
  const load = () => api<{ url: string; hasKey: boolean }>("GET", "/settings/kos").then((r) => { setUrl(r.url); setHas(r.hasKey); setKey(""); setReady(true); }).catch(fail);
  useEffect(() => { void load(); }, []);
  const save = async (u: string, k: string, msg: Key) => {
    setBusy(true);
    try { const r = await api<{ orders: number }>("PUT", "/settings/kos", { url: u, key: k }); await load(); say(t(msg, { n: r.orders })); } catch (e) { fail(e); }
    setBusy(false);
  };
  if (!ready) return null;   // what is typed must not be replaced by what is still being read
  return (
    <form aria-label="KOS" onSubmit={(e) => { e.preventDefault(); void save(url, key, "kosOk"); }}>
      <Linked n="KOS" on={has} bad={!!s.away.kos} />
      <p>{t("kosHint")}</p>
      <label>{t("kosAddress")}<input value={url} required placeholder="http://streznik:8080" onChange={(e) => setUrl(e.target.value)} /></label>
      <label>{t("kosKeyL")}<input type="password" autoComplete="off" value={key} placeholder={has ? "••••••••" : "kos_…"} onChange={(e) => setKey(e.target.value)} /></label>
      {has && <p className="sm">{t("kosKeySaved")}</p>}
      {has && s.away.kos && <p className="bad">{t(isKey(`e.${s.away.kos}`) ? `e.${s.away.kos}` as Key : "e.other", { url, status: s.away.kos })}</p>}
      <div className="row"><button className="btn main" disabled={busy}>{t("kosTest")}</button>{has && <button type="button" className="lnk bad" onClick={() => void save("", "", "kosDisconnected")}>{t("kosDisconnect")}</button>}</div>
    </form>
  );
}

interface AiState { url: string; model: string; hasKey: boolean; waiting: number; asked: number; error: string | null }
/** The AI helper: the address of a model that proposes stages. Off until an address is set. */
function AiSet() {
  const { t, say, fail } = useSova(), [a, setA] = useState<AiState | null>(null), [url, setUrl] = useState(""), [key, setKey] = useState(""), [model, setModel] = useState(""), [models, setModels] = useState<string[]>([]), [busy, setBusy] = useState(false);
  const load = (first?: boolean) => api<AiState>("GET", "/settings/ai").then((r) => { setA(r); if (first) { setUrl(r.url); setModel(r.model); setModels(r.model ? [r.model] : []); } }).catch(fail);
  useEffect(() => { void load(true); const x = setInterval(() => void load(), 5000); return () => clearInterval(x); }, []);
  const put = async (m: string, u = url) => {
    setBusy(true);
    try {
      const r = await api<{ models: string[]; saved: boolean }>("PUT", "/settings/ai", { url: u, key, model: m });
      setModels(r.models);
      if (r.saved) { say(t(u ? "aiSaved" : "aiOff")); setKey(""); if (!u) { setUrl(""); setModel(""); } await load(); }
      else if (r.models.length) { setModel(r.models[0]); say(t("aiFound", { n: r.models.length })); } else say(t("aiNoModels"));
    } catch (e) { fail(e); }
    setBusy(false);
  };
  if (!a) return null;
  return (
    <form onSubmit={(e) => { e.preventDefault(); void put(models.length ? model : ""); }}>
      <h2>{t("aiHelper")}</h2><p>{t("aiIntro")}</p>
      <label>{t("aiAddress")}<input value={url} required placeholder="http://localhost:11434" onChange={(e) => { setUrl(e.target.value); setModels([]); }} /></label>
      <label>{t("aiKey")}<input type="password" autoComplete="off" value={key} placeholder={a.hasKey ? "••••••••" : ""} onChange={(e) => setKey(e.target.value)} /></label>
      {models.length > 0 && <label>{t("aiModelL")}<select value={model} onChange={(e) => setModel(e.target.value)}>{models.map((m) => <option key={m}>{m}</option>)}</select></label>}
      <div className="row"><button className="btn main" disabled={busy}>{t(models.length ? "aiSave" : "aiConnect")}</button>
        {a.url && <button type="button" className="btn" disabled={busy} onClick={() => void put("")}>{t("aiOther")}</button>}
        {a.url && <button type="button" className="btn" onClick={() => { api("POST", "/settings/ai/again").then(() => { say(t("aiAgainOk")); void load(); }).catch(fail); }}>{t("aiAgain")}</button>}
        {a.url && <button type="button" className="lnk bad" onClick={() => void put("", "")}>{t("aiDisconnect")}</button>}</div>
      {a.url && <p className={a.error ? "bad" : "sm"}>{a.error ? t("aiError", { e: a.error }) : t("aiStatus", { n: a.asked, w: a.waiting })}</p>}
      <p className="sm">{t("aiWarn")}</p>
    </form>
  );
}
