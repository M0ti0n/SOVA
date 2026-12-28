// What the floor means: progress, what is complete, and what needs attention. Only reads the state.
import type { Bad, Drawing, Item, Order, PartGz, Person, Stage, State, Zone } from "./api";
import type { T } from "./i18n";

export const isPark = (k?: string) => k === "store" || k === "out";
export const stageOf = (s: State, k?: string): Stage | undefined => s.stages.find((x) => x.key === k);
/** the name of a stage; of storage and outside work too */
export const pName = (t: T, s: State, k: string) => (isPark(k) ? t(`p.${k}` as "p.store") : (stageOf(s, k)?.name ?? k));
export const iconOf = (s: State, k: string) => stageOf(s, k)?.icon ?? k;
export const nr = (s: State, k?: string) => s.stages.findIndex((x) => x.key === k);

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

export const zoneOf = (s: State, i: { zoneId: number | null }) => s.zones.find((z) => z.id === i.zoneId);
export const orderOf = (s: State, i: { ordId: number }) => s.orders.find((o) => o.id === i.ordId)!;
export const itemsOf = (s: State, o: Order) => s.items.filter((i) => i.ordId === o.id);
/** As people type it on a tablet: small letters, and č, š, ž, ć, đ the same as c, s, z, d. */
export const fold = (x: string) => x.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/đ/g, "d");
/** Every word is somewhere in the text, in any order. */
export const hasWords = (text: string, q: string) => { const x = fold(text); return fold(q).split(/\s+/).every((w) => x.includes(w)); };
export const itemName = (t: T, i: { sklop: string }) => i.sklop || t("noSklop");

/** The drawings of one sklop that are in the same place: one card on the floor. In storage each location has its own. */
export interface Group { ids: number[]; items: Item[]; drawings: Drawing[]; ordId: number; sklop: string; zoneId: number | null; location: string; since: string }
export function groups(items: Item[]): Group[] {
  const m = new Map<string, Item[]>();
  for (const i of items) { const k = `${i.ordId}|${i.zoneId}|${i.location}|${i.sklop}`, l = m.get(k); if (l) l.push(i); else m.set(k, [i]); }
  return [...m.values()].map((l) => ({ ids: l.map((i) => i.id), items: l, drawings: l.flatMap((i) => i.drawings), ordId: l[0].ordId, sklop: l[0].sklop, zoneId: l[0].zoneId, location: l[0].location, since: l.reduce((a, i) => (i.since < a ? i.since : a), l[0].since) }));
}
export const groupOf = (s: State, id: number | null): Group | undefined => { const i = s.items.find((x) => x.id === id); return i && groups(s.items).find((g) => g.ids.includes(i.id)); };
export const sklopOf = (s: State, g: { ordId: number; sklop: string }) => s.items.filter((i) => i.ordId === g.ordId && i.sklop === g.sklop);
export const inZone = (s: State, z: Zone) => s.items.filter((i) => i.zoneId === z.id);
const first = (s: State) => (a: Group, b: Group) => orderOf(s, b).priority - orderOf(s, a).priority || a.since.localeCompare(b.since);
export const cardsIn = (s: State, z: Zone) => groups(inZone(s, z)).sort(first(s));

/** What a zone holds, in the unit of its capacity: drawings, or sklopi where they go together. */
export const holds = (s: State, z: Zone, more: Item[] = []) => { const l = [...inZone(s, z), ...more.filter((i) => i.zoneId !== z.id)]; return stageOf(s, z.kind)?.whole ? new Set(l.map((i) => `${i.ordId}|${i.sklop}`)).size : l.length; };
export const isOver = (s: State, z: Zone) => z.capacity !== null && holds(s, z) > z.capacity;

