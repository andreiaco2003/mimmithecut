import React, { useEffect, useState } from "react";
import { LOC, weekLetters } from "./lang";
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, SafeAreaView, ScrollView, View } from "react-native";
import { Alert, Text, TextInput } from "./i18n";
import { outlook, whatIf, rateFromKcal } from "./outlook";
import { dayTotalsRange, listWorkouts, rangeEntries, getSupps, takenRange, Supp, saltAddedRange } from "./db";
import { fitWeight, predictAt } from "./forecast";
import { SALT_LIMIT, saltFoods } from "./salt";
import { GROUPS, coverage } from "./groups";
import { MAXWIN, estimate, DayIn } from "./expenditure";
import { Entry, Workout } from "./types";
import { healthAvailable, readRange, readWeights, HealthRange } from "./health";
import { adaptSchedule, baseKcal, dayTarget, plan } from "./plan";
import { useAdaptation } from "./adapt";
import { maintAt, maintText } from "./maint";
import { dayText, needWeights, pathStart } from "./path";
import { STEPS_MIN, useScore } from "./score";
import { FREE_KCAL, FREE_MAX, FreeMeal, loadFree, parseKcal, saveFree, weekBudget } from "./budget";
import { monday } from "./workout";
import { AnimBar } from "./anim";
import { Settings } from "./types";
import { addDays, dayDiff, fmt, parse, ymd } from "./util";
import { useTheme } from "./theme";

const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);

type WeekData = { today: string; rows: { date: string; kcal: number; p: number }[]; rowsL: { date: string; kcal: number; p: number }[]; ws: Workout[]; h: HealthRange | null; ents: Entry[]; sp: Supp[]; sd: Record<string, string[]>; sa: Record<string, number>; all: { date: string; kcal: number; p: number }[]; free: FreeMeal | null };
let weekCache: WeekData | null = null;

