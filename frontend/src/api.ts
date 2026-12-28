import { diag, diagHeaders } from "./diag";

/** a stage of work, set by the user; whole: the sklop goes together; ready: needs complete drawings; must: never left out silently; rule: which new drawings have it in their route */
export type Rule = "all" | "sheet" | "sawn" | "never";
export const RULES: Rule[] = ["all", "sheet", "sawn", "never"];
export interface Stage { id: number; key: string; name: string; icon: string; whole: boolean; ready: boolean; rule: Rule; must: boolean }
/** a building; x, y, w, h in percent of the site */
export interface Hall { id: number; name: string; x: number; y: number; w: number; h: number }
export interface Zone { id: number; hallId: number; kind: string; name: string; x: number; y: number; w: number; h: number; stop: string | null; note: string; capacity: number | null }
export interface Person { id: number; name: string; zoneId: number | null; absKind: string | null; absFrom: string | null; absTo: string | null }
export type Delivery = "open" | "asm" | "weld";
export interface Order { id: number; number: string; name: string; customer: string; color: string; priority: number; delivery: Delivery; hwReminder: boolean; due: string | null; url: string; syncedAt: string; kosChange: { added: number; removed: number; changed: number } | null }
/** what the AI helper proposes for a drawing: stages to add and to leave out, and why */
export interface Proposal { add: string[]; remove: string[]; reason: string }
/** in GNEZDO, of n laser and plasma parts: not there at all, nested, sent to a machine, cut; positions that are missing or too few */
export interface InGnezdo { n: number; none: number; nested: number; sent: number; cut: number; miss: string[]; few: { pos: string; have: number; need: number }[] }
/** n parts to cut or saw, d of them done; s of the n are sawn (pipes, bars), sd of them done; hw pieces of hardware, hwd of them here */
export interface Drawing { id: number; no: string; name: string; qty: number; parent: string; bom: boolean; confirmed: boolean; n: number; d: number; l: number; s: number; sd: number; hw: number; hwd: number; ok: boolean; past: { no: string; order: string; alike: number } | null; ai: Proposal | null; gz: InGnezdo | null }
/** one drawing on its way: where it is, its route, what is done */
export interface Item { id: number; ordId: number; sklop: string; route: string[]; done: Record<string, string>; zoneId: number | null; location: string; state: "wait" | "work"; since: string; drawings: Drawing[] }
export interface Ev { id: number; at: string; by: string; act: string; args: Record<string, unknown>; undone: boolean }
/** An unusable part that waits to be cut again, reported in DETEL; item: the card it belongs to, when the order is here. */
export interface Bad { id: number; order: string | null; orders: string[]; drawing: string; pos: string; n: number; why: string; machine: string; sheet: string; mat: string; by: string; at: string; item: number | null }
export interface State { bad: Bad[]; stages: Stage[]; halls: Hall[]; zones: Zone[]; people: Person[]; orders: Order[]; items: Item[]; undo: { act: string; args: Record<string, unknown> } | null; kos: boolean; sokol: boolean; away: { kos?: string; gnezdo?: string; detel?: string }; today: string }
export interface Part { id: number; pos: string; kind: string; name: string; size: string; qty: number; done: boolean; by: string | null; at: string | null; gz: PartGz | null }
/** where a part is in GNEZDO, in pieces; shared: drawings it is counted together with; sheets: programs, or jobs */
export interface PartGz { status: string; need: number; have: number; nested: number; sent: number; cut: number; shared: string; sheets: string }
export interface DrawingFull { id: number; itemId: number; no: string; name: string; qty: number; parent: string; bom: boolean; confirmed: boolean; url: string; parts: Part[] }
export type Role = "admin" | "sova" | "viewer";
export interface User { id: number; name: string; role: Role; hasPassword: boolean; lastSignInAt: string | null; createdAt: string }
export interface KosOrder { kosId: number; number: string; name: string; customer: string; lines: number; confirmed: boolean; here: boolean }

export class ApiError extends Error {
  constructor(public status: number, public code: string, public args?: Record<string, unknown>) { super(code); }
}

/** A button pressed twice is one request: the second press waits for the answer to the first. Undo is the exception, where each press takes back one more act. */
const waiting = new Map<string, Promise<unknown>>();
export function api<R = void>(method: string, path: string, body?: unknown): Promise<R> {
  if (method === "GET" || path === "/undo") return request<R>(method, path, body);
  const key = `${method} ${path} ${body === undefined ? "" : JSON.stringify(body)}`, now = waiting.get(key) as Promise<R> | undefined;
  if (now) return now;
  const p = request<R>(method, path, body).finally(() => waiting.delete(key));
  waiting.set(key, p);
  return p;
}
async function request<R>(method: string, path: string, body?: unknown): Promise<R> {
  let r: Response;
  try {
    r = await fetch("/api" + path, { method, headers: { ...diagHeaders, ...(body === undefined ? {} : { "Content-Type": "application/json" }) }, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch { diag("error", `Server not reached: ${method} ${path}`); throw new ApiError(0, "network"); }
  if (r.status === 204) return undefined as R;
  const j = await r.json().catch(() => null) as unknown;
  if (r.ok) return j as R;
  const e = j as { code?: string; args?: Record<string, unknown> } | null;
  diag(r.status >= 500 ? "error" : "api", `${method} ${path}: ${r.status} ${e?.code ?? ""}`);
  throw new ApiError(r.status, e?.code ?? "other", { ...e?.args, status: r.status });
}