/** Cutting and sawing: done when the parts are. */
export const isParts = (k?: string) => k === "cut" || k === "saw";
/** A drawing with sheet metal and with pipes or bars is at the laser and at the saw at once: its card goes the way of the sheet metal, the saw works beside it. */
export const isBeside = (i: Item, k: string) => k === "saw" && i.route.includes("cut") && i.route.includes("saw");
/** The parts of these drawings that belong to cutting or sawing: done, all. */
export function stageParts(l: Item[], k: string): [number, number] {
  let a = 0, b = 0;
  for (const i of l) { const both = i.route.includes("cut") && i.route.includes("saw"); for (const d of i.drawings) { a += !both ? d.d : k === "saw" ? d.sd : d.d - d.sd; b += !both ? d.n : k === "saw" ? d.s : d.n - d.s; } }
  return [a, b];
}

/** The next stage of a drawing: the one after where it is, or the first that is not done. */
export function nextStep(s: State, i: Item): string | undefined {
  const k = zoneOf(s, i)?.kind, at = k && !isPark(k) ? i.route.indexOf(k) : -1;
  return at >= 0 ? i.route.slice(at + 1).find((x) => !isBeside(i, x)) : i.route.find((x) => !i.done[x] && !isBeside(i, x));
}
/** The zone SOVA suggests for a stage: one that works, in the same building, with the least in it. */
export function zoneFor(s: State, kind: string, from?: Zone): Zone | undefined {
  const far = (z: Zone) => (from && z.hallId !== from.hallId ? 1 : 0), full = (z: Zone) => (z.capacity !== null && holds(s, z) >= z.capacity ? 1 : 0);
  return s.zones.filter((z) => z.kind === kind && !z.stop).sort((a, b) => far(a) - far(b) || full(a) - full(b) || holds(s, a) - holds(s, b))[0];
}
/** What has this stage still before it, but another one first. */
export const laterOn = (s: State, z: Zone) => s.items.filter((i) => { if (isBeside(i, z.kind)) return false; const k = zoneOf(s, i)?.kind, n = i.route.indexOf(z.kind); return n >= 0 && !i.done[z.kind] && k !== z.kind && nextStep(s, i) !== z.kind && (!k || isPark(k) || i.route.indexOf(k) < n); }).length;
/** What comes to a zone next, by priority; able: what could start there now. */
export function upcoming(s: State, z: Zone): { g: Group; able: Set<number> }[] {
  const st = stageOf(s, z.kind);
  if (!st) return [];
  const l = s.items.filter((i) => i.zoneId !== z.id && (nextStep(s, i) === z.kind || (isBeside(i, z.kind) && !i.done[z.kind])));
  const can = (i: Item) => { if (isBeside(i, z.kind)) return true; const k = zoneOf(s, i)?.kind; return (!k || isPark(k) || !!i.done[k]) && (!st.ready || isFull(i)); };
  const by = new Map<string, Item[]>();
  for (const i of l) { const k = `${i.ordId}|${i.sklop}`; by.set(k, [...(by.get(k) ?? []), i]); }
  return [...by.values()].map((x) => {
    const g: Group = { ...groups(x)[0], ids: x.map((i) => i.id), items: x, drawings: x.flatMap((i) => i.drawings) };
    // where the sklop goes together, it can start when all of it can
    const all = !st.whole || sklopOf(s, g).every((i) => i.zoneId === z.id || (x.includes(i) && can(i)));
    return { g, able: new Set(all ? x.filter(can).map((i) => i.id) : []) };
  }).sort((a, b) => orderOf(s, b.g).priority - orderOf(s, a.g).priority || b.able.size - a.able.size || a.g.ordId - b.g.ordId);
}

export const isAway = (s: State, p: Person) => !!p.absKind && !!p.absFrom && p.absFrom <= s.today && (!p.absTo || p.absTo >= s.today);
export const isSoon = (s: State, p: Person) => !!p.absKind && !!p.absFrom && p.absFrom > s.today;
export const here = (s: State, z: Zone) => s.people.filter((p) => p.zoneId === z.id && !isAway(s, p));

