import React, { useSyncExternalStore } from "react";
import { Alert as RNAlert, Text as RNText, TextInput as RNTextInput, TextInputProps, TextProps } from "react-native";
import { kvGet, kvSet } from "./db";
import { EN } from "./en";
import { getLang, Lang, setLangState, subscribeLang } from "./lang";

/* Traduzione al volo: il testo italiano scritto nel codice è la chiave. I segnaposto {} sono le parti variabili (numeri, nomi…).
   Tutti i Text, i placeholder dei campi e gli avvisi passano da qui: in italiano non cambia nulla. */
type T = { re: RegExp; en: string };
const templates: T[] = Object.keys(EN).filter(k => k.includes("{}")).sort((a, b) => b.length - a.length)
  .map(k => ({ re: new RegExp("^" + k.split("{}").map(p => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("(.*?)") + "$"), en: EN[k] }));
const cache = new Map<string, string>();

function exact(core: string): string | null {
  const ex = EN[core];
  if (ex !== undefined && !core.includes("{}")) return ex;
  for (const t of templates) {
    const m = t.re.exec(core);
    if (m) { let i = 1; return t.en.replace(/\{\}/g, () => { const c = m[i++] ?? ""; return c.length > 1 ? tr1(c) : c; }); }
  }
  return null;
}
/* Prova il testo così com'è e poi con varianti tolleranti: punto/due punti finale, elenco puntato, numero iniziale. */
function one(core: string): string | null {
  const r = exact(core); if (r != null) return r;
  let m = /^([•·▲▬▼○●★☆⚡↺⇄▥\-–−+]\s+)([\s\S]+)$/.exec(core);
  if (m) { const x = one(m[2]); if (x != null) return m[1] + x; }
  m = /^([\s\S]*?)([.:;!?…]+)$/.exec(core);
  if (m && m[1]) { const x = one(m[1]); if (x != null) return x + m[2]; }
  m = /^(\d[\d.,]*\s+)([\s\S]+)$/.exec(core);
  if (m) { const x = one(m[2]); if (x != null) return m[1] + x; }
  return null;
}
function tr1(s: string): string {
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s)!; const core = m[2];
  if (!core) return s;
  let r = one(core);
  if (r == null) {
    // frasi attaccate: traduci ogni frase o segmento " · " per conto suo
    const parts = core.split(/(?<=[.!?])\s+|\s·\s/);
    if (parts.length > 1) {
      const seps = core.match(/(?<=[.!?])\s+|\s·\s/g) || [];
      let any = false;
      const out = parts.map(p => { const x = one(p.trim()); if (x != null) { any = true; return x; } return p; });
      if (any) r = out.reduce((a, p, i) => a + p + (seps[i] ?? ""), "");
    }
  }
  return m[1] + (r ?? core) + m[3];
}
export function tr(s: string): string {
  if (getLang() !== "en" || !s) return s;
  let v = cache.get(s);
  if (v === undefined) { v = tr1(s); if (cache.size > 4000) cache.clear(); cache.set(s, v); }
  return v;
}
const prim = (x: any) => x == null || typeof x === "boolean" || typeof x === "string" || typeof x === "number";
function trChildren(ch: any): any {
  if (getLang() !== "en") return ch;
  if (typeof ch === "string") return tr(ch);
  if (!Array.isArray(ch)) return ch;
  if (ch.every(prim)) return tr(ch.map(x => (x == null || typeof x === "boolean" ? "" : String(x))).join(""));
  const out: any[] = []; let run: any[] = [];
  const flush = () => { if (run.length) { out.push(tr(run.map(x => (x == null || typeof x === "boolean" ? "" : String(x))).join(""))); run = []; } };
  for (const x of ch) { if (prim(x)) run.push(x); else { flush(); out.push(x); } }
  flush();
  return out;
}
const useLang = () => useSyncExternalStore(subscribeLang, getLang, getLang);

export const Text = React.forwardRef<any, TextProps>((p, ref) => { useLang(); return <RNText ref={ref} {...p}>{trChildren(p.children)}</RNText>; });
export const TextInput = React.forwardRef<any, TextInputProps>((p, ref) => { useLang(); return <RNTextInput ref={ref} {...p} placeholder={p.placeholder ? tr(p.placeholder) : p.placeholder} />; });
export const Alert = {
  alert: (title: string, message?: string, buttons?: any[], options?: any) =>
    RNAlert.alert(tr(title), message ? tr(message) : message, buttons?.map(b => (b && b.text ? { ...b, text: tr(b.text) } : b)), options),
};

export function useLangValue(): Lang { return useLang(); }
export async function loadLang() { try { const v = await kvGet("lang"); if (v === "en" || v === "it") setLangState(v); } catch {} }
export function setLang(l: Lang) { setLangState(l); kvSet("lang", l).catch(() => {}); }
