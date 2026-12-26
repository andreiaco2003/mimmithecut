import React, { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { Text } from "./i18n";
import { dayTotalsRange, kvGet, kvSet, listWorkouts } from "./db";
import { healthAvailable, readRange } from "./health";
import { plan } from "./plan";
import { computeScore, Score } from "./score";
import { monday, isLift, loadPlan } from "./workout";
import { Settings } from "./types";
import { addDays, fmt, ymd } from "./util";
import { useTheme } from "./theme";

interface Recap { key: string; score: Score; kcal: number | null; planKcal: number | null; lifts: number; wDelta: number | null; wNow: number | null }
const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);

/* Riepilogo della settimana appena finita: compare lunedì e martedì, una volta sola. Mai voti sul singolo giorno. */
export function useRecap(settings: Settings, tick?: unknown, wake?: number) {
  const [r, setR] = useState<Recap | null>(null);
  useEffect(() => {
    let alive = true;
    (async () => {
      const today = ymd(new Date()), mon = monday(today), dow = (new Date().getDay() + 6) % 7;
      if (dow > 1) { setR(null); return; }
      if ((await kvGet("recap_done")) === mon) { setR(null); return; }
      const from = addDays(mon, -7), to = addDays(mon, -1);
      const rows = await dayTotalsRange(from, to);
      const byDay: Record<string, { kcal: number; p: number }> = {};
      for (const x of rows) byDay[x.date] = x;
      const steps: Record<string, number> = {}; let wk: { date: string; kg: number }[] = [];
      if (healthAvailable) { try { const h = await readRange(addDays(mon, -14), to); Object.assign(steps, h.steps); wk = h.weights; } catch {} }
      await loadPlan();
      const ws = await listWorkouts();
      const lifts = ws.filter(w => isLift(w) && w.date >= from && w.date <= to).length;
      const score = computeScore(settings, byDay, steps, lifts, mon);
      if (score.total == null) { if (alive) setR(null); return; }
      const logged = Object.keys(byDay).filter(d => byDay[d].kcal > 0);
      const w1 = mean(wk.filter(w => w.date >= from && w.date <= to).map(w => w.kg)), w0 = mean(wk.filter(w => w.date >= addDays(mon, -14) && w.date < from).map(w => w.kg));
      if (alive) setR({ key: mon, score, kcal: mean(logged.map(d => byDay[d].kcal)), planKcal: mean(logged.map(d => plan(settings, d).real)), lifts, wNow: w1, wDelta: w1 != null && w0 != null ? w1 - w0 : null });
    })();
    return () => { alive = false; };
  }, [settings, tick, wake]);
  return [r, async () => { if (r) { await kvSet("recap_done", r.key); setR(null); } }] as const;
}

export function RecapCard({ r, onClose, showScore }: { r: Recap; onClose: () => void; showScore: boolean }) {
  const { c, s } = useTheme();
  return (
    <View style={[s.card, { marginTop: 0, marginBottom: 12, borderColor: c.accent, borderWidth: 1 }]}>
      <Text style={[s.section, { marginBottom: 6 }]}>La settimana scorsa</Text>
      {showScore && r.score.total != null && <Text style={[s.h2, { marginBottom: 6 }]}>{r.score.label} · {r.score.total}/100</Text>}
      <View style={s.chips}>
        <View style={s.chip}><Text style={s.chipV}>{r.kcal != null ? fmt(r.kcal) : "—"}</Text><Text style={s.chipL}>KCAL MEDIE</Text></View>
        <View style={s.chip}><Text style={s.chipV}>{r.lifts}</Text><Text style={s.chipL}>SEDUTE</Text></View>
        <View style={s.chip}><Text style={s.chipV}>{r.wDelta != null ? (r.wDelta > 0 ? "+" : "") + fmt(r.wDelta, 1) : r.wNow != null ? fmt(r.wNow, 1) : "—"}</Text><Text style={s.chipL}>{r.wDelta != null ? "KG MEDIA" : "PESO MEDIO"}</Text></View>
      </View>
      {r.score.parts.length > 0 && (() => { const best = [...r.score.parts].sort((a, b) => b.pts / b.max - a.pts / a.max)[0]; const low = [...r.score.parts].sort((a, b) => a.pts / a.max - b.pts / b.max)[0]; return (
        <Text style={[s.sub, { marginTop: 8 }]}>Punto forte: {best.label.toLowerCase()} ({best.detail}). {low.pts / low.max < 0.8 ? `Dove puoi aggiustare: ${low.label.toLowerCase()} (${low.detail}).` : ""}</Text>
      ); })()}
      <Pressable style={s.btn2} onPress={onClose}><Text style={s.btn2Text}>Ok, nuova settimana</Text></Pressable>
    </View>
  );
}
