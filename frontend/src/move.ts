// Dropping drawings on a zone: asks first when something is still open. Nothing is ever locked; every question has a way through.
import { api, type DrawingFull, type Item, type Zone } from "./api";
import type { T } from "./i18n";
import type { Ctx } from "./ctx";
import { facts, groups, holds, isBuilt, isFull, isPark, isParts, itemName, nos, nr, orderOf, pName, sklopOf, stageOf, stageParts, zoneName, zoneOf } from "./logic";

/** What these drawings still miss, a line for each: which parts are not cut or sawn yet. Read when it is asked; without an answer only the numbers. */
export async function lacking(t: T, l: Item[]): Promise<string> {
  const d = l.flatMap((i) => i.drawings).filter((x) => !x.ok), show = d.slice(0, 4);
  const full = await Promise.all(show.map((x) => (x.bom ? api<DrawingFull>("GET", `/drawings/${x.id}`).catch(() => null) : null)));
  const line = (n: number) => {
    const x = show[n], p = full[n]?.parts.filter((q) => "LSX".includes(q.kind) && !q.done) ?? [];
    if (!x.bom) return `${x.no}: ${t("noBom")}`;
    return p.length ? `${x.no}: ${p.slice(0, 4).map((q) => `${q.pos ? `${t("posOf", { p: q.pos })} ` : ""}(${[q.name, q.size].filter(Boolean).join(", ")})`).join(", ")}${p.length > 4 ? ` +${p.length - 4}` : ""}` : x.no;
  };
  return show.map((_, n) => line(n)).join("\n") + (d.length > show.length ? `\n${d.slice(show.length).map((x) => x.no).slice(0, 8).join(", ")}${d.length > show.length + 8 ? " …" : ""}` : "");
}

export async function moveItems(x: Omit<Ctx, "move" | "place" | "goTo">, ids: number[], z: Zone | null, place: (ids: number[], z: Zone) => void) {
  const { t, s, act } = x;
  let l = s.items.filter((i) => ids.includes(i.id) && i.zoneId !== (z?.id ?? null));
  if (!l.length) return;
  /** resolves with the number of the answer; a closed window answers nothing and nothing moves */
  const ask = (title: string, text: string, answers: string[]) => new Promise<number>((done) => x.ask(title, text, [...answers.map((a, n): [string, () => void] => [a, () => done(n)]), [t("cancel"), () => {}]]));
  const go = (p: Record<string, unknown> = {}) => act("item.move", { ids: l.map((i) => i.id), zoneId: z?.id ?? null, ...p });
  if (!z) { await go(); return; }
  if (isPark(z.kind)) return place(l.map((i) => i.id), z);
  const to = stageOf(s, z.kind), at = (i: Item) => zoneOf(s, i)?.kind, what = () => (l.length === 1 ? l[0].drawings[0]?.no ?? itemName(t, l[0]) : [...new Set(l.map((i) => itemName(t, i)))].join(", ")), o = orderOf(s, l[0]);
  if (!to) return;

  // of a whole card only those go that have this stage on their way: pipes do not go to the laser. When none has it, all go.
  const on = l.filter((i) => i.route.includes(z.kind)), stay = on.length ? l.filter((i) => !on.includes(i)) : [];
  if (stay.length) l = on;

  // complete drawings only
  const part = to.ready ? l.filter((i) => ["cut", "saw"].some((k) => i.route.includes(k) && !i.done[k]) && !isFull(i) && !stageOf(s, at(i))?.ready) : [];
  let asked = false;
  if (part.length) {
    const ok = l.filter((i) => !part.includes(i));
    const n = await ask(t("notCompleteT"), t("notCompleteQ", { s: what(), a: ok.length, b: l.length, p: to.name, l: await lacking(t, part) }), [...(ok.length ? [t("moveComplete", { n: ok.length })] : []), t("moveAll")]);
    if (ok.length && n === 0) l = ok; else asked = true;
  }
  // the sklop goes together
  if (to.whole) {
    const rest = groups(l).flatMap((g) => sklopOf(s, g)).filter((i, n, a) => a.indexOf(i) === n && !l.includes(i) && !stay.includes(i) && i.zoneId !== z.id && !i.done[z.kind]);
    if (rest.length) {
      const where = groups(rest).map((g) => { const q = zoneOf(s, g); return `${nos(g.items, 4)} (${q ? zoneName(s, q) : t("notStarted")})`; }).join("; ");
      const n = await ask(t("apartT"), t("apartQ", { p: to.name, l: where }), [t("moveThese", { n: l.length }), t("moveWhole", { n: l.length + rest.length })]);
      if (n === 1) l = [...l, ...rest];
    }
  }
  // back to an earlier stage
  const back = l.some((i) => { const k = at(i), a = k ? i.route.indexOf(k) : -1, b = i.route.indexOf(z.kind); return a >= 0 && b >= 0 && b < a; });
  if (back) await ask(t("reworkT"), t("reworkQ", { s: what(), z: z.name }), [t("sendBack")]);

  const p: Record<string, unknown> = {};
  if (o.delivery === "open" && nr(s, z.kind) > nr(s, "post") && l.some((i) => isBuilt(s, i))) {
    const n = await ask(t("decideT"), t("decideQ", { o: `${o.number} ${o.name}`.trim(), f: facts(t, s, o) }), [t("shipWelded"), t("asmHere")]);
    if (n === 1) { if (await act("order.set", { id: o.id, delivery: "asm" })) x.say(t("decided")); return; }
    p.delivery = "weld";
  }
  // the route is a suggestion and follows where the drawing goes; only stages that must be done, and open parts, are asked about
  if (!back) {
    const mine = new Set<string>(), between = new Set<string>();
    for (const i of l) {
      const k = at(i), route = p.delivery ? i.route.filter((v) => v !== "post") : i.route, f = k ? route.indexOf(k) : -1, b = route.indexOf(z.kind);
      if (k === z.kind) continue;
      if (k && !i.done[k] && (stageOf(s, k)?.must || (isParts(k) && !asked && stageParts([i], k)[0] < stageParts([i], k)[1]))) mine.add(k);
      if (b > f) route.slice(f + 1, b).filter((v) => stageOf(s, v)?.must && !i.done[v]).forEach((v) => between.add(v));
    }
    if (mine.size || between.size) {
      const all = [...mine, ...between].filter((v, n, a) => a.indexOf(v) === n), can = mine.size > 0 && !between.size && l.every((i) => { const k = at(i), [a, b] = isParts(k) ? stageParts([i], k!) : [0, 0]; return a === b; }), drop = all.every((v) => v !== "nest" && !isParts(v) && v !== "ship");
      const n = await ask(t("openT"), t("openQ", { s: what(), l: all.map((v) => pName(t, s, v)).join(", ") }), [...(can ? [t("confirmMove")] : []), ...(drop ? [t("notNeeded")] : []), t("skipMove")]);
      if (can && n === 0) p.confirm = true;
      else if (drop && n === (can ? 1 : 0)) p.drop = all;
    }
  }
  const n = holds(s, z, l);
  if (z.capacity !== null && n > z.capacity) await ask(t("fullT", { z: z.name }), t("fullQ", { u: t(to.whole ? "uSklop" : "uDrawing"), n, m: z.capacity }), [t("moveAnyway")]);
  const ok = await go(p);
  if (ok && z.kind === "post" && o.delivery === "open") x.say(t("asmNow", { o: o.number }));
  if (stay.length) x.say(t("stayed", { p: to.name, l: nos(stay), n: stay.length }));
}
