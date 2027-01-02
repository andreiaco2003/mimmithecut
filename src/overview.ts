import { useEffect, useState } from "react";
import { dayTotalsRange, listWorkouts } from "./db";
import { fitWeight } from "./forecast";
import { healthAvailable, readRange, HealthRange } from "./health";
import { pathStart } from "./path";
import { plan } from "./plan";
import { Settings } from "./types";
import { addDays, ymd } from "./util";
import { loadPlan, targetWeek } from "./workout";

/* Quadro generale degli ultimi giorni: peso, kcal, proteine, allenamenti, passi. Alimenta il giudizio di Mimmi. */
export interface Overview {
  rate: number | null;          // kg/sett persi (positivo = perdi), retta sulle pesate di 28 giorni
  weighDays: number;            // giorni con pesata negli ultimi 28
  kAvg: number | null; planAvg: number; loggedDays: number;   // ultimi 7 giorni chiusi
  pAvg: number | null; protDays: number;
  sessions7: number; sessions28: number;
  sessGoal: number;             // sedute a settimana della scheda scelta
  steps7: number | null;
}
const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
/* Lettura di Salute riusata finché non cambia il giorno o l'app non torna in primo piano (`wake`). */
let cache: { day: string; wake: number; h: HealthRange | null } | null = null;

export function useOverview(settings: Settings, tick?: unknown, wake = 0): Overview | null {
  const today = ymd(new Date());
  const [ov, setOv] = useState<Overview | null>(null);
  useEffect(() => {
    let on = true;
    (async () => {
      const from = addDays(today, -27);
      const [rows, ws] = await Promise.all([dayTotalsRange(from, today), listWorkouts(), loadPlan()]);
      if (!cache || cache.day !== today || cache.wake !== wake) cache = { day: today, wake, h: healthAvailable ? await readRange(from, today).catch(() => null) : null };
      const h = cache.h;
      const wDay: Record<string, number[]> = {};
      for (const w of h?.weights || []) (wDay[w.date] ||= []).push(w.kg);
      const wDaily: Record<string, number> = {};
      for (const d of Object.keys(wDay)) if (d >= pathStart(settings)) wDaily[d] = mean(wDay[d])!; // il ritmo guarda solo le pesate del percorso
      const f = fitWeight(wDaily, today, 28);
      const closed = Array.from({ length: 7 }, (_, i) => addDays(today, i - 7));
      const by: Record<string, { kcal: number; p: number }> = {};
      for (const r of rows) if (r.kcal > 0) by[r.date] = r;
      const lg = closed.filter(d => by[d]);
      const sess = (a: string, b: string) => new Set(ws.filter(w => w.date >= a && w.date <= b && w.sets.length > 0).map(w => w.date)).size;
      const o: Overview = {
        rate: f ? -f.slopeW : null, weighDays: Object.keys(wDaily).length,
        kAvg: mean(lg.map(d => by[d].kcal)), planAvg: mean(closed.map(d => plan(settings, d).real))!, loggedDays: lg.length,
        pAvg: mean(lg.map(d => by[d].p)), protDays: lg.filter(d => by[d].p >= settings.protMin).length,
        sessions7: sess(addDays(today, -6), today), sessions28: sess(from, today), sessGoal: targetWeek(),
        steps7: mean(Array.from({ length: 7 }, (_, i) => h?.steps[addDays(today, i - 6)]).filter((x): x is number => x != null)),
      };
      if (on) setOv(o);
    })().catch(() => {});
    return () => { on = false; };
  }, [today, tick, wake, settings.protMin, settings.sheetRow0Date, settings.adaptFrom, settings.maint]);
  return ov;
}
