import { kvGet, kvSet } from "./db";
import { Workout } from "./types";
import { SessionKey } from "./workout";

/* Bozza della seduta in corso, salvata a ogni modifica: se iOS chiude l'app le serie non si perdono.
   `id` è già quello della seduta finale: se la seduta risulta salvata, la bozza è superata e si butta. */
export interface DraftRow { kg: string; reps: string; done: boolean }
export interface Draft { id: string; edit: boolean; kind: SessionKey; date: string; note: string; restEnd: number | null; /** "Ho 30 minuti" già usato */ quick?: boolean; exs: { name: string; base: string; rows: DraftRow[] }[] }

export const saveDraft = (d: Draft) => kvSet("workout_draft", JSON.stringify(d));
export const clearDraft = () => kvSet("workout_draft", "");
export async function loadDraft(ws: Workout[]): Promise<Draft | null> {
  try {
    const d = JSON.parse((await kvGet("workout_draft")) || "null") as Draft | null;
    if (!d || !Array.isArray(d.exs)) return null;
    // una modifica ha senso solo se la seduta c'è ancora, una seduta nuova solo se non è già salvata
    if (d.edit !== ws.some(w => w.id === d.id)) { await clearDraft(); return null; }
    return d;
  } catch { return null; }
}
export const draftSets = (d: Draft) => d.exs.reduce((a, x) => a + x.rows.filter(r => r.done).length, 0);
