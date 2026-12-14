import { addDays, dayDiff } from "./util";

export interface Fc { b: number; a0: number; sd: number; n: number; mx: number; Sxx: number; from0: string; slopeW: number }
/** Regressione lineare sulle pesate giornaliere degli ultimi `days` giorni (servono ≥6 punti su ≥10 giorni). */
export function fitWeight(wDaily: Record<string, number>, today: string, days = 28): Fc | null {
  const from0 = addDays(today, -(days - 1));
  const pts = Object.keys(wDaily).filter(d => d >= from0 && d <= today).sort().map(d => ({ x: dayDiff(d, from0), y: wDaily[d] }));
  if (pts.length < 6 || pts[pts.length - 1].x - pts[0].x < 10) return null;
  const n = pts.length, mx = pts.reduce((a, p) => a + p.x, 0) / n, my = pts.reduce((a, p) => a + p.y, 0) / n;
  const Sxx = pts.reduce((a, p) => a + (p.x - mx) ** 2, 0), Sxy = pts.reduce((a, p) => a + (p.x - mx) * (p.y - my), 0);
  const b = Sxy / Sxx, a0 = my - b * mx;
  const sd = Math.sqrt(pts.reduce((a, p) => a + (p.y - (a0 + b * p.x)) ** 2, 0) / (n - 2));
  return { b, a0, sd, n, mx, Sxx, from0, slopeW: b * 7 };
}
/** Peso previsto in una data, con intervallo al 95%. */
export function predictAt(f: Fc, date: string) {
  const x = dayDiff(date, f.from0), y = f.a0 + f.b * x, se = 1.96 * f.sd * Math.sqrt(1 + 1 / f.n + (x - f.mx) ** 2 / f.Sxx);
  return { y, lo: y - se, hi: y + se };
}
