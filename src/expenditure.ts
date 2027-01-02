import { Settings, Workout } from "./types";
import { fitWeight } from "./forecast";
import { addDays } from "./util";
import { cardioKcal } from "./cardio";
import { isLift } from "./workout";

/* Dispendio giornaliero stimato = modello fisico (valori di riferimento) × un fattore appreso dai tuoi dati.
   Il fattore si ricava confrontando il modello con il dispendio "osservato" (kcal mangiate meno variazione di peso × 7.700 kcal/kg)
   su una finestra mobile di 28 giorni, ed è limitato tra 0,90 e 1,35. Più settimane di dati → margine più stretto. */

const KCAL_KG = 7700;
/* Punto di partenza del fattore (dispendio reale / stimato da passi e attività): 1,19, tarato su periodi con pesi e passi veri di Salute e pasti registrati bene. */
const PRIOR_MEAN = 1.19;
const PRIOR_SD = 0.08;        // incertezza del punto di partenza (8%): nei periodi con extra non registrati il fattore osservato scende sotto 1, quindi il valore vale solo per i periodi tracciati bene
const LOG_SD = 120;           // errore tipico dei pasti loggati, in kcal/giorno sulla media
const LO = 0.9, HI = 1.35;   // limiti del fattore
export const MAXWIN = 56;    // giorni di storico usati al massimo per tarare il modello
const MINWIN = 28;

export interface DayIn { kcal: number | null; steps: number | null }
export interface Est {
  /** Dispendio medio degli ultimi 7 giorni, con taratura. */
  avg7: number;
  /** Dispendio tipico: passi e allenamenti medi della finestra di taratura e kcal del target. Una settimana insolita lo sposta poco: base delle previsioni. */
  typical: number;
  /** Margine tipico (1 deviazione standard), in kcal. */
  sd: number;
  /** Fattore appreso (1 = modello di partenza). */
  factor: number;
  /** Quanto pesa il dato rispetto al modello di partenza (0-100). */
  weightData: number;
  rest: number; train: number;
  /** Dispendio osservato su 28 giorni (null se i dati non bastano) e con quanta incertezza. */
  observed: number | null; obsDays: number;
  level: "bassa" | "media" | "buona";
  calibrated: boolean;
  /** Primo giorno della finestra di taratura. */
  from: string;
}

/** Chi usa l'app: altezza ed età si impostano nelle Opzioni. */
export type Who = Pick<Settings, "heightCm" | "age">;
export const bmrOf = (kg: number, who: Who) => 10 * kg + 6.25 * who.heightCm - 5 * who.age + 5;
export const stepsKcal = (kg: number, steps: number) => 0.5 * kg * steps * 0.00075; // 0,5 kcal/kg/km, passo 0,75 m
/** Costo netto di una seduta: ~10 kcal per serie di lavoro (limiti 120-350); le altre attività dai minuti, o con valori fissi se i minuti mancano. */
export function trainKcal(ws: Workout[], kg: number): number {
  let t = 0;
  for (const w of ws) {
    if (isLift(w)) {
      const n = w.sets.reduce((a, s) => a + (s.n || 1), 0);
      t += Math.min(350, Math.max(120, n * 10));
    } else t += cardioKcal(w, kg) ?? (w.kind === "Corsa" ? 300 : /^(Pull|Push|Upper|Legs)/.test(w.note) ? 200 : 150);
  }
  return t;
}
/** Modello di partenza per un giorno: base + passi + allenamento + digestione (10% di quanto mangi). */
export const priorDay = (who: Who, kg: number, steps: number, train: number, intake: number) =>
  bmrOf(kg, who) + stepsKcal(kg, steps) + train + 0.1 * intake;

