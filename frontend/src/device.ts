// Settings of this device, not of the user: the same person works on a PC and on a tablet.
export type Input = "auto" | "mouse" | "touch" | "pen";
export type Size = "normal" | "large";
export const read = (k: string, d: string) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
export const keep = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private window */ } };

export const INPUTS: Input[] = ["auto", "mouse", "touch", "pen"];
export const SIZES: Size[] = ["normal", "large"];
const one = <V extends string>(all: V[], v: string) => all.find((x) => x === v) ?? all[0];
export const device = { input: one(INPUTS, read("sova.input", "auto")), size: one(SIZES, read("sova.size", "normal")) };

export function setDevice(d: Partial<typeof device>) {
  Object.assign(device, d);
  keep("sova.input", device.input); keep("sova.size", device.size);
  const e = document.documentElement.dataset;
  e.input = device.input; e.size = device.size;
}

/** What made this event, as SOVA treats it: with an own choice in the settings, that; otherwise what the browser says. */
export function kindOf(e: PointerEvent): "mouse" | "touch" | "pen" {
  const real = e.pointerType === "pen" ? "pen" : e.pointerType === "touch" ? "touch" : "mouse";
  if (real === "mouse") return "mouse";
  return device.input === "mouse" ? "mouse" : device.input === "touch" ? "touch" : real;
}
