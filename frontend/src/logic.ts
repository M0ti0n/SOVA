// What the floor means: progress, what is complete, and what needs attention. Only reads the state.
import type { Drawing, Item, Order, Person, State, Zone } from "./api";
import type { T } from "./i18n";

export const STEPS = ["nest", "cut", "mach", "bend", "pre", "weld", "paint", "post", "exit", "ship"] as const;
export const isPark = (k?: string) => k === "store" || k === "out";
export const pName = (t: T, k: string) => t(`p.${k}` as "p.nest");

/** the three levels of the floor: all buildings (nothing set), a building, a zone in it */
export interface Place { hall?: number; zone?: number }
/** The place as it is now: a zone that moved or is gone, a building that is gone. */
export function placeIn(s: State, p: Place | null): Place {
  const z = p?.zone ? s.zones.find((x) => x.id === p.zone) : undefined;
  if (z) return { hall: z.hallId, zone: z.id };
  if (p?.hall && s.halls.some((h) => h.id === p.hall)) return { hall: p.hall };
  return p && !p.hall ? {} : s.halls.length === 1 ? { hall: s.halls[0].id } : {};
}
export const hallOf = (s: State, z: Zone) => s.halls.find((h) => h.id === z.hallId)!;
/** the zone's name, with its building when there are several */
export const zoneName = (s: State, z: Zone) => (s.halls.length > 1 ? `${z.name} (${hallOf(s, z).name})` : z.name);

export const zoneOf = (s: State, i: Item) => s.zones.find((z) => z.id === i.zoneId);
export const orderOf = (s: State, i: Item) => s.orders.find((o) => o.id === i.ordId)!;
export const itemsOf = (s: State, o: Order) => s.items.filter((i) => i.ordId === o.id);
export const inZone = (s: State, z: Zone) => s.items.filter((i) => i.zoneId === z.id).sort((a, b) => orderOf(s, b).priority - orderOf(s, a).priority || a.since.localeCompare(b.since));
export const itemName = (t: T, i: Item) => i.sklop || t("noSklop");

export const isAway = (s: State, p: Person) => !!p.absKind && !!p.absFrom && p.absFrom <= s.today && (!p.absTo || p.absTo >= s.today);
export const isSoon = (s: State, p: Person) => !!p.absKind && !!p.absFrom && p.absFrom > s.today;
export const here = (s: State, z: Zone) => s.people.filter((p) => p.zoneId === z.id && !isAway(s, p));

const sum = (a: Drawing[], f: (d: Drawing) => number) => a.reduce((n, d) => n + f(d), 0);
export const partsN = (i: Item) => sum(i.drawings, (d) => d.n), partsD = (i: Item) => sum(i.drawings, (d) => d.d);
export const okN = (i: Item) => i.drawings.filter((d) => d.ok).length;
export const isFull = (i: Item) => okN(i) === i.drawings.length;
export const isBuilt = (i: Item) => ["pre", "weld", "post"].some((s) => i.route.includes(s));

/** Every step of the route counts the same; nesting and cutting grow with each finished part, a started step counts half. */
export function progress(i: Item, kind?: string): number {
  const cut = partsN(i) ? partsD(i) / partsN(i) : 0;
  return i.route.reduce((n, s) => n + (i.done[s] ? 1 : s === "nest" || s === "cut" ? cut : s === kind && i.state === "work" ? 0.5 : 0), 0) / (i.route.length || 1);
}
export function orderProgress(s: State, o: Order): number {
  const its = itemsOf(s, o), n = its.reduce((a, i) => a + i.drawings.length, 0);
  return n ? its.reduce((a, i) => a + progress(i, zoneOf(s, i)?.kind) * i.drawings.length, 0) / n : 0;
}
export function counts(s: State, o: Order) {
  const its = itemsOf(s, o), ds = its.flatMap((i) => i.drawings), w = its.filter((i) => i.route.includes("weld"));
  return { d: sum(ds, (x) => x.d), n: sum(ds, (x) => x.n), ok: ds.filter((x) => x.ok).length, all: ds.length, weld: w.filter((i) => i.done.weld).length, welds: w.length };
}
export const pct = (x: number) => `${Math.floor(x * 100 + 0.001)} %`;

