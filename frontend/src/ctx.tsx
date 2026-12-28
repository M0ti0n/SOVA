import { createContext, useContext, type ReactNode } from "react";
import type { Place } from "./logic";
import type { From } from "./draw/sheet";
import { ApiError, type State, type User, type Zone } from "./api";
import { diagError } from "./diag";
import { isKey, t, type T } from "./i18n";

export type Choice = [label: string, run: () => void];
export interface Ctx {
  t: T; theme: string; setTheme: (v: string) => void;
  s: State; me: User; can: boolean;
  sel: number | null; select: (id: number | null) => void;
  /** one act of the dispatcher; false when it was refused (the reason is shown) */
  act: (name: string, params?: Record<string, unknown>) => Promise<boolean>;
  reload: () => Promise<void>;
  open: (n: ReactNode, wide?: boolean) => void; close: () => void;
  ask: (title: string, text: string, choices: Choice[]) => void;
  say: (text: string) => void; fail: (e: unknown) => void;
  /** opens a drawing file of an order, or one that SOKOL found, in a tab of its own */
  view: (ord: From, file: string) => void;
  /** looks for something with SOKOL */
  seek: (q: string) => void;
  /** shows the floor */
  floor: () => void;
  /** shows an order as a tree */
  tree: (ord: number) => void;
  move: (ids: number[], z: Zone | null) => void;
  /** what the floor shows: all buildings, one building, or one zone */
  place: Place; goTo: (p: Place) => void;
}
export const C = createContext<Ctx>(null!);
export const useSova = () => useContext(C);
export const errorText = (e: unknown) => {
  if (!(e instanceof ApiError)) { console.error(e); diagError("Unexpected", e); return t("e.other", { status: "?" }); }
  const k = `e.${e.code}`;
  return t(isKey(k) ? k : "e.other", e.args);
};
