import { WSet, Workout } from "./types";
import { addDays, dayDiff, parse } from "./util";
import { kvGet, kvSet } from "./db";

export interface Ex { name: string; sets: number; lo: number; hi: number; group: string; step: number; ref: number; /** esercizio "Extra": si fa se c'è tempo ed energia */ extra?: boolean }
/* Scheda Full Body A/B (dal foglio). `ref` = carico di riferimento se non c'è ancora nessuna serie registrata (0 = da inserire). `step` = salto di carico tipico. */
export const PLAN: Record<"A" | "B", Ex[]> = {
  A: [
    { name: "Lat machine asta", sets: 3, lo: 8, hi: 10, group: "dorso", step: 5, ref: 70 },
    { name: "Chest press seduto", sets: 3, lo: 8, hi: 10, group: "petto", step: 5, ref: 45 },
    { name: "Leg curl", sets: 2, lo: 10, hi: 12, group: "femorali/glutei", step: 5, ref: 35 },
    { name: "Alzate laterali macchina", sets: 2, lo: 12, hi: 15, group: "deltoide laterale", step: 5, ref: 30 },
    { name: "Pushdown corda", sets: 2, lo: 10, hi: 12, group: "tricipiti", step: 5, ref: 30 },
    { name: "Crunch", sets: 2, lo: 12, hi: 15, group: "addome", step: 5, ref: 40 },
  ],
  B: [
    { name: "Leg extension", sets: 3, lo: 10, hi: 12, group: "quadricipiti", step: 5, ref: 40 },
    { name: "T-Bar", sets: 3, lo: 8, hi: 10, group: "dorso", step: 5, ref: 40 },
    { name: "Chest press inclinata (blu)", sets: 3, lo: 8, hi: 10, group: "petto", step: 5, ref: 40 },
    { name: "Military press", sets: 2, lo: 8, hi: 10, group: "spalle (altro)", step: 2.5, ref: 35 },
    { name: "Curl", sets: 2, lo: 10, hi: 12, group: "bicipiti", step: 2, ref: 28 },
    { name: "Face pull", sets: 2, lo: 12, hi: 15, group: "deltoide posteriore", step: 5, ref: 25 },
  ],
};
const X = (name: string, sets: number, lo: number, hi: number, group: string, step: number, ref: number, extra = false): Ex => ({ name, sets, lo, hi, group, step, ref, ...(extra ? { extra: true } : {}) });

export type SessionKey = "A" | "B" | "F1" | "F2" | "U1" | "L1" | "U2" | "L2" | "PU" | "PL" | "LG" | "S1" | "S2" | "S3" | "S4";
export type PlanId = "flex" | "fb2" | "fb3" | "ul4" | "ppl3";
export interface PlanDef { id: PlanId; name: string; per: number; blurb: string; sessions: { key: SessionKey; ex: Ex[] }[]; ref?: Record<string, [number, number]>; /** gruppi mostrati senza riferimento né avvisi */ info?: string[] }

