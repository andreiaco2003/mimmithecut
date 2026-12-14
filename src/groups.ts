import { Entry } from "./types";

/* Copertura per gruppi di alimenti: guarda i nomi delle voci registrate e segna in quali giorni compare ciascun gruppo.
   È un controllo grezzo ma onesto (non inventa quantità): serve a vedere cosa manca nella settimana. */
export type Group = { k: string; label: string; re: RegExp; goal?: number };

export const GROUPS: Group[] = [
  { k: "pesce", label: "Pesce grasso (omega-3)", goal: 2, re: /salmon|sgombr|sardin|acciug|alic[ie]|trot[ae]|aringa|tonno|pesce spada|pesce azzurro/ },
  { k: "legumi", label: "Legumi e soia", re: /legum|cec[ei]|fagiol|lenticch|pisell|\bfave\b|soia|edamame|tofu|tempeh|hummus|borlott|cannellin/ },
  { k: "frutta", label: "Frutta", re: /aranc|mandarin|clementin|limon|kiwi|fragol|mirtill|lampon|frutti di bosco|pompelm|ananas|\bmel[ae]\b|\bper[ae]\b|banan|frutta|\buva\b|pesca|albicocc|melone|anguria|cilieg|prugn/ },
  { k: "secca", label: "Frutta secca e semi", re: /noc[ei]\b|mandorl|nocciol|pistacch|anacard|arachid|\bsemi\b|chia|\blino\b|girasole|frutta secca|tahin/ },
  { k: "uova", label: "Uova", re: /\buov|frittat|omelet/ },
  { k: "latt", label: "Latticini (calcio)", re: /latte|yogurt|iogurt|formagg|parmigian|grana|mozzarell|ricott|skyr|kefir|pecorino|provol|scamorz|burrata|stracchin|quark/ },
  { k: "integ", label: "Cereali integrali", re: /integral|avena|farro|orzo|segale|quinoa|riso nero|riso rosso|saraceno|muesli/ },
];

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/* gruppo → giorno → presente */
export function coverage(ents: Entry[], days: string[]): Record<string, Record<string, boolean>> {
  const out: Record<string, Record<string, boolean>> = {};
  for (const g of GROUPS) { out[g.k] = {}; for (const d of days) out[g.k][d] = false; }
  const set = new Set(days);
  for (const e of ents) {
    if (e.type === "recupero" || !set.has(e.date)) continue;
    const n = norm(e.name);
    for (const g of GROUPS) if (g.re.test(n)) out[g.k][e.date] = true;
  }
  return out;
}
