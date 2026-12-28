import { useEffect, useRef } from "react";
import { device, kindOf } from "./device";

interface Drag { el: HTMLElement; items?: number[]; person?: number; id: number; x: number; y: number; hold?: number; ghost?: HTMLElement; now: boolean }
/** How long a finger or a pen rests on a card to pick it up [ms]; moving sooner scrolls the list under it. */
const HOLD = 220;
/** So near the edge of the floor [px] a drag scrolls it, to reach zones that are off the screen. */
const EDGE = 44;
/** How long a held card waits over a building or a level to open it [ms]. */
const SPRING = 700;
/** How fast it scrolls there [px/s]. */
const SPEED = 600;

/**
 * Dragging cards and people. A mouse drags at once; a finger or a pen holds for a moment first, so that a swipe still scrolls.
 * With "pen" chosen in the settings of the device, the pen drags at once too.
 * Resting over a building, or over a level above the floor (data-go), opens it, so a card can go to another building in one drag.
 * A second finger, or Esc, drops the drag and nothing moves. Elements carry data-c (drawings: their items), data-w (person), data-z (zone), data-list (the panel).
 */
export function useDrag(on: boolean, drop: (d: { items?: number[]; person?: number }, target: { zone?: number; list: boolean }) => void, go: (key: string) => void) {
  const cb = useRef({ drop, go });
  cb.current = { drop, go };
  useEffect(() => {
    if (!on) return;
    let d: Drag | null = null, dragged = false, at = { x: 0, y: 0 }, frame = 0, last = 0, spring = 0, over = "", fresh = false, inside = false;
    const under = () => {
      if (fresh) return { list: false };   // the level has just changed under the card: only after the next move does a zone count
      const t = document.elementFromPoint(at.x, at.y), z = t?.closest<HTMLElement>("[data-z]")?.dataset.z;
      return { zone: z ? +z : undefined, list: !!t?.closest("[data-list]") };
    };
    const mark = (z?: number) => document.querySelectorAll<HTMLElement>("[data-z]").forEach((e) => e.classList.toggle("over", +e.dataset.z! === z));
    const place = () => {
      if (!d?.ghost) return;
      d.ghost.style.left = `${at.x - 30}px`;
      d.ghost.style.top = `${at.y - 16}px`;
      mark(under().zone);
      const key = document.elementFromPoint(at.x, at.y)?.closest<HTMLElement>("[data-go]")?.dataset.go ?? "";
      if (key !== over) { clearTimeout(spring); over = key; if (key) spring = window.setTimeout(() => { if (!d?.ghost) return; fresh = true; mark(); cb.current.go(key); }, SPRING); }
    };
    const edges = (now: number) => {
      if (!d?.ghost) return;
      const far = (Math.min(now - last, 120) * SPEED) / 1000;   // by time, so a slow tablet scrolls as fast
      last = now;
      const main = document.getElementById("scroll");
      if (main) {
        const r = main.getBoundingClientRect(), page = document.scrollingElement!;
        const push = (p: number, a: number, b: number) => (p > b - EDGE ? far : p < a + EDGE ? -far : 0);
        // the edges count once the card has been on the floor: one picked up in the panel beside it does not push the floor away before it gets there
        if (!inside) inside = at.x > r.left + EDGE && at.x < r.right - EDGE && at.y > r.top;
        const over = inside && at.x > r.left && at.y > r.top;   // from then on also over the details on the right
        const dx = over ? push(at.x, r.left, r.right) : 0;
        if (dx) main.scrollLeft += dx;
        if (main.scrollHeight > main.clientHeight + 1) { if (over) main.scrollTop += push(at.y, r.top, r.bottom); }
        else if (page.scrollHeight > page.clientHeight + 1) page.scrollTop += push(at.y, 0, innerHeight);   // a phone: the whole page scrolls
        mark(under().zone);
      }
      frame = requestAnimationFrame(edges);
    };
    const lift = () => {
      if (!d || d.ghost) return;
      d.ghost = d.el.cloneNode(true) as HTMLElement;
      d.ghost.classList.add("ghost");
      d.el.addEventListener("touchmove", still, { passive: false });   // also when the level changes and the card is no longer on the page
      if (d.person) d.ghost.style.width = "auto";
      document.body.append(d.ghost);
      d.el.style.opacity = "0.35";
      dragged = true;
      place();
      last = performance.now();
      frame = requestAnimationFrame(edges);
    };
    const stop = () => {
      const x = d;
      d = null;
      cancelAnimationFrame(frame); clearTimeout(spring); over = "";
      if (!x) return null;
      clearTimeout(x.hold); x.el.removeEventListener("touchmove", still);
      x.el.style.opacity = "";
      if (!x.ghost) return null;
      x.ghost.remove();
      mark();
      return x;
    };
    const down = (e: PointerEvent) => {
      if (d) { stop(); return; }
      dragged = false; fresh = false; inside = !!(e.target as Element).closest("#scroll");
      const el = (e.target as Element).closest<HTMLElement>("[data-c],[data-w]");
      if (e.button || !e.isPrimary || !el || el.closest("dialog,.editing")) return;
      at = { x: e.clientX, y: e.clientY };
      d = { el, items: el.dataset.c?.split(",").map(Number), person: el.dataset.w ? +el.dataset.w : undefined, id: e.pointerId, ...at, now: e.pointerType === "mouse" || (device.input === "pen" && kindOf(e) === "pen") };
      if (e.pointerType !== "mouse") d.hold = window.setTimeout(lift, HOLD);
    };
    const move = (e: PointerEvent) => {
      if (!d || e.pointerId !== d.id) return;
      at = { x: e.clientX, y: e.clientY }; fresh = false;
      if (!d.ghost) {
        const far = Math.hypot(at.x - d.x, at.y - d.y);
        if (d.now) { if (far >= 6) lift(); }
        else if (far > 10) stop();   // a swipe: the list scrolls
        return;
      }
      place();
    };
    const end = (e: PointerEvent) => {
      if (!d || e.pointerId !== d.id) return;
      const to = under(), x = stop();
      if (x && e.type === "pointerup") cb.current.drop(x, to);
    };
    const click = (e: MouseEvent) => { if (dragged) { e.stopPropagation(); e.preventDefault(); dragged = false; } };   // the end of a drag is not a click
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && d?.ghost) { e.stopPropagation(); stop(); } };
    const still = (e: TouchEvent) => { if ((d?.ghost || d?.now) && e.cancelable) e.preventDefault(); };   // a picked up card moves, the page does not
    const menu = (e: Event) => { if (d) e.preventDefault(); };   // holding a finger down opens no menu
    const quiet = { capture: true, passive: false };
    document.addEventListener("pointerdown", down); document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", end); document.addEventListener("pointercancel", end); document.addEventListener("click", click, true);
    document.addEventListener("touchmove", still, quiet); document.addEventListener("contextmenu", menu); document.addEventListener("keydown", key, true);
    return () => {
      stop();
      document.removeEventListener("pointerdown", down); document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", end); document.removeEventListener("pointercancel", end); document.removeEventListener("click", click, true);
      document.removeEventListener("touchmove", still, quiet); document.removeEventListener("contextmenu", menu); document.removeEventListener("keydown", key, true);
    };
  }, [on]);
}