/* Piani tra cui scegliere. Gli esercizi con lo stesso nome condividono lo storico dei carichi in tutti i piani. */
export const PLANS: PlanDef[] = [
  {
    id: "flex", name: "Flessibile · 2, 3 o 4 giorni", per: 2,
    blurb: "Due sedute Base a settimana bastano. Se hai tempo per una terza o una quarta sono in più, mai mancanti. L'app propone ogni volta la prossima, e il lunedì si riparte.",
    sessions: [
      { key: "S1", ex: [X("Lat machine asta", 3, 8, 10, "dorso", 5, 70), X("Chest press seduto", 3, 8, 10, "petto", 5, 45), X("Leg extension", 3, 10, 12, "quadricipiti", 5, 40), X("Leg curl", 2, 10, 12, "femorali/glutei", 5, 35), X("Alzate laterali macchina", 2, 12, 15, "deltoide laterale", 5, 30, true), X("Pushdown corda", 2, 10, 12, "tricipiti", 5, 30, true)] },
      { key: "S2", ex: [X("Hack squat", 3, 8, 10, "quadricipiti", 5, 20), X("T-Bar", 3, 8, 10, "dorso", 5, 40), X("Chest press inclinata (blu)", 3, 8, 10, "petto", 5, 40), X("Leg curl", 2, 10, 12, "femorali/glutei", 5, 35), X("Curl", 2, 10, 12, "bicipiti", 2, 28, true), X("Alzate laterali macchina", 2, 12, 15, "deltoide laterale", 5, 30, true)] },
      { key: "S3", ex: [X("Row macchina", 3, 8, 10, "dorso", 5, 0), X("Military press", 3, 8, 10, "spalle (altro)", 2.5, 35), X("Alzate laterali macchina", 3, 12, 15, "deltoide laterale", 5, 30), X("Face pull", 2, 12, 15, "deltoide posteriore", 5, 25), X("Curl", 2, 10, 12, "bicipiti", 2, 28, true), X("Pushdown corda", 2, 10, 12, "tricipiti", 5, 30, true)] },
      { key: "S4", ex: [X("Leg extension", 3, 10, 12, "quadricipiti", 5, 40), X("Leg curl", 3, 10, 12, "femorali/glutei", 5, 35), X("Chest press inclinata (blu)", 2, 8, 10, "petto", 5, 40), X("Lat machine asta", 2, 8, 10, "dorso", 5, 70), X("Alzate laterali macchina", 2, 12, 15, "deltoide laterale", 5, 30, true), X("Crunch", 2, 12, 15, "addome", 5, 40, true)] },
    ],
    ref: { "dorso": [6, 11], "petto": [6, 8], "quadricipiti": [6, 9], "femorali/glutei": [4, 7], "deltoide laterale": [4, 9], "bicipiti": [2, 4], "tricipiti": [2, 4] },
    info: ["deltoide posteriore", "spalle (altro)", "addome"],
  },
  {
    id: "fb2", name: "Full Body · 2 giorni", per: 2,
    blurb: "Per le settimane con poco tempo o energie. Due sedute full body, ogni gruppo due volte a settimana, pressa sostituita dal goblet squat. Fai prima i Core; gli Extra (segnati) solo se hai tempo.",
    sessions: [
      { key: "F1", ex: [X("Goblet squat", 3, 8, 12, "quadricipiti", 2, 0), X("Lat machine asta", 3, 8, 10, "dorso", 5, 70), X("Chest press seduto", 3, 8, 10, "petto", 5, 45), X("Row seduto", 2, 10, 12, "dorso", 5, 0), X("Alzate laterali macchina", 3, 12, 15, "deltoide laterale", 5, 30), X("Leg curl", 2, 10, 12, "femorali/glutei", 5, 35, true), X("Pushdown corda", 2, 10, 12, "tricipiti", 5, 30, true), X("Crunch", 2, 12, 15, "addome", 5, 40, true)] },
      { key: "F2", ex: [X("T-Bar", 3, 8, 10, "dorso", 5, 40), X("Leg extension", 3, 10, 12, "quadricipiti", 5, 40), X("Chest press inclinata (blu)", 3, 8, 10, "petto", 5, 40), X("Military press", 2, 8, 10, "spalle (altro)", 2.5, 35), X("Lat machine presa neutra", 2, 10, 12, "dorso", 5, 0), X("Alzate laterali macchina", 2, 12, 15, "deltoide laterale", 5, 30, true), X("RDL manubri", 2, 8, 10, "femorali/glutei", 2, 0, true), X("Curl", 2, 10, 12, "bicipiti", 2, 28, true), X("Face pull", 2, 12, 15, "deltoide posteriore", 5, 25, true)] },
    ],
    ref: { "dorso": [8, 10], "petto": [6, 8], "deltoide laterale": [5, 7], "deltoide posteriore": [2, 4], "bicipiti": [2, 4], "tricipiti": [2, 4], "quadricipiti": [4, 6], "femorali/glutei": [3, 4], "addome": [2, 4] },
  },
  {
    id: "fb3", name: "Full Body A/B · 3 giorni", per: 3,
    blurb: "La scheda che hai fatto finora: A e B a rotazione, 3 sedute a settimana (A-B-A, poi B-A-B).",
    sessions: [{ key: "A", ex: PLAN.A }, { key: "B", ex: PLAN.B }],
  },
  {
    id: "ul4", name: "Upper / Lower · 4 giorni", per: 4,
    blurb: "Upper, Lower, Upper, Lower (per esempio lun-mar-gio-ven). Ogni gruppo due volte a settimana, sedute più corte.",
    sessions: [
      { key: "U1", ex: [X("Chest press seduto", 3, 8, 10, "petto", 5, 45), X("Lat machine asta", 3, 8, 10, "dorso", 5, 70), X("Military press", 2, 8, 10, "spalle (altro)", 2.5, 35), X("T-Bar", 3, 8, 10, "dorso", 5, 40), X("Alzate laterali macchina", 3, 12, 15, "deltoide laterale", 5, 30), X("Pushdown corda", 2, 10, 12, "tricipiti", 5, 30), X("Curl", 2, 10, 12, "bicipiti", 2, 28)] },
      { key: "L1", ex: [X("Goblet squat", 3, 8, 12, "quadricipiti", 2, 0), X("RDL manubri", 2, 8, 10, "femorali/glutei", 2, 0), X("Leg curl", 2, 10, 12, "femorali/glutei", 5, 35), X("Crunch", 2, 12, 15, "addome", 5, 40, true)] },
      { key: "U2", ex: [X("Chest press inclinata (blu)", 3, 8, 10, "petto", 5, 40), X("Pec deck", 2, 12, 15, "petto", 5, 0), X("Lat machine presa neutra", 3, 10, 12, "dorso", 5, 0), X("Row seduto", 2, 10, 12, "dorso", 5, 0), X("Alzate laterali macchina", 3, 12, 15, "deltoide laterale", 5, 30), X("Face pull", 2, 12, 15, "deltoide posteriore", 5, 25), X("Pushdown corda", 2, 10, 12, "tricipiti", 5, 30), X("Curl", 2, 10, 12, "bicipiti", 2, 28)] },
      { key: "L2", ex: [X("Leg extension", 3, 10, 12, "quadricipiti", 5, 40), X("Hip thrust", 2, 8, 12, "femorali/glutei", 5, 0), X("Leg curl", 2, 10, 12, "femorali/glutei", 5, 35), X("Crunch", 2, 12, 15, "addome", 5, 40, true)] },
    ],
  },
  {
    id: "ppl3", name: "Push / Pull / Legs · 3 giorni", per: 3,
    blurb: "Push (spinte), Pull (trazioni), Legs (gambe), una volta a settimana ciascuno. Sedute più mirate e un po' più lunghe; ogni gruppo è allenato una sola volta a settimana.",
    sessions: [
      { key: "PU", ex: [X("Chest press seduto", 4, 8, 10, "petto", 5, 45), X("Chest press inclinata (blu)", 3, 8, 10, "petto", 5, 40), X("Military press", 3, 8, 10, "spalle (altro)", 2.5, 35), X("Alzate laterali macchina", 4, 12, 15, "deltoide laterale", 5, 30), X("Pushdown corda", 3, 10, 12, "tricipiti", 5, 30)] },
      { key: "PL", ex: [X("Lat machine asta", 4, 8, 10, "dorso", 5, 70), X("T-Bar", 4, 8, 10, "dorso", 5, 40), X("Row seduto", 3, 10, 12, "dorso", 5, 0), X("Face pull", 3, 12, 15, "deltoide posteriore", 5, 25), X("Curl", 3, 10, 12, "bicipiti", 2, 28)] },
      { key: "LG", ex: [X("Goblet squat", 3, 8, 12, "quadricipiti", 2, 0), X("Leg extension", 3, 10, 12, "quadricipiti", 5, 40), X("RDL manubri", 3, 8, 10, "femorali/glutei", 2, 0), X("Leg curl", 3, 10, 12, "femorali/glutei", 5, 35), X("Crunch", 3, 12, 15, "addome", 5, 40, true)] },
    ],
  },
];
/* Il Flessibile va in fondo: per gli esercizi in comune, serie e range fuori scheda restano quelli degli altri piani. */
export const ALL_EX: Ex[] = [...PLANS.slice(1), PLANS[0]].flatMap(p => p.sessions.flatMap(se => se.ex)).filter((e, i, a) => a.findIndex(x => x.name === e.name) === i);

