import { createContext, useContext, type ReactNode } from "react";
import type { Item, State, User, Zone } from "./api";
import type { Lang, T } from "./i18n";

export type Choice = [label: string, run: () => void];
export interface Ctx {
  t: T; lang: Lang; setLang: (l: Lang) => void; theme: string; setTheme: (v: string) => void;
  s: State; me: User; can: boolean;
  sel: number | null; select: (id: number | null) => void;
  /** one act of the dispatcher; false when it was refused (the reason is shown) */
  act: (name: string, params?: Record<string, unknown>) => Promise<boolean>;
  reload: () => Promise<void>;
  open: (n: ReactNode, wide?: boolean) => void; close: () => void;
  ask: (title: string, text: string, choices: Choice[]) => void;
  say: (text: string) => void; fail: (e: unknown) => void;
  move: (i: Item, z: Zone | null) => void;
}
export const C = createContext<Ctx>(null!);
export const useSova = () => useContext(C);