export function Week({ settings }: { settings: Settings }) {
  const { c, s } = useTheme();
  const today = ymd(new Date());
  // Le statistiche partono da qui; il conto degli extra invece parte da adaptFrom.
  const since = pathStart(settings), est0 = addDays(today, -MAXWIN);
  // Tutti i dati vengono letti prima di disegnare (niente schermata a metà); alla riapertura si parte dall'ultima lettura e si aggiorna in silenzio.
  const [data, setData] = useState<WeekData | null>(weekCache && weekCache.today === today ? weekCache : null);
  useEffect(() => {
    let on = true;
    (async () => {
      const days7 = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
      const [rows, rowsL, ws, ents, sp, sd, sa, all, free, h] = await Promise.all([dayTotalsRange(addDays(today, -13), today), dayTotalsRange(addDays(today, -MAXWIN), today), listWorkouts(), rangeEntries(days7[0], today), getSupps(), takenRange(days7), saltAddedRange(days7), dayTotalsRange(since, today), loadFree(today), healthAvailable ? readRange(est0, today) : Promise.resolve(null)]);
      // Passi e calorie servono solo per la finestra del dispendio; più indietro bastano le pesate.
      if (h && since < est0) h.weights = [...await readWeights(since, addDays(est0, -1)), ...h.weights];
      const d: WeekData = { today, rows, rowsL, ws, h, ents, sp, sd, sa, all, free };
      weekCache = d;
      if (on) setData(d);
    })();
    return () => { on = false; };
  }, [today, since]);
  const rows = data?.rows ?? null, rowsL = data?.rowsL ?? null, ws = data?.ws ?? [], h = data?.h ?? null;
  const [wi, setWi] = useState<number | null>(null); // kcal/giorno ipotizzate nel simulatore
  const [showSched, setShowSched] = useState(false);
  const [editFree, setEditFree] = useState(false);
  const ad = useAdaptation(settings, rows);
  const score = useScore(settings, rows);
  if (!rows || !ad.ready || (settings.showScore && !score)) return <View style={[s.screen, { justifyContent: "center" }]}><ActivityIndicator color={c.accent} /></View>;

  const last7 = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const prev7 = Array.from({ length: 7 }, (_, i) => addDays(today, i - 13));
  const byDay: Record<string, { kcal: number; p: number }> = {};
  for (const r of rows) if (r.kcal > 0) byDay[r.date] = r;
  const logged = (days: string[]) => days.filter(d => byDay[d]);

  // Peso: media dei valori giornalieri (più pesate nello stesso giorno = media del giorno).
  const wDay: Record<string, number[]> = {};
  for (const w of h?.weights || []) (wDay[w.date] ||= []).push(w.kg);
  // wAll serve solo a tarare il dispendio; tendenza, ritmo e grafici usano wDaily, cioè le pesate del percorso.
  const wAll: Record<string, number> = {}, wDaily: Record<string, number> = {};
  for (const d of Object.keys(wDay)) { wAll[d] = mean(wDay[d])!; if (d >= since) wDaily[d] = wAll[d]; }
  const avgW = (days: string[], w = wDaily) => { const v = days.map(d => w[d]).filter((x): x is number => x != null); return v.length >= 2 ? mean(v) : null; };
  const wNow = avgW(last7), wPrev = avgW(prev7);
  // Tendenza del peso: retta sugli ultimi 28 giorni di pesate del percorso (media giornaliera), con intervallo al 95%. Finché non basta, nessun ritmo.
  const fit = fitWeight(wDaily, today, 28);
  const rate = fit && wNow != null && wPrev != null ? wNow - wPrev : null; // kg/settimana (negativo = scendi)

  const l7 = logged(last7);
  const kAvg = mean(l7.map(d => byDay[d].kcal)), pAvg = mean(l7.map(d => byDay[d].p));
  const kPath = mean(l7.filter(d => d >= since).map(d => byDay[d].kcal)); // per i ritmi attesi: solo giorni del percorso
  const planAvg = mean(last7.map(d => plan(settings, d).real))!;
  const protDays = l7.filter(d => byDay[d].p >= settings.protMin).length;
  const stepsAvg = mean(last7.map(d => h?.steps[d]).filter((x): x is number => x != null));
  const activeAvg = mean(last7.map(d => h?.active[d]).filter((x): x is number => x != null));

  // Dispendio stimato: modello fisico (BMR, passi, allenamento, digestione) tarato sui tuoi dati con una finestra mobile di 28-56 giorni.
  const estDays: Record<string, DayIn> = {};
  for (let i = -MAXWIN; i <= 0; i++) { const d = addDays(today, i); estDays[d] = { kcal: rowsL?.find(r => r.date === d)?.kcal ?? null, steps: h?.steps[d] ?? null }; }
  const ents = data?.ents ?? [];
  const cov = coverage(ents, last7);
  const saltF = saltFoods(ents), saDays = last7.filter(d => (saltF.byDay[d] || 0) > 0 || (data?.sa?.[d] || 0) > 0 || logged(last7).includes(d));
  const saltDay = (d: string) => (saltF.byDay[d] || 0) + (data?.sa?.[d] || 0);
  const saltAvg = saDays.length ? saDays.reduce((a, d) => a + saltDay(d), 0) / saDays.length : 0;
  const activeSupps = (data?.sp ?? []).filter(x => last7.some(d => d >= x.from));
  const kgNow = avgW(last7, wAll) ?? (Object.keys(wAll).sort().map(d => wAll[d]).pop() ?? 81);
  const est = rowsL ? estimate({ who: settings, today, kg: kgNow, days: estDays, workouts: ws, wDaily: wAll, planKcal: planAvg }) : null;
  const estOld = !!est?.calibrated && Object.keys(estDays).some(d => d >= est.from && d < since && (estDays[d].kcal || 0) > 0); // la taratura usa anche giorni prima del percorso
  const tdee = est ? est.typical : null; // le previsioni usano il dispendio tipico, non quello di una settimana insolita
  const expLoss = est && kAvg != null ? ((est.avg7 - kAvg) * 7) / 7700 : null; // kg attesi dal modello nell'ultima settimana: si confronta col peso, quindi resta sui 7 giorni

  const mt = maintAt(settings, today);
  let status = "";
  if (rate != null && mt) status = "in mantenimento"; // niente giudizio sul ritmo
  else if (rate != null) {
    const loss = -rate;
    if (loss < 0.05) { status = "Peso fermo"; }
    else if (loss < settings.rateMin) { status = "Più lento del target"; }
    else if (loss <= settings.rateMax) { status = "In linea col target"; }
    else { status = "Più veloce del target: attenzione al muscolo"; }
  }
  const toGo = wNow != null && settings.targetKg > 0 ? wNow - settings.targetKg : null;


  // Budget della settimana (lun-dom): somma dei target del piano, quanto è già stato mangiato e cosa resta.
  // Taglio da oggi in poi: nei giorni di mantenimento non c'è; se oggi è mantenimento, i giorni dopo usano quello del calendario di recupero.
  const later: Record<string, number> = {};
  if (mt) for (const r of adaptSchedule(settings, today, ad.eaten).rows) later[r.date] = r.adj;
  const cut = (d: string) => maintAt(settings, d) ? 0 : mt ? later[d] ?? 0 : ad.adj;
  const wk = weekBudget({ today, target: d => plan(settings, d).real - (d >= today ? cut(d) : 0), eaten: d => byDay[d]?.kcal || 0, free: data?.free ?? null }); // da oggi in poi vale il target adeguato agli extra
  const wkBudget = wk.budget, wkUsed = wk.used, wkLeft = wk.left, wkAhead = wk.ahead, wkPerDay = wk.perDay;
  const KCAL_FLOOR = settings.minTarget;
  const wkLow = wk.perOther != null ? wk.perOther : wkPerDay; // col pasto libero il minimo si controlla sugli altri giorni
  const dShort = (d: string) => parse(d).toLocaleDateString(LOC(), { weekday: "short", day: "numeric", month: "short" });
  const setFree = async (f: FreeMeal | null) => { setEditFree(false); await saveFree(f); if (weekCache) weekCache = { ...weekCache, free: f }; setData(x => x && { ...x, free: f }); };

  const wDays = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13));
  const wVals = wDays.map(d => wDaily[d]);
  const wMin = Math.min(...wVals.filter((x): x is number => x != null)), wMax = Math.max(...wVals.filter((x): x is number => x != null));
  const kMax = Math.max(planAvg, ...last7.map(d => byDay[d]?.kcal || 0)) * 1.1;

  const fc = fit && (() => {
    const trendNow = predictAt(fit, today).y;
    const reach = settings.targetKg > 0 && fit.b < 0 && trendNow > settings.targetKg ? addDays(today, Math.round((trendNow - settings.targetKg) / -fit.b)) : null;
    return { slopeW: fit.slopeW, seW: (1.96 * fit.sd * 7) / Math.sqrt(fit.Sxx), trendNow, reach, n: fit.n };
  })();

  // Calorie REALI dal giorno di partenza a ieri (stime incluse, recupero escluso): base dei ritmi e delle date.
  const yest = addDays(today, -1);
  const closedRows = (data?.all ?? []).filter(r => r.date >= since && r.date <= yest && r.kcal > 0);
  const kSince = closedRows.length >= 7 ? mean(closedRows.map(r => r.kcal)) : null;
  const wSince = (() => { const ds = Object.keys(wDaily).filter(d => d >= since).sort(); return ds.length >= 3 ? mean(ds.slice(0, 3).map(d => wDaily[d])) : null; })();

  const fd = (d: string) => parse(d).toLocaleDateString(LOC(), { day: "numeric", month: "short", year: "numeric" });
  const trendKg = fc?.trendNow ?? wNow;
  const ol = trendKg != null && tdee != null && settings.targetKg > 0 ? outlook({ today, trendKg, slopeW: fc ? fc.slopeW : null, tdee, kAvg: kPath, goal: settings.targetKg, rateMin: settings.rateMin, rateMax: settings.rateMax, minKcal: settings.minTarget, since, sinceKcal: kSince, planTarget: (d: string) => dayTarget(settings, d, d <= (settings.recoveryEnd || today) ? cut(d) : 0).target }) : null;
  const simK = wi ?? Math.round((kPath ?? planAvg) / 50) * 50;
  const sim = ol ? whatIf({ today, trendKg: ol.trendKg, tdee: tdee!, kcal: simK, goal: settings.targetKg }) : { rate: 0, goalDate: null, goalWeeks: null };


  // Bilancio dal giorno di partenza a ieri: quanto mangiato e quanto sopra il piano.
  const sg = (x: number) => (x > 0 ? "+" : x < 0 ? "−" : "") + fmt(Math.abs(x));
  const bal = dayDiff(yest, since) >= 0 ? (() => {
    const base = baseKcal(settings), eaten = closedRows.reduce((x, r) => x + r.kcal, 0), nDays = closedRows.length, totDays = dayDiff(yest, since) + 1;
    const planned = closedRows.reduce((x, r) => x + (maintAt(settings, r.date)?.kcal ?? base), 0);
    return { base, planned, eaten, nDays, missing: Math.max(0, totDays - nDays), net: eaten - planned, todayK: (data?.all ?? []).find(r => r.date === today)?.kcal ?? 0 };
  })() : null;

  return (
    <ScrollView contentContainerStyle={s.pad}>
      <Text style={s.h1}>Settimana</Text>

      <View style={[s.hero, { marginTop: 12 }]}>
        <Text style={s.heroSub}>Peso medio, ultimi 7 giorni</Text>
        <Text style={s.heroBig}>{wNow != null ? fmt(wNow, 1) : "—"}<Text style={s.heroSub}>  kg</Text></Text>
        {rate != null ? (
          <Text style={s.heroT}>{rate > 0 ? "+" : ""}{fmt(rate, 2)} kg sulla settimana prima · {status}</Text>
        ) : (
          <Text style={s.heroSub}>{healthAvailable && !fit ? needWeights(since) : healthAvailable ? "Servono almeno 2 pesate a settimana in Salute per calcolare il ritmo." : "Il peso arriva da Salute (solo iPhone)."}</Text>
        )}
      </View>

      {mt && <View style={[s.banner, { marginTop: 12, marginBottom: 0 }]}><Text style={[s.t, { fontWeight: "700" }]}><Text>{maintText(mt)}</Text>{!!mt.name && <Text> · {mt.name}</Text>}</Text><Text style={[s.sub, { marginTop: 2 }]}>Target {fmt(mt.kcal)} kcal al giorno. Il conto degli extra è fermo e il peso non deve scendere.</Text></View>}

      <View style={s.chips}>
        <View style={s.chip}><Text style={s.chipV}>{toGo != null ? (toGo > 0 ? fmt(toGo, 1) : "✓") : "—"}</Text><Text style={s.chipL}>KG ALL'OBIETTIVO</Text></View>
        <View style={s.chip}><Text style={s.chipV}>{kSince != null ? fmt(kSince) : "—"}</Text><Text style={s.chipL}>KCAL REALI DAL {parse(since).toLocaleDateString(LOC(), { day: "numeric", month: "numeric" })}</Text></View>
        <View style={s.chip}><Text style={s.chipV}>{kSince != null && tdee != null ? fmt(rateFromKcal(tdee, kSince), 2) : "—"}</Text><Text style={s.chipL}>KG/SETT ATTESI</Text></View>
      </View>
      {toGo != null && toGo <= 0 && <Text style={[s.sub, { marginTop: 8 }]}>Obiettivo di {settings.targetKg} kg raggiunto: tempo di rivalutare (peso medio, vita, foto, forza).</Text>}

      {healthAvailable && !fc && (
        <View style={[s.card, { marginTop: 12 }]}>
          <Text style={[s.section, { marginBottom: 6 }]}>Tendenza e previsione</Text>
          <Text style={s.sub}>{needWeights(since)}</Text>
        </View>
      )}
      {fc && (
        <View style={[s.card, { marginTop: 12 }]}>
          <Text style={[s.section, { marginBottom: 6 }]}>Tendenza e previsione</Text>
          <View style={s.row}><Text style={s.t}>Peso di tendenza oggi</Text><Text style={[s.t, { fontWeight: "700" }]}>{fmt(fc.trendNow, 1)} kg</Text></View>
          <View style={s.row}><Text style={s.t}>Ritmo (ultimi 28 giorni)</Text><Text style={[s.t, { fontWeight: "700" }]}>{fmt(fc.slopeW, 2)} ± {fmt(fc.seW, 2)} kg/sett</Text></View>
          {fc.reach && <View style={s.row}><Text style={s.t}>{settings.targetKg} kg verso il</Text><Text style={[s.t, { fontWeight: "700" }]}>{parse(fc.reach).toLocaleDateString(LOC(), { day: "numeric", month: "long" })}</Text></View>}
          <Text style={[s.sub, { marginTop: 6 }]}>Retta sulle tue pesate di {fc.n} giorni, con intervallo al 95%. Vale se il ritmo resta questo: di solito rallenta, quindi è un'indicazione, non una promessa.</Text>
        </View>
      )}

      {ol && (
        <View style={[s.card, { marginTop: 12 }]}>
          <Text style={[s.section, { marginBottom: 6 }]}>Quando arrivi a {settings.targetKg} kg</Text>
          <View style={s.row}><Text style={s.t}>{fc ? "Peso di tendenza" : "Peso medio, ultimi 7 giorni"}</Text><Text style={[s.t, { fontWeight: "700" }]}>{fmt(ol.trendKg, 1)} kg</Text></View>
          {ol.measured != null && <View style={s.row}><Text style={s.t}>Ritmo misurato (pesate)</Text><Text style={[s.t, { fontWeight: "700" }]}>{ol.measured >= 0 ? "−" : "+"}{fmt(Math.abs(ol.measured), 2)} kg/sett</Text></View>}
          {wSince != null && <View style={s.row}><Text style={s.t}>Peso all'inizio ({parse(since).toLocaleDateString(LOC(), { day: "numeric", month: "short" })})</Text><Text style={[s.t, { fontWeight: "700" }]}>{fmt(wSince, 1)} → {fmt(ol.trendKg, 1)} kg</Text></View>}
          {ol.expected != null && <View style={s.row}><Text style={s.t}>Ritmo atteso dalle tue kcal</Text><Text style={[s.t, { fontWeight: "700" }]}>{ol.expected >= 0 ? "−" : "+"}{fmt(Math.abs(ol.expected), 2)} kg/sett</Text></View>}
          <Text style={[s.sub, { marginTop: 10, marginBottom: 4, fontWeight: "700" }]}>A che ritmo, mangiando quanto</Text>
          {ol.rows.map(r => (
            <View key={r.label} style={[s.row, { paddingVertical: 4, opacity: r.ok ? 1 : 0.5 }]}>
              <View style={{ flex: 1.1 }}><Text style={[s.t, { fontWeight: "700" }]}>{r.label}</Text><Text style={s.sub}>−{fmt(r.rate, 2)} kg/sett</Text></View>
              <View style={{ flex: 0.9, alignItems: "center" }}><Text style={s.t}>{r.kcal != null ? fmt(Math.round(r.kcal / 10) * 10) : "—"}</Text><Text style={s.sub}>kcal/giorno</Text></View>
              <View style={{ flex: 1.1, alignItems: "flex-end" }}><Text style={[s.t, { fontWeight: "700" }]}>{r.date ? fd(r.date) : "—"}</Text><Text style={s.sub}>{!r.ok ? "sotto il minimo" : r.note || (r.weeks != null ? `${fmt(r.weeks, 0)} sett` : "")}</Text></View>
            </View>
          ))}
          <Text style={[s.sub, { marginTop: 6 }]}>Con il tuo dispendio (~{fmt(Math.round(tdee! / 10) * 10)} kcal) il ritmo massimo senza scendere sotto {settings.minTarget} kcal è circa {fmt(ol.maxRate, 1)} kg/sett: oltre non è un obiettivo realistico.</Text>

          <Text style={[s.sub, { marginTop: 14, marginBottom: 6, fontWeight: "700" }]}>Simulatore: e se mangio…</Text>
          <View style={[s.row, { alignItems: "center" }]}>
            <Pressable onPress={() => setWi(Math.max(1400, simK - 50))} style={[s.btn2, { marginTop: 0, paddingVertical: 8, paddingHorizontal: 18 }]}><Text style={s.btn2Text}>−50</Text></Pressable>
            <Text style={[s.big, { color: c.accent }]}>{fmt(simK)}<Text style={s.sub}> kcal/giorno</Text></Text>
            <Pressable onPress={() => setWi(Math.min(3200, simK + 50))} style={[s.btn2, { marginTop: 0, paddingVertical: 8, paddingHorizontal: 18 }]}><Text style={s.btn2Text}>+50</Text></Pressable>
          </View>
          <View style={[s.row, { marginTop: 8 }]}><Text style={s.t}>Ritmo</Text><Text style={[s.t, { fontWeight: "700" }]}>{sim.rate >= 0 ? "−" : "+"}{fmt(Math.abs(sim.rate), 2)} kg/sett</Text></View>
          <View style={s.row}><Text style={s.t}>{settings.targetKg} kg</Text><Text style={[s.t, { fontWeight: "700" }]}>{sim.goalDate ? fd(sim.goalDate) : "non li raggiungi così"}</Text></View>
          {simK < settings.minTarget && <Text style={[s.sub, { marginTop: 4, color: c.warn }]}>Sotto {settings.minTarget} kcal: non è sostenibile, rischi muscolo ed energia.</Text>}
          {simK >= (tdee! - 100) && <Text style={[s.sub, { marginTop: 4 }]}>Sei in mantenimento: il peso non scende.</Text>}

          <Text style={[s.sub, { marginTop: 14, marginBottom: 4, fontWeight: "700" }]}>Obiettivi realistici</Text>
          {ol.ladder.map((l, i) => (
            <View key={l.kg} style={[s.row, { paddingVertical: 3 }]}>
              <Text style={s.t}>{l.kg} kg{i === 0 ? " · primo traguardo" : i === 1 ? " · se serve" : " · limite prudente"}</Text>
              <Text style={[s.t, { fontWeight: "700" }]}>{l.date ? fd(l.date) : "—"}</Text>
            </View>
          ))}
          <Text style={[s.sub, { marginTop: 6 }]}>Arrivati a {settings.targetKg} kg si rivaluta (peso medio, vita, foto, forza, nuova BIA) prima di scendere: sotto quel peso il ritmo prudente è più basso per proteggere il muscolo. Stima basata su dispendio ±{fmt(est ? Math.round(est.sd / 10) * 10 : 0)} kcal: il ritmo vero va sempre confermato dalle pesate.</Text>
        </View>
      )}

      {settings.showScore && score && (
        <View style={s.card}>
          <Text style={[s.section, { marginBottom: 6 }]}>Aderenza al piano · ultimi 7 giorni chiusi</Text>
          {score.total == null ? <Text style={s.sub}>{score.label}. Contano i giorni fino a ieri.</Text> : (
            <>
              <View style={s.row}>
                <Text style={[s.big, { color: c.accent }]}>{score.total}<Text style={s.sub}> / 100</Text></Text>
                <Text style={[s.t, { fontWeight: "700", flex: 1, textAlign: "right", marginLeft: 8, color: score.level === 2 ? c.accent : c.text }]}>{score.label}</Text>
              </View>
              {score.parts.map(p => (
                <View key={p.key} style={{ marginTop: 8 }}>
                  <View style={s.row}><Text style={s.t}>{p.label}</Text><Text style={s.sub}>{p.pts}/{p.max}</Text></View>
                  <AnimBar pct={(p.pts / p.max) * 100} color={c.accent} track={c.line} />
                  <Text style={s.sub}>{p.detail}</Text>
                </View>
              ))}
              {score.low >= 3 && (
                <View style={[s.banner, { marginTop: 10, marginBottom: 0 }]}>
                  <Text style={s.t}>Per {score.low} giorni su {score.days} hai mangiato sotto il minimo di {settings.minTarget} kcal. Mangiare troppo poco non dà punti e non è l'obiettivo: se ti succede spesso o ti pesa, parlane con il nutrizionista.</Text>
                </View>
              )}
              <Text style={[s.sub, { marginTop: 10 }]}>Conta la settimana, non il singolo giorno: un extra isolato sposta la media di poco. Non è un voto su di te, serve solo a capire dove aggiustare.</Text>
            </>
          )}
        </View>
      )}

      {wVals.some(x => x != null) && (
        <View style={s.card}>
          <Text style={[s.section, { marginBottom: 8 }]}>Peso, ultimi 14 giorni</Text>
          <View style={{ flexDirection: "row", alignItems: "flex-end", height: 88, gap: 2 }}>
            {wVals.map((v, i) => (
              <View key={i} style={{ flex: 1, alignItems: "center", justifyContent: "flex-end" }}>
                {v != null && <Text numberOfLines={1} allowFontScaling={false} style={{ fontSize: 9, color: i >= 7 ? c.text : c.sub, marginBottom: 2, fontWeight: i >= 7 ? "600" : "400" }}>{fmt(v, 1)}</Text>}
                <View style={{ width: "100%", height: v == null ? 3 : 10 + 60 * ((v - wMin + 0.1) / (wMax - wMin + 0.2)), backgroundColor: v == null ? c.line : c.accent, borderRadius: 3, opacity: v == null ? 1 : i >= 7 ? 1 : 0.55 }} />
              </View>
            ))}
          </View>
          <Text style={[s.sub, { marginTop: 6 }]}>{wMin === wMax ? "" : fmt(wMin, 1) + " – " + fmt(wMax, 1) + " kg. "}Barre chiare = settimana precedente. Un singolo giorno non conta: guarda la media.</Text>
        </View>
      )}

      <View style={s.card}>
        <Text style={[s.section, { marginBottom: 8 }]}>Alimentazione, ultimi 7 giorni</Text>
        <View style={{ flexDirection: "row", alignItems: "flex-end", height: 100, gap: 6 }}>
          {last7.map(d => {
            const v = byDay[d]?.kcal || 0;
            return (
              <View key={d} style={{ flex: 1, alignItems: "center", justifyContent: "flex-end", height: 100 }}>
                <View style={{ width: "100%", height: Math.max(3, 80 * v / kMax), backgroundColor: v ? (v > plan(settings, d).real ? c.warn : c.accent) : c.line, borderRadius: 4 }} />
                <Text style={[s.sub, { fontSize: 11, marginTop: 3 }]}>{weekLetters(false)[parse(d).getDay()]}</Text>
              </View>
            );
          })}
          <View style={{ position: "absolute", left: 0, right: 0, bottom: 16 + 80 * planAvg / kMax, borderTopWidth: 1, borderColor: c.sub, borderStyle: "dashed" }} />
        </View>
        <View style={[s.chips, { marginTop: 12 }]}>
          <View style={s.chip}><Text style={s.chipV}>{kAvg != null ? fmt(kAvg) : "—"}</Text><Text style={s.chipL}>KCAL MEDIE</Text></View>
          <View style={s.chip}><Text style={s.chipV}>{pAvg != null ? fmt(pAvg) : "—"}</Text><Text style={s.chipL}>PROTEINE MEDIE</Text></View>
          <View style={s.chip}><Text style={s.chipV}>{protDays}/{l7.length}</Text><Text style={s.chipL}>GIORNI ≥ {settings.protMin} g</Text></View>
        </View>
        <Text style={[s.sub, { marginTop: 8 }]}>Piano medio {fmt(planAvg)} kcal (linea tratteggiata). {l7.length < 7 ? l7.length + " giorni su 7 registrati nell'app: " : ""}le medie contano solo i giorni con voci.</Text>
      </View>

      {healthAvailable && (
        <View style={s.card}>
          <Text style={[s.section, { marginBottom: 8 }]}>Movimento (Apple Watch)</Text>
          <View style={s.chips}>
            <View style={s.chip}><Text style={[s.chipV, stepsAvg != null && stepsAvg >= STEPS_MIN && { color: c.accent }]}>{stepsAvg != null ? fmt(stepsAvg) : "—"}</Text><Text style={s.chipL}>PASSI MEDI</Text></View>
            <View style={s.chip}><Text style={s.chipV}>{activeAvg != null ? fmt(activeAvg) : "—"}</Text><Text style={s.chipL}>KCAL ATTIVE MEDIE</Text></View>
          </View>
          <Text style={[s.sub, { marginTop: 8 }]}>Obiettivo passi: almeno ~{fmt(STEPS_MIN)} al giorno.</Text>
        </View>
      )}

      <View style={s.card}>
        <Text style={[s.section, { marginBottom: 6 }]}>Dispendio stimato</Text>
        {est && tdee != null ? (
          <>
            <Text style={s.big}>{fmt(tdee)}<Text style={s.sub}>  ± {fmt(est.sd)} kcal/giorno</Text></Text>
            <Text style={[s.sub, { marginTop: 6 }]}>Dispendio tipico, calcolato sugli ultimi 28-56 giorni e sul tuo target. Ultimi 7 giorni: ~{fmt(est.avg7)} (giorno di riposo ~{fmt(est.rest)}, con allenamento ~{fmt(est.train)}). Parte da un modello (metabolismo, passi, serie, digestione) e lo corregge con i tuoi dati: kcal mangiate meno il peso perso sulla finestra di dati (fino a 56 giorni).</Text>
            <View style={[s.chips, { marginTop: 10 }]}>
              <View style={s.chip}><Text style={s.chipV}>{est.calibrated ? (est.factor >= 1 ? "+" : "") + fmt((est.factor - 1) * 100, 1) + "%" : "—"}</Text><Text style={s.chipL}>CORREZIONE</Text></View>
              <View style={s.chip}><Text style={s.chipV}>{est.level}</Text><Text style={s.chipL}>AFFIDABILITÀ</Text></View>
              <View style={s.chip}><Text style={s.chipV}>{est.calibrated ? fmt(est.weightData) + "%" : "0%"}</Text><Text style={s.chipL}>PESO DEI DATI</Text></View>
            </View>
            {estOld && <Text style={[s.sub, { marginTop: 8 }]}>Tarato anche sui giorni prima del {dayText(since)}.</Text>}
            {!est.calibrated && <Text style={[s.sub, { marginTop: 8 }]}>Per tarare il modello servono pesate in Salute e almeno 14 giorni registrati nella finestra (ora: {est.obsDays}). Fino ad allora vale il modello di partenza.</Text>}
            {est.calibrated && est.observed != null && <Text style={[s.sub, { marginTop: 8 }]}>Dai soli dati il dispendio sarebbe circa {fmt(est.observed)} kcal; il modello lo avvicina senza seguire ogni oscillazione di acqua e sale. Correzione limitata a un intervallo ragionevole.</Text>}
            {expLoss != null && (
              <View style={[s.banner, { marginTop: 10 }]}>
                <Text style={s.t}>Con {fmt(kAvg!)} kcal mangiate in media il modello prevede {expLoss > 0 ? "−" : "+"}{fmt(Math.abs(expLoss), 2)} kg a settimana{rate != null ? `; il peso medio è andato ${rate <= 0 ? "−" : "+"}${fmt(Math.abs(rate), 2)}` : ""}. Per perdere {fmt(settings.rateMin, 1)}–{fmt(settings.rateMax, 1)} kg a settimana servirebbero circa {fmt(tdee - settings.rateMax * 1100)}–{fmt(tdee - settings.rateMin * 1100)} kcal al giorno, contro un piano medio di {fmt(planAvg)}.</Text>
                <Text style={[s.sub, { marginTop: 4 }]}>È solo un confronto: un cambio di target lo decide il nutrizionista.</Text>
              </View>
            )}
          </>
        ) : (
          <ActivityIndicator color={c.accent} />
        )}
      </View>


      <View style={s.card}>
        <Text style={[s.section, { marginBottom: 6 }]}>Copertura · ultimi 7 giorni</Text>
        <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 2 }}>
          <View style={{ flex: 1 }} />
          {last7.map(d => <Text key={d} style={{ width: 22, textAlign: "center", fontSize: 11, color: c.sub, fontWeight: "600" }}>{weekLetters(false)[parse(d).getDay()]}</Text>)}
          <View style={{ width: 40 }} />
        </View>
        {activeSupps.map(sp => {
          const live = last7.filter(d => d >= sp.from);
          const n = live.filter(d => (data?.sd[d] || []).includes(sp.name)).length;
          return (
            <View key={sp.name} style={{ flexDirection: "row", alignItems: "center", paddingVertical: 5, borderTopWidth: 0.5, borderColor: c.line }}>
              <Text style={[s.t, { flex: 1, fontSize: 14 }]}>{sp.name}</Text>
              {last7.map(d => <View key={d} style={{ width: 22, alignItems: "center" }}><View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: d < sp.from ? "transparent" : (data?.sd[d] || []).includes(sp.name) ? c.accent : c.line, borderWidth: d < sp.from ? 1 : 0, borderColor: c.line }} /></View>)}
              <Text style={{ width: 40, textAlign: "right", fontSize: 13, color: c.sub }}>{n}/{live.length}</Text>
            </View>
          );
        })}
        {GROUPS.map(g => {
          const n = last7.filter(d => cov[g.k][d]).length;
          return (
            <View key={g.k} style={{ flexDirection: "row", alignItems: "center", paddingVertical: 5, borderTopWidth: 0.5, borderColor: c.line }}>
              <Text style={[s.t, { flex: 1, fontSize: 14 }]}>{g.label}</Text>
              {last7.map(d => <View key={d} style={{ width: 22, alignItems: "center" }}><View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: cov[g.k][d] ? c.accent : c.line }} /></View>)}
              <Text style={{ width: 40, textAlign: "right", fontSize: 13, color: g.goal && n >= g.goal ? c.accent : c.sub, fontWeight: g.goal && n >= g.goal ? "700" : "400" }}>{n}/7</Text>
            </View>
          );
        })}
        <Text style={[s.sub, { marginTop: 8 }]}>Il controllo legge i nomi delle voci che registri: non conta le quantità, e una stima come "Stima festa" non viene riconosciuta. Per il pesce grasso l'indicazione comune è almeno 2 volte a settimana. Per carenze e integratori decide il nutrizionista.</Text>
      </View>

      <View style={s.card}>
        <Text style={[s.section, { marginBottom: 6 }]}>Sale · media 7 giorni</Text>
        {!saDays.length ? <Text style={s.sub}>Nessuna voce registrata negli ultimi 7 giorni.</Text> : (
          <>
            <View style={s.row}><Text style={s.t}>{fmt(saltAvg, 1)} g al giorno</Text><Text style={[s.sub, { color: saltAvg > SALT_LIMIT ? c.warn : c.sub }]}>soglia OMS {SALT_LIMIT} g</Text></View>
            <View style={{ height: 6, borderRadius: 3, backgroundColor: c.line, marginTop: 6, overflow: "hidden" }}>
              <View style={{ height: 6, borderRadius: 3, width: `${Math.min(100, (saltAvg / SALT_LIMIT) * 100)}%`, backgroundColor: saltAvg > SALT_LIMIT ? c.warn : c.accent }} />
            </View>
            <Text style={[s.sub, { marginTop: 6 }]}>{last7.map(d => saDays.includes(d) ? fmt(saltDay(d), 1) : "–").join(" · ")} g (dal più vecchio a oggi)</Text>
          </>
        )}
        <Text style={[s.sub, { marginTop: 8 }]}>Alimenti riconosciuti dal nome: {Math.round(saltF.coverage * 100)}% delle kcal. Più il sale che segni tu. È una stima: marche e ricette cambiano molto, quindi guarda la media e non il singolo giorno.</Text>
      </View>

      <View style={s.card}>
        <Text style={[s.section, { marginBottom: 6 }]}>Budget della settimana · lun-dom</Text>
        <AnimBar pct={Math.min(100, (wkUsed / wkBudget) * 100)} color={wkUsed > wkBudget ? c.warn : c.accent} track={c.line} />
        <View style={s.row}><Text style={s.t}>{fmt(wkUsed)} di {fmt(wkBudget)} kcal</Text><Text style={s.sub}>{wkLeft >= 0 ? `restano ${fmt(wkLeft)}` : `sopra di ${fmt(-wkLeft)}`}</Text></View>
        {wk.missing.length > 0 && <Text style={[s.sub, { marginTop: 6, color: c.warn }]}>Conto incompleto: senza voci {wk.missing.map(dShort).join(", ")}. Hai mangiato più di quanto risulta qui.</Text>}
        {wkPerDay != null && wkLow != null ? (
          <Text style={[s.sub, { marginTop: 6 }]}>
            {wkLeft <= 0 ? `Il budget è finito: nei prossimi ${wkAhead} giorni segui il piano normale, senza recuperare con il digiuno.`
              : wkLow <= 0 ? `Contando il pasto libero il budget è finito: nei prossimi ${wkAhead} giorni segui il piano normale, senza recuperare con il digiuno.`
              : wkLow < KCAL_FLOOR ? `Per chiudere in budget resterebbero ${fmt(wkLow)} kcal al giorno: è troppo poco, tieni il piano normale e il resto va nella media delle prossime settimane.`
              : `Nei prossimi ${wkAhead} giorni hai in media ${fmt(wkPerDay)} kcal al giorno per chiudere la settimana nel budget.`}
          </Text>
        ) : <Text style={[s.sub, { marginTop: 6 }]}>Ultimo giorno della settimana: da domani riparte un budget nuovo.</Text>}
        {wk.free && (
          <Text style={[s.t, { marginTop: 8 }]}>
            {`Pasto libero: ${wk.free.date === today ? "oggi" : dShort(wk.free.date)}, ${fmt(wk.free.kcal)} kcal previste.`}
            {wkLeft > 0 && wk.perOther != null && wk.perOther >= KCAL_FLOOR && (
              <Text>{wk.others > 1 ? ` Per gli altri ${wk.others} giorni${wk.withToday ? ", oggi compreso," : ""} hai in media ${fmt(wk.perOther)} kcal al giorno.`
                : wk.withToday ? ` Per oggi hai ${fmt(wk.perOther)} kcal.` : ` Per l'altro giorno che resta hai ${fmt(wk.perOther)} kcal.`}</Text>
            )}
          </Text>
        )}
        <Pressable style={s.btn2} onPress={() => setEditFree(true)}><Text style={s.btn2Text}>{wk.free ? "Cambia il pasto libero" : "Pasto libero"}</Text></Pressable>
        <Text style={[s.sub, { marginTop: 8 }]}>Un giorno alto si bilancia dentro la settimana, non il giorno dopo: niente digiuno né cardio in più.</Text>
      </View>

      {bal && (
        <View style={s.card}>
          <Text style={[s.section, { marginBottom: 6 }]}>Dal {parse(since).toLocaleDateString(LOC(), { day: "numeric", month: "long" })} a ieri</Text>
          <View style={s.row}><Text style={s.t}>Mangiato in totale</Text><Text style={[s.t, { fontWeight: "700" }]}>{fmt(bal.eaten)} kcal</Text></View>
          <View style={s.row}><Text style={s.sub}>{bal.nDays} giorni registrati · media {fmt(bal.eaten / Math.max(1, bal.nDays))} al giorno</Text><Text style={s.sub}>previsti {fmt(bal.planned)}</Text></View>
          <View style={[s.row, { marginTop: 8, paddingTop: 8, borderTopWidth: 0.5, borderColor: c.line }]}><Text style={s.t}>In più rispetto a {fmt(bal.base)} al giorno</Text><Text style={[s.t, { fontWeight: "800", color: bal.net > 0 ? c.warn : c.accent }]}>{sg(bal.net)} kcal</Text></View>
          <Text style={[s.sub, { marginTop: 4 }]}>Conta tutto ciò che hai mangiato davvero, stime incluse; il recupero virtuale no.{bal.missing > 0 ? ` ${bal.missing} giorni senza registrazioni non sono contati.` : ""}{bal.todayK > 0 ? ` Oggi finora ${fmt(bal.todayK)} kcal (non incluse).` : ""}</Text>
        </View>
      )}

      {settings.adaptive && (
        <View style={s.card}>
          <Text style={[s.section, { marginBottom: 6 }]}>Come recuperi gli extra</Text>
          {ad.debt > 0 ? (
            <>
              <Text style={s.t}>Da recuperare {fmt(ad.debt)} kcal sopra il piano dal {parse(settings.adaptFrom).toLocaleDateString(LOC(), { day: "numeric", month: "long", year: "numeric" })} ({fmt(baseKcal(settings))}). Vengono ripartite su {ad.daysLeft} giorni, fino al {settings.recoveryEnd ? parse(settings.recoveryEnd).toLocaleDateString(LOC(), { day: "numeric", month: "long", year: "numeric" }) : "—"}{mt ? ". Durante il mantenimento il conto è fermo." : `: oggi il target scende di ${fmt(ad.adj)} kcal.`}</Text>
              {ad.capped && <Text style={[s.sub, { marginTop: 4 }]}>Il tetto di {settings.adaptCap} kcal al giorno limita l'adeguamento: restano circa {fmt(ad.left)} kcal oltre la fine del recupero.</Text>}
            </>
          ) : <Text style={s.t}>Nessun extra da recuperare: il target è quello {mt ? "del mantenimento" : "del piano"} ({fmt(mt ? mt.kcal : baseKcal(settings))} kcal).</Text>}
          <Text style={[s.sub, { marginTop: 6, marginBottom: 4 }]}>Ogni sgarro si aggiunge al conto e si spalma sui giorni fino alla data finale, così il taglio quotidiano resta piccolo. Niente digiuno né cardio extra.</Text>
          <Pressable style={[s.btn2, { marginTop: 4, marginBottom: 8 }]} onPress={() => setShowSched(true)}><Text style={s.btn2Text}>Vedi il calcolo giorno per giorno</Text></Pressable>
          {Array.from({ length: 7 }, (_, i) => addDays(today, i)).map(dd => {
            const g = dayTarget(settings, dd, adaptSchedule(settings, today, ad.eaten).rows.find(r => r.date === dd)?.adj ?? 0);
            return (
              <View key={dd} style={[s.row, { paddingVertical: 6, borderTopWidth: 0.5, borderColor: c.line }]}>
                <Text style={s.t}>{dd === today ? "Oggi" : parse(dd).toLocaleDateString(LOC(), { weekday: "short", day: "numeric", month: "short" })}</Text>
                <Text style={[s.sub, { flex: 1, textAlign: "center" }]}>{g.extra > 0 ? `${fmt(g.base)} − ${fmt(g.extra)}` : maintAt(settings, dd) ? "mantenimento" : "target del piano"}</Text>
                <Text style={[s.t, { fontWeight: "700", minWidth: 70, textAlign: "right" }]}>{fmt(g.target)} kcal</Text>
              </View>
            );
          })}
        </View>
      )}
      {editFree && <FreeModal today={today} free={wk.free} min={settings.minTarget} label={dShort} onClose={() => setEditFree(false)} onSave={setFree} />}
      <Modal visible={showSched} animationType="slide" onRequestClose={() => setShowSched(false)}>
        <SafeAreaView style={s.screen}>
          {(() => {
            const sc = adaptSchedule(settings, today, ad.eaten);
            const items: ({ h: string } | (typeof sc.rows)[number])[] = [];
            const part = (k: string, h: string) => { const r = sc.rows.filter(x => x.kind === k); if (r.length) { items.push({ h }); items.push(...r); } };
            part("past", "Giorni passati: cosa avevi mangiato e il recupero di quel giorno");
            part("today", "Oggi");
            part("future", "Da domani alla fine: se mangi esattamente il target");
            const base = baseKcal(settings), fmtD = (d: string, o: Intl.DateTimeFormatOptions) => parse(d).toLocaleDateString(LOC(), o);
            return (
              <>
                <View style={[s.row, { paddingHorizontal: 16, paddingTop: 8 }]}>
                  <Text style={s.h2}>Calcolo giorno per giorno</Text>
                  <Pressable onPress={() => setShowSched(false)} hitSlop={10}><Text style={[s.t, { color: c.accent, fontWeight: "700" }]}>Chiudi</Text></Pressable>
                </View>
                <Text style={[s.sub, { paddingHorizontal: 16, paddingTop: 4 }]}>
                  Piano a {fmt(base)} kcal. Dal {fmtD(settings.adaptFrom, { day: "numeric", month: "long" })} ogni giorno sopra il piano aumenta il debito. Il debito di un giorno si divide per i giorni che restano fino al {settings.recoveryEnd ? fmtD(settings.recoveryEnd, { day: "numeric", month: "long", year: "numeric" }) : "—"} (almeno 14): è il taglio di quel giorno, con tetto di {settings.adaptCap} kcal e target mai sotto {settings.minTarget}. Il target è {fmt(base)} meno il taglio. Il calcolo usa le impostazioni attuali anche per i giorni già passati.
                </Text>
                <Text style={[s.t, { paddingHorizontal: 16, paddingTop: 6, fontWeight: "700" }]}>Debito oggi {fmt(ad.debt)} kcal · fine recupero ≈ {fmt(sc.finalDebt)} kcal</Text>
                <FlatList
                  data={items}
                  keyExtractor={(x, i) => ("h" in x ? "h" + x.h : x.date) + i}
                  initialNumToRender={30}
                  contentContainerStyle={{ padding: 16, paddingTop: 8 }}
                  renderItem={({ item }) => "h" in item ? (
                    <Text style={[s.label, { marginTop: 12 }]}>{item.h}</Text>
                  ) : (
                    <View style={[s.row, { paddingVertical: 7, borderTopWidth: 0.5, borderColor: c.line, backgroundColor: item.kind === "today" ? c.accentSoft : "transparent" }]}>
                      <View style={{ flex: 1, paddingRight: 8 }}>
                        <Text style={[s.t, item.kind === "today" && { fontWeight: "800" }]}>{fmtD(item.date, { weekday: "short", day: "numeric", month: "short" })}</Text>
                        <Text style={s.sub}>{item.kind === "past" ? (item.missing ? "non registrato, non conta" : item.maint ? `mangiato ${fmt(item.eaten ?? 0)}, non conta` : `mangiato ${fmt(item.eaten ?? 0)} (${sg((item.eaten ?? 0) - base)} rispetto al piano)`) : item.kind === "today" ? "in corso" : "previsto"} · debito prima: {fmt(item.debt)}</Text>
                      </View>
                      <View style={{ alignItems: "flex-end" }}>
                        <Text style={[s.t, { fontWeight: "700" }]}>{fmt(item.target)} kcal</Text>
                        <Text style={s.sub}>{item.adj > 0 ? `recupero −${fmt(item.adj)}` : item.maint ? "mantenimento" : "senza recupero"}</Text>
                      </View>
                    </View>
                  )}
                />
              </>
            );
          })()}
        </SafeAreaView>
      </Modal>
    </ScrollView>
  );
}

