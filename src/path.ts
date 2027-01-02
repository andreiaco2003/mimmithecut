import { LOC } from "./lang";
import { Settings } from "./types";
import { parse } from "./util";

/* Inizio del percorso se nelle Opzioni non ce n'è un altro. È l'unico posto in cui la data è scritta. */
export const PATH0 = "2027-01-01";
/* Primo giorno del percorso: medie, grafici, confronti e massimi partono da qui. I dati di prima restano nel diario, nello storico e nel backup. */
export const pathStart = (s: Pick<Settings, "sheetRow0Date">) => s.sheetRow0Date || PATH0;
/* "1 gennaio", o "1 gennaio 2027" con l'anno. */
export const dayText = (d: string, year = false) => parse(d).toLocaleDateString(LOC(), { day: "numeric", month: "long", ...(year ? { year: "numeric" } : {}) });
/* Cosa manca per calcolare la tendenza del peso (soglie di fitWeight). */
export const needWeights = (from: string) => `Servono almeno 6 pesate in 10 giorni dal ${dayText(from)}.`;
