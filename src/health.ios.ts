import { isHealthDataAvailable, requestAuthorization, queryStatisticsForQuantity, queryQuantitySamples } from "@kingstinct/react-native-healthkit";
import { addDays, parse, ymd } from "./util";
/* I dati dell'Apple Watch arrivano qui perché il Watch li sincronizza in Salute sull'iPhone. */
export interface HealthDay { steps: number | null; activeKcal: number | null; weightKg: number | null }
export interface HealthRange { weights: { date: string; kg: number }[]; steps: Record<string, number>; active: Record<string, number> }
export const healthAvailable = true;

export async function connectHealth(): Promise<boolean> {
  if (!isHealthDataAvailable()) return false;
  return requestAuthorization({ toRead: [
    "HKQuantityTypeIdentifierStepCount",
    "HKQuantityTypeIdentifierActiveEnergyBurned",
    "HKQuantityTypeIdentifierBodyMass",
  ] });
}
export async function readHealth(date: string): Promise<HealthDay> {
  const startDate = parse(date); const endDate = new Date(startDate); endDate.setDate(endDate.getDate() + 1);
  const filter = { date: { startDate, endDate } };
  const out: HealthDay = { steps: null, activeKcal: null, weightKg: null };
  try {
    const s = await queryStatisticsForQuantity("HKQuantityTypeIdentifierStepCount", ["cumulativeSum"], { filter, unit: "count" });
    out.steps = s.sumQuantity ? Math.round(s.sumQuantity.quantity) : null;
  } catch {}
  try {
    const a = await queryStatisticsForQuantity("HKQuantityTypeIdentifierActiveEnergyBurned", ["cumulativeSum"], { filter, unit: "kcal" });
    out.activeKcal = a.sumQuantity ? Math.round(a.sumQuantity.quantity) : null;
  } catch {}
  try {
    const w = await queryQuantitySamples("HKQuantityTypeIdentifierBodyMass", { filter, limit: 12, ascending: false, unit: "kg" });
    const wv = w.filter(x => x.quantity >= 40 && x.quantity <= 250); /* Huawei scrive anche il BMI (~26) come massa corporea: va scartato */
    out.weightKg = wv.length ? Math.round(wv.reduce((x, y) => x + y.quantity, 0) / wv.length * 10) / 10 : null; /* solo le pesate di quel giorno: media se più di una */
  } catch {}
  return out;
}
/* Pesate, passi e calorie attive per giorno in un intervallo (per la schermata Settimana). */
export async function readRange(from: string, to: string): Promise<HealthRange> {
  const out: HealthRange = { weights: [], steps: {}, active: {} };
  try {
    const w = await queryQuantitySamples("HKQuantityTypeIdentifierBodyMass", { filter: { date: { startDate: parse(from), endDate: parse(addDays(to, 1)) } }, limit: 5000, ascending: true, unit: "kg" });
    out.weights = w.filter(x => x.quantity >= 40 && x.quantity <= 250).map(x => ({ date: ymd(new Date(x.startDate as any)), kg: x.quantity }));
  } catch {}
  const days: string[] = []; for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  const one = async (d: string) => {
    const filter = { date: { startDate: parse(d), endDate: parse(addDays(d, 1)) } };
    const [s, a] = await Promise.all([
      queryStatisticsForQuantity("HKQuantityTypeIdentifierStepCount", ["cumulativeSum"], { filter, unit: "count" }).catch(() => null),
      queryStatisticsForQuantity("HKQuantityTypeIdentifierActiveEnergyBurned", ["cumulativeSum"], { filter, unit: "kcal" }).catch(() => null),
    ]);
    if (s && s.sumQuantity) out.steps[d] = Math.round(s.sumQuantity.quantity);
    if (a && a.sumQuantity) out.active[d] = Math.round(a.sumQuantity.quantity);
  };
  /* a blocchi di 14 giorni in parallelo: molto più veloce che un giorno alla volta, senza intasare HealthKit */
  for (let i = 0; i < days.length; i += 14) await Promise.all(days.slice(i, i + 14).map(one));
  return out;
}
/* Solo le pesate di un intervallo, senza passi e calorie. */
export async function readWeights(from: string, to: string): Promise<{ date: string; kg: number }[]> {
  try {
    const w = await queryQuantitySamples("HKQuantityTypeIdentifierBodyMass", { filter: { date: { startDate: parse(from), endDate: parse(addDays(to, 1)) } }, limit: 5000, ascending: true, unit: "kg" });
    return w.filter(x => x.quantity >= 40 && x.quantity <= 250).map(x => ({ date: ymd(new Date(x.startDate as any)), kg: x.quantity }));
  } catch { return []; }
}