/* Piano scelto (salvato nel telefono). Fino alla prima scelta vale il Flessibile. */
let SEL: PlanId = "flex";
export const planDef = (id: PlanId = SEL): PlanDef => PLANS.find(p => p.id === id) || PLANS[0];
export const getPlanId = () => SEL;
export async function loadPlan() { try { const v = await kvGet("plan_sel"); if (v && PLANS.some(p => p.id === v)) SEL = v as PlanId; } catch {} }
export async function savePlan(id: PlanId) { SEL = id; await kvSet("plan_sel", id); }
export const targetWeek = () => planDef().per;
/* Sedute oltre l'obiettivo: solo nel Flessibile si chiamano "in più". */
export const extraLifts = (n: number) => (SEL === "flex" ? Math.max(0, n - targetWeek()) : 0);
export const infoVol = () => planDef().info || [];
export const isFlex = (k: SessionKey) => k === "S1" || k === "S2" || k === "S3" || k === "S4";
/* Secondi di recupero dopo una serie. */
export const restSec = (k: SessionKey, ex: Ex) => (isFlex(k) ? (ex.hi <= 10 ? 120 : 75) : ex.hi <= 10 ? 150 : 90);
export const sessionEx = (k: SessionKey): Ex[] => { for (const p of PLANS) { const se = p.sessions.find(x => x.key === k); if (se) return se.ex; } return []; };
export const refVol = () => planDef().ref || REF_VOL;
/* Esercizi del piano scelto, senza doppioni. */
export const planExercises = () => planDef().sessions.flatMap(se => se.ex).filter((e, i, a) => a.findIndex(x => x.name === e.name) === i);
/* Varianti per gruppo muscolare, per cambiare un esercizio quando hai voglia di variare. Ereditano serie e range dell'esercizio sostituito; il carico parte vuoto finché non lo registri. */
export const ALTS: Record<string, { name: string; step: number; ref?: number }[]> = {
  "dorso": [{ name: "Lat machine presa stretta", step: 5 }, { name: "Lat machine presa neutra", step: 5 }, { name: "Pulley basso", step: 5 }, { name: "Rematore manubrio 1 braccio", step: 2 }, { name: "Row macchina", step: 5 }, { name: "Trazioni assistite", step: 5 }],
  "petto": [{ name: "Panca inclinata manubri", step: 2 }, { name: "Pec deck", step: 5 }, { name: "Croci ai cavi alti", step: 2.5 }],
  "deltoide laterale": [{ name: "Alzate laterali manubri", step: 1 }, { name: "Alzate laterali ai cavi", step: 2.5 }],
  "deltoide posteriore": [{ name: "Reverse pec deck", step: 5 }, { name: "Alzate posteriori manubri", step: 1 }, { name: "Alzate posteriori ai cavi", step: 2.5 }],
  "bicipiti": [{ name: "Curl manubri alternato", step: 2 }, { name: "Curl panca inclinata", step: 2 }, { name: "Curl al cavo", step: 2.5 }],
  "tricipiti": [{ name: "Pushdown barra", step: 5 }, { name: "French press manubrio", step: 2 }, { name: "Estensioni sopra la testa ai cavi", step: 2.5 }],
  "quadricipiti": [{ name: "Hack squat", step: 5, ref: 20 }, { name: "Split squat manubri", step: 2 }, { name: "Goblet squat", step: 2 }, { name: "Squat al multipower", step: 5 }],
  "femorali/glutei": [{ name: "Leg curl sdraiato", step: 5 }, { name: "Leg curl in piedi", step: 2.5 }, { name: "Hip thrust", step: 5 }],
  "spalle (altro)": [{ name: "Lento manubri seduto", step: 2 }, { name: "Shoulder press macchina", step: 5 }],
  "addome": [{ name: "Crunch ai cavi", step: 5 }, { name: "Sollevamento gambe", step: 0 }, { name: "Plank", step: 0 }],
};
/* L'esercizio `alt` costruito sul modello di `base` (stesso gruppo, serie e range). */
export const altEx = (base: Ex, name: string): Ex => {
  if (base.name === name) return base;
  const a = ALTS[base.group]?.find(x => x.name === name);
  return { ...base, name, step: a?.step ?? base.step, ref: a?.ref ?? 0 };
};
/* Solo le varianti che non sono già in una scheda (es. Row macchina), così negli elenchi compaiono una volta. */
export const allAlts = (): Ex[] => ALL_EX.flatMap(b => (ALTS[b.group] || []).map(a => altEx(b, a.name))).filter((e, i, arr) => !ALL_EX.some(x => x.name === e.name) && arr.findIndex(x => x.name === e.name) === i);
export const exByName = (n: string) => ALL_EX.find(x => x.name === n) || allAlts().find(x => x.name === n);
/* Serie settimanali di riferimento per gruppo (dal piano). */
export const REF_VOL: Record<string, [number, number]> = {
  "dorso": [12, 14], "petto": [10, 12], "deltoide laterale": [10, 14], "deltoide posteriore": [6, 8],
  "bicipiti": [6, 8], "tricipiti": [6, 8], "quadricipiti": [6, 8], "femorali/glutei": [6, 8], "addome": [6, 9],
};
export const KIND_LABEL: Record<string, string> = { A: "Full Body A", B: "Full Body B", F1: "Full Body 1", F2: "Full Body 2", U1: "Upper 1", L1: "Lower 1", U2: "Upper 2", L2: "Lower 2", PU: "Push", PL: "Pull", LG: "Legs", S1: "Base 1", S2: "Base 2", S3: "Spalle, schiena e braccia", S4: "Gambe e richiami", Corsa: "Corsa", Cyclette: "Cyclette", Camminata: "Camminata in salita", Altro: "Altro" };
const NO_LIFT = ["Corsa", "Cyclette", "Camminata", "Altro"];
export const isLift = (w: Workout) => !NO_LIFT.includes(w.kind);

