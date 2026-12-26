import { Settings } from "./types";
/* Valori di partenza per chi installa l'app: piano piatto, nessun recupero degli extra.
   Si modificano da Opzioni (obiettivi, piano, "Conta gli extra dal giorno", "Recupera gli extra fino al"). */
export const DEFAULTS: Settings = {
  plan: [{ from: "2000-01-01", real: 2000 }],
  protGoal: 120, protMin: 100, sheetRow0Date: "", sheetRow0: 2,
  showScore: false, targetKg: 0, rateMin: 0.4, rateMax: 0.6, sheetUrl: "", sheetToken: "", autoSync: false,
  adaptive: false, adaptCap: 100, adaptFrom: "", recoveryEnd: "", minTarget: 1800,
  heightCm: 170, age: 30,
};
