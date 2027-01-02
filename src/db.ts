import * as SQLite from "expo-sqlite";
import * as SecureStore from "expo-secure-store";
import { Body, Entry, Food, Settings, Template, Workout } from "./types";
import { DEFAULTS } from "./defaults";
import { mergedFood } from "./duplicates";
import { isYmd, uid } from "./util";
import { cleanMaint } from "./maint";
import { PATH0 } from "./path";

let _db: SQLite.SQLiteDatabase | null = null;
let _opening: Promise<SQLite.SQLiteDatabase> | null = null;
/* Una sola apertura/migrazione alla volta: le chiamate in parallelo aspettano la stessa. */
export function db(): Promise<SQLite.SQLiteDatabase> {
  if (_db) return Promise.resolve(_db);
  return (_opening ||= openDb());
}
const addCol = async (d: SQLite.SQLiteDatabase, sql: string) => { try { await d.execAsync(sql); } catch (e) { if (!/duplicate column/i.test(String(e))) throw e; } };
async function openDb() {
  const d = await SQLite.openDatabaseAsync("diario.db");
  await d.execAsync(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS foods(id TEXT PRIMARY KEY, name TEXT, unit TEXT, base REAL, kcal REAL, p REAL, c REAL, f REAL, kind TEXT, barcode TEXT, estimated INTEGER, category TEXT DEFAULT 'Altro', pinned INTEGER DEFAULT 0, uses TEXT DEFAULT '{}');
    CREATE INDEX IF NOT EXISTS foods_bc ON foods(barcode);
    CREATE TABLE IF NOT EXISTS entries(id TEXT PRIMARY KEY, date TEXT, meal TEXT, foodId TEXT, name TEXT, qty REAL, unit TEXT, kcal REAL, p REAL, c REAL, f REAL, type TEXT, est INTEGER);
    CREATE INDEX IF NOT EXISTS entries_date ON entries(date);
    CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY, v TEXT);
    CREATE TABLE IF NOT EXISTS workouts(id TEXT PRIMARY KEY, date TEXT, kind TEXT, note TEXT, data TEXT);
    CREATE INDEX IF NOT EXISTS workouts_date ON workouts(date);
  `);
  /* Migrazione per i telefoni che hanno già la versione precedente. */
  const cols = (await d.getAllAsync<{ name: string }>("PRAGMA table_info(foods)")).map(c => c.name);
  if (!cols.includes("category")) await addCol(d, "ALTER TABLE foods ADD COLUMN category TEXT DEFAULT 'Altro'");
  if (!cols.includes("pinned")) await addCol(d, "ALTER TABLE foods ADD COLUMN pinned INTEGER DEFAULT 0");
  if (!cols.includes("uses")) await addCol(d, "ALTER TABLE foods ADD COLUMN uses TEXT DEFAULT '{}'");
  if (!cols.includes("salt")) await addCol(d, "ALTER TABLE foods ADD COLUMN salt REAL");
  const ecols = (await d.getAllAsync<{ name: string }>("PRAGMA table_info(entries)")).map(c => c.name);
  if (!ecols.includes("salt")) await addCol(d, "ALTER TABLE entries ADD COLUMN salt REAL");
  _db = d; return d;
}
const rowFood = (r: any): Food => ({
  ...r, estimated: !!r.estimated, pinned: !!r.pinned, category: r.category || "Altro",
  uses: (() => { try { return JSON.parse(r.uses || "{}"); } catch { return {}; } })(),
});
const rowEntry = (r: any): Entry => ({ ...r, est: !!r.est });

export async function listFoods(): Promise<Food[]> {
  return (await (await db()).getAllAsync("SELECT * FROM foods ORDER BY name COLLATE NOCASE")).map(rowFood);
}
export async function foodByBarcode(code: string): Promise<Food | null> {
  const r = await (await db()).getFirstAsync("SELECT * FROM foods WHERE barcode = ?", code);
  return r ? rowFood(r) : null;
}
export async function saveFood(x: Food) {
  await (await db()).runAsync(
    "INSERT OR REPLACE INTO foods(id,name,unit,base,kcal,p,c,f,kind,barcode,estimated,category,pinned,uses,salt) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    x.id, x.name, x.unit, x.base, x.kcal, x.p, x.c, x.f, x.kind, x.barcode ?? null, x.estimated ? 1 : 0, x.category, x.pinned ? 1 : 0, JSON.stringify(x.uses || {}), x.salt ?? null);
}
/* Le voci del diario sono copie complete: restano anche senza il loro alimento. */
export async function deleteFood(id: string) { await (await db()).runAsync("DELETE FROM foods WHERE id = ?", id); }
/* Unisce due alimenti: `drop` sparisce, le sue voci e i pasti tipo passano a `keep` con i valori già registrati. */
export async function mergeFoods(keep: Food, drop: Food): Promise<Food> {
  const d = await db(), f = mergedFood(keep, drop);
  await d.withTransactionAsync(async () => {
    await d.runAsync("UPDATE entries SET foodId = ? WHERE foodId = ?", keep.id, drop.id);
    const tp = await getTemplates();
    if (tp.some(t => t.items.some(i => i.foodId === drop.id))) await saveTemplates(tp.map(t => ({ ...t, items: t.items.map(i => (i.foodId === drop.id ? { ...i, foodId: keep.id } : i)) })));
    await saveFood(f);
    await d.runAsync("DELETE FROM foods WHERE id = ?", drop.id);
  });
  return f;
}
/* Trasforma le voci di un pasto (o di un pasto tipo) in un solo alimento: 1 porzione = tutto il pasto, una parte si registra con una frazione (es. 3/8). */
export function foodFromItems(name: string, items: { kcal: number; p: number; c: number; f: number; salt?: number | null; est?: boolean }[], id?: string): Food {
  const sum = (k: "kcal" | "p" | "c" | "f") => Math.round(items.reduce((a, x) => a + x[k], 0) * 10) / 10;
  const allSalt = items.length > 0 && items.every(x => x.salt != null);
  return { id: id || uid(), name: name.trim(), unit: "porzione", base: 1, kcal: sum("kcal"), p: sum("p"), c: sum("c"), f: sum("f"), kind: "food", barcode: null, estimated: items.some(x => x.est), salt: allSalt ? Math.round(items.reduce((a, x) => a + (x.salt || 0), 0) * 100) / 100 : null, category: "Altro", pinned: false, uses: {} };
}
/* Statistiche d'uso dalle voci registrate nell'app: per pasto, ultima volta e ultima quantità. */
export async function usageStats() {
  const d = await db();
  const perMeal = await d.getAllAsync<{ foodId: string; meal: string; n: number }>(
    "SELECT foodId, meal, COUNT(*) n FROM entries WHERE foodId IS NOT NULL GROUP BY foodId, meal");
  const last = await d.getAllAsync<{ foodId: string; qty: number; unit: string; r: number }>(
    "SELECT foodId, qty, unit, rowid r FROM entries WHERE foodId IS NOT NULL AND rowid IN (SELECT MAX(rowid) FROM entries WHERE foodId IS NOT NULL GROUP BY foodId)");
  return { perMeal, last };
}

export async function dayEntries(date: string): Promise<Entry[]> {
  return (await (await db()).getAllAsync("SELECT * FROM entries WHERE date = ? ORDER BY rowid", date)).map(rowEntry);
}
export async function addEntry(e: Entry) {
  await (await db()).runAsync(
    "INSERT INTO entries(id,date,meal,foodId,name,qty,unit,kcal,p,c,f,type,est,salt) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    e.id, e.date, e.meal, e.foodId, e.name, e.qty, e.unit, e.kcal, e.p, e.c, e.f, e.type, e.est ? 1 : 0, e.salt ?? null);
}
export async function deleteEntry(id: string) { await (await db()).runAsync("DELETE FROM entries WHERE id = ?", id); }
export async function dayTotalsRange(from: string, to: string) {
  return (await db()).getAllAsync<{ date: string; kcal: number; p: number }>(
    "SELECT date, SUM(kcal) kcal, SUM(p) p FROM entries WHERE date BETWEEN ? AND ? AND type != 'recupero' GROUP BY date", from, to);
}

/* Impostazioni rovinate (date inesistenti, numeri mancanti) da vecchi salvataggi o backup: tornano al valore di partenza, così il target non diventa NaN. */
function cleanSettings(s: Settings): Settings {
  const o: any = { ...s }, def: any = DEFAULTS;
  for (const k of Object.keys(def)) if (typeof def[k] === "number" && !Number.isFinite(o[k])) o[k] = def[k];
  for (const k of ["adaptFrom", "recoveryEnd", "sheetRow0Date"]) if (o[k] !== "" && !isYmd(o[k])) o[k] = def[k];
  const plan = (Array.isArray(o.plan) ? o.plan : []).filter((x: any) => x && isYmd(x.from) && Number.isFinite(x.real) && x.real > 0);
  o.plan = plan.length ? plan : def.plan;
  if (o.maint !== undefined) o.maint = cleanMaint(o.maint);
  return o;
}
export async function getSettings(): Promise<Settings> {
  const r = await (await db()).getFirstAsync<{ v: string }>("SELECT v FROM kv WHERE k = 'settings'");
  if (!r) return DEFAULTS;
  let s = cleanSettings({ ...DEFAULTS, ...JSON.parse(r.v) });
  // Migrazione unica: chi aveva già un inizio del percorso (arrivato da un backup) riparte da PATH0, conto degli extra compreso.
  if (!(await kvGet("plan_v4"))) { if (s.sheetRow0Date) s = { ...s, sheetRow0Date: PATH0, adaptFrom: PATH0, adaptCap: 100 }; await setSettings(s); }
  return s;
}
export async function setSettings(s: Settings) {
  await (await db()).runAsync("INSERT OR REPLACE INTO kv(k,v) VALUES('settings',?)", JSON.stringify(s));
  await kvSet("plan_v4", "1");
}
/* La chiave API sta nel Keychain/Keystore, non nel database. */
export const getApiKey = () => SecureStore.getItemAsync("anthropic_key");
export const setApiKey = (k: string) => k ? SecureStore.setItemAsync("anthropic_key", k) : SecureStore.deleteItemAsync("anthropic_key");

export async function updateEntry(e: Entry) {
  await (await db()).runAsync("UPDATE entries SET meal=?, qty=?, kcal=?, p=?, c=?, f=?, salt=? WHERE id=?", e.meal, e.qty, e.kcal, e.p, e.c, e.f, e.salt ?? null, e.id);
}
export async function rangeEntries(from: string, to: string): Promise<Entry[]> {
  return (await (await db()).getAllAsync("SELECT * FROM entries WHERE date BETWEEN ? AND ? ORDER BY date, rowid", from, to)).map(rowEntry);
}
export async function kvGet(k: string): Promise<string | null> {
  const r = await (await db()).getFirstAsync<{ v: string }>("SELECT v FROM kv WHERE k = ?", k);
  return r ? r.v : null;
}
export async function kvSet(k: string, v: string) { await (await db()).runAsync("INSERT OR REPLACE INTO kv(k,v) VALUES(?,?)", k, v); }

export async function getTemplates(): Promise<Template[]> {
  try { return JSON.parse((await kvGet("templates")) || "[]"); } catch { return []; }
}
/* Esercizi rinominati: lo storico salvato col vecchio nome si legge col nuovo. */
const EX_RENAME: Record<string, string> = { "T-Bar / Row": "T-Bar", "Chest press (blu)": "Chest press inclinata (blu)", "Chest press inclinata": "Chest press inclinata (blu)" };
const exName = (n: string) => EX_RENAME[n] || n;
export async function listWorkouts(): Promise<Workout[]> {
  const rows = await (await db()).getAllAsync<any>("SELECT * FROM workouts ORDER BY date, rowid");
  return rows.map(r => { let d: any = {}; try { d = JSON.parse(r.data || "{}"); } catch {} return { id: r.id, date: r.date, kind: r.kind, note: r.note || "", sets: (d.sets || []).map((x: any) => ({ ...x, ex: exName(x.ex) })), skipped: (d.skipped || []).map(exName), ...(d.min > 0 ? { min: Number(d.min) } : {}) }; });
}
export async function saveWorkout(w: Workout) {
  await (await db()).runAsync("INSERT OR REPLACE INTO workouts(id,date,kind,note,data) VALUES(?,?,?,?,?)", w.id, w.date, w.kind, w.note, JSON.stringify({ sets: w.sets, skipped: w.skipped, min: w.min }));
}
export async function deleteWorkout(id: string) { await (await db()).runAsync("DELETE FROM workouts WHERE id = ?", id); }
export async function getBody(): Promise<Body[]> { try { return (JSON.parse((await kvGet("body")) || "[]") as Body[]).sort((a, b) => a.date.localeCompare(b.date)); } catch { return []; } }
/* Integratori: elenco (nome + giorno da cui contano) e spunte giornaliere, salvati nella tabella kv. */
export type Supp = { name: string; from: string };
export const DEFAULT_SUPPS: Supp[] = [];
export async function getSupps(): Promise<Supp[]> { try { const r = await kvGet("supps"); if (r) return JSON.parse(r) as Supp[]; } catch {} return DEFAULT_SUPPS; }
export const saveSupps = (a: Supp[]) => kvSet("supps", JSON.stringify(a));
export async function takenOn(date: string): Promise<string[]> { try { return JSON.parse((await kvGet("supp:" + date)) || "[]") as string[]; } catch { return []; } }
export const setTaken = (date: string, names: string[]) => kvSet("supp:" + date, JSON.stringify(names));
export async function saltAdded(date: string): Promise<number> { const v = Number(await kvGet("salt:" + date)); return isFinite(v) && v > 0 ? v : 0; }
export const setSaltAdded = (date: string, g: number) => kvSet("salt:" + date, String(Math.max(0, Math.round(g * 10) / 10)));
export async function saltAddedRange(dates: string[]): Promise<Record<string, number>> { const o: Record<string, number> = {}; for (const d of dates) o[d] = await saltAdded(d); return o; }
async function saltDays(): Promise<Record<string, number>> { const rows = await (await db()).getAllAsync<{ k: string; v: string }>("SELECT k, v FROM kv WHERE k LIKE 'salt:%'"); const o: Record<string, number> = {}; for (const r of rows) { const n = Number(r.v); if (n > 0) o[r.k.slice(5)] = n; } return o; }
export async function takenRange(dates: string[]): Promise<Record<string, string[]>> { const o: Record<string, string[]> = {}; for (const d of dates) o[d] = await takenOn(d); return o; }
async function suppDays(): Promise<Record<string, string[]>> { const rows = await (await db()).getAllAsync<{ k: string; v: string }>("SELECT k, v FROM kv WHERE k LIKE 'supp:%'"); const o: Record<string, string[]> = {}; for (const r of rows) { try { o[r.k.slice(5)] = JSON.parse(r.v); } catch {} } return o; }

/* Esami del sangue: una riga per data con i valori inseriti. */
export type Lab = { id: string; date: string; note: string; v: Record<string, number> };
export async function getLabs(): Promise<Lab[]> { try { return (JSON.parse((await kvGet("labs")) || "[]") as Lab[]).sort((a, b) => a.date.localeCompare(b.date)); } catch { return []; } }
export const saveLabs = (l: Lab[]) => kvSet("labs", JSON.stringify(l));

export const saveBody = (b: Body[]) => kvSet("body", JSON.stringify(b));
export const saveTemplates = (t: Template[]) => kvSet("templates", JSON.stringify(t));

/* Backup completo (alimenti, voci, pasti tipo, impostazioni). L'indirizzo e il token del foglio e la chiave API restano fuori. */
export async function exportAll(): Promise<string> {
  const d = await db();
  const foods = await listFoods();
  const entries = (await d.getAllAsync("SELECT * FROM entries ORDER BY date, rowid")).map(rowEntry);
  const { sheetUrl, sheetToken, ...settings } = await getSettings();
  return JSON.stringify({ app: "diario-cut", version: 1, planV: 4, exportedAt: new Date().toISOString(), settings, templates: await getTemplates(), foods, entries, workouts: await listWorkouts(), body: await getBody(), supps: await getSupps(), suppDays: await suppDays(), saltDays: await saltDays(), labs: await getLabs(), planSel: await kvGet("plan_sel"), draft: await kvGet("workout_draft"), freeMeal: await kvGet("free_meal") });
}
export async function importAll(json: string): Promise<{ foods: number; entries: number; templates: number }> {
  let o: any;
  try { o = JSON.parse(json); } catch { throw new Error("Il testo negli appunti non è un backup valido."); }
  if (!o || o.app !== "diario-cut" || !Array.isArray(o.foods) || !Array.isArray(o.entries)) throw new Error("Questo non sembra un backup di Diario CUT.");
  const d = await db();
  await d.withTransactionAsync(async () => {
    for (const f of o.foods) await saveFood({ ...f, uses: f.uses || {}, category: f.category || "Altro", pinned: !!f.pinned, estimated: !!f.estimated });
    for (const e of o.entries) await d.runAsync(
      "INSERT OR REPLACE INTO entries(id,date,meal,foodId,name,qty,unit,kcal,p,c,f,type,est,salt) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
      e.id, e.date, e.meal, e.foodId ?? null, e.name, e.qty, e.unit, e.kcal, e.p, e.c, e.f, e.type, e.est ? 1 : 0, e.salt ?? null);
  if (Array.isArray(o.body)) { const cur = await getBody(); const ids = new Set(cur.map(x => x.id)); await saveBody([...cur, ...o.body.filter((x: Body) => !ids.has(x.id))]); }
  if (Array.isArray(o.labs)) { const cur = await getLabs(); const ids = new Set(cur.map(x => x.id)); await saveLabs([...cur, ...o.labs.filter((x: Lab) => !ids.has(x.id))]); }
  if (Array.isArray(o.supps)) { const cur = await getSupps(); const names = new Set(cur.map(x => x.name)); await saveSupps([...cur, ...o.supps.filter((x: Supp) => !names.has(x.name))]); }
  if (o.saltDays && typeof o.saltDays === "object") for (const day of Object.keys(o.saltDays)) { if (!(await saltAdded(day))) await setSaltAdded(day, Number(o.saltDays[day]) || 0); }
  if (o.suppDays && typeof o.suppDays === "object") for (const day of Object.keys(o.suppDays)) { const cur = await takenOn(day); await setTaken(day, Array.from(new Set([...cur, ...o.suppDays[day]]))); }
  if (Array.isArray(o.workouts)) for (const w of o.workouts) await saveWorkout({ id: w.id, date: w.date, kind: w.kind, note: w.note || "", sets: w.sets || [], skipped: w.skipped || [], ...(Number.isFinite(w.min) && w.min > 0 ? { min: w.min } : {}) });
  if (typeof o.planSel === "string") await kvSet("plan_sel", o.planSel); // scheda di allenamento scelta
  const wkOf = (v: unknown): string => { try { return JSON.parse(String(v || "null"))?.week || ""; } catch { return ""; } };
  if (wkOf(o.freeMeal) && wkOf(o.freeMeal) >= wkOf(await kvGet("free_meal"))) await kvSet("free_meal", o.freeMeal); // pasto libero: uno di una settimana vecchia non cancella quello attuale
  if (typeof o.draft === "string" && o.draft && !(await kvGet("workout_draft"))) await kvSet("workout_draft", o.draft); // seduta in corso, se qui non ce n'è un'altra
  if (Array.isArray(o.templates) && o.templates.length) {
    const have = await getTemplates(); const ids = new Set(have.map(x => x.id));
    await saveTemplates([...have, ...o.templates.filter((x: Template) => !ids.has(x.id))]);
  }
  /* I backup di prima (planV < 4 o assente) hanno il vecchio inizio del percorso: inizio, conto degli extra e tetto restano quelli attuali; su un'app vuota valgono come nella migrazione. */
  if (o.settings) { const cur = await getSettings(); await setSettings({ ...cur, ...o.settings, ...(o.planV >= 4 ? {} : cur.sheetRow0Date ? { sheetRow0Date: cur.sheetRow0Date, adaptFrom: cur.adaptFrom, adaptCap: cur.adaptCap } : o.settings.sheetRow0Date ? { sheetRow0Date: PATH0, adaptFrom: PATH0, adaptCap: 100 } : {}), sheetUrl: cur.sheetUrl, sheetToken: cur.sheetToken }); }
  });
  return { foods: o.foods.length, entries: o.entries.length, templates: Array.isArray(o.templates) ? o.templates.length : 0 };
}

/* Totali giornalieri (alimenti + stime, senza il recupero virtuale) per i grafici. */
export async function dayMacros(from: string, to: string) {
  return (await db()).getAllAsync<{ date: string; kcal: number; p: number; c: number; f: number }>(
    "SELECT date, SUM(kcal) kcal, SUM(p) p, SUM(c) c, SUM(f) f FROM entries WHERE date BETWEEN ? AND ? AND type != 'recupero' GROUP BY date", from, to);
}
