import { Entry } from "./types";

/* Stima del sale (g di sale per 100 g di alimento, valori medi approssimativi da etichette e tabelle: salumi, formaggi, pane e prodotti
   confezionati variano molto da marca a marca). Una voce conta come un solo alimento, riconosciuto dal nome.
   Il sale aggiunto in cottura o a tavola non si legge dalle voci: si segna a parte con il contatore. */
export const SALT_LIMIT = 5; // g/giorno, soglia OMS per gli adulti
const T: [RegExp, number][] = [
  // valori medi ricavati da etichette di prodotti comuni
  [/teriyaki/, 9.4], [/crich|crackers salati|cracker salat/, 5.8], [/magretti/, 2.5], [/certossa|cracker|tuc/, 1.8], [/gnocch/, 0.9],
  [/prosciutto crudo|speck|culatello/, 5.5], [/prosciutto cotto|prosciutto/, 1.7], [/tagliata/, 1.5], [/straccett/, 0.1],
  [/american sandwich|sandwich/, 1.4], [/pane per hamburger|hamburger con semi/, 1.35], [/focaccia/, 1.7], [/fette biscottate/, 1.4],
  [/pizza proteica|pizza/, 1.45], [/biraghi/, 1.8], [/albume|vita albume/, 0.4], [/whey/, 0.9], [/philadelphia/, 0.7], [/mozzarella high protein/, 0.5],
  [/acciug|alic[ie]/, 8], [/salsa di soia|soia sauce|tamari/, 14], [/dado/, 40], [/olive/, 3.5], [/capperi/, 8],
  [/prosciutto crudo|speck|culatello|pancetta|guanciale/, 5], [/bresaola/, 3.5], [/salame|salsiccia|nduja|coppa/, 4.5],
  [/prosciutto|mortadella|wurstel|arrosto di|fesa di|petto di tacchino affettato/, 2.2],
  [/pecorino|feta|gorgonzola|roquefort/, 3.2], [/parmigian|grana/, 1.7], [/provol|scamorz|asiago|fontina|emmental|formagg|taleggio|stracchino/, 1.8],
  [/mozzarell|burrata/, 0.6], [/philadelphia|spalmabil/, 1], [/ricott|fiocchi di latte|quark/, 0.3], [/skyr|yogurt|iogurt|kefir|\blatte\b/, 0.1],
  [/tonno/, 1], [/salmone affumicato|affumicat/, 3.2], [/baccal|stoccafisso/, 2.5], [/gambero|gamberi|cozz|vongol|polpo|calamar/, 0.8],
  [/pesce|branzin|orata|spigola|merluzz|nasello|sogliola|trot|salmon/, 0.25],
  [/pollo|tacchino|manzo|vitello|maiale|bistecca|hamburger|macinato|tagliata|agnello/, 0.15], [/\buov|frittat|omelet/, 0.4],
  [/grissin|cracker|taralli|pane carasau|schiacciata/, 1.8], [/focaccia|piadina/, 1.6], [/pizza/, 1.4], [/fette biscottate/, 0.8],
  [/pane|panino|pancarr|bruschett|tramezzin/, 1.2], [/hummus/, 1.2], [/pesto/, 3], [/maionese/, 1.5], [/ketchup|senape/, 2], [/sugo|passata|pelati|ragu|ragù/, 0.8],
  [/zuppa|minestron|brodo|vellutata/, 0.6], [/legumi in scatola|ceci|fagiol|lenticch|piselli/, 0.6], [/tofu/, 0.05], [/patatine|chips|snack salat|popcorn/, 1.6],
  [/arachid.*sal|pistacchi.*sal|noci.*sal|salat/, 1.2], [/barretta|proteic/, 0.5], [/cereali|corn flakes|muesli/, 0.3],
];

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/* Sale (g) per giorno: valore dell'etichetta se la voce lo ha, altrimenti stima dal nome; `coverage` = quota di kcal con un valore (di etichetta o stimato). */
export function saltFoods(ents: Entry[]): { byDay: Record<string, number>; coverage: number } {
  const byDay: Record<string, number> = {}; let all = 0, ok = 0;
  for (const e of ents) {
    if (e.type === "recupero" || e.type === "stima" || /^stima|^storico/i.test(e.name)) continue;
    all += e.kcal;
    if (e.salt != null) { byDay[e.date] = (byDay[e.date] || 0) + e.salt; ok += e.kcal; continue; }
    const row = T.find(r => r[0].test(norm(e.name)));
    if (!row) continue;
    const g = e.unit === "g" || e.unit === "ml" ? e.qty : 0;
    if (!(g > 0) || g > 1500) continue;
    byDay[e.date] = (byDay[e.date] || 0) + (row[1] * g) / 100; ok += e.kcal;
  }
  return { byDay, coverage: all > 0 ? ok / all : 0 };
}
