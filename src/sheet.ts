import { Workout } from "./types";
import { KIND_LABEL, isLift, setCount } from "./workout";

/* Copia delle sedute di pesi per la scheda "Import pesi" del foglio: sempre tutte da questa data, perché si incolla ogni volta sopra la copia vecchia. */
export const LIFTS_FROM = "2027-01-01";
/* Righe vuote in fondo: se una seduta è stata cancellata o accorciata, incollando si puliscono le righe rimaste dalla copia vecchia. */
const BLANK = 60;

const dec = (n: number) => String(Math.round(n * 100) / 100).replace(".", ",");

/* Una riga per serie: data, seduta, esercizio, numero della serie (riparte per ogni esercizio della seduta), kg, ripetizioni. */
export function liftRows(ws: Workout[], today: string) {
  const l = ws.filter(w => isLift(w) && w.sets.length > 0 && w.date >= LIFTS_FROM && w.date <= today).sort((a, b) => a.date.localeCompare(b.date));
  const rows = l.flatMap(w => {
    const [y, m, d] = w.date.split("-"), count: Record<string, number> = {};
    return w.sets.flatMap(x => Array.from({ length: setCount(x) }, () => {
      count[x.ex] = (count[x.ex] || 0) + 1;
      return [`${d}/${m}/${y}`, KIND_LABEL[w.kind] || w.kind, x.ex, count[x.ex], dec(x.kg), dec(x.reps)].join("\t");
    }));
  });
  return { text: [...rows, ...Array(BLANK).fill("\t".repeat(5))].join("\n"), sets: rows.length, sessions: l.length };
}
