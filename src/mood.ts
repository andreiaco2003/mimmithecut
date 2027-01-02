/* Giudizio del giorno, dato da Mimmi. Mai punitivo: nessun rosso, nessun invito a compensare con digiuno o cardio.
   Un giorno alto si bilancia dentro la settimana; chi mangia troppo poco non riceve complimenti. */
export type Mood = "happy" | "good" | "meh" | "calm" | "sleepy" | "worried";
export interface MoodIn { eaten: number; target: number; prot: number; protMin: number; hour: number; isToday: boolean; hasItems: boolean; /** giorno di mantenimento: non si parla di cut */ maint?: boolean }
export interface MoodOut { mood: Mood; title: string; line: string }

export function moodFor(i: MoodIn): MoodOut {
  const { eaten, target, prot, protMin, hour, isToday, hasItems, maint } = i;
  const over = eaten - target;
  const protOk = prot >= protMin;
  const closed = !isToday || hour >= 21;

  if (!hasItems) {
    if (!isToday) return { mood: "sleepy", title: "Giorno senza dati", line: "Niente registrato: se mangiavi qualcosa, aggiungilo, altrimenti si salta." };
    if (hour < 11) return { mood: "sleepy", title: "Buongiorno!", line: "Quando fai colazione, registrala. Oggi hai " + Math.round(target) + " kcal." };
    return { mood: "meh", title: "Non vedo ancora nulla", line: "Segna quello che hai mangiato, anche gli extra: i numeri valgono solo se sono completi." };
  }

  if (closed) {
    if (eaten < 1700) return { mood: "worried", title: "Hai mangiato poco", line: "Sotto il necessario non è un bonus: il piano funziona se mangi quello che serve." };
    if (over <= 100 && protOk) return { mood: "happy", title: over <= 0 ? "Giornata perfetta!" : "Stai andando alla grande!", line: `Nel piano è ${Math.round(prot)} g di proteine. ${maint ? "Così si fa il mantenimento." : "Così si fa il cut."}` };
    if (over <= 100) return { mood: "good", title: "Kcal a posto", line: `Proteine un po' basse (${Math.round(prot)} su ${protMin}): domani aggiungi una fonte proteica in più.` };
    if (over <= 400) return { mood: "meh", title: "Si può fare di meglio…", line: `Sopra di ${Math.round(over)} kcal. Nessun dramma: si bilancia nella settimana, domani target normale.` };
    return { mood: "calm", title: "Giornata libera", line: `+${Math.round(over)} kcal. Un giorno non rovina ${maint ? "niente" : "il cut"}: niente digiuno, domani si riparte dal target.` };
  }

  // giornata in corso
  if (over > 400) return { mood: "calm", title: "Oggi è un giorno libero", line: "Hai superato il target di molto: ormai goditela, domani target normale, senza compensare." };
  if (over > 100) return { mood: "meh", title: "Sei già sopra", line: `+${Math.round(over)} kcal sul target di oggi: per cena resta leggero e punta sulle proteine.` };
  if (hour >= 17 && prot < protMin * 0.5) return { mood: "good", title: "Proteine indietro", line: `Ne hai ${Math.round(prot)} su ${protMin}: cena con una buona fonte proteica.` };
  const frac = Math.min(1, Math.max(0, (hour - 7) / 15)); // quota di giornata trascorsa, grezza
  if (eaten / target <= frac + 0.25) return { mood: "happy", title: "Stai andando alla grande!", line: `Hai ancora ${Math.round(target - eaten)} kcal per oggi.` };
  return { mood: "good", title: "Bene, tieni il ritmo", line: `Restano ${Math.round(target - eaten)} kcal: distribuiscile fra i pasti che mancano.` };
}