const sum = (a: Drawing[], f: (d: Drawing) => number) => a.reduce((n, d) => n + f(d), 0);
type Has = { drawings: Drawing[] };
export const partsN = (i: Has) => sum(i.drawings, (d) => d.n), partsD = (i: Has) => sum(i.drawings, (d) => d.d);
export const okN = (i: Has) => i.drawings.filter((d) => d.ok).length;
export const isFull = (i: Has) => okN(i) === i.drawings.length;
/** it is put together from parts, so the order's choice (assembled here or shipped welded) matters for it */
export const isBuilt = (s: State, i: Item) => i.route.some((k) => k === "post" || (stageOf(s, k)?.ready && !stageOf(s, k)?.whole));
/** the last stage each drawing goes through on its own, usually welding */
export const lastOwn = (s: State) => [...s.stages].reverse().find((x) => !x.whole);

/** Every step of the route counts the same; nesting and cutting grow with each finished part, a started step counts half. */
export function progress(i: Item, kind?: string): number {
  if (i.done.ship) return 1;   // gone is finished, also when a step before it was never confirmed
  const of = (k: string) => { const [a, b] = stageParts([i], k); return b ? a / b : 0; };
  return i.route.reduce((n, s) => n + (i.done[s] ? 1 : s === "nest" ? of("cut") : isParts(s) ? of(s) : s === kind && i.state === "work" ? 0.5 : 0), 0) / (i.route.length || 1);
}
export const average = (s: State, l: Item[]) => (l.length ? l.reduce((a, i) => a + progress(i, zoneOf(s, i)?.kind), 0) / l.length : 0);
export const orderProgress = (s: State, o: Order) => average(s, itemsOf(s, o));
export function counts(s: State, o: Order) {
  const its = itemsOf(s, o), ds = its.flatMap((i) => i.drawings), last = lastOwn(s), w = last ? its.filter((i) => i.route.includes(last.key)) : [];
  return { d: sum(ds, (x) => x.d), n: sum(ds, (x) => x.n), ok: ds.filter((x) => x.ok).length, all: ds.length, last, own: w.filter((i) => i.done[last!.key]).length, owns: w.length };
}
export const pct = (x: number) => `${Math.floor(x * 100 + 0.001)} %`;

/** Stages that must be done, before the one it is in, that nobody confirmed. The other ones are only suggestions. */
export function skipped(s: State, i: Item, kind?: string): string[] {
  const at = kind ? i.route.indexOf(kind) : -1;
  return at < 0 ? [] : i.route.slice(0, at).filter((x) => stageOf(s, x)?.must && !i.done[x] && !isBeside(i, x));
}

/** Waits in its zone and nobody has started: for how many days, when that is long. */
const stands = (s: State, i: Item): number => { const n = Math.floor((Date.now() - Date.parse(i.since)) / 864e5); return i.state === "wait" && n >= 4 && !zoneOf(s, i)?.stop ? n : 0; };
/** Why a drawing does not go on, or null. */
export function held(t: T, s: State, i: Item): string | null {
  const z = zoneOf(s, i), st = stageOf(s, z?.kind);
  if (!z || !st || i.done.ship) return null;
  if (skipped(s, i, z.kind).length) return t("skipped");
  if (i.done[z.kind]) return null;
  if (z.stop) return t(`st.${z.stop}` as "st.fault").toLowerCase();
  if (st.ready && i.drawings.some((d) => !d.ok && d.bom)) return t("needsParts");
  const n = stands(s, i);
  return n ? t("standsN", { n }) : null;
}
/** Where a drawing is on its way: the stage it is in, or the last one done when it is in storage or on the list. "": not started, "end": everything done. */
export function stageNow(s: State, i: Item): string {
  if (i.done.ship || (i.route.length && i.route.every((k) => i.done[k]))) return "end";
  const k = zoneOf(s, i)?.kind;
  return k && !isPark(k) ? k : ([...i.route].reverse().find((x) => i.done[x]) ?? "");
}
/** Made: every stage it goes through on its own is done; from there on the sklop goes together. */
export const isMade = (s: State, i: Item) => { if (i.done.ship) return true; const own = i.route.filter((k) => !stageOf(s, k)?.whole); return own.length ? own.every((k) => i.done[k]) : !!i.zoneId; };

