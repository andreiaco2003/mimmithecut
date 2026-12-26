import { Maint, Settings } from "./types";
import { isYmd, parse } from "./util";
import { LOC } from "./lang";

/* Periodi di mantenimento: giorni con un target proprio, senza taglio, che non toccano il debito degli extra.
   Finito il periodo vale di nuovo il target normale, senza fare niente. */
export const MAINT_KCAL = 2500, MAINT_MAX = 5000;

export const maintAt = (s: Settings, d: string): Maint | null => s.maint?.find(m => m.from <= d && d <= m.to) ?? null;
export const maintText = (m: Maint) => `Mantenimento fino al ${parse(m.to).toLocaleDateString(LOC(), { day: "numeric", month: "long" })}`;
const overlap = (a: Maint, b: Maint) => a.from <= b.to && b.from <= a.to;

/* Perché un periodo non si può salvare (null = va bene). `others` sono gli altri periodi già salvati. */
export function maintError(m: Maint, others: Maint[], min: number): string | null {
  if (!isYmd(m.from) || !isYmd(m.to)) return "Scegli la data di inizio e quella di fine.";
  if (m.to < m.from) return "La fine viene prima dell'inizio.";
  if (!(m.kcal >= min && m.kcal <= MAINT_MAX)) return `Le kcal devono stare tra il target minimo (${min}) e ${MAINT_MAX}.`;
  if (others.some(x => overlap(x, m))) return "Si sovrappone a un altro periodo di mantenimento.";
  return null;
}
/* Letti da un backup o dal telefono: si tengono solo i periodi validi, in ordine e senza sovrapposizioni. */
export function cleanMaint(v: unknown): Maint[] {
  const out: Maint[] = [];
  const ok = (Array.isArray(v) ? v : []).filter(m => m && isYmd(m.from) && isYmd(m.to) && m.from <= m.to && Number.isFinite(m.kcal) && m.kcal > 0) as Maint[];
  for (const m of [...ok].sort((a, b) => a.from.localeCompare(b.from))) if (!out.some(x => overlap(x, m))) out.push(m);
  return out;
}
