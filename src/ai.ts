import { getLang } from "./lang";
import { getApiKey } from "./db";
/* Lettura etichette e stima ingredienti con Claude. La chiave API è dell'utente, nel Keychain. */
const MODEL = "claude-sonnet-5-5";
export interface Per100 { kcal: number | null; p: number | null; c: number | null; f: number | null }
export interface PlateResult { nome: string; voci: { nome: string; grammi: number; kcal: number }[]; kcal: number; p: number; c: number; f: number; range: [number, number] | null; prudente: number; fattori: string[]; ipotesi: string; affidabilita: string }
export interface AiResult {
  per100: Per100; note: string; range?: [number, number]; reliability?: string; ingredients?: string[];
}
const LABEL = `La foto mostra la tabella nutrizionale di un alimento confezionato. Leggi i valori e riportali PER 100 g (o 100 ml). Se la tabella è solo per porzione, converti per 100 g usando il peso della porzione indicato. Usa le kcal, non i kJ. p = proteine, c = carboidrati totali, f = grassi totali. Non inventare: se un valore non si legge, mettilo a null. Rispondi solo con JSON: {"per100":{"kcal":0,"p":0,"c":0,"f":0},"note":"una riga in italiano, vuota se tutto chiaro"}`;
const ING = `La foto mostra l'elenco ingredienti di un prodotto senza tabella nutrizionale (ad esempio pane fresco o gastronomia). Stima i valori PER 100 g del prodotto finito. Regole: gli ingredienti sono in ordine decrescente di peso; usa le percentuali o i grammi dichiarati se ci sono; parti dalle composizioni di riferimento note (tabelle CREA/INRAN e USDA) per ogni ingrediente; tieni conto di cottura e acqua del prodotto finito. Non inventare dati precisi: dai un valore centrale e un intervallo realistico per le kcal. Rispondi solo con JSON: {"per100":{"kcal":0,"p":0,"c":0,"f":0},"range_kcal":[0,0],"ingredienti":["..."],"note":"una o due righe in italiano sulle ipotesi fatte","affidabilita":"alta|media|bassa"}`;

const PLATE = `La foto mostra un piatto o un pasto. Stima calorie e macro di tutto ciò che si vede. Regole: 1) elenca ogni componente; 2) stima il peso di ciascuno confrontandolo con gli oggetti nella foto (piatto, posate, bicchieri, bacchette, altri cibi) e dichiara l'ipotesi usata; 3) usa valori di riferimento (CREA/USDA) distinguendo crudo e cotto; 4) dai il valore centrale, un intervallo realistico e un valore prudente (un po' generoso) da registrare; per buffet e cene fuori stima largo; 5) indica i 2-3 fattori che spostano di più il totale (olio, grasso della carne, condimenti, salse). Rispondi solo con JSON: {"nome":"nome breve del piatto","voci":[{"nome":"","grammi":0,"kcal":0}],"totale":{"kcal":0,"p":0,"c":0,"f":0},"range_kcal":[0,0],"prudente_kcal":0,"fattori":["",""],"ipotesi":"una o due righe in italiano","affidabilita":"alta|media|bassa"}`;

async function askJson(prompt: string, base64Jpeg: string, maxTokens = 800): Promise<any> {
  const key = await getApiKey();
  if (!key) throw new Error("Manca la chiave API: inseriscila in Impostazioni.");
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" },
    body: JSON.stringify({
      model: MODEL, max_tokens: maxTokens,
      messages: [{ role: "user", content: [
        { type: "image", source: { type: "base64", media_type: "image/jpeg", data: base64Jpeg } },
        { type: "text", text: prompt + (getLang() === "en" ? "\nWrite every free-text field (nome, note, ipotesi, fattori, ingredienti) in English." : "") },
      ] }],
    }),
  });
  if (r.status === 401) throw new Error("Chiave API non valida.");
  if (r.status === 429) throw new Error("Troppe richieste: riprova tra un minuto.");
  if (!r.ok) throw new Error("Analisi non riuscita (" + r.status + ").");
  const j = await r.json();
  const text: string = (j.content || []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("");
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) throw new Error("Non sono riuscito a leggere la foto. Riprova più vicino e senza riflessi.");
  try { return JSON.parse(m[0]); } catch { throw new Error("Risposta non leggibile. Riprova."); }
}
const n = (x: any) => (typeof x === "number" && isFinite(x) ? x : null);

export async function analyze(kind: "label" | "ingredients", base64Jpeg: string): Promise<AiResult> {
  const o = await askJson(kind === "label" ? LABEL : ING, base64Jpeg);
  const v = o.per100 || {};
  return {
    per100: { kcal: n(v.kcal), p: n(v.p), c: n(v.c), f: n(v.f) },
    note: o.note || "",
    range: Array.isArray(o.range_kcal) && o.range_kcal.length === 2 ? [o.range_kcal[0], o.range_kcal[1]] : undefined,
    reliability: o.affidabilita, ingredients: o.ingredienti,
  };
}
export async function analyzePlate(base64Jpeg: string): Promise<PlateResult> {
  const o = await askJson(PLATE, base64Jpeg, 1200);
  const t = o.totale || {};
  const kcal = n(t.kcal);
  if (kcal == null || kcal <= 0) throw new Error("Non riesco a stimare questo piatto: riprova con una foto più chiara.");
  return {
    nome: String(o.nome || "piatto"), kcal, p: n(t.p) ?? 0, c: n(t.c) ?? 0, f: n(t.f) ?? 0,
    voci: Array.isArray(o.voci) ? o.voci.map((x: any) => ({ nome: String(x.nome || ""), grammi: n(x.grammi) ?? 0, kcal: n(x.kcal) ?? 0 })) : [],
    range: Array.isArray(o.range_kcal) && o.range_kcal.length === 2 ? [o.range_kcal[0], o.range_kcal[1]] : null,
    prudente: n(o.prudente_kcal) ?? kcal, fattori: Array.isArray(o.fattori) ? o.fattori.map(String) : [],
    ipotesi: String(o.ipotesi || ""), affidabilita: String(o.affidabilita || "media"),
  };
}
