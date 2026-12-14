import { Food } from "./types";
import { usageStats } from "./db";

export interface Usage { score: Record<string, number>; lastQty: Record<string, number>; recent: string[] }
/* Punteggio per pasto = storico FatSecret (food.uses) + volte registrate nell'app. */
export async function loadUsage(foods: Food[]): Promise<Usage> {
  const { perMeal, last } = await usageStats();
  const app: Record<string, Record<string, number>> = {};
  for (const r of perMeal) (app[r.foodId] ||= {})[r.meal] = r.n;
  const score: Record<string, number> = {};
  for (const f of foods) {
    for (const m of ["colazione", "pranzo", "cena", "snack"]) {
      score[f.id + ":" + m] = (f.uses?.[m] || 0) + (app[f.id]?.[m] || 0);
    }
  }
  const lastQty: Record<string, number> = {};
  for (const l of last) lastQty[l.foodId] = l.qty;
  const recent = [...last].sort((a, b) => b.r - a.r).map(l => l.foodId);
  return { score, lastQty, recent };
}
export const mealScore = (u: Usage, f: Food, meal: string) => u.score[f.id + ":" + meal] || 0;
export const totalScore = (u: Usage, f: Food) => ["colazione", "pranzo", "cena", "snack"].reduce((a, m) => a + (u.score[f.id + ":" + m] || 0), 0);