export const e1rm = (kg: number, reps: number) => kg * (1 + reps / 30);
export const monday = (d: string) => { const x = parse(d); const dow = (x.getDay() + 6) % 7; return addDays(d, -dow); };
export const setCount = (x: WSet) => x.n ?? 1;

/* Migliore serie (per e1RM) di un esercizio in una seduta. */
function top(w: Workout, ex: string): WSet | null {
  let b: WSet | null = null;
  for (const x of w.sets) if (x.ex === ex && x.kg > 0 && x.reps > 0 && (!b || e1rm(x.kg, x.reps) > e1rm(b.kg, b.reps))) b = x;
  return b;
}
export interface Hist { date: string; kg: number; reps: number }
export function history(ws: Workout[], ex: string): Hist[] {
  const out: Hist[] = [];
  for (const w of [...ws].sort((a, b) => a.date.localeCompare(b.date))) { const t = top(w, ex); if (t) out.push({ date: w.date, kg: t.kg, reps: t.reps }); }
  return out;
}

/* Carichi di riferimento da una certa data: kg x ripetizioni da proporre finché non c'è una seduta successiva. Qui l'elenco è vuoto: con dei valori, quegli esercizi ripartono dalla data indicata. */
export const REF27: { from: string; loads: Record<string, [number, number]> } = { from: "2027-01-01", loads: {} };
/* Sedute che contano per progressi, medie e massimi: solo quelle dall'inizio del percorso. Ultimo carico e prossima seduta guardano invece tutto lo storico. */
export const inPath = (ws: Workout[], from: string) => ws.filter(w => w.date >= from);

