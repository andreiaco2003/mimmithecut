import { Entry, Settings } from "./types";
import { addDays, dayDiff } from "./util";
import { maintAt } from "./maint";
/* Il target del piano di un giorno, senza guardare i periodi di mantenimento. */
function step(s: Settings, d: string) {
  let cur = s.plan[0];
  for (const st of s.plan) if (st.from <= d && st.from >= cur.from) cur = st;
  return cur.real;
}
/* Il target di un giorno: quello del periodo di mantenimento, se c'è, altrimenti quello del piano. */
export function plan(s: Settings, d: string) {
  return { real: maintAt(s, d)?.kcal ?? step(s, d) };
}
/* Conta tutto ciò che hai mangiato davvero, anche le stime (es. un pasto ripartito su più giorni). Il recupero virtuale no. */
export function totals(items: Entry[]) {
  const t = { k: 0, p: 0, c: 0, f: 0, rec: 0, stima: 0 };
  for (const x of items) {
    if (x.type === "recupero") { t.rec += x.kcal; continue; }
    if (x.type === "stima") t.stima += x.kcal; // di cui: cibo mangiato davvero, ripartito su più giorni
    t.k += x.kcal; t.p += x.p; t.c += x.c; t.f += x.f;
  }
  return t;
}
/* Il recupero sta dentro il piano: il target di ogni giorno è la base (l'ultimo passo del piano, es. 2.100) meno il recupero.
   Nessuna voce virtuale nel diario. */
export function baseKcal(s: Settings) {
  const steps = [...s.plan].sort((a, b) => a.from.localeCompare(b.from));
  return steps[steps.length - 1].real;
}
export function dayTarget(s: Settings, d: string, adj = 0) {
  const base = maintAt(s, d)?.kcal ?? baseKcal(s), planned = plan(s, d).real;
  return { target: planned - adj, base, rec: Math.max(0, base - planned), extra: adj };
}
/* Adeguamento agli extra. gap = somma, sui giorni già chiusi e registrati dal giorno di partenza, di (mangiato − target del piano).
   Se è positivo (hai mangiato più del piano) si spalma sui giorni fino alla fine del recupero (recoveryEnd), con un tetto giornaliero e un minimo di target.
   I giorni di mantenimento non entrano nel conto e non hanno taglio.
   Se è negativo non c'è nessun premio: il target resta quello del piano. Ogni giorno in cui mangi al target adeguato il debito scende. */
export function adaptation(s: Settings, today: string, eaten: Record<string, number>) {
  const none = { gap: 0, debt: 0, adj: 0, daysLeft: 0, capped: false, left: 0 };
  if (!s.adaptive || !s.adaptFrom) return none;
  let gap = 0;
  for (let d = s.adaptFrom; d < today; d = addDays(d, 1)) if (eaten[d] > 0 && !maintAt(s, d)) gap += eaten[d] - plan(s, d).real;
  const debt = Math.max(0, gap);
  const end = s.recoveryEnd || addDays(today, 60);
  const daysLeft = Math.max(14, dayDiff(end, today) + 1);
  if (maintAt(s, today)) return { gap, debt, adj: 0, daysLeft, capped: false, left: 0 }; // in mantenimento il conto è fermo
  const raw = debt / daysLeft;
  const room = Math.max(0, plan(s, today).real - s.minTarget);
  const adj = Math.round(Math.min(raw, s.adaptCap, room));
  return { gap, debt, adj, daysLeft, capped: raw > adj + 0.5, left: Math.max(0, debt - adj * daysLeft) };
}

export interface SchedRow { date: string; kind: "past" | "today" | "future"; eaten: number | null; missing: boolean; maint: boolean; adj: number; target: number; debt: number }
/* Il calcolo giorno per giorno dell'adeguamento, dal giorno di partenza alla fine del recupero.
   Per ogni giorno: debito di partenza (somma di mangiato − base dei giorni prima, mai sotto zero), taglio = debito / giorni che restano
   (con tetto e minimo), target = base − taglio. Nei giorni passati si usa il mangiato vero; da oggi in poi si ipotizza di mangiare esattamente il target. */
export function adaptSchedule(s: Settings, today: string, eaten: Record<string, number>) {
  const rows: SchedRow[] = [];
  if (!s.adaptive || !s.adaptFrom || !s.recoveryEnd || s.recoveryEnd < s.adaptFrom) return { rows, finalDebt: 0 };
  let gap = 0;
  for (let d = s.adaptFrom; d <= s.recoveryEnd; d = addDays(d, 1)) {
    const base = plan(s, d).real, debt = Math.max(0, gap), maint = !!maintAt(s, d);
    const daysLeft = Math.max(14, dayDiff(s.recoveryEnd, d) + 1);
    const adj = maint ? 0 : Math.round(Math.min(debt / daysLeft, s.adaptCap, Math.max(0, base - s.minTarget)));
    const target = base - adj, past = d < today, e = eaten[d] > 0 ? eaten[d] : null;
    rows.push({ date: d, kind: past ? "past" : d === today ? "today" : "future", eaten: past ? e : null, missing: past && e == null, maint, adj, target, debt });
    if (maint) continue; // non aumenta né riduce il debito
    if (past) { if (e != null) gap += e - base; } else gap += target - base;
  }
  return { rows, finalDebt: Math.max(0, gap) };
}
