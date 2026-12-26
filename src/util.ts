import { LOC } from "./lang";
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const pad = (n: number) => String(n).padStart(2, "0");
export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parse = (s: string) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
/** Data vera scritta come AAAA-MM-GG (no 2026-02-31), tra il 2000 e il 2099. */
export const isYmd = (s: unknown): s is string => typeof s === "string" && /^20\d{2}-\d{2}-\d{2}$/.test(s) && ymd(parse(s)) === s;
export const addDays = (s: string, n: number) => { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); };
export const dayDiff = (a: string, b: string) => Math.round((parse(a).getTime() - parse(b).getTime()) / 86400000);
export const fmt = (n: number, dec = 0) => (Math.round(n * 10 ** dec) / 10 ** dec).toLocaleString(LOC(), { maximumFractionDigits: dec });
export const num = (s: string) => { const v = parseFloat(String(s).replace(",", ".")); return isNaN(v) ? 0 : v; };
const UF: Record<string, number> = { "½": 0.5, "⅓": 1 / 3, "⅔": 2 / 3, "¼": 0.25, "¾": 0.75, "⅕": 0.2, "⅖": 0.4, "⅗": 0.6, "⅘": 0.8, "⅙": 1 / 6, "⅚": 5 / 6, "⅛": 0.125, "⅜": 0.375, "⅝": 0.625, "⅞": 0.875 };
/* Quantità con frazioni: "3/8", "1 1/2", "½", "2,5" o un numero normale. */
export function qtyNum(s: string): number {
  const t = String(s).trim().replace(",", ".");
  for (const k of Object.keys(UF)) if (t.includes(k)) { const head = t.replace(k, "").trim(); return (head ? num(head) : 0) + UF[k]; }
  let m = t.match(/^(\d+)\s+(\d+)\s*\/\s*(\d+)$/);
  if (m) return +m[3] ? +m[1] + +m[2] / +m[3] : 0;
  m = t.match(/^(\d*\.?\d+)\s*\/\s*(\d+)$/);
  if (m) return +m[2] ? +m[1] / +m[2] : 0;
  return num(t);
}
/* "3/8" o "1 3/8" se la quantità è (quasi) una frazione semplice, altrimenti null. */
export function fracText(q: number): string | null {
  if (!(q > 0) || Math.abs(q - Math.round(q)) < 0.002) return null;
  const w = Math.floor(q), r = q - w;
  for (const d of [2, 3, 4, 5, 6, 8, 10, 12, 16]) { const n = Math.round(r * d); if (n > 0 && n < d && Math.abs(r - n / d) < 0.002) return (w ? w + " " : "") + n + "/" + d; }
  return null;
}
const FRAC_UNITS = ["porzione", "cucchiai"];
export const isFracUnit = (u: string) => FRAC_UNITS.includes(u);
/* Come mostrare una quantità: a frazioni per porzioni e cucchiai, decimale per il resto. */
export const fmtQty = (q: number, unit: string) => (isFracUnit(unit) && fracText(q)) || fmt(q, q % 1 ? 1 : 0);
export const qtyText = (q: number, unit: string) => (isFracUnit(unit) && fracText(q)) || String(Math.round(q * 1000) / 1000);
