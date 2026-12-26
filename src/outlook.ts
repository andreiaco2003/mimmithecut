import { LOC } from "./lang";
import { addDays, parse } from "./util";

/* Previsioni del traguardo. 1 kg di peso ≈ 7.700 kcal → 1 kg/settimana = 1.100 kcal/giorno di deficit.
   Il ritmo reale di solito rallenta man mano che si diventa più magri: sono indicazioni, non promesse. */
export const KCAL_PER_KG_DAY = 1100;
export const rateFromKcal = (tdee: number, kcal: number) => (tdee - kcal) / KCAL_PER_KG_DAY;      // kg/sett (positivo = perdi)
export const kcalFromRate = (tdee: number, rate: number) => tdee - rate * KCAL_PER_KG_DAY;

export interface Row { label: string; rate: number; kcal: number | null; date: string | null; weeks: number | null; ok: boolean; note?: string }
export interface Outlook {
  trendKg: number;
  /** Ritmo misurato sulle pesate (kg/sett, positivo = perdi), se disponibile. */
  measured: number | null;
  /** Ritmo atteso dalle kcal medie mangiate e dal dispendio stimato. */
  expected: number | null;
  maxRate: number;           // ritmo massimo senza scendere sotto il minimo di kcal
  rows: Row[];               // scenari per il traguardo principale
  ladder: { kg: number; date: string | null; weeks: number | null }[];
}

const dateAt = (today: string, trend: number, goal: number, rate: number) => {
  if (trend <= goal) return { date: today, weeks: 0 };
  if (rate < 0.05) return { date: null, weeks: null };
  const w = (trend - goal) / rate;
  return { date: addDays(today, Math.round(w * 7)), weeks: w };
};

export function outlook(o: { today: string; trendKg: number; slopeW: number | null; tdee: number; kAvg: number | null; goal: number; rateMin: number; rateMax: number; minKcal: number; /** primo giorno della media `sinceKcal` */ since: string; sinceKcal?: number | null; planTarget?: (d: string) => number }): Outlook {
  const { today, trendKg, tdee, goal, minKcal } = o;
  const measured = o.slopeW != null ? -o.slopeW : null;
  const expected = o.kAvg != null ? rateFromKcal(tdee, o.kAvg) : null;
  const maxRate = Math.max(0, rateFromKcal(tdee, minKcal));
  const mid = (o.rateMin + o.rateMax) / 2;
  const mk = (label: string, rate: number, note?: string): Row => {
    const kcal = kcalFromRate(tdee, rate), d = dateAt(today, trendKg, goal, rate);
    return { label, rate, kcal, date: d.date, weeks: d.weeks, ok: kcal >= minKcal, note };
  };
  const rows: Row[] = [];
  // Come da piano: giorno per giorno, con i target del piano (recupero compreso) e poi la base.
  if (o.planTarget) {
    let cum = 0, hit: string | null = null, sum = 0, n = 0;
    for (let i = 0; i < 420; i++) {
      const d = addDays(today, i), tg = o.planTarget(d);
      cum += (tdee - tg) / 7700; sum += tg; n++;
      if (trendKg - cum <= goal) { hit = d; break; }
    }
    const avgT = n ? sum / n : 0, rate = n ? ((tdee - avgT) * 7) / 7700 : 0;
    rows.push({ label: "Come da piano", rate, kcal: avgT, date: hit, weeks: hit ? n / 7 : null, ok: avgT >= minKcal, note: "target del piano" });
  }
  if (o.sinceKcal != null && o.sinceKcal > 0) {
    const r = rateFromKcal(tdee, o.sinceKcal), d = dateAt(today, trendKg, goal, r);
    rows.push({ label: `Come dal ${parse(o.since).toLocaleDateString(LOC(), { day: "numeric", month: "long" })}`, rate: r, kcal: o.sinceKcal, date: d.date, weeks: d.weeks, ok: o.sinceKcal >= minKcal, note: "kcal reali medie" });
  }
  if (measured != null && measured >= 0.05) rows.push(mk("Ritmo attuale", measured, "misurato sulle pesate"));
  rows.push(mk("Tranquillo", 0.3), mk("In linea", o.rateMin), mk("Ideale", mid), mk("Veloce", o.rateMax));
  // Oltre il traguardo principale: ritmo un po' più basso (si è più magri, il muscolo va protetto).
  const ladder = [goal, goal - 1, goal - 2].map((kg, i) => {
    // fino al traguardo principale ritmo ideale; oltre, ritmo più prudente (si è più magri, il muscolo va protetto)
    const slow = Math.max(0.3, o.rateMin * 0.9);
    const w1 = trendKg > goal ? (trendKg - goal) / Math.max(mid, 0.05) : 0;
    const w = i === 0 ? w1 : w1 + (Math.min(trendKg, goal) - kg) / slow;
    const ok = (i === 0 ? mid : slow) >= 0.05 && isFinite(w);
    return { kg, date: ok ? addDays(today, Math.round(w * 7)) : null, weeks: ok ? w : null };
  });
  return { trendKg, measured, expected, maxRate, rows, ladder };
}

/** Quando tocchi `goal` mangiando `kcal` al giorno in media. */
export function whatIf(o: { today: string; trendKg: number; tdee: number; kcal: number; goal: number }) {
  const rate = rateFromKcal(o.tdee, o.kcal);
  const d = dateAt(o.today, o.trendKg, o.goal, rate);
  return { rate, goalDate: d.date, goalWeeks: d.weeks };
}