export function estimate(opts: {
  who: Who; today: string; kg: number; days: Record<string, DayIn>; workouts: Workout[]; wDaily: Record<string, number>; planKcal: number;
}): Est {
  const { who, today, kg, days, workouts, wDaily, planKcal } = opts;
  const stepsAll = Object.values(days).map(d => d.steps).filter((x): x is number => x != null && x > 0);
  const stepsDef = stepsAll.length ? stepsAll.reduce((a, b) => a + b, 0) / stepsAll.length : 8000;
  const trainOn = (d: string) => trainKcal(workouts.filter(w => w.date === d), kg);
  const model = (d: string) => {
    const x = days[d];
    return priorDay(who, kg, x?.steps != null && x.steps > 0 ? x.steps : stepsDef, trainOn(d), x?.kcal != null && x.kcal > 0 ? x.kcal : planKcal);
  };

  // Finestra di taratura: da 28 a 56 giorni chiusi. Si allarga solo se i giorni registrati sono quasi tutti (≥90%) a partire dal primo giorno loggato,
  // altrimenti i buchi del diario sbilancerebbero il bilancio con il peso; si accorcia al primo giorno registrato (non si usa il peso di periodi senza diario).
  const first = Array.from({ length: MAXWIN }, (_, i) => addDays(today, i - MAXWIN)).find(d => (days[d]?.kcal || 0) > 0);
  let len = MINWIN;
  if (first) {
    const span = Math.min(MAXWIN, Math.round((Date.parse(today) - Date.parse(first)) / 86400000));
    const okCount = Array.from({ length: span }, (_, i) => addDays(today, i - span)).filter(d => (days[d]?.kcal || 0) > 0).length;
    if (span > MINWIN && okCount / span >= 0.9) len = span;
  }
  const win = Array.from({ length: len }, (_, i) => addDays(today, i - len));
  const logged = win.filter(d => (days[d]?.kcal || 0) > 0);
  const fw = fitWeight(wDaily, addDays(today, -1), len);
  let factor = PRIOR_MEAN, sdF = PRIOR_SD, observed: number | null = null, obsSd = 0;
  if (fw && logged.length >= 14) {
    const intake = logged.reduce((a, d) => a + (days[d].kcal as number), 0) / logged.length;
    observed = intake - fw.b * KCAL_KG;
    const modelMean = logged.reduce((a, d) => a + model(d), 0) / logged.length;
    obsSd = Math.sqrt((KCAL_KG * (fw.sd / Math.sqrt(fw.Sxx))) ** 2 + LOG_SD ** 2);
    const fObs = observed / modelMean, sObs = obsSd / modelMean;
    const wP = 1 / PRIOR_SD ** 2, wO = 1 / sObs ** 2;
    factor = Math.min(HI, Math.max(LO, (wP * PRIOR_MEAN + wO * fObs) / (wP + wO)));
    sdF = Math.sqrt(1 / (wP + wO));
  }
  const last7 = Array.from({ length: 7 }, (_, i) => addDays(today, i - 7));
  const m7 = last7.reduce((a, d) => a + model(d), 0) / 7;
  const typSteps = (() => { const v = last7.map(d => days[d]?.steps).filter((x): x is number => x != null && x > 0); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : stepsDef; })();
  const intake7 = (() => { const v = last7.map(d => days[d]?.kcal).filter((x): x is number => x != null && x > 0); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : planKcal; })();
  const rest = factor * priorDay(who, kg, typSteps, 0, intake7), train = factor * priorDay(who, kg, typSteps, trainKcal([{ kind: "A", sets: Array(20).fill({ ex: "", kg: 0, reps: 0 }) } as unknown as Workout], kg), intake7);
  const stepsWin = win.map(d => days[d]?.steps).filter((x): x is number => x != null && x > 0);
  const typical = factor * priorDay(who, kg, stepsWin.length ? stepsWin.reduce((a, b) => a + b, 0) / stepsWin.length : stepsDef,
    win.reduce((a, d) => a + trainOn(d), 0) / win.length, planKcal); // allenamento medio su tutti i giorni, riposi compresi
  const sd = Math.max(40, sdF * m7);
  const level: Est["level"] = sd > 170 ? "bassa" : sd > 110 ? "media" : "buona";
  const wData = fw && logged.length >= 14 ? Math.round(100 * (1 / sdF ** 2 - 1 / PRIOR_SD ** 2) / (1 / sdF ** 2)) : 0;
  return { avg7: factor * m7, typical, sd, factor, weightData: wData, rest, train, observed, obsDays: logged.length, level, calibrated: observed != null, from: win[0] };
}