export function facts(t: T, s: State, o: Order): string {
  const k = counts(s, o), post = s.zones.filter((z) => z.kind === "post"), waiting = post.reduce((n, z) => n + groups(inZone(s, z).filter((i) => !i.done.post)).length, 0);
  return (k.last ? t("factsOwn", { p: k.last.name, a: k.own, b: k.owns }) + " " : "") + t("facts", { c: k.ok, d: k.all }) + " " + (post.length && s.people.length && !post.some((z) => here(s, z).length) ? t("asmNobody") : waiting ? t("asmBusy", { n: waiting }) : t("asmFree"));
}

/** where a part is in GNEZDO, in words; of a part that is confirmed and cut there only the programs */
export function gzText(t: T, g: PartGz, done: boolean): string {
  const k = g.status === "partlySent" ? "sent" : g.status === "partlyCut" ? "cut" : g.status, at = g.sheets ? ` (${g.sheets})` : "";
  if (done && k === "cut") return g.sheets ? t("gzSheet", { s: g.sheets }) : "";
  const n = { nested: g.nested, sent: g.sent, cut: g.cut, cutting: g.sent }[k];
  return `GNEZDO: ${t(`gz.${k}` as "gz.missing")}${n === undefined ? "" : ` ${t("ofN", { a: n, b: g.need })}`}${at}${g.shared ? `, ${t("gzShared", { d: g.shared })}` : ""}`;
}
/** the numbers of a few drawings */
export const nos = (l: Has[], max = 5) => { const d = l.flatMap((i) => i.drawings.map((x) => x.no)); return d.slice(0, max).join(", ") + (d.length > max ? ` +${d.length - max}` : ""); };

