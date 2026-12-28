import { isStep, type From } from "./draw/sheet";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useSova } from "./ctx";
import { Icon, Owl } from "./icons";
import type { View } from "./main";
import type { SetTab } from "./Settings";

/** An open drawing. seen: shown at least once, so it is read; dirty: marks not saved yet; closing: grows when its × is pressed while dirty. */
export interface FileTab { id: number; ord: From; name: string; seen: boolean; dirty: number; closing: number }

/** The top bar as in GNEZDO and KOSOVNICE: the menu under the name, tabs of what is open, the menu under the user. */
export function Bar({ view, go, tabs, closeTab, settings, setTab, version, signOut, children }: {
  view: View; go: (v: View) => void; tabs: FileTab[]; closeTab: (id: number) => void; settings: (k: SetTab) => void; setTab: SetTab | null; version: string; signOut: () => void; children: ReactNode;
}) {
  const { t, me, s } = useSova(), strip = useRef<HTMLElement>(null), admin = me.role === "admin";
  useEffect(() => { strip.current?.querySelector(".tab.on")?.scrollIntoView({ block: "nearest", inline: "nearest" }); }, [view, tabs.length]);
  useEffect(() => {
    const n = strip.current!, wheel = (e: WheelEvent) => { if (n.scrollWidth > n.clientWidth && Math.abs(e.deltaY) > Math.abs(e.deltaX)) { e.preventDefault(); n.scrollLeft += e.deltaY; } };
    n.addEventListener("wheel", wheel, { passive: false });
    return () => n.removeEventListener("wheel", wheel);
  }, []);
  const item = (icon: string, k: "settings" | "administration" | "about" | "signOut", run: () => void, on = false, sub?: string) => <button key={k} role="menuitem" aria-current={on || undefined} onClick={run}><Icon n={icon} />{t(k)}{sub && <small>{sub}</small>}</button>;
  return (
    <header id="top">
      <Menu className="brand" label={<><Owl size={36} /><h1>SOVA</h1><span aria-hidden="true">▾</span></>}>
        {item("gear", "settings", () => settings("personal"), !!setTab && setTab !== "administration" && setTab !== "about")}
        {admin && item("people", "administration", () => settings("administration"), setTab === "administration", t("usersSmall"))}
        <hr />
        {item("info", "about", () => settings("about"), setTab === "about", version)}
      </Menu>
      <nav className="tabs" ref={strip} aria-label={t("openTabs")}>
        <span className={`tab${view === "floor" ? " on" : ""}`}><button aria-pressed={view === "floor"} onClick={() => go("floor")}><i><Icon n="floor" /></i>{t("floor")}</button></span>
        <span className={`tab${view === "flow" ? " on" : ""}`}><button aria-pressed={view === "flow"} onClick={() => go("flow")}><i><Icon n="flow" /></i>{t("flow")}</button></span>
        <span className={`tab${view === "tree" ? " on" : ""}`}><button aria-pressed={view === "tree"} onClick={() => go("tree")}><i><Icon n="tree" /></i>{t("tree")}</button></span>
        {tabs.map((x) => { const short = x.name.split("/").at(-1)!, name = short.replace(/\.[^.]+$/, ""); return (
          <span key={x.id} className={`tab file${view === x.id ? " on" : ""}`} title={`${typeof x.ord === "string" ? "SOKOL" : s.orders.find((o) => o.id === x.ord)?.number ?? ""} · ${x.name}`}>
            <button aria-pressed={view === x.id} onClick={() => go(x.id)} onAuxClick={(e) => { if (e.button === 1) closeTab(x.id); }}><i>{isStep(x.name) ? "3D" : "R"}</i><span>{name}</span>{x.dirty > 0 && <em title={t("notSaved")}>●</em>}</button>
            <button className="tx" aria-label={t("closeTab", { n: name })} onClick={() => closeTab(x.id)}>×</button>
          </span>); })}
      </nav>
      {children}
      <Menu className="user" right label={<>{me.name}{admin && <small> · {t("adminSmall")}</small>}</>}>
        <button role="menuitem" onClick={() => settings("personal")}><Icon n="key" />{t(me.hasPassword ? "changePassword" : "setPassword")}</button>
        {admin && item("people", "administration", () => settings("administration"), false)}
        {item("leave", "signOut", signOut)}
      </Menu>
    </header>
  );
}

function Menu({ className, label, right, children }: { className: string; label: ReactNode; right?: boolean; children: ReactNode }) {
  const [on, set] = useState(false), box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (on) box.current?.querySelector<HTMLElement>(".drop button")?.focus(); }, [on]);
  return (
    <div className="menu" ref={box} onKeyDown={(e) => {
      if (!on) return;
      if (e.key === "Escape") { set(false); e.stopPropagation(); }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); const l = [...box.current!.querySelectorAll<HTMLElement>(".drop button")], i = l.indexOf(document.activeElement as HTMLElement); l[(i + (e.key === "ArrowDown" ? 1 : -1) + l.length) % l.length].focus(); }
    }}>
      <button className={className} aria-haspopup="menu" aria-expanded={on} onClick={() => set(!on)}>{label}</button>
      {on && <><div className="shade" onClick={() => set(false)} /><div className={`drop${right ? " right" : ""}`} role="menu" onClick={() => set(false)}>{children}</div></>}
    </div>
  );
}
