/* Android / web: Health Connect non è ancora collegato. Stessa interfaccia di health.ios.ts. */
export interface HealthDay { steps: number | null; activeKcal: number | null; weightKg: number | null }
export interface HealthRange { weights: { date: string; kg: number }[]; steps: Record<string, number>; active: Record<string, number> }
export const healthAvailable = false;
export async function connectHealth(): Promise<boolean> { return false; }
export async function readHealth(_date: string): Promise<HealthDay> { return { steps: null, activeKcal: null, weightKg: null }; }
export async function readRange(_from: string, _to: string): Promise<HealthRange> { return { weights: [], steps: {}, active: {} }; }
export async function readWeights(_from: string, _to: string): Promise<{ date: string; kg: number }[]> { return []; }