/* Seduta "al top": almeno 2 serie dell'esercizio, tutte allo stesso carico e tutte al massimo del range o oltre. */
function allTop(w: Workout, ex: Ex): boolean {
  const l = w.sets.filter(x => x.ex === ex.name && x.reps > 0);
  return l.reduce((a, x) => a + setCount(x), 0) >= 2 && l.every(x => x.kg === l[0].kg && x.reps >= ex.hi);
}

/* Proposta per la prossima volta. Il carico resta quello dell'ultima volta e non sale mai da solo: il salto è solo un suggerimento. */
export function suggest(ex: Ex, ws: Workout[], from: string) {
  const h = history(ws, ex.name), r27 = REF27.loads[ex.name];
  if (r27 && !h.some(x => x.date > REF27.from)) return { kg: r27[0], reps: r27[1], note: `Riferimento 2027: parti da ${fmtKg(r27[0])} kg.`, last: h.length ? h[h.length - 1] : null };
  if (!h.length) return { kg: ex.ref, reps: ex.lo, note: ex.ref ? `Mai registrato: parto da ${ex.ref} kg (riferimento del foglio).` : "Mai fatto: scegli un carico di partenza prudente (2-3 ripetizioni in riserva).", last: null as Hist | null };
  const last = h[h.length - 1];
  let atTop = 0;
  const done = inPath(ws, from).filter(w => top(w, ex.name)).sort((a, b) => a.date.localeCompare(b.date));
  for (let i = done.length - 1; i >= 0 && allTop(done[i], ex) && top(done[i], ex.name)!.kg === last.kg; i--) atTop++;
  let note: string;
  if (last.reps >= ex.hi && last.date < from) note = `Punta a ${ex.hi} ripetizioni con lo stesso carico.`; // le sedute di prima non contano per salire
  else if (last.reps >= ex.hi) note = atTop >= 2 ? `Puoi salire a ${fmtKg(last.kg + ex.step)} kg, se erano pulite e con 2 di riserva.` : atTop === 1 ? "Ancora una volta così, poi puoi salire." : `Porta tutte le serie a ${ex.hi} ripetizioni.`;
  else if (last.reps < ex.lo) note = "Sotto il range: tieni il carico e cerca di rientrare.";
  else note = `Punta a ${last.reps + 1} ripetizioni con lo stesso carico.`;
  return { kg: last.kg, reps: Math.min(ex.hi, Math.max(ex.lo, last.reps)), note, last };
}
export const fmtKg = (n: number) => String(Math.round(n * 10) / 10).replace(".", ",");