/* Scelta del pasto libero: un giorno da oggi a domenica e le kcal dell'intera giornata. */
function FreeModal({ today, free, min, label, onClose, onSave }: { today: string; free: FreeMeal | null; min: number; label: (d: string) => string; onClose: () => void; onSave: (f: FreeMeal | null) => void }) {
  const { c, s } = useTheme();
  const week = monday(today), days = Array.from({ length: 7 }, (_, i) => addDays(week, i)).filter(d => d >= today);
  const [date, setDate] = useState(free?.date ?? days[Math.max(0, days.length - 2)]); // di solito è il sabato
  const [k, setK] = useState(String(free?.kcal ?? FREE_KCAL));
  const save = () => {
    const kcal = parseKcal(k);
    if (kcal < min || kcal > FREE_MAX) { Alert.alert("Kcal non valide", `Scrivi le kcal di tutta la giornata, tra ${min} e ${FREE_MAX}.`); return; }
    onSave({ week, date, kcal });
  };
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: "#0008", justifyContent: "center", padding: 24 }}>
        <View style={[s.card, { marginBottom: 0 }]}>
          <Text style={s.h2}>Pasto libero</Text>
          <Text style={[s.sub, { marginTop: 4, marginBottom: 10 }]}>Vale solo per questa settimana. Il target di Oggi non cambia.</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
            {days.map(d => (
              <Pressable key={d} onPress={() => setDate(d)} style={{ paddingVertical: 10, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1.5, borderColor: d === date ? c.accent : c.line, backgroundColor: d === date ? c.accentSoft : c.card }}>
                <Text style={[s.t, d === date && { color: c.accent, fontWeight: "700" }]}>{d === today ? "Oggi" : label(d)}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={s.label}>Kcal previste per tutta la giornata</Text>
          <TextInput style={s.input} value={k} onChangeText={setK} keyboardType="number-pad" selectTextOnFocus placeholder={String(FREE_KCAL)} placeholderTextColor={c.sub} />
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Pressable style={[s.btn2, { flex: 1 }]} onPress={onClose}><Text style={s.btn2Text}>Annulla</Text></Pressable>
            <Pressable style={[s.btn, { flex: 1 }]} onPress={save}><Text style={s.btnText}>Salva</Text></Pressable>
          </View>
          {free && <Pressable style={s.btn2} onPress={() => onSave(null)}><Text style={[s.btn2Text, { color: c.warn }]}>Togli il pasto libero</Text></Pressable>}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
