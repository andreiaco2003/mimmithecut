import { Workout, WKind } from "./types";
import { isLift, monday } from "./workout";
import { addDays } from "./util";

/* Attività che non sono pesi: tipo e minuti. Sono solo informative: non cambiano target, punteggio né giudizio di Mimmi. */
export const CARDIO: { kind: WKind; met: number }[] = [
  { kind: "Corsa", met: 7 }, { kind: "Cyclette", met: 5 }, { kind: "Camminata", met: 5 }, { kind: "Altro", met: 4 },
];
export const MIN_MAX = 600;
/* kcal = MET netti (senza il consumo a riposo, già nel metabolismo basale) × kg × ore. null se i minuti non ci sono: valgono le stime fisse. */
export function cardioKcal(w: Workout, kg: number): number | null {
  const met = CARDIO.find(x => x.kind === w.kind)?.met;
  return met && w.min && w.min > 0 ? (met * kg * w.min) / 60 : null;
}
/* Uscite e minuti della settimana (lun-dom) di oggi. */
export function cardioWeek(ws: Workout[], today: string) {
  const from = monday(today), to = addDays(from, 6), l = ws.filter(w => !isLift(w) && w.date >= from && w.date <= to);
  return { n: l.length, min: l.reduce((a, w) => a + (w.min || 0), 0) };
}
export const cardioText = (x: { n: number; min: number }) =>
  !x.n ? "Cardio: nessuna uscita" : `Cardio: ${x.n} ${x.n === 1 ? "uscita" : "uscite"}${x.min ? `, ${x.min} min` : ""}`;
/* Consiglio in base alle sedute coi pesi della settimana. Mai un obiettivo. */
export const cardioTip = (lifts: number) =>
  lifts <= 2 ? "Con fino a 2 sedute coi pesi ci stanno 1-2 uscite da 25-30 min." : lifts === 3 ? "Con 3 sedute coi pesi basta un'uscita, facoltativa." : "Con 4 o più sedute coi pesi bastano i passi.";