/** Steps before the one it is in that nobody confirmed. */
export function skipped(i: Item, kind?: string): string[] {
  const at = kind ? i.route.indexOf(kind) : -1;
  return at < 0 ? [] : i.route.slice(0, at).filter((s) => !i.done[s]);
}

export function facts(t: T, s: State, o: Order): string {
  const k = counts(s, o), post = s.zones.filter((z) => z.kind === "post"), waiting = post.reduce((n, z) => n + inZone(s, z).filter((i) => !i.done.post).length, 0);
  return t("facts", { a: k.weld, b: k.welds, c: k.ok, d: k.all }) + " " + (post.length && s.people.length && !post.some((z) => here(s, z).length) ? t("asmNobody") : waiting ? t("asmBusy", { n: waiting }) : t("asmFree"));
}

export interface Find { tone: "r" | "y" | "g"; title: string; text: string; zone?: number; item?: number; decide?: number; hw?: number }
export function finds(t: T, s: State): Find[] {
  const F: Find[] = [];
  for (const z of s.zones) {
    const all = inZone(s, z), open = all.filter((i) => !i.done[z.kind]), n = open.length;
    if (z.stop) { F.push({ tone: "r", title: t("w.stop", { z: z.name }), text: t("w.stopT", { r: t(`st.${z.stop}` as "st.fault") + (z.note ? `: ${z.note}` : ""), n: all.length }), zone: z.id }); continue; }
    if (isPark(z.kind) || z.kind === "ship" || !n || !s.people.length) continue;
    const m = here(s, z).length;
    if (!m) F.push({ tone: "r", title: t("w.nobody", { z: z.name }), text: t("w.nobodyT", { n }), zone: z.id });
    else if (n >= 4 && n / m >= 3) {
      const alt = s.zones.find((a) => a.kind === z.kind && a.id !== z.id && !a.stop && here(s, a).length && inZone(s, a).length / here(s, a).length < n / m / 2);
      F.push({ tone: "r", title: t("w.neck", { z: z.name }), text: t("w.neckT", { n, m }) + (alt ? " " + t("w.neckAlt", { z: alt.name }) : ""), zone: z.id });
    }
  }
  for (const o of s.orders) {
    const its = itemsOf(s, o), at = (i: Item) => zoneOf(s, i)?.kind ?? "", name = `${o.number} ${o.name}`.trim();
    const bare = its.flatMap((i) => i.drawings).filter((d) => !d.bom && !d.confirmed);
    if (bare.length) F.push({ tone: "y", title: t("w.bom", { o: o.number }), text: t("w.bomT", { l: bare.slice(0, 5).map((d) => d.no).join(", ") + (bare.length > 5 ? ` +${bare.length - 5}` : "") }), item: its.find((i) => i.drawings.includes(bare[0]))?.id });
    const near = its.filter((i) => ["pre", "weld"].includes(at(i)));
    if (o.delivery === "open" && near.length) F.push({ tone: "y", title: t("w.dec", { o: name }), text: facts(t, s, o), item: near[0].id, decide: o.id });
    const hw = its.filter((i) => ["weld", "post"].includes(at(i)) && i.drawings.some((d) => d.hwd < d.hw));
    if (o.hwReminder && o.delivery === "asm" && hw.length) F.push({ tone: "y", title: t("w.hw", { o: o.number }), text: t("w.hwT", { l: hw.map((i) => itemName(t, i)).join(", ") }), item: hw[0].id, hw: o.id });
  }
  for (const i of s.items) {
    const z = zoneOf(s, i);
    if (!z || isPark(z.kind) || i.done.ship) continue;
    const n = `${orderOf(s, i).number} ${itemName(t, i)}`, k = z.kind, part = isFull(i) ? 0 : i.drawings.filter((d) => !d.ok && d.bom).length;
    if (part && i.route.indexOf(k) > i.route.indexOf("cut") && k !== "mach" && k !== "bend") F.push({ tone: "r", title: t("w.part", { s: n, z: z.name }), text: t("w.partT", { n: part }), item: i.id });
    const sk = skipped(i, k);
    if (sk.length) F.push({ tone: "r", title: t("w.skip", { s: n }), text: t("w.skipT", { l: sk.map((x) => pName(t, x)).join(", ") }), item: i.id });
    const next = i.route[i.route.indexOf(k) + 1];
    if (i.done[k] && k !== "ship") F.push({ tone: "g", title: t("w.ready", { s: n }), text: t("w.readyT", { a: pName(t, k), b: next ? pName(t, next) : "–" }), item: i.id });
    const days = Math.floor((Date.now() - Date.parse(i.since)) / 864e5);
    if (!i.done[k] && i.state === "wait" && days >= 4 && !z.stop) F.push({ tone: "y", title: t("w.still", { s: n }), text: t("w.stillT", { z: z.name, n: days }), item: i.id });
  }
  return F.sort((a, b) => "ryg".indexOf(a.tone) - "ryg".indexOf(b.tone));
}

