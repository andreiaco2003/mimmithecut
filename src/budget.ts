import { kvGet, kvSet } from "./db";
import { monday } from "./workout";
import { addDays, dayDiff, isYmd } from "./util";

/* Budget della settimana (lun-dom) e pasto libero: solo conti informativi, il target di Oggi e il recupero degli extra non cambiano. */

/* Pasto libero: un giorno della settimana con le kcal previste per l'intera giornata. `week` è il lunedì: fuori da quella settimana non vale. */
export interface FreeMeal { week: string; date: string; kcal: number }
export const FREE_KCAL = 2900, FREE_MAX = 8000;

export const saveFree = (f: FreeMeal | null) => kvSet("free_meal", f ? JSON.stringify(f) : "");
export async function loadFree(today: string): Promise<FreeMeal | null> {
  try {
    const f = JSON.parse((await kvGet("free_meal")) || "null") as FreeMeal | null;
    return f && isYmd(f.date) && f.week === monday(today) && monday(f.date) === f.week && Number.isFinite(f.kcal) && f.kcal > 0 ? f : null;
  } catch { return null; }
}
/* Kcal scritte a mano: "2.900", "2 900" e "2900" sono lo stesso numero. */
export const parseKcal = (t: string) => { const v = Number(t.replace(/[.,\s]/g, "")); return Number.isFinite(v) ? v : 0; };

export interface WeekBudget {
  budget: number; used: number; left: number;
  ahead: number;             // giorni dopo oggi
  perDay: number | null;     // media sui giorni dopo oggi (null di domenica)
  missing: string[];         // giorni già passati senza voci: il conto è incompleto
  free: FreeMeal | null;     // solo se il giorno deve ancora finire: se è passato conta il mangiato vero
  others: number;            // giorni che restano oltre a quello libero
  withToday: boolean;        // oggi è tra questi
  perOther: number | null;   // la loro media
}
export function weekBudget(o: { today: string; target: (d: string) => number; eaten: (d: string) => number; free: FreeMeal | null }): WeekBudget {
  const { today, target, eaten } = o, mon = monday(today);
  const days = Array.from({ length: 7 }, (_, i) => addDays(mon, i)), past = days.filter(d => d < today);
  const sum = (ds: string[], f: (d: string) => number) => ds.reduce((a, d) => a + f(d), 0);
  const now = eaten(today), budget = sum(days, target), usedPast = sum(past, eaten), used = usedPast + now, left = budget - used;
  const ahead = 6 - dayDiff(today, mon);
  const r: WeekBudget = { budget, used, left, ahead, perDay: ahead > 0 ? left / ahead : null, missing: past.filter(d => !(eaten(d) > 0)), free: null, others: 0, withToday: false, perOther: null };
  const f = o.free;
  if (!f || f.date < today || f.date > days[6]) return r;
  r.free = f;
  if (f.date === today) {
    r.others = ahead;
    if (ahead > 0) r.perOther = (budget - usedPast - Math.max(f.kcal, now)) / ahead;
    return r;
  }
  // Il giorno libero è più avanti: oggi conta tra gli altri, a meno che il mangiato superi già la media; allora si divide solo sui giorni dopo.
  const rest = budget - usedPast - f.kcal;
  if (now <= rest / ahead) { r.others = ahead; r.withToday = true; r.perOther = rest / ahead; }
  else { r.others = ahead - 1; r.perOther = r.others > 0 ? (rest - now) / r.others : null; }
  return r;
}
