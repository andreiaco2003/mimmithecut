import { Food } from "./types";

/* Alimenti doppi: riconoscerli e unirli. */
const words = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean);
/* Stessi valori a parità di quantità, con un 5% di tolleranza. */
function near(a: Food, b: Food): boolean {
  if (a.unit !== b.unit || !(a.base > 0) || !(b.base > 0)) return false;
  const ref = a.unit === "g" || a.unit === "ml" ? 100 : 1;
  return (["kcal", "p", "c", "f"] as const).every(k => {
    const x = (a[k] / a.base) * ref, y = (b[k] / b.base) * ref;
    return Math.abs(x - y) <= Math.max(k === "kcal" ? 5 : 0.5, 0.05 * Math.max(x, y));
  });
}
/* Coppie sospette: stesso codice a barre, stesso nome, oppure un nome contenuto nell'altro con valori quasi uguali. Sono solo proposte. */
export function findDuplicates(foods: Food[]): [Food, Food][] {
  const w = foods.map(f => words(f.name)), key = w.map(x => [...x].sort().join(" "));
  const out: [Food, Food][] = [];
  for (let i = 0; i < foods.length; i++) for (let j = i + 1; j < foods.length; j++) {
    const a = foods[i], b = foods[j], [s, l] = w[i].length <= w[j].length ? [w[i], w[j]] : [w[j], w[i]];
    const same = (!!a.barcode && a.barcode === b.barcode) || (!!key[i] && key[i] === key[j]);
    if (same || (s.some(x => x.length >= 4) && s.every(x => l.includes(x)) && near(a, b))) out.push([a, b]);
  }
  return out;
}
/* L'alimento che resta: tiene nome e valori suoi, prende dall'altro solo quello che gli manca e ne somma l'uso. */
export function mergedFood(keep: Food, drop: Food): Food {
  const uses = { ...keep.uses };
  for (const m of Object.keys(drop.uses || {})) uses[m] = (uses[m] || 0) + drop.uses[m];
  const salt = keep.salt ?? (drop.salt != null && drop.unit === keep.unit && drop.base > 0 ? (drop.salt / drop.base) * keep.base : null);
  return { ...keep, uses, salt, barcode: keep.barcode || drop.barcode, pinned: keep.pinned || drop.pinned };
}
