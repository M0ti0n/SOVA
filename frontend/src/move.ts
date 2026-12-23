// Dropping a card on a zone: asks first when something is still open. Nothing is ever locked; every question has a way through.
import type { Item, Zone } from "./api";
import type { Ctx } from "./ctx";
import { facts, isBuilt, isFull, isPark, itemName, okN, orderOf, pName, STEPS, zoneOf } from "./logic";

export function moveItem(x: Omit<Ctx, "move" | "place" | "goTo">, i: Item, z: Zone | null, place: (z: Zone) => void) {
  const { t, s, act, ask } = x, from = zoneOf(s, i), k = from?.kind, name = itemName(t, i), o = orderOf(s, i);
  if ((z?.id ?? null) === i.zoneId) return;
  const go = (p: Record<string, unknown> = {}) => void act("item.move", { id: i.id, zoneId: z?.id ?? null, ...p });
  const no: [string, () => void] = [t("cancel"), () => {}];
  if (!z) return go();
  if (isPark(z.kind)) return place(z);
  if (z.kind === k) return go();
  const step = (v: string) => STEPS.indexOf(v as "nest");

  if ((!k || isPark(k) || k === "nest" || k === "cut") && step(z.kind) > step("cut") && !i.done.cut && !isFull(i)) {
    const n = okN(i);
    return ask(t("notCompleteT"), t("notCompleteQ", { s: name, a: n, b: i.drawings.length, p: pName(t, z.kind) }),
      [...(n ? [[t("moveComplete", { n }), () => go({ split: true })] as [string, () => void]] : []), [t("moveAll"), () => go()], no]);
  }
  const a = k ? i.route.indexOf(k) : -1, b = i.route.indexOf(z.kind);
  if (a >= 0 && b >= 0 && b < a) return ask(t("reworkT"), t("reworkQ", { s: name, z: z.name }), [[t("sendBack"), () => go()], no]);

  const steps = (route: string[], more: Record<string, unknown>) => {
    const f = k ? route.indexOf(k) : -1, to = route.indexOf(z.kind), between = to > f ? route.slice(f + 1, to).filter((v) => !i.done[v]) : [];
    const mine = k && !isPark(k) && !i.done[k] ? [k] : [];
    const open = [...mine, ...between].filter((v) => v !== "nest" || z.kind !== "cut");   // what goes to cutting is nested
    if (!k || !open.length) return go(more);
    ask(t("openT"), t("openQ", { s: name, l: open.map((v) => pName(t, v)).join(", ") }), [
      ...(mine.length && !between.length && (k !== "cut" || isFull(i)) ? [[t("confirmMove"), () => go({ ...more, confirm: true })] as [string, () => void]] : []),
      [t("skipMove"), () => go(more)], no]);
  };
  if (o.delivery === "open" && isBuilt(i) && (z.kind === "exit" || z.kind === "ship"))
    return ask(t("decideT"), t("decideQ", { o: `${o.number} ${o.name}`.trim(), f: facts(t, s, o) }), [
      [t("shipWelded"), () => steps(i.route.filter((v) => v !== "post"), { delivery: "weld" })],
      [t("asmHere"), () => void act("order.set", { id: o.id, delivery: "asm" }).then((ok) => { if (ok) x.say(t("decided")); })], no]);
  steps(i.route, {});
}
