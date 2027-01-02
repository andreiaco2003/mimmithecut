import React, { useEffect, useMemo, useState } from "react";
import { LOC } from "./lang";
import { ActivityIndicator, Pressable, ScrollView, View } from "react-native";
import { Text } from "./i18n";
import { dayMacros } from "./db";
import { healthAvailable, readRange, readWeights, HealthRange } from "./health";
import { needWeights, pathStart } from "./path";
import { plan } from "./plan";
import { STEPS_MIN } from "./score";
import { Settings } from "./types";
import { addDays, dayDiff, fmt, parse, ymd } from "./util";
import { useTheme } from "./theme";
import { Chart, Legend } from "./Chart";
import { fitWeight, predictAt } from "./forecast";
import { BodyCard } from "./Body";
import { LabsCard } from "./Labs";

type Row = { date: string; kcal: number; p: number; c: number; f: number };
const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const movAvg = (v: (number | null)[], win: number, minN: number) => v.map((_, i) => {
  const w = v.slice(Math.max(0, i - win + 1), i + 1).filter((x): x is number => x != null);
  return w.length >= minN ? mean(w) : null;
});
const lastOf = (v: (number | null)[]) => { for (let i = v.length - 1; i >= 0; i--) if (v[i] != null) return v[i]; return null; };
const firstOf = (v: (number | null)[]) => { for (const x of v) if (x != null) return x; return null; };
const dm = (d: string) => { const x = parse(d); return x.getDate() + "/" + (x.getMonth() + 1); };

/* Nome della prima settimana quando il percorso non parte di lunedì: "1-3 gennaio". */
const partWeek = (from: string, to: string) => {
  const a = parse(from), b = parse(to), m = (x: Date, l: "long" | "short") => x.toLocaleDateString(LOC(), { month: l });
  return a.getMonth() === b.getMonth() ? `${a.getDate()}-${b.getDate()} ${m(b, "long")}` : `${a.getDate()} ${m(a, "short")} - ${b.getDate()} ${m(b, "short")}`;
};

/* `from` = primo giorno con passi e calorie già letti da Salute (le pesate si leggono sempre tutte). */
let trendCache: { key: string; rows: Row[]; h: HealthRange | null; from: string } | null = null;

