// The browser's part of the diagnostic log (Nastavitve → Diagnostični dnevnik), as in GNEZDO: what was opened and pressed here and what went wrong, sent to
// the server's log at once after an error, else every two minutes and when the page is closed. Names and numbers only; nothing while the log is off.
import { keep, read } from "./device";

interface Ev { t: string; kind: string; msg: string; data?: unknown }
const MAX = 400, EVERY = 120_000, ROOM = 60_000;   // a page that is closing may still send about 64 kB
let list: Ev[] = [], on = false, started = false, busy = false;

/** This browser's own number, so that one person's events can be followed. */
const browser = (() => { const v = read("sova.browserId", ""); if (/^b-\w{4,}$/.test(v)) return v; const n = `b-${Math.random().toString(36).slice(2, 10).padEnd(6, "0")}`; keep("sova.browserId", n); return n; })();
export const diagHeaders = { "X-Sova-Browser": browser };

/** Something happened here. kind: a short word (open, act, toast, error); msg: what, in words. */
export function diag(kind: string, msg: string, data?: unknown) {
  if (!on) return;
  list.push({ t: new Date().toISOString(), kind, msg: msg.slice(0, 2000), ...(data === undefined ? {} : { data }) });
  if (list.length > MAX) list = list.slice(-MAX);
  if (kind === "error") void flush();
}
export const diagError = (what: string, e: unknown) => { const x = e as { message?: string; stack?: string } | undefined; diag("error", `${what}: ${x?.message ?? String(e)}`, { stack: x?.stack?.slice(0, 3000) }); };

export async function flush(closing = false): Promise<void> {
  if (!on || !list.length || (busy && !closing)) return;
  // the newest first when there is no time for all of them
  let n = 0, room = ROOM;
  while (n < list.length && n < 200 && (room -= JSON.stringify(list[closing ? list.length - 1 - n : n]).length * 1.2) > 0) n++;
  const part = closing ? list.slice(-n) : list.slice(0, Math.max(1, n)), rest = closing ? [] : list.slice(part.length);
  list = rest; busy = true;
  try {
    const r = await fetch("/api/logs/client", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json", ...diagHeaders }, body: JSON.stringify({ events: part }) });
    if (r.status >= 500) throw new Error();   // refused (signed out, too much): not sent again
  } catch { list = [...part, ...list].slice(-MAX); busy = false; return; }
  busy = false;
  if (rest.length) await flush();
}

export interface LogState { enabled: boolean; dir: string; files: number; bytes: number; oldest: string | null; keepDays: number }
/** what the server said about the log */
export function logIs(enabled: boolean) { on = enabled; if (!on) list = []; }

/** Once, after somebody is signed in. */
export function startDiag() {
  if (!started) {
    started = true;
    window.addEventListener("error", (e) => diag("error", `Page error: ${e.message}`, { at: `${e.filename}:${e.lineno}:${e.colno}`, stack: (e.error as Error | null)?.stack?.slice(0, 3000) }));
    window.addEventListener("unhandledrejection", (e) => diagError("Unhandled", e.reason));
    window.setInterval(() => void flush(), EVERY);
    window.addEventListener("pagehide", () => void flush(true));
    document.addEventListener("visibilitychange", () => { if (document.hidden) void flush(true); });   // a tablet that is put to sleep never closes the page
  }
  fetch("/api/logs/settings", { headers: diagHeaders }).then(async (r) => {
    if (!r.ok) return;
    logIs(((await r.json()) as LogState).enabled);
    diag("open", `SOVA opened (${navigator.userAgent})`, { screen: `${innerWidth}x${innerHeight}`, pixels: devicePixelRatio, touch: navigator.maxTouchPoints });
  }).catch(() => {});
}
