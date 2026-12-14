/* Versione per il browser di expo-sqlite: SQLite compilato in WebAssembly (sql.js), salvato in IndexedDB. Stesse funzioni usate dall'app. */
import initSqlJs from "sql.js/dist/sql-wasm-browser.js";
import wasmB64 from "./wasm";

const DB_NAME = "mimmithecut", STORE = "db", KEY = "diario.db";
const idb = (): Promise<IDBDatabase> => new Promise((res, rej) => { const r = indexedDB.open(DB_NAME, 1); r.onupgradeneeded = () => r.result.createObjectStore(STORE); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const idbGet = async (): Promise<Uint8Array | null> => { const d = await idb(); return new Promise((res, rej) => { const q = d.transaction(STORE).objectStore(STORE).get(KEY); q.onsuccess = () => res((q.result as Uint8Array) || null); q.onerror = () => rej(q.error); }); };
const idbSet = async (v: Uint8Array) => { const d = await idb(); return new Promise<void>((res, rej) => { const t = d.transaction(STORE, "readwrite"); t.objectStore(STORE).put(v, KEY); t.oncomplete = () => res(); t.onerror = () => rej(t.error); }); };
const unb64 = (s: string) => { const b = atob(s); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };

function args(a: any[]): any[] | Record<string, any> {
  if (a.length === 1 && Array.isArray(a[0])) return a[0];
  if (a.length === 1 && a[0] && typeof a[0] === "object") return a[0];
  return a;
}

export class SQLiteDatabase {
  private timer: any = null;
  constructor(private db: any) {}
  private save() { clearTimeout(this.timer); this.timer = setTimeout(() => { try { idbSet(this.db.export()); } catch {} }, 400); }
  async execAsync(sql: string) { this.db.exec(sql); this.save(); }
  async runAsync(sql: string, ...p: any[]) {
    this.db.run(sql, args(p) as any); this.save();
    const ch = this.db.getRowsModified();
    return { changes: ch, lastInsertRowId: 0 };
  }
  async getAllAsync<T = any>(sql: string, ...p: any[]): Promise<T[]> {
    const st = this.db.prepare(sql); const out: T[] = [];
    try { const a = args(p); if (Array.isArray(a) ? a.length : Object.keys(a).length) st.bind(a); while (st.step()) out.push(st.getAsObject() as T); } finally { st.free(); }
    return out;
  }
  async getFirstAsync<T = any>(sql: string, ...p: any[]): Promise<T | null> { return (await this.getAllAsync<T>(sql, ...p))[0] ?? null; }
  async withTransactionAsync(fn: () => Promise<void>) {
    this.db.exec("BEGIN");
    try { await fn(); this.db.exec("COMMIT"); } catch (e) { try { this.db.exec("ROLLBACK"); } catch {} throw e; }
    this.save();
  }
}

export async function openDatabaseAsync(_name: string): Promise<SQLiteDatabase> {
  const SQL = await initSqlJs({ wasmBinary: unb64(wasmB64) });
  let saved: Uint8Array | null = null;
  try { saved = await idbGet(); } catch {}
  return new SQLiteDatabase(saved ? new SQL.Database(saved) : new SQL.Database());
}