/* ——— Quadro generale: peso, kcal, proteine, allenamenti, passi ——— */
import type { Overview } from "./overview";
import { LOC } from "./lang";
import { STEPS_MIN } from "./score";
import { extraLifts } from "./workout";
export interface Tip { text: string; sev: 0 | 1 }
export interface WeekMood { level: 0 | 1 | 2 | null; headline: string; chips: { label: string; value: string; ok: boolean | null }[]; tips: Tip[] }

export function weekMood(o: Overview | null, s: { protMin: number; rateMin: number; rateMax: number; minTarget: number }, maint = false): WeekMood | null {
  if (!o) return null;
  const tips: Tip[] = [];
  const chips: WeekMood["chips"] = [];
  let bad = 0, warn = 0;
  const f1 = (n: number) => n.toLocaleString(LOC(), { maximumFractionDigits: 1 });
  const f2 = (n: number) => n.toLocaleString(LOC(), { maximumFractionDigits: 2 });

  // Peso: in mantenimento si mostra e basta, senza chiedere un calo
  if (maint) chips.push({ label: "Peso", value: o.rate == null ? "—" : Math.abs(o.rate) < 0.05 ? "stabile" : `${o.rate > 0 ? "−" : "+"}${f2(Math.abs(o.rate))}/sett`, ok: null });
  else if (o.rate == null) {
    chips.push({ label: "Peso", value: "—", ok: null });
    tips.push({ sev: 1, text: "Mi servono più pesate (almeno 3-4 a settimana in Salute) per dirti se il ritmo è giusto." });
  } else if (o.rate < 0.05) {
    bad++; chips.push({ label: "Peso", value: "fermo", ok: false });
    tips.push({ sev: 0, text: "Il peso è fermo da settimane. Prima di tagliare controlla che gli extra siano tutti loggati: spesso il problema è lì." });
  } else if (o.rate < s.rateMin) {
    warn++; chips.push({ label: "Peso", value: `−${f2(o.rate)}/sett`, ok: false });
    tips.push({ sev: 1, text: `Scendi di ${f2(o.rate)} kg/sett, sotto il ritmo di ${f1(s.rateMin)}-${f1(s.rateMax)}. Se le kcal sono in piano dai ancora 1-2 settimane; se resta così, ne parliamo col nutrizionista.` });
  } else if (o.rate <= s.rateMax + 0.1) {
    chips.push({ label: "Peso", value: `−${f2(o.rate)}/sett`, ok: true });
  } else {
    warn++; chips.push({ label: "Peso", value: `−${f2(o.rate)}/sett`, ok: false });
    tips.push({ sev: 1, text: `Scendi di ${f2(o.rate)} kg/sett: più veloce del previsto, attenzione a forza e muscolo. Non tagliare altro, anzi tieni le kcal del piano.` });
  }

  // Allenamenti: quanti ne chiede la scheda scelta
  const n = o.sessions7, g = o.sessGoal, nTxt = `${n} ${n === 1 ? "allenamento" : "allenamenti"}`, done = n >= g;
  chips.push({ label: "Allenamenti", value: extraLifts(n) ? `${n}, ${extraLifts(n)} in più` : `${n}/${g}`, ok: done });
  if (!done && n > 0 && n === g - 1) { warn++; tips.push({ sev: 1, text: `Hai fatto ${nTxt} negli ultimi 7 giorni: ne manca uno per il mantenimento del muscolo.` }); }
  else if (!done) { bad++; tips.push({ sev: 0, text: maint ? `Solo ${nTxt} in 7 giorni: i pesi servono a tenere il muscolo anche in mantenimento.` : `Solo ${nTxt} in 7 giorni: nel cut sono i pesi a dire al corpo di tenere il muscolo, non saltarli.` }); }

  // Kcal e proteine
  if (o.kAvg != null && o.loggedDays >= 3) {
    const d = o.kAvg - o.planAvg;
    if (d > 150) { warn++; chips.push({ label: "Kcal", value: `+${Math.round(d)}`, ok: false }); tips.push({ sev: 1, text: maint ? `Media a ${Math.round(o.kAvg)} kcal: ${Math.round(d)} sopra il target di questi giorni. Nessun dramma: basta segnare tutto.` : `Media a ${Math.round(o.kAvg)} kcal: ${Math.round(d)} sopra il piano. È da qui che dipende il ritmo del peso: guarda extra e fuori pasto.` }); }
    else if (o.kAvg < s.minTarget - 50) { bad++; chips.push({ label: "Kcal", value: String(Math.round(o.kAvg)), ok: false }); tips.push({ sev: 0, text: `Media a ${Math.round(o.kAvg)} kcal, sotto il minimo di ${s.minTarget}: mangiare troppo poco non è l'obiettivo, rischi muscolo ed energia.` }); }
    else chips.push({ label: "Kcal", value: d >= 0 ? `+${Math.round(d)}` : String(Math.round(d)), ok: true });
    if (o.pAvg != null && o.pAvg < s.protMin) { warn++; tips.push({ sev: 1, text: `Proteine in media ${Math.round(o.pAvg)} g, minimo ${s.protMin}: aggiungi una fonte proteica a colazione o a cena.` }); chips.push({ label: "Proteine", value: `${o.protDays}/${o.loggedDays} gg`, ok: false }); }
    else chips.push({ label: "Proteine", value: `${o.protDays}/${o.loggedDays} gg`, ok: o.protDays >= Math.ceil(o.loggedDays * 0.7) });
  }
  if (o.steps7 != null) {
    if (o.steps7 < STEPS_MIN) { warn++; chips.push({ label: "Passi", value: `${Math.round(o.steps7 / 100) / 10}k`, ok: false }); tips.push({ sev: 1, text: maint ? `Passi medi ${Math.round(o.steps7).toLocaleString(LOC())}: puntare a ~${STEPS_MIN.toLocaleString(LOC())} al giorno fa bene anche in mantenimento.` : `Passi medi ${Math.round(o.steps7).toLocaleString(LOC())}: puntare a ~${STEPS_MIN.toLocaleString(LOC())} al giorno è il modo più semplice di alzare il dispendio senza fame.` }); }
    else chips.push({ label: "Passi", value: `${Math.round(o.steps7 / 100) / 10}k`, ok: true });
  }

  // Senza un ritmo del peso (poche pesate nel percorso) il giudizio non peggiora.
  const level: 0 | 1 | 2 = bad >= 1 && (bad >= 2 || (!maint && o.rate != null && o.rate < 0.05)) ? 0 : bad + warn >= 2 ? 1 : bad + warn === 1 ? 1 : 2;
  tips.sort((a, b) => a.sev - b.sev);
  const headline = level === 2 ? "Il quadro generale è ottimo: continua così." : level === 1 ? "Quadro generale buono, con qualcosa da aggiustare." : "Il quadro generale chiede un aggiustamento.";
  return { level, headline, chips, tips };
}

/** Giudizio finale: il giorno conta, ma il quadro delle settimane pesa di più. */
export function combine(day: MoodOut, wk: WeekMood | null): MoodOut & { wk: WeekMood | null } {
  if (!wk || wk.level == null) return { ...day, wk };
  let { mood, title, line } = day;
  if (wk.level === 2 && (mood === "meh")) { mood = "good"; title = "Giornata sopra, ma la settimana regge"; }
  if (wk.level === 2 && mood === "calm") line += " Il quadro generale resta buono.";
  if (wk.level === 0 && mood === "happy") { mood = "good"; title = "Oggi bene, ma c'è da sistemare"; line = "La giornata è in piano, il quadro generale no: guarda qui sotto cosa aggiustare."; }
  if (wk.level === 1 && mood === "happy" && title.startsWith("Stai andando")) { title = "Oggi vai alla grande"; line += " Una cosa da sistemare nel quadro generale, qui sotto."; }
  return { mood, title, line, wk };
}