/* Segnale di forza: confronta le ultime due sedute con la migliore precedente (e1RM). Valgono solo le sedute del percorso. */
export function trend(ws: Workout[], ex: string, from: string): "up" | "flat" | "down" | null {
  const h = history(inPath(ws, from), ex).map(x => e1rm(x.kg, x.reps));
  if (h.length < 3) return h.length === 2 ? (h[1] > h[0] * 1.02 ? "up" : h[1] < h[0] * 0.97 ? "down" : "flat") : null;
  const best = Math.max(...h.slice(0, -2)), a = h[h.length - 2], b = h[h.length - 1];
  if (a < best * 0.97 && b < best * 0.97) return "down";
  if (b > a * 1.02) return "up";
  return "flat";
}

/* Delle due Base, quella fatta meno di recente (Base 1 se non ne risulta nessuna). */
function olderBase(ws: Workout[]): SessionKey {
  const l = ws.filter(w => w.kind === "S1" || w.kind === "S2").sort((a, b) => a.date.localeCompare(b.date)).pop();
  return l?.kind === "S1" ? "S2" : "S1";
}
/* Flessibile: l'ordine si decide con le sedute fatte prima di questa settimana (lun-dom); si propone la prima non ancora fatta, dalla quinta di nuovo la Base meno recente. */
function nextFlex(ws: Workout[], today: string): SessionKey {
  const m = monday(today), first = olderBase(ws.filter(w => w.date < m));
  const done = ws.filter(w => w.date >= m && w.date <= addDays(m, 6)).map(w => w.kind as string);
  return ([first, first === "S1" ? "S2" : "S1", "S3", "S4"] as SessionKey[]).find(k => !done.includes(k)) || olderBase(ws);
}
/* Prossima seduta del piano scelto (a rotazione, o con le regole del Flessibile) e quella dopo, da proporre in alternativa. */
export function nextKind(ws: Workout[], today: string): SessionKey {
  if (SEL === "flex") return nextFlex(ws, today);
  const keys = planDef().sessions.map(x => x.key);
  const l = [...ws].filter(w => (keys as string[]).includes(w.kind)).sort((a, b) => a.date.localeCompare(b.date)).pop();
  return l ? keys[(keys.indexOf(l.kind as SessionKey) + 1) % keys.length] : keys[0];
}
export function altKind(ws: Workout[], today: string): SessionKey {
  const keys = planDef().sessions.map(x => x.key);
  return keys[(keys.indexOf(nextKind(ws, today)) + 1) % keys.length];
}