export function Trend({ settings }: { settings: Settings }) {
  const { c, s } = useTheme();
  const today = ymd(new Date());
  const start = pathStart(settings), spanFrom = start < today ? start : today;
  const recent = (() => { const f = addDays(today, -29); return f > spanFrom ? f : spanFrom; })();
  const key = spanFrom + "|" + today;
  const [rows, setRows] = useState<Row[] | null>(trendCache && trendCache.key === key ? trendCache.rows : null);
  const [h, setH] = useState<HealthRange | null>(trendCache && trendCache.key === key ? trendCache.h : null);
  const [hFrom, setHFrom] = useState(trendCache && trendCache.key === key ? trendCache.from : recent);
  const [range, setRange] = useState<"14" | "30" | "all">("30");
  const [fcOn, setFcOn] = useState(true);
  // Si legge tutto prima di aggiornare lo schermo (niente grafico a metà); alla riapertura si parte dall'ultima lettura.
  useEffect(() => {
    let on = true;
    (async () => {
      const r = await dayMacros(spanFrom, today);
      // Passi e calorie si leggono un giorno alla volta: subito gli ultimi 30 giorni, il resto solo con "Dall'inizio".
      const from = trendCache && trendCache.key === key ? trendCache.from : recent;
      const hh = healthAvailable ? await readRange(from, today) : null;
      if (hh && spanFrom < from) hh.weights = [...await readWeights(spanFrom, addDays(from, -1)), ...hh.weights];
      trendCache = { key, rows: r, h: hh, from };
      if (on) { setRows(r); setH(hh); setHFrom(from); }
    })();
    return () => { on = false; };
  }, [spanFrom, today]);
  const more = healthAvailable && hFrom > spanFrom; // passi e calorie più vecchi ancora da leggere
  useEffect(() => {
    if (range !== "all" || !more || !h || !rows) return;
    let on = true;
    readRange(spanFrom, addDays(hFrom, -1)).then(o => {
      if (!on) return;
      const all = { weights: h.weights, steps: { ...o.steps, ...h.steps }, active: { ...o.active, ...h.active } };
      trendCache = { key, rows, h: all, from: spanFrom };
      setH(all); setHFrom(spanFrom);
    }).catch(() => {});
    return () => { on = false; };
  }, [range, more, h, rows, spanFrom]);

  const d = useMemo(() => {
    if (!rows) return null;
    const from = range === "all" ? spanFrom : (() => { const f = addDays(today, -(Number(range) - 1)); return f > spanFrom ? f : spanFrom; })();
    const dates: string[] = []; for (let x = from; x <= today; x = addDays(x, 1)) dates.push(x);
    const by: Record<string, Row> = {}; for (const r of rows) if (r.kcal > 0) by[r.date] = r;
    const wMap: Record<string, number[]> = {}; for (const w of h?.weights || []) (wMap[w.date] ||= []).push(w.kg);
    const wDay: Record<string, number> = {}; for (const k of Object.keys(wMap)) wDay[k] = mean(wMap[k])!;
    const kcal = dates.map(x => by[x]?.kcal ?? null), prot = dates.map(x => by[x]?.p ?? null);
    const weight = dates.map(x => wDay[x] ?? null), steps = dates.map(x => h?.steps[x] ?? null), active = dates.map(x => h?.active[x] ?? null);
    const planReal = dates.map(x => plan(settings, x).real);
    let cum = 0; const gap = dates.map((x, i) => { if (kcal[i] == null) return null; cum += kcal[i]! - planReal[i]; return Math.round(cum); });
    return { dates, by, wDay, kcal, prot, weight, steps, active, planReal, gap, maK: movAvg(kcal, 7, 3), maW: movAvg(weight, 7, 2), maP: movAvg(prot, 7, 3) };
  }, [rows, h, range, spanFrom, today, settings]);

  // Riepilogo per settimana (lunedì-domenica) su tutto il periodo caricato.
  const weeks = useMemo(() => {
    if (!rows) return [];
    const wMap: Record<string, number[]> = {}; for (const w of h?.weights || []) (wMap[w.date] ||= []).push(w.kg);
    const monday = (x: string) => { const dt = parse(x); const dow = (dt.getDay() + 6) % 7; return addDays(x, -dow); };
    const groups: Record<string, string[]> = {};
    for (let x = spanFrom; x <= today; x = addDays(x, 1)) (groups[monday(x)] ||= []).push(x);
    const by: Record<string, Row> = {}; for (const r of rows) if (r.kcal > 0) by[r.date] = r;
    return Object.keys(groups).sort().map(k => {
      const ds = groups[k], rs = ds.map(x => by[x]).filter(Boolean);
      const wv = ds.flatMap(x => wMap[x] || []); const st = ds.map(x => h?.steps[x]).filter((x): x is number => x != null);
      return { k, label: k < spanFrom ? partWeek(spanFrom, addDays(k, 6)) : dm(k), wait: k < hFrom && hFrom > spanFrom, n: rs.length, kcal: mean(rs.map(r => r.kcal)), p: mean(rs.map(r => r.p)), cc: mean(rs.map(r => r.c)), f: mean(rs.map(r => r.f)), w: mean(wv), st: mean(st) };
    });
  }, [rows, h, spanFrom, hFrom, today]);

  if (!d) return <View style={[s.screen, { justifyContent: "center" }]}><ActivityIndicator color={c.accent} /></View>;
  const n = d.dates.length;
  const xl = [0, Math.floor((n - 1) / 2), n - 1].filter((v, i, a) => a.indexOf(v) === i).map(i => ({ i, text: dm(d.dates[i]) }));
  const kMA = lastOf(d.maK), wMA = lastOf(d.maW), w0 = firstOf(d.maW), pMA = lastOf(d.maP);
  const barK = d.kcal.map((v, i) => (v != null && v > d.planReal[i] ? c.warn : c.accent));
  const barP = d.prot.map(v => (v != null && v >= settings.protMin ? c.accent : c.sub));
  const barS = d.steps.map(v => (v != null && v >= STEPS_MIN ? c.accent : c.sub));
  const Seg = ({ k, t }: { k: "14" | "30" | "all"; t: string }) => (
    <Pressable onPress={() => setRange(k)} style={[s.btn2, { flex: 1, marginTop: 0, paddingVertical: 9 }, range === k && s.sel]}><Text style={[s.btn2Text, { fontSize: 14 }]}>{t}</Text></Pressable>
  );
  const logged = d.kcal.filter(x => x != null).length;
  const fc = healthAvailable ? fitWeight(d.wDay, today, 28) : null;
  const fcView = (() => {
    if (!fc) return null;
    // Orizzonte: fino a poco dopo il giorno in cui la retta tocca il peso obiettivo (da 4 a 28 settimane), altrimenti 8 settimane.
    const nowY = predictAt(fc, today).y;
    const horizon = settings.targetKg > 0 && fc.b < -0.004 && nowY > settings.targetKg ? Math.min(200, Math.max(28, Math.round((nowY - settings.targetKg) / -fc.b) + 14)) : 56;
    const endF = addDays(today, horizon), start = d.dates[0], dates: string[] = [];
    for (let x = start; x <= endF; x = addDays(x, 1)) dates.push(x);
    const iToday = dayDiff(today, start), cnt = dates.length;
    const maFull = [...d.maW, ...Array(Math.max(0, cnt - d.maW.length)).fill(null)] as (number | null)[];
    const weight = dates.map(x => d.wDay[x] ?? null);
    const startFit = fc.from0 > start ? fc.from0 : start;
    const trend = dates.map(x => (x >= startFit ? predictAt(fc, x).y : null));
    const lo = dates.map(x => (x >= today ? predictAt(fc, x).lo : null)), hi = dates.map(x => (x >= today ? predictAt(fc, x).hi : null));
    const xl2 = [0, iToday, cnt - 1].filter((v, i, a) => a.indexOf(v) === i).map(i => ({ i, text: i === iToday ? "oggi" : dm(dates[i]) }));
    return { n: cnt, iToday, weight, ma: maFull, trend, lo, hi, xl: xl2, end: predictAt(fc, endF), endF };
  })();

  return (
    <ScrollView contentContainerStyle={s.pad}>
      <Text style={s.h1}>Andamento</Text>
      <View style={{ flexDirection: "row", gap: 8, marginTop: 12, marginBottom: 12 }}><Seg k="14" t="14 giorni" /><Seg k="30" t="30 giorni" /><Seg k="all" t="Dall'inizio" /></View>

      {healthAvailable && (
        <View style={s.card}>
          <View style={s.row}>
            <Text style={s.section}>Peso</Text>
            {fc && <Pressable onPress={() => setFcOn(!fcOn)} hitSlop={8}><Text style={[s.sub, { color: c.accent, fontWeight: "700" }]}>{fcOn ? "Nascondi previsione" : "Mostra previsione"}</Text></Pressable>}
          </View>
          {fcOn && fcView ? (
            <>
              <Chart n={fcView.n} fmtY={v => fmt(v, 1)} xLabels={fcView.xl} vmarks={[{ i: fcView.iToday, color: c.sub }]}
                lines={[{ values: fcView.weight, color: c.sub, width: 1.5, dots: true }, { values: fcView.ma, color: c.accent, width: 3, dots: false }, { values: fcView.trend, color: c.text, width: 1.5, dots: false }]}
                bands={[{ lo: fcView.lo, hi: fcView.hi, color: c.accent }]}
                refs={settings.targetKg > 0 ? [{ y: settings.targetKg, label: "obiettivo " + settings.targetKg, color: c.accent }] : []} height={190} />
              <Legend items={[{ color: c.sub, text: "pesata" }, { color: c.accent, text: "media 7 giorni" }, { color: c.text, text: "tendenza" }, { color: c.accent, text: "fascia 95%" }]} />
              <Text style={[s.sub, { marginTop: 8 }]}>{`Previsione al ${parse(fcView.endF).toLocaleDateString(LOC(), { day: "numeric", month: "long" })}: ~${fmt(fcView.end.y, 1)} kg (${fmt(fcView.end.lo, 1)}–${fmt(fcView.end.hi, 1)}). Retta sulle pesate degli ultimi 28 giorni: vale se il ritmo resta questo, di solito rallenta. La fascia si allarga con la distanza.`}</Text>
            </>
          ) : (
            <>
              <Chart n={n} fmtY={v => fmt(v, 1)} xLabels={xl} lines={[{ values: d.weight, color: c.sub, width: 1.5 }, { values: d.maW, color: c.accent, width: 3, dots: false }]} refs={settings.targetKg > 0 ? [{ y: settings.targetKg, label: "obiettivo " + settings.targetKg, color: c.accent }] : []} />
              <Legend items={[{ color: c.sub, text: "pesata" }, { color: c.accent, text: "media 7 giorni" }]} />
              <Text style={[s.sub, { marginTop: 8 }]}>{wMA != null ? `Media attuale ${fmt(wMA, 1)} kg` + (w0 != null && w0 !== wMA ? ` · ${wMA - w0 > 0 ? "+" : ""}${fmt(wMA - w0, 1)} kg nel periodo` : "") : "Servono almeno 2 pesate in Salute."}</Text>
              {!fc && <Text style={[s.sub, { marginTop: 4 }]}>{needWeights(start)}</Text>}
            </>
          )}
        </View>
      )}

      <View style={s.card}>
        <Text style={[s.section, { marginBottom: 6 }]}>Calorie al giorno</Text>
        <Chart n={n} fmtY={v => fmt(v)} xLabels={xl} bars={d.kcal} barColors={barK} lines={[{ values: d.maK, color: c.text, width: 2.5, dots: false }, { values: d.planReal, color: c.sub, width: 1.5, dots: false }]} />
        <Legend items={[{ color: c.accent, text: "mangiate" }, { color: c.warn, text: "sopra il piano" }, { color: c.text, text: "media 7 giorni" }, { color: c.sub, text: "piano" }]} />
        <Text style={[s.sub, { marginTop: 8 }]}>{kMA != null ? `Media 7 giorni: ${fmt(kMA)} kcal` : "Pochi giorni registrati."} · {logged} giorni con voci su {n}. Includono le stime degli extra, non la Stima Recupero.</Text>
      </View>

      <View style={s.card}>
        <Text style={[s.section, { marginBottom: 6 }]}>Scarto cumulato dal piano</Text>
        <Chart n={n} fmtY={v => fmt(v)} xLabels={xl} zero lines={[{ values: d.gap, color: c.accent, width: 2.5 }]} refs={[{ y: 0, color: c.sub }]} />
        <Text style={[s.sub, { marginTop: 8 }]}>{lastOf(d.gap) != null ? `${lastOf(d.gap)! > 0 ? "+" : ""}${fmt(lastOf(d.gap)!)} kcal rispetto al piano nel periodo` : "Nessun dato"}. Sopra lo zero hai mangiato più del piano, sotto meno. Conta solo i giorni registrati.</Text>
      </View>

      <View style={s.card}>
        <Text style={[s.section, { marginBottom: 6 }]}>Proteine al giorno</Text>
        <Chart n={n} fmtY={v => fmt(v)} xLabels={xl} bars={d.prot} barColors={barP} lines={[{ values: d.maP, color: c.text, width: 2.5, dots: false }]} refs={[{ y: settings.protMin, color: c.accent }, { y: settings.protGoal, label: "obiettivo " + settings.protGoal, color: c.sub }]} />
        <Legend items={[{ color: c.accent, text: "≥ minimo" }, { color: c.sub, text: "sotto il minimo" }, { color: c.text, text: "media 7 giorni" }]} />
        <Text style={[s.sub, { marginTop: 8 }]}>{pMA != null ? `Media 7 giorni: ${fmt(pMA)} g · ` : ""}{d.prot.filter(v => v != null && v >= settings.protMin).length} giorni su {logged} sopra il minimo.</Text>
      </View>

      {healthAvailable && (
        <>
          <View style={s.card}>
            <Text style={[s.section, { marginBottom: 6 }]}>Passi</Text>
            <Chart n={n} fmtY={v => fmt(v)} xLabels={xl} bars={d.steps} barColors={barS} refs={[{ y: STEPS_MIN, label: fmt(STEPS_MIN), color: c.accent }]} />
            <Text style={[s.sub, { marginTop: 8 }]}>{mean(d.steps.filter((x): x is number => x != null)) != null ? `Media ${fmt(mean(d.steps.filter((x): x is number => x != null))!)} passi` : "Nessun dato"} · {d.steps.filter(v => v != null && v >= STEPS_MIN).length} giorni sopra {fmt(STEPS_MIN)}.</Text>
          </View>
          <View style={s.card}>
            <Text style={[s.section, { marginBottom: 6 }]}>Calorie attive (Apple Watch)</Text>
            <Chart n={n} fmtY={v => fmt(v)} xLabels={xl} bars={d.active} barColors={d.active.map(() => c.accent)} />
            <Text style={[s.sub, { marginTop: 8 }]}>{mean(d.active.filter((x): x is number => x != null)) != null ? `Media ${fmt(mean(d.active.filter((x): x is number => x != null))!)} kcal attive` : "Nessun dato"}.</Text>
          </View>
        </>
      )}

      <View style={s.card}>
        <Text style={[s.section, { marginBottom: 8 }]}>Settimana per settimana</Text>
        <View style={{ flexDirection: "row" }}>
          {["Sett.", "kcal", "P", "C", "G", healthAvailable ? "Peso" : "", healthAvailable ? "Passi" : ""].map((t, i) => <Text key={i} style={[s.sub, { flex: i === 0 ? 1.3 : 1, fontWeight: "700", fontSize: 11 }]}>{t}</Text>)}
        </View>
        {weeks.map(w => (
          <View key={w.k} style={[s.row, { paddingVertical: 6, borderTopWidth: 0.5, borderColor: c.line }]}>
            <Text style={[s.t, { flex: 1.3, fontSize: 13 }]}>{w.label}<Text style={s.sub}> ({w.n}g)</Text></Text>
            {[w.kcal, w.p, w.cc, w.f].map((v, i) => <Text key={i} style={[s.t, { flex: 1, fontSize: 13 }]}>{v != null ? fmt(v) : "—"}</Text>)}
            {healthAvailable && <Text style={[s.t, { flex: 1, fontSize: 13 }]}>{w.w != null ? fmt(w.w, 1) : "—"}</Text>}
            {healthAvailable && <Text style={[s.t, { flex: 1, fontSize: 13 }]}>{w.wait ? "…" : w.st != null ? fmt(w.st / 1000, 1) + "k" : "—"}</Text>}
          </View>
        ))}
        <Text style={[s.sub, { marginTop: 8 }]}>Medie per settimana (lunedì–domenica), solo sui giorni registrati; (Ng) = giorni con voci. Peso e passi da Salute.{more ? " I passi delle settimane più vecchie (…) si leggono toccando Dall'inizio." : ""}</Text>
      </View>

      <BodyCard heightCm={settings.heightCm} />
      <LabsCard />
    </ScrollView>
  );
}
