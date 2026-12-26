import { useEffect, useState } from "react";
import { LOC } from "./lang";
import { dayTotalsRange, listWorkouts } from "./db";
import { healthAvailable, readRange } from "./health";
import { plan } from "./plan";
import { Settings } from "./types";
import { addDays, ymd } from "./util";
import { extraLifts, isLift, loadPlan, targetWeek } from "./workout";

/* Obiettivo di passi al giorno: unica soglia per punteggio, giudizio di Mimmi, Settimana e Andamento. */
export const STEPS_MIN = 9000;
export interface Part { key: string; label: string; pts: number; max: number; detail: string }
export interface Score { total: number | null; label: string; level: 0 | 1 | 2; parts: Part[]; low: number; days: number }
const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);

/* Punteggio sugli ultimi 7 giorni CHIUSI (fino a ieri), mai sul singolo giorno. Una componente senza dati (es. passi senza Salute) esce dal conto e i pesi si ridistribuiscono. */
export function computeScore(s: Settings, byDay: Record<string, { kcal: number; p: number }>, steps: Record<string, number>, lifts: number, today: string): Score {
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i - 7));
  const logged = days.filter(d => byDay[d]?.kcal > 0);
  const L = logged.length;
  if (L < 3) return { total: null, label: "Servono almeno 3 giorni registrati", level: 1, parts: [], low: 0, days: L };
  const avg = mean(logged.map(d => byDay[d].kcal)), planAvg = mean(logged.map(d => plan(s, d).real));
  const dev = Math.abs(avg - planAvg);
  const kf = dev <= 150 ? 1 : Math.max(0, 1 - (dev - 150) / 250);
  const pd = logged.filter(d => byDay[d].p >= s.protMin).length;
  const sd = days.filter(d => steps[d] != null);
  const sOk = sd.filter(d => steps[d] >= STEPS_MIN).length;
  const parts: (Part & { f: number })[] = [
    { key: "kcal", label: "Calorie vs piano", max: 35, f: kf, pts: 0, detail: `media ${Math.round(avg)} su ${Math.round(planAvg)} (${dev <= 150 ? "dentro" : "fuori"} ±150)` },
    { key: "prot", label: "Proteine", max: 25, f: pd / L, pts: 0, detail: `${pd}/${L} giorni ≥ ${s.protMin} g` },
    { key: "log", label: "Giorni registrati", max: 15, f: L / 7, pts: 0, detail: `${L}/7` },
    { key: "train", label: "Allenamenti", max: 15, f: Math.min(lifts, targetWeek()) / targetWeek(), pts: 0, detail: extraLifts(lifts) ? `${lifts} sedute, ${extraLifts(lifts)} in più` : `${lifts}/${targetWeek()} sedute` },
  ];
  if (sd.length >= 3) parts.push({ key: "steps", label: "Passi", max: 10, f: sOk / sd.length, pts: 0, detail: `${sOk}/${sd.length} giorni ≥ ${STEPS_MIN.toLocaleString(LOC())}` });
  const maxSum = parts.reduce((a, p) => a + p.max, 0);
  for (const p of parts) p.pts = Math.round(p.f * p.max * (100 / maxSum));
  const total = Math.round((100 * parts.reduce((a, p) => a + p.f * p.max, 0)) / maxSum);
  const level = total >= 80 ? 2 : total >= 60 ? 1 : 0;
  const label = level === 2 ? "In carreggiata" : level === 1 ? "Quasi: bastano piccoli aggiustamenti" : "Settimana da riallineare";
  const low = logged.filter(d => byDay[d].kcal < s.minTarget).length;
  return { total, label, level, parts: parts.map(({ f: _f, ...p }) => ({ ...p, max: Math.round(p.max * (100 / maxSum)) })), low, days: L };
}

let scoreCache: { day: string; sc: Score } | null = null;

export function useScore(settings: Settings, tick?: unknown, wake?: number): Score | null {
  const [sc, setSc] = useState<Score | null>(scoreCache && scoreCache.day === ymd(new Date()) ? scoreCache.sc : null);
  useEffect(() => {
    if (!settings.showScore) { setSc(null); return; }
    let alive = true;
    (async () => {
      const today = ymd(new Date()), from = addDays(today, -7), to = addDays(today, -1);
      const rows = await dayTotalsRange(from, to);
      const byDay: Record<string, { kcal: number; p: number }> = {};
      for (const r of rows) byDay[r.date] = r;
      const steps: Record<string, number> = {};
      if (healthAvailable) { try { Object.assign(steps, (await readRange(from, to)).steps); } catch {} }
      await loadPlan();
      const ws = await listWorkouts();
      const lifts = ws.filter(w => isLift(w) && w.date >= from && w.date <= to).length;
      const res = computeScore(settings, byDay, steps, lifts, today);
      scoreCache = { day: today, sc: res };
      if (alive) setSc(res);
    })();
    return () => { alive = false; };
  }, [settings, tick, wake]);
  return sc;
}