/* Sedute con i pesi per settimana (lun-dom), le ultime n settimane fino a quella di `today`. */
export function weekly(ws: Workout[], today: string, n: number) {
  const m0 = monday(today);
  return Array.from({ length: n }, (_, k) => {
    const from = addDays(m0, -7 * (n - 1 - k)), to = addDays(from, 6);
    const inW = ws.filter(w => w.date >= from && w.date <= to);
    return { from, lifts: inW.filter(isLift).length, other: inW.filter(w => !isLift(w)).length, sets: inW.filter(isLift) };
  });
}
/* Serie per gruppo muscolare in un insieme di sedute. */
export function volume(ws: Workout[]) {
  const v: Record<string, number> = {};
  for (const w of ws) for (const x of w.sets) { const e = exByName(x.ex); if (e) v[e.group] = (v[e.group] || 0) + setCount(x); }
  return v;
}
export const daysSince = (d: string, today: string) => dayDiff(today, d);

/* Nuovi massimi in una seduta: per ogni esercizio con storico, la migliore serie (1RM stimato) batte la migliore del percorso. La prima volta non è un massimo, è il punto di partenza; una seduta di prima del percorso non ne fa. */
export function newPRs(all: Workout[], sets: WSet[], date: string, from: string) {
  const ws = date >= from ? inPath(all, from) : [];
  const out: { ex: string; kg: number; reps: number; prev: Hist }[] = [];
  for (const ex of [...new Set(sets.map(x => x.ex))]) {
    const h = history(ws, ex);
    if (!h.length) continue;
    const prev = h.reduce((a, b) => (e1rm(b.kg, b.reps) > e1rm(a.kg, a.reps) ? b : a));
    const cur = sets.filter(x => x.ex === ex && x.kg > 0 && x.reps > 0).reduce<WSet | null>((a, b) => (!a || e1rm(b.kg, b.reps) > e1rm(a.kg, a.reps) ? b : a), null);
    if (cur && e1rm(cur.kg, cur.reps) > e1rm(prev.kg, prev.reps) * 1.01) out.push({ ex, kg: cur.kg, reps: cur.reps, prev });
  }
  return out;
}
/* Sedute coi pesi nella settimana (lun-dom) di `date`, già salvate. */
export const weekLifts = (ws: Workout[], date: string) => ws.filter(w => isLift(w) && monday(w.date) === monday(date)).length;