const ISO = /^\d{4}-\d\d-\d\d$/;
export function eventText(t: T, act: string, a: Record<string, unknown>): string {
  const v: Record<string, unknown> = { ...a };
  const day = (x: unknown) => (typeof x === "string" && ISO.test(x) ? shortDay(x) : "?");
  if ("sklop" in a) v.sklop = `${a.order ?? ""} ${a.sklop || t("noSklop")}`.trim();
  let k = act;
  if (act === "undo") return t("ev.undo", { x: eventText(t, String(a.act), (a.args ?? {}) as Record<string, unknown>) });
  if (act === "item.move") { v.from = a.from ?? t("list"); v.to = (a.to ?? t("list")) + (a.location ? `, ${String(a.location)}` : ""); }
  if (act === "item.confirm") v.step = pName(t, String(a.step));
  if (act === "zone.stop") { if (a.stop) v.stop = t(`st.${String(a.stop)}` as "st.fault") + (a.note ? `, ${String(a.note)}` : ""); else k = "zone.run"; }
  if (act === "person.zone") v.zone = a.zone ?? t("free");
  if (act === "person.absence") { if (a.kind) { v.kind = t(a.kind as "vacation").toLowerCase(); v.from = day(a.from); v.to = day(a.to); } else k = "person.back"; }
  if (act === "parts.done" && !a.done) k = "parts.back";
  if (act === "part.kind") v.kind = t(`k.${String(a.kind)}` as "k.L");
  if (act === "drawing.confirm" && !a.on) k = "drawing.back";
  if (act === "order.set") v.what = [
    "priority" in a && `${t("priority").toLowerCase()} ${String(a.priority) === "0" ? "–" : String(a.priority)}`, "delivery" in a && t(`dl.${String(a.delivery)}` as "dl.open").toLowerCase(),
    "hwReminder" in a && t(a.hwReminder ? "hwOn" : "hwOff"), "due" in a && `${t("due").toLowerCase()} ${a.due ? day(a.due) : "–"}`].filter(Boolean).join(", ");
  return t(`ev.${k}` as "ev.undo", v);
}
/** 2027-01-04 -> 4. 1. */
export const shortDay = (iso: string) => { const [, m, d] = iso.split("-"); return `${+d}. ${+m}.`; };
export const when = (iso: string) => { const d = new Date(iso), p = (n: number) => String(n).padStart(2, "0"); return `${d.getDate()}. ${d.getMonth() + 1}. ${p(d.getHours())}:${p(d.getMinutes())}`; };