export interface Find { /** a drawing that opens */ drawing?: number; tone: "r" | "y" | "g"; title: string; text: string; zone?: number; item?: number; decide?: number; hw?: number }
export function finds(t: T, s: State): Find[] {
  const F: Find[] = [];
  for (const k of ["kos", "gnezdo", "detel"] as const) {
    const why = s.away?.[k];
    if (why) F.push({ tone: "y", title: t(why.endsWith("Key") ? "w.awayKey" : why === "kosUnreachable" || why === "detelAway" || why === "gnezdoAway" ? "w.away" : "w.awayLink", { a: k.toUpperCase() }), text: t(k === "kos" ? "w.awayKos" : k === "gnezdo" ? "w.awayGnezdo" : "w.awayDetel") });
  }
  const bad = new Map<string, Bad[]>();
  for (const b of s.bad) { const k = `${b.order ?? ""}|${b.drawing}`; bad.set(k, [...(bad.get(k) ?? []), b]); }
  for (const l of bad.values()) F.push({
    tone: "r", title: t("w.bad", { o: l[0].order ?? l[0].orders.join(" / "), d: l[0].drawing }).trim(), item: l[0].item ?? undefined, drawing: ((d) => d?.find((x) => x.no === l[0].drawing) ?? d?.[0])(s.items.find((i) => i.id === l[0].item)?.drawings)?.id,
    text: l.map((b) => t("w.badT", { p: b.pos ? `${b.pos}: ` : "", n: b.n, w: b.why, m: b.machine, s: b.sheet, x: b.mat, b: b.by, d: when(b.at) })).join(" "),
  });
  for (const z of s.zones) {
    const all = inZone(s, z), st = stageOf(s, z.kind), open = all.filter((i) => !i.done[z.kind]), n = st?.whole ? groups(open).length : open.length, u = t(st?.whole ? "uSklop" : "uDrawing");
    if (z.stop) { F.push({ tone: "r", title: t("w.stop", { z: z.name }), text: t("w.stopT", { r: t(`st.${z.stop}` as "st.fault") + (z.note ? `: ${z.note}` : ""), n: all.length }), zone: z.id }); continue; }
    if (isOver(s, z)) F.push({ tone: "y", title: t("w.over", { z: z.name }), text: t("w.overT", { u, n: holds(s, z), m: z.capacity }), zone: z.id });
    if (!st || z.kind === "ship" || !n || !s.people.length) continue;
    const m = here(s, z).length, [many, each] = st.whole ? [4, 3] : [10, 5];
    if (!m) F.push({ tone: "r", title: t("w.nobody", { z: z.name }), text: t("w.nobodyT", { u, n }), zone: z.id });
    else if (z.capacity === null && n >= many && n / m >= each) {
      const alt = s.zones.find((a) => a.kind === z.kind && a.id !== z.id && !a.stop && here(s, a).length && holds(s, a) / here(s, a).length < n / m / 2);
      F.push({ tone: "r", title: t("w.neck", { z: z.name }), text: t("w.neckT", { u, n, m }) + (alt ? " " + t("w.neckAlt", { z: alt.name }) : ""), zone: z.id });
    }
  }
  for (const o of s.orders) {
    const its = itemsOf(s, o), at = (i: Item) => zoneOf(s, i)?.kind ?? "", name = `${o.number} ${o.name}`.trim();
    const bare = its.filter((i) => i.drawings.some((d) => !d.bom && !d.confirmed));
    if (bare.length) F.push({ tone: "y", title: t("w.bom", { o: o.number }), text: t("w.bomT", { l: nos(bare) }), item: bare[0].id });
    // parts that got lost on the way to nesting: only when others of the order are at the machine already, or the drawing is past nesting itself
    const started = its.some((i) => i.drawings.some((d) => d.gz && d.gz.sent > 0)), late = (i: Item) => !i.done.ship && !isFull(i) && (started || nr(s, at(i)) > nr(s, "nest"));
    const lost = its.filter((i) => late(i) && i.drawings.some((d) => d.gz?.miss.length)), few = its.filter((i) => late(i) && i.drawings.some((d) => d.gz?.few.length));
    const each = (l: Item[], f: (d: Drawing) => string) => { const x = l.flatMap((i) => i.drawings).map((d) => `${d.no} (${f(d)})`); return x.slice(0, 6).join(", ") + (x.length > 6 ? ` +${x.length - 6}` : ""); }, pos = (p: string) => (p ? t("posOf", { p }) : t("wholeDrawing"));
    if (lost.length) F.push({ tone: "y", title: t("w.lost", { o: o.number }), text: t(its.every((i) => i.drawings.every((d) => !d.gz || d.gz.none === d.gz.n)) ? "w.lostAll" : "w.lostT", { l: each(lost, (d) => d.gz!.miss.map(pos).join(", ")), o: o.number }), item: lost[0].id, drawing: lost[0].drawings[0].id });
    if (few.length) F.push({ tone: "y", title: t("w.few", { o: o.number }), text: t("w.fewT", { l: each(few, (d) => d.gz!.few.map((x) => t("fewOf", { p: pos(x.pos), a: x.have, b: x.need })).join(", ")) }), item: few[0].id, drawing: few[0].drawings[0].id });
    const near = its.filter((i) => { const x = stageOf(s, at(i)); return x?.ready && !x.whole; });
    if (o.delivery === "open" && near.length) F.push({ tone: "y", title: t("w.dec", { o: name }), text: facts(t, s, o), item: near[0].id, decide: o.id });
    const hw = its.filter((i) => (at(i) === lastOwn(s)?.key || at(i) === "post") && i.drawings.some((d) => d.hwd < d.hw));
    if (o.hwReminder && o.delivery === "asm" && hw.length) F.push({ tone: "y", title: t("w.hw", { o: o.number }), text: t("w.hwT", { l: nos(hw) }), item: hw[0].id, hw: o.id });
  }
  for (const g of groups(s.items)) {
    const z = zoneOf(s, g), k = z?.kind, st = stageOf(s, k);
    if (!z || !k || !st) continue;
    const l = g.items.filter((i) => !i.done.ship), n = `${orderOf(s, g).number} ${itemName(t, g)}`;
    const part = st.ready ? l.filter((i) => i.drawings.some((d) => !d.ok && d.bom)) : [];
    if (part.length) F.push({ tone: "r", title: t("w.part", { s: n, z: z.name }), text: t("w.partT", { l: nos(part) }), item: part[0].id });
    const rest = st.whole && l.length ? sklopOf(s, g).filter((i) => i.zoneId !== z.id && !st.key.startsWith("ship") && !i.done[k]) : [];
    if (rest.length) F.push({ tone: "y", title: t("w.apart", { s: n, z: z.name }), text: t("w.apartT", { l: nos(rest) }), item: l[0].id });
    const sk = l.filter((i) => skipped(s, i, k).length);
    if (sk.length) F.push({ tone: "r", title: t("w.skip", { s: n }), text: t("w.skipT", { l: [...new Set(sk.flatMap((i) => skipped(s, i, k)))].map((x) => pName(t, s, x)).join(", "), d: nos(sk) }), item: sk[0].id });
    const ready = l.filter((i) => i.done[k]);
    if (ready.length && k !== "ship") { const next = nextStep(s, ready[0]); const alone = stageOf(s, next)?.whole && sklopOf(s, g).some((i) => !i.done[k] && i.route.includes(k)); F.push({ tone: "g", title: t("w.ready", { s: n }), text: t("w.readyT", { a: st.name, b: next ? pName(t, s, next) : "–", d: nos(ready) }) + (alone ? " " + t("w.store") : ""), item: ready[0].id }); }
    const still = l.filter((i) => !i.done[k] && stands(s, i));
    if (still.length) F.push({ tone: "y", title: t("w.still", { s: n }), text: t("w.stillT", { z: z.name, n: Math.max(...still.map((i) => stands(s, i))), d: nos(still) }), item: still[0].id });
  }
  return F.sort((a, b) => "ryg".indexOf(a.tone) - "ryg".indexOf(b.tone));
}

