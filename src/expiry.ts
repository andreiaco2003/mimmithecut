import { kvGet, kvSet } from "./db";
import { LOC } from "./lang";
import { canExpire, readSignExpiry } from "./signing";
import { addDays, parse, ymd } from "./util";

export const EXPIRY_DAYS = 7;
/* `real`: data letta dalla firma. Altrimenti è una stima: 7 giorni dall'ultima installazione segnata a mano. */
export interface Expiry { at: Date; real: boolean }

export async function loadExpiry(): Promise<Expiry | null> {
  if (!canExpire) return null;
  const at = await readSignExpiry();
  if (at) return { at, real: true };
  let sg = await kvGet("signed_at");
  if (!sg) { sg = ymd(new Date()); await kvSet("signed_at", sg); }
  return { at: parse(addDays(sg, EXPIRY_DAYS)), real: false };
}
export const markInstalled = () => kvSet("signed_at", ymd(new Date()));
export const expiryText = (e: Expiry) => e.at.toLocaleString(LOC(), { weekday: "long", day: "numeric", month: "long", ...(e.real ? { hour: "2-digit", minute: "2-digit" } : {}) });
/* Promemoria su Oggi negli ultimi due giorni. */
export function expiryReminder(e: Expiry | null): string | null {
  if (!e) return null;
  const left = e.at.getTime() - Date.now();
  if (left > 2 * 86400000) return null;
  if (left <= 0) return "L'app sta per scadere o è scaduta: reinstalla dal Mac (i dati restano).";
  return `L'app scade ${e.real ? "" : "circa "}${expiryText(e)}: esporta il backup e reinstallala dal Mac.`;
}
