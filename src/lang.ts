/* Lingua dell'app (stato condiviso, senza dipendenze: lo usano anche util e i moduli di calcolo). */
export type Lang = "it" | "en";
let lang: Lang = "it";
const subs = new Set<() => void>();
export const getLang = () => lang;
export const LOC = () => (lang === "en" ? "en-GB" : "it-IT");
export const subscribeLang = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export function setLangState(l: Lang) { if (l === lang) return; lang = l; subs.forEach(f => f()); }
/** Iniziali dei giorni: lunedì-domenica oppure domenica-sabato. */
export const weekLetters = (mondayFirst: boolean) => {
  const a = lang === "en" ? ["S", "M", "T", "W", "T", "F", "S"] : ["D", "L", "M", "M", "G", "V", "S"];
  return mondayFirst ? [...a.slice(1), a[0]] : a;
};