const ISO = /^\d{4}-\d\d-\d\d$/;
export function eventText(t: T, act: string, a: Record<string, unknown>): string {
  const v: Record<string, unknown> = { ...a };
  const day = (x: unknown) => (typeof x === "string" && ISO.test(x) ? shortDay(x) : "?");
  if ("sklop" in a) v.sklop = `${a.order ?? ""} ${a.sklop || t("noSklop")}`.trim() + (!/^(item|advice)\./.test(act) ? "" : a.drawing ? `, ${String(a.drawing)}` : a.n ? `, ${t("nDrawings", { n: a.n })}` : "");
  let k = act;
  const extra = () => { const l = [a.finished && `${t("finishedL")}: ${String(a.finished)}`, a.skipped && `${t("skipped")}: ${String(a.skipped)}`, a.dropped && `${t("notNeeded").toLowerCase()}: ${String(a.dropped)}`, a.delivery && `${t("wholeOrder")}: ${t(`dl.${String(a.delivery)}` as "dl.open").toLowerCase()}`].filter(Boolean); return l.length ? ` (${l.join("; ")})` : ""; };
  if (act === "undo") return t("ev.undo", { x: eventText(t, String(a.act), (a.args ?? {}) as Record<string, unknown>) });
  if (act === "item.move") { v.from = a.from ?? t("list"); v.to = (a.to ?? t("list")) + (a.location ? `, ${String(a.location)}` : "") + extra(); }
  if (act === "item.confirm") v.step = a.stepName ?? t(`p.${String(a.step)}` as "p.nest");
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
