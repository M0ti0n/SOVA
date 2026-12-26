// Reads a STEP file beside the page, so that the screen does not stand still while a big one is read.
import { load } from "./bodies";

/** Most programs write plain or UTF-8 text; some old ones the letters of Windows. */
const textOf = (b: ArrayBuffer) => { try { return new TextDecoder("utf-8", { fatal: true }).decode(b); } catch { return new TextDecoder("windows-1250").decode(b); } };
onmessage = (e: MessageEvent<ArrayBuffer>) => { try { postMessage(load(textOf(e.data))); } catch (x) { postMessage({ error: String(x) }); } };
