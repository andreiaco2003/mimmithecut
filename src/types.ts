export type Unit = "g" | "ml" | "porzione" | "cucchiai";
export type Kind = "food" | "stima" | "recupero";
export interface Food {
  id: string; name: string; unit: Unit; base: number;
  kcal: number; p: number; c: number; f: number;
  kind: Kind; barcode: string | null; estimated: boolean;
  /** Sale (g) per la quantità di riferimento `base`, se noto (etichetta o Open Food Facts). */
  salt?: number | null;
  category: string; pinned: boolean;
  /** Quante volte lo mangi a ogni pasto (storico FatSecret); le voci loggate nell'app si sommano. */
  uses: Record<string, number>;
}
export interface Entry {
  id: string; date: string; meal: string; foodId: string | null; name: string;
  qty: number; unit: Unit; kcal: number; p: number; c: number; f: number;
  type: Kind; est: boolean;
  /** Sale (g) della voce, se noto dal prodotto; altrimenti si stima dal nome. */
  salt?: number | null;
}
export interface PlanStep { from: string; real: number; virt?: number }
/** Periodo di mantenimento: dal primo all'ultimo giorno compresi, con un target proprio. */
export interface Maint { from: string; to: string; kcal: number; name?: string }
export interface Settings {
  plan: PlanStep[];
  protGoal: number; protMin: number;
  sheetRow0Date: string; sheetRow0: number;
  /** Obiettivo di peso e ritmo desiderato (kg/settimana). */
  targetKg: number; rateMin: number; rateMax: number;
  /** Data finale del percorso (YYYY-MM-DD), vuota = nessuna. */
  endDate?: string; // non più usato: le date arrivano dai ritmi
  /** Mostra il punteggio di aderenza settimanale (mai quello giornaliero). */
  showScore: boolean;
  /** Invio diretto al foglio tramite Apps Script (facoltativo). */
  sheetUrl: string; sheetToken: string; autoSync: boolean;
  /** Adeguamento del target agli extra: il surplus accumulato rispetto al piano si spalma sui giorni restanti, con un tetto giornaliero. */
  adaptive: boolean; adaptCap: number; adaptFrom: string; recoveryEnd: string; minTarget: number;
  /** Altezza (cm) ed età di chi usa l'app: servono alla stima del dispendio e al biavettore. */
  heightCm: number; age: number;
  /** Periodi di mantenimento (facoltativo: i backup vecchi non ce l'hanno). */
  maint?: Maint[];
}
/** Una riga di un pasto tipo: copia di una voce del diario. */
export interface TItem { foodId: string | null; name: string; qty: number; unit: Unit; kcal: number; p: number; c: number; f: number; type: Kind; est: boolean; salt?: number | null }
export interface Template { id: string; name: string; meal: string; items: TItem[] }
export const MEALS: [string, string][] = [
  ["colazione", "Colazione"], ["pranzo", "Pranzo"], ["cena", "Cena"], ["snack", "Snack"],
];

export const CATEGORIES = [
  "Proteine", "Carboidrati", "Latticini e formaggi", "Frutta e verdura",
  "Dolci e snack", "Condimenti e salse", "Bevande", "Fuori casa", "Stime", "Altro",
];

/* Allenamenti. Una voce di WSet è una serie; `n` > 1 solo nelle sedute importate dal foglio, dove era annotata una serie sola per esercizio e rappresenta le n serie del piano. */
export interface WSet { ex: string; kg: number; reps: number; n?: number }
export type WKind = "A" | "B" | "F1" | "F2" | "U1" | "L1" | "U2" | "L2" | "PU" | "PL" | "LG" | "S1" | "S2" | "S3" | "S4" | "Corsa" | "Cyclette" | "Camminata" | "Altro";
export interface Workout { id: string; date: string; kind: WKind; note: string; sets: WSet[]; skipped: string[]; /** Minuti, solo per le attività senza pesi (quelle vecchie non li hanno). */ min?: number }

/* Visita dal nutrizionista: BIA e circonferenze. Tutti i valori sono facoltativi. */
export interface Body {
  id: string; date: string; note: string;
  weight?: number; fatKg?: number; fatPct?: number; leanKg?: number; muscleKg?: number; bcm?: number;
  waterL?: number; ecwL?: number; icwL?: number; phase?: number; bmr?: number;
  rz?: number; xc?: number; adiposeKg?: number; ecmKg?: number; bcmi?: number; nak?: number;
  waist?: number; arm?: number; thigh?: number; calf?: number;
}
