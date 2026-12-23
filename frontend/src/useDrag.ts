import { useEffect, useRef } from "react";

interface Drag { el: HTMLElement; item?: number; person?: number; x: number; y: number; ghost?: HTMLElement }
/** Dragging cards and people with a mouse, a finger or a pen. Elements carry data-c (card), data-w (person), data-z (zone), data-list (the panel). */
export function useDrag(on: boolean, drop: (d: { item?: number; person?: number }, target: { zone?: number; list: boolean }) => void) {
  const cb = useRef(drop);
  cb.current = drop;
  useEffect(() => {
    if (!on) return;
    let d: Drag | null = null, moved = false;
    const under = (e: PointerEvent) => {
      const t = document.elementFromPoint(e.clientX, e.clientY), z = t?.closest<HTMLElement>("[data-z]")?.dataset.z;
      return { zone: z ? +z : undefined, list: !!t?.closest("[data-list]") };
    };
    const mark = (z?: number) => document.querySelectorAll<HTMLElement>("[data-z]").forEach((e) => e.classList.toggle("over", +e.dataset.z! === z));
    const down = (e: PointerEvent) => {
      moved = false;
      const el = (e.target as Element).closest<HTMLElement>("[data-c],[data-w]");
      if (e.button || !el || el.closest("dialog,.editing")) return;
      d = { el, item: el.dataset.c ? +el.dataset.c : undefined, person: el.dataset.w ? +el.dataset.w : undefined, x: e.clientX, y: e.clientY };
    };
    const move = (e: PointerEvent) => {
      if (!d) return;
      if (!d.ghost) {
        if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return;
        d.ghost = d.el.cloneNode(true) as HTMLElement;
        d.ghost.classList.add("ghost");
        if (d.person) d.ghost.style.width = "auto";
        document.body.append(d.ghost);
        d.el.style.opacity = "0.35";
        moved = true;
      }
      d.ghost.style.left = `${e.clientX - 30}px`;
      d.ghost.style.top = `${e.clientY - 16}px`;
      mark(under(e).zone);
    };
    const end = (e: PointerEvent) => {
      const x = d;
      d = null;
      if (!x?.ghost) return;
      x.ghost.remove();
      x.el.style.opacity = "";
      mark();
      if (e.type === "pointerup") cb.current(x, under(e));
    };
    const click = (e: MouseEvent) => { if (moved) { e.stopPropagation(); e.preventDefault(); moved = false; } };   // the end of a drag is not a click
    document.addEventListener("pointerdown", down); document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", end); document.addEventListener("pointercancel", end); document.addEventListener("click", click, true);
    return () => {
      d?.ghost?.remove();
      document.removeEventListener("pointerdown", down); document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", end); document.removeEventListener("pointercancel", end); document.removeEventListener("click", click, true);
    };
  }, [on]);
}
