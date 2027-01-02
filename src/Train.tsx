import React, { useCallback, useEffect, useRef, useState } from "react";
import { LOC } from "./lang";
import { AppState, KeyboardAvoidingView, Modal, Platform, Pressable, SafeAreaView, ScrollView, View } from "react-native";
import * as Haptics from "expo-haptics";
import { Alert, Text, TextInput } from "./i18n";
import { deleteWorkout, listWorkouts, saveWorkout } from "./db";
import { clearDraft, Draft, DraftRow as Row, draftSets, loadDraft, saveDraft } from "./draft";
import { Chart } from "./Chart";
import { Acc } from "./ui";
import { CARDIO, MIN_MAX, cardioText, cardioTip, cardioWeek } from "./cardio";
import { Calendar } from "./Calendar";
import { AnimBar, Confetti, Pop, smooth } from "./anim";
import { PLANS, PlanId, SessionKey, altKind, getPlanId, loadPlan, planDef, planExercises, refVol, savePlan, sessionEx, targetWeek, ALL_EX, ALTS, Ex, allAlts, altEx, KIND_LABEL, daysSince, exByName, extraLifts, fmtKg, infoVol, isFlex, restSec, history, inPath, isLift, newPRs, nextKind, weekLifts, setCount, suggest, trend, volume, weekly } from "./workout";
import { dayText, pathStart } from "./path";
import { Settings, Workout, WKind } from "./types";
import { addDays, fmt, num, parse, uid, ymd } from "./util";
import { useTheme } from "./theme";

interface ExState { ex: Ex; base: Ex; rows: Row[]; hint: string; last: string }
const skipOf = (w: Workout) => w.skipped.filter(n => !!exByName(n));
const dLabel = (d: string) => parse(d).toLocaleDateString(LOC(), { weekday: "short", day: "numeric", month: "short" });
/* Ultimo carico usato per un esercizio, in una riga (es. "50 kg × 10 · ven 4 dic"). */
function lastText(ws: Workout[], name: string) {
  const h = history(ws, name), l = h[h.length - 1];
  return l ? `${fmtKg(l.kg)} kg × ${l.reps} · ${dLabel(l.date)}` : "mai fatto";
}

/* Riga di una serie: componente a livello di modulo, così la tastiera non si chiude a ogni cifra. */
function SetRow({ i, r, onChange, onDone }: { i: number; r: Row; onChange: (r: Row) => void; onDone: () => void }) {
  const { c, s } = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 6 }}>
      <Text style={[s.sub, { width: 18 }]}>{i + 1}</Text>
      <TextInput style={[s.input, { flex: 1, minWidth: 0, marginBottom: 0, textAlign: "center", opacity: r.done ? 0.55 : 1 }]} value={r.kg} onChangeText={v => onChange({ ...r, kg: v })} keyboardType="decimal-pad" selectTextOnFocus placeholder="kg" placeholderTextColor={c.sub} />
      <Text style={s.sub}>×</Text>
      <TextInput style={[s.input, { flex: 1, minWidth: 0, marginBottom: 0, textAlign: "center", opacity: r.done ? 0.55 : 1 }]} value={r.reps} onChangeText={v => onChange({ ...r, reps: v })} keyboardType="number-pad" selectTextOnFocus placeholder="reps" placeholderTextColor={c.sub} />
      <Pressable onPress={onDone} hitSlop={8}>
        <Pop on={r.done} style={{ width: 44, height: 44, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: r.done ? c.btn : c.card, borderWidth: 1.5, borderColor: r.done ? c.btn : c.line }}>
          <Text style={{ color: r.done ? "#fff" : c.sub, fontSize: 20, fontWeight: "800" }}>✓</Text>
        </Pop>
      </Pressable>
    </View>
  );
}

function Logger({ kind, ws: wsAll, from, date0, edit, draft, onClose, onSaved }: { kind: SessionKey; from: string; ws: Workout[]; date0: string; edit?: Workout | null; draft?: Draft | null; onClose: () => void; onSaved: () => void }) {
  const { c, s } = useTheme();
  const ws = edit ? wsAll.filter(w => w.id !== edit.id) : wsAll; // modificando una seduta, lo storico non conta la seduta stessa
  const [date, setDate] = useState(draft?.date ?? date0);
  const [exs, setExs] = useState<ExState[]>(() => {
    if (draft) {
      const plan = sessionEx(kind), find = (n: string) => plan.find(e => e.name === n) || exByName(n) || altEx(plan[0], n);
      return draft.exs.map(x => { const b = find(x.base); return { ...mk(x.name === x.base ? b : altEx(b, x.name), b, ws), rows: x.rows }; });
    }
    const base = sessionEx(kind).map(ex => mk(ex, ex, ws));
    if (!edit) return base;
    // Riapre una seduta già salvata: le serie fatte tornano spuntate, gli altri esercizi restano da fare.
    const rowsOf = (n: string): Row[] => edit.sets.filter(x => x.ex === n).flatMap(x => Array.from({ length: x.n && x.n > 1 ? x.n : 1 }, () => ({ kg: fmtKg(x.kg), reps: String(x.reps), done: true })));
    const out = base.map(x => { const r = rowsOf(x.ex.name); return r.length ? { ...x, rows: r } : x; });
    for (const n of [...new Set(edit.sets.map(x => x.ex))]) {
      if (out.some(o => o.ex.name === n)) continue;
      const ex = ALL_EX.find(e => e.name === n) || allAlts().find(e => e.name === n);
      if (ex) out.push({ ...mk(ex, ex, ws), rows: rowsOf(n) });
    }
    return out;
  });
  const [swap, setSwap] = useState<number | null>(null);
  const [quick, setQuick] = useState(!!draft?.quick);
  const [note, setNote] = useState(draft?.note ?? edit?.note ?? "");
  // Il recupero si basa sull'ora di fine, non su un conto alla rovescia: continua anche se esci dall'app e torna giusto.
  const [restEnd, setRestEnd] = useState<number | null>(draft?.restEnd && draft.restEnd > Date.now() ? draft.restEnd : null);
  const [, tick] = useState(0);
  const rest = restEnd == null ? null : Math.max(0, Math.ceil((restEnd - Date.now()) / 1000));
  const [adding, setAdding] = useState(false);
  const [cal, setCal] = useState(false);
  const [fin, setFin] = useState<null | { n: number; vol: number; prs: ReturnType<typeof newPRs>; week: number }>(null);
  const id = useRef(draft?.id ?? edit?.id ?? uid()).current;
  const start = useRef({ exs, date, note }).current; // finché non cambia nulla non c'è una bozza da salvare
  const saved = useRef(false);
  useEffect(() => {
    if (saved.current || (!draft && exs === start.exs && date === start.date && note === start.note)) return;
    saveDraft({ id, edit: !!edit, kind, date, note, restEnd, quick, exs: exs.map(x => ({ name: x.ex.name, base: x.base.name, rows: x.rows })) }).catch(() => {});
  }, [exs, date, note, restEnd]);
  useEffect(() => {
    if (restEnd == null) return;
    const check = () => { if (Date.now() >= restEnd) { setRestEnd(null); try { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); } catch {} } else tick(x => x + 1); };
    const h = setInterval(check, 500);
    const sub = AppState.addEventListener("change", st => { if (st === "active") check(); });
    return () => { clearInterval(h); sub.remove(); };
  }, [restEnd]);

  function mk(ex: Ex, base: Ex, hist: Workout[]): ExState {
    const sg = suggest(ex, hist, from);
    return { ex, base, hint: sg.note, last: sg.last ? `Ultimo carico: ${fmtKg(sg.last.kg)} kg × ${sg.last.reps} · ${dLabel(sg.last.date)}` : "", rows: Array.from({ length: ex.sets }, () => ({ kg: sg.kg ? fmtKg(sg.kg) : "", reps: String(sg.reps), done: false })) };
  }
  const setRow = (ei: number, ri: number, r: Row) => setExs(a => a.map((x, i) => (i === ei ? { ...x, rows: x.rows.map((y, j) => (j === ri ? r : y)) } : x)));
  const done = (ei: number, ri: number) => {
    const r = exs[ei].rows[ri];
    setRow(ei, ri, { ...r, done: !r.done });
    if (!r.done) setRestEnd(Date.now() + restSec(kind, exs[ei].ex) * 1000);
  };
  const addRow = (ei: number) => setExs(a => a.map((x, i) => (i === ei ? { ...x, rows: [...x.rows, { ...(x.rows[x.rows.length - 1] || { kg: "", reps: "" }), done: false }] } : x)));
  /* "Ho 30 minuti": via gli extra e 2 serie a testa. Le serie già spuntate restano tutte. */
  const goQuick = () => {
    smooth(); setSwap(null); setQuick(true);
    setExs(a => a.map(x => {
      let free = x.ex.extra ? 0 : 2 - x.rows.filter(r => r.done).length;
      return { ...x, rows: x.rows.filter(r => r.done || free-- > 0) };
    }).filter(x => x.rows.length > 0));
  };
  const fit = (x: ExState): ExState => (quick ? { ...x, rows: x.rows.slice(0, 2) } : x);
  const total = exs.reduce((a, x) => a + x.rows.filter(r => r.done).length, 0);
  const vol = exs.reduce((a, x) => a + x.rows.filter(r => r.done).reduce((b, r) => b + num(r.kg) * num(r.reps), 0), 0);

  const save = async () => {
    if (saved.current) return; // doppio tocco
    const sets = exs.flatMap(x => x.rows.filter(r => r.done && num(r.reps) > 0).map(r => ({ ex: x.ex.name, kg: num(r.kg), reps: num(r.reps) })));
    if (!sets.length) { Alert.alert("Nessuna serie", "Segna con la spunta almeno una serie fatta."); return; }
    const skipped = exs.filter(x => !sets.some(y => y.ex === x.ex.name)).map(x => x.ex.name);
    const prs = newPRs(ws, sets, date, from), week = weekLifts(ws, date) + 1;
    saved.current = true;
    try { await saveWorkout({ id, date, kind, note: note.trim(), sets, skipped }); } catch (e: any) { saved.current = false; Alert.alert("Seduta non salvata", String(e?.message || e)); return; }
    await clearDraft().catch(() => {});
    setFin({ n: sets.length, vol: sets.reduce((a, x) => a + x.kg * x.reps, 0), prs, week });
  };
  const used = (n: string) => exs.some(x => x.ex.name === n);
  const left = ALL_EX.filter(e => !used(e.name));
  const variants = allAlts().filter(e => !used(e.name));
  const doSwap = (ei: number, name: string) => { setExs(a => a.map((x, i) => (i === ei ? fit(mk(altEx(x.base, name), x.base, ws)) : x))); setSwap(null); };

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={s.screen}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <View style={[s.row, { paddingHorizontal: 16, paddingTop: 8 }]}>
            <Pressable onPress={onClose} hitSlop={10}><Text style={[s.t, { color: c.accent, fontWeight: "700" }]}>Chiudi</Text></Pressable>
            <Text style={[s.h2, { textAlign: "center" }]} numberOfLines={1}>{KIND_LABEL[kind]}</Text>
            <Pressable onPress={save} hitSlop={10}><Text style={[s.t, { color: c.accent, fontWeight: "800" }]}>Salva</Text></Pressable>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 18, paddingTop: 4 }}>
            <Pressable onPress={() => setDate(addDays(date, -1))} hitSlop={12}><Text style={[s.h2, { color: c.accent }]}>‹</Text></Pressable>
            <Pressable onPress={() => setCal(true)} hitSlop={8}><Text style={s.t}>{date === ymd(new Date()) ? "Oggi" : dLabel(date)} ▾</Text></Pressable>
            <Pressable onPress={() => setDate(addDays(date, 1))} hitSlop={12}><Text style={[s.h2, { color: c.accent }]}>›</Text></Pressable>
          </View>
          {rest != null && (
            <View style={{ marginHorizontal: 16, marginTop: 8, backgroundColor: c.hero, borderRadius: 14, padding: 12, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <Text style={{ color: "#fff", fontWeight: "800", fontSize: 18 }}>Recupero {Math.floor(rest / 60)}:{String(rest % 60).padStart(2, "0")}</Text>
              <View style={{ flexDirection: "row", gap: 16 }}>
                <Pressable onPress={() => setRestEnd(e => (e == null ? null : e + 30000))} hitSlop={8}><Text style={{ color: "#fff", fontWeight: "700" }}>+30</Text></Pressable>
                <Pressable onPress={() => setRestEnd(null)} hitSlop={8}><Text style={{ color: "#fff", fontWeight: "700" }}>Salta</Text></Pressable>
              </View>
            </View>
          )}
          <ScrollView contentContainerStyle={s.pad} keyboardShouldPersistTaps="handled">
            <Text style={[s.sub, { marginBottom: 10 }]}>{total} serie fatte · volume {fmt(vol)} kg · mantieni il carico, 2-3 ripetizioni in riserva.</Text>
            {isFlex(kind) && !edit && <View>{quick
              ? <Text style={[s.sub, { marginBottom: 10 }]}>Seduta breve: 2 serie per esercizio, senza extra.</Text>
              : <Pressable style={[s.btn2, { marginTop: 0, marginBottom: 12 }]} onPress={goQuick}><Text style={s.btn2Text}>Ho 30 minuti</Text></Pressable>}</View>}
            {exs.map((x, ei) => (
              <View key={x.ex.name} style={s.card}>
                <View style={s.row}>
                  <Text style={[s.h2, { flex: 1 }]}>{x.ex.name}{x.ex.extra ? " · extra" : ""}</Text>
                  <Text style={s.sub}>{quick ? 2 : x.ex.sets}×{x.ex.lo}-{x.ex.hi}</Text>
                </View>
                {x.ex.name !== x.base.name && <Text style={s.sub}>Variante di {x.base.name}</Text>}
                {!!x.last && <Text style={[s.t, { fontWeight: "600" }]}>{x.last}</Text>}
                <Text style={[s.sub, { color: c.accent, marginBottom: 8 }]}>{x.hint}</Text>
                {x.rows.map((r, ri) => <SetRow key={ri} i={ri} r={r} onChange={v => setRow(ei, ri, v)} onDone={() => done(ei, ri)} />)}
                <View style={s.row}>
                  <Pressable onPress={() => { smooth(); addRow(ei); }} hitSlop={8}><Text style={[s.t, { color: c.accent, fontWeight: "600" }]}>+ Serie</Text></Pressable>
                  <Pressable onPress={() => { smooth(); setSwap(swap === ei ? null : ei); }} hitSlop={8}><Text style={[s.t, { color: c.accent, fontWeight: "600" }]}>{swap === ei ? "Annulla" : "⇄ Cambia esercizio"}</Text></Pressable>
                </View>
                {swap === ei && (
                  <View style={{ marginTop: 4 }}>
                    <Text style={s.label}>Alternative per {x.base.group}</Text>
                    {[...new Set([x.base.name, ...(ALTS[x.base.group] || []).map(a => a.name)])].filter(n => n !== x.ex.name).map(n => (
                      <Pressable key={n} onPress={() => doSwap(ei, n)} style={[s.row, { borderTopWidth: 0.5, borderColor: c.line }]}>
                        <Text style={[s.t, { flex: 1 }]}>{n === x.base.name ? `${n} (scheda)` : n}</Text>
                        <Text style={s.sub}>{lastText(ws, n)}</Text>
                      </Pressable>
                    ))}
                  </View>
                )}
              </View>
            ))}
            <View style={s.card}>
              <Pressable onPress={() => { smooth(); setAdding(!adding); }}><Text style={[s.t, { color: c.accent, fontWeight: "600" }]}>{adding ? "Chiudi elenco" : "+ Aggiungi un esercizio"}</Text></Pressable>
              {adding && (
                <View style={{ marginTop: 4 }}>
                  {left.length > 0 && <Text style={s.label}>Dell'altra scheda</Text>}
                  {left.map(e => (
                    <Pressable key={e.name} onPress={() => { setExs(a => [...a, mk(e, e, ws)]); setAdding(false); }} style={[s.row, { borderTopWidth: 0.5, borderColor: c.line }]}>
                      <Text style={[s.t, { flex: 1 }]}>{e.name}</Text><Text style={s.sub}>{lastText(ws, e.name)}</Text>
                    </Pressable>
                  ))}
                  <Text style={[s.label, { marginTop: 8 }]}>Varianti</Text>
                  {variants.map(e => (
                    <Pressable key={e.name} onPress={() => { setExs(a => [...a, mk(e, e, ws)]); setAdding(false); }} style={[s.row, { borderTopWidth: 0.5, borderColor: c.line }]}>
                      <Text style={[s.t, { flex: 1 }]}>{e.name}</Text><Text style={s.sub}>{lastText(ws, e.name)}</Text>
                    </Pressable>
                  ))}
                </View>
              )}
            </View>
            <Text style={s.label}>Note (sonno, energia, dolori…)</Text>
            <TextInput style={s.input} value={note} onChangeText={setNote} placeholder="facoltative" placeholderTextColor={c.sub} />
            <Pressable style={s.btn} onPress={save}><Text style={s.btnText}>{edit ? "Salva le modifiche" : "Salva allenamento"}</Text></Pressable>
          </ScrollView>
        </KeyboardAvoidingView>
        <Calendar visible={cal} value={date} onPick={setDate} onClose={() => setCal(false)} />
        {fin && (
          <View style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: "#000a", justifyContent: "center", padding: 24 }}>
            <View style={[s.card, { alignItems: "center", paddingVertical: 24 }]}>
              <Pop on style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: c.accent, alignItems: "center", justifyContent: "center", marginBottom: 12 }}><Text style={{ color: "#fff", fontSize: 34, fontWeight: "800" }}>✓</Text></Pop>
              <Text style={s.h1}>{edit ? "Seduta aggiornata" : "Seduta salvata"}</Text>
              <Text style={[s.sub, { marginTop: 4, textAlign: "center" }]}>{fin.n} serie · volume {fmt(fin.vol)} kg</Text>
              {fin.week >= targetWeek() && <Text style={[s.t, { color: c.accent, fontWeight: "800", marginTop: 12, textAlign: "center" }]}>{extraLifts(fin.week) ? `${fin.week} sedute, ${extraLifts(fin.week)} in più` : isFlex(kind) && fin.week === targetWeek() ? `${fin.week}/${targetWeek()}, settimana completa` : `Settimana completa: ${fin.week}/${targetWeek()} sedute`}</Text>}
              {fin.week < targetWeek() && <Text style={[s.sub, { marginTop: 8 }]}>{fin.week}/{targetWeek()} sedute questa settimana</Text>}
              {fin.prs.length > 0 && (
                <View style={{ marginTop: 12, alignSelf: "stretch" }}>
                  <Text style={[s.label, { textAlign: "center" }]}>Nuovi massimi</Text>
                  {fin.prs.map(p => <Text key={p.ex} style={[s.t, { textAlign: "center", marginTop: 4 }]}>{p.ex}: {fmtKg(p.kg)} × {p.reps} <Text style={s.sub}>(era {fmtKg(p.prev.kg)} × {p.prev.reps})</Text></Text>)}
                </View>
              )}
              <Pressable style={[s.btn, { alignSelf: "stretch", marginTop: 18 }]} onPress={onSaved}><Text style={s.btnText}>Fatto</Text></Pressable>
            </View>
            {(fin.prs.length > 0 || fin.week >= targetWeek()) && <Confetti colors={[c.accent, c.accentSoft, c.warn, "#ffffff"]} />}
          </View>
        )}
      </SafeAreaView>
    </Modal>
  );
}

/* Attività senza pesi: tipo, minuti, giorno e nota. */
function CardioModal({ today, onClose, onSave }: { today: string; onClose: () => void; onSave: (w: Workout) => void }) {
  const { c, s } = useTheme();
  const [kind, setKind] = useState<WKind>("Corsa");
  const [min, setMin] = useState("30");
  const [date, setDate] = useState(today);
  const [note, setNote] = useState("");
  const [cal, setCal] = useState(false);
  const saved = useRef(false);
  const save = () => {
    const m = Math.round(num(min));
    if (!(m > 0 && m <= MIN_MAX)) { Alert.alert("Minuti non validi", `Scrivi quanti minuti è durata, da 1 a ${MIN_MAX}.`); return; }
    if (saved.current) return; // due tocchi veloci non creano due attività
    saved.current = true;
    onSave({ id: uid(), date, kind, note: note.trim(), sets: [], skipped: [], min: m });
  };
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: "#0008", justifyContent: "center", padding: 24 }}>
        <View style={[s.card, { marginBottom: 0 }]}>
          <Text style={s.h2}>Corsa o altra attività</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10, marginBottom: 12 }}>
            {CARDIO.map(({ kind: k }) => (
              <Pressable key={k} onPress={() => setKind(k)} style={{ paddingVertical: 10, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1.5, borderColor: k === kind ? c.accent : c.line, backgroundColor: k === kind ? c.accentSoft : c.card }}>
                <Text style={[s.t, k === kind && { color: c.accent, fontWeight: "700" }]}>{KIND_LABEL[k]}</Text>
              </Pressable>
            ))}
          </View>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <View style={{ flex: 1 }}><Text style={s.label}>Minuti</Text><TextInput style={s.input} value={min} onChangeText={setMin} keyboardType="number-pad" selectTextOnFocus /></View>
            <View style={{ flex: 1 }}><Text style={s.label}>Data</Text><Pressable style={[s.btn2, { marginTop: 0, paddingHorizontal: 8 }]} onPress={() => setCal(true)}><Text style={s.btn2Text}>{date === today ? "Oggi" : dLabel(date)}</Text></Pressable></View>
          </View>
          <Text style={s.label}>Nota (facoltativa)</Text>
          <TextInput style={s.input} value={note} onChangeText={setNote} placeholder="es. 5 km al parco" placeholderTextColor={c.sub} />
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Pressable style={[s.btn2, { flex: 1 }]} onPress={onClose}><Text style={s.btn2Text}>Annulla</Text></Pressable>
            <Pressable style={[s.btn, { flex: 1 }]} onPress={save}><Text style={s.btnText}>Salva</Text></Pressable>
          </View>
          <Calendar visible={cal} value={date} onPick={setDate} onClose={() => setCal(false)} />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function Train({ settings }: { settings: Settings }) {
  const { c, s } = useTheme();
  const [ws, setWs] = useState<Workout[]>([]);
  const [ready, setReady] = useState(false);
  const [log, setLog] = useState<SessionKey | null>(null);
  const [editW, setEditW] = useState<Workout | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [resume, setResume] = useState<Draft | null>(null);
  const [pid, setPid] = useState<PlanId>(getPlanId());
  const [pick, setPick] = useState(false);
  const [open, setOpen] = useState<Workout | null>(null);
  const [other, setOther] = useState(false);
  const [choose, setChoose] = useState(false);
  const [old, setOld] = useState(false);
  const reload = useCallback(async () => { await loadPlan(); setPid(getPlanId()); const w = await listWorkouts(); setWs(w); setDraft(await loadDraft(w)); setReady(true); }, []);
  useEffect(() => { reload(); }, [reload]);
  if (!ready) return <View style={s.screen} />;

  const today = ymd(new Date());
  const lifts = ws.filter(isLift);
  // Medie, grafico e volumi contano solo il percorso; la settimana in corso, la rotazione e l'ultimo carico guardano tutto lo storico.
  const from = pathStart(settings), mine = inPath(ws, from), older = ws.filter(w => w.date < from);
  const wk = weekly(mine, today, 8).filter((x, i, a) => addDays(x.from, 6) >= from || i === a.length - 1);
  const thisWeek = weekly(ws, today, 1)[0];
  const next = nextKind(ws, today), alt = altKind(ws, today), pd = planDef(), flex = pd.id === "flex", more = extraLifts(thisWeek.lifts);
  const lastLift = [...lifts].sort((a, b) => a.date.localeCompare(b.date)).pop();
  const since = lastLift ? daysSince(lastLift.date, today) : null;
  const done4 = wk.slice(0, -1).filter(x => x.from >= from).slice(-4); // settimane complete: la prima è quella che inizia di lunedì dentro il percorso
  const avgSess = done4.length ? done4.reduce((a, x) => a + x.lifts, 0) / done4.length : null;
  const volAvg = volume(done4.flatMap(x => x.sets));
  const volNow = volume(wk[wk.length - 1].sets), volMean = (g: string) => (done4.length ? (volAvg[g] || 0) / done4.length : null);
  const dash = (v: number | null) => (v == null ? "—" : fmt(v, 1));
  const neverDone = planExercises().filter(e => !infoVol().includes(e.group) && !history(ws, e.name).length);
  const xl = wk.map((x, i) => ({ i, text: parse(x.from < from ? from : x.from).toLocaleDateString(LOC(), { day: "numeric", month: "numeric" }) }));

  const close = () => { setLog(null); setEditW(null); setResume(null); reload(); };
  const doResume = (d: Draft) => { setEditW(d.edit ? ws.find(w => w.id === d.id) || null : null); setResume(d); setLog(d.kind); };
  /* Una bozza alla volta: aprirne un'altra la sovrascriverebbe. */
  const begin = (kind: SessionKey, w: Workout | null = null) => {
    if (draft) { Alert.alert("Hai una seduta non finita", "Riprendila e salvala, oppure scartala prima di aprirne un'altra.", [{ text: "Annulla", style: "cancel" }, { text: "Riprendi", onPress: () => doResume(draft) }]); return; }
    setChoose(false); setEditW(w); setLog(kind);
  };
  const discard = () => Alert.alert("Scartare la bozza?", "Le serie segnate e non salvate vanno perse.", [{ text: "Annulla", style: "cancel" }, { text: "Scarta", style: "destructive", onPress: async () => { await clearDraft(); setDraft(null); } }]);

  const removeW = (w: Workout) => Alert.alert("Eliminare la seduta?", `${KIND_LABEL[w.kind]} · ${dLabel(w.date)}`, [{ text: "Annulla", style: "cancel" }, { text: "Elimina", style: "destructive", onPress: async () => { await deleteWorkout(w.id); setOpen(null); reload(); } }]);
  const saveOther = async (w: Workout) => { await saveWorkout(w); setOther(false); reload(); };
  const minNote = (w: Workout) => [w.min ? `${w.min} min` : "", w.note].filter(Boolean).join(" · "); // le attività vecchie hanno solo la nota
  const arrow = (t: ReturnType<typeof trend>) => (t === "up" ? "▲" : t === "down" ? "▼" : t === "flat" ? "▬" : "·");

  const byDate = (l: Workout[]) => [...l].sort((a, b) => b.date.localeCompare(a.date));
  const item = (w: Workout) => (
      <Pressable key={w.id} onPress={() => setOpen(w)} onLongPress={() => removeW(w)} style={[s.row, { borderBottomWidth: 0.5, borderColor: c.line }]}>
        <View style={{ flex: 1 }}>
          <Text style={s.t}>{KIND_LABEL[w.kind]} · {dLabel(w.date)}</Text>
          <Text style={s.sub}>{isLift(w) ? `${w.sets.reduce((a, x) => a + setCount(x), 0)} serie · ${w.sets.length ? new Set(w.sets.map(x => x.ex)).size : 0} esercizi${skipOf(w).length ? " · non fatti: " + skipOf(w).join(", ") : ""}` : minNote(w) || "—"}</Text>
        </View>
        <Text style={s.sub}>›</Text>
      </Pressable>
  );

  return (
    <ScrollView contentContainerStyle={s.pad}>
      <Text style={[s.h1, { marginBottom: 10 }]}>Allenamenti</Text>

      {draft && !log && (
        <View style={[s.card, { borderColor: c.accent, borderWidth: 1 }]}>
          <Text style={s.h2}>{draft.edit ? "Modifica non finita" : "Seduta non finita"}</Text>
          <Text style={s.sub}>{KIND_LABEL[draft.kind]} · {dLabel(draft.date)} · {draftSets(draft)} serie fatte</Text>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Pressable style={[s.btn2, { flex: 1 }]} onPress={discard}><Text style={[s.btn2Text, { color: c.warn }]}>Scarta</Text></Pressable>
            <Pressable style={[s.btn, { flex: 1 }]} onPress={() => doResume(draft)}><Text style={s.btnText}>Riprendi</Text></Pressable>
          </View>
        </View>
      )}

      <Pressable style={s.card} onPress={() => setPick(true)}>
        <View style={s.row}><View style={{ flex: 1 }}><Text style={s.sub}>PIANO ATTIVO</Text><Text style={s.h2}>{pd.name}</Text></View><Text style={[s.t, { color: c.accent, fontWeight: "700" }]}>Cambia</Text></View>
      </Pressable>

      <View style={s.hero}>
        <Text style={s.heroSub}>QUESTA SETTIMANA</Text>
        <Text style={s.heroBig}>{flex && thisWeek.lifts === targetWeek() ? `${thisWeek.lifts}/${targetWeek()}` : thisWeek.lifts}<Text style={{ fontSize: 22 }}>{more ? ` sedute, ${more} in più` : flex && thisWeek.lifts === targetWeek() ? ", settimana completa" : ` / ${targetWeek()} sedute`}</Text></Text>
        <Text style={[s.heroSub, { marginTop: 4 }]}>{lastLift ? `Ultima: ${KIND_LABEL[lastLift.kind]}, ${since === 0 ? "oggi" : since === 1 ? "ieri" : since + " giorni fa"}` : "Nessuna seduta registrata"}{thisWeek.other ? ` · più ${thisWeek.other} altra attività` : ""} · media {dash(avgSess)} a settimana</Text>
        <Pressable style={[s.btn, { backgroundColor: "#fff" }]} onPress={() => begin(next)}><Text style={[s.btnText, { color: c.hero }]}>Inizia {KIND_LABEL[next]}</Text></Pressable>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Pressable style={[s.btn2, { flex: 1, backgroundColor: "transparent", borderColor: "#ffffff66" }]} onPress={() => { if (flex) { smooth(); setChoose(!choose); } else begin(alt); }}><Text style={[s.btn2Text, { color: "#fff" }]}>{flex ? (choose ? "Annulla" : "Fai un'altra invece") : `Fai ${KIND_LABEL[alt]} invece`}</Text></Pressable>
          <Pressable style={[s.btn2, { flex: 1, backgroundColor: "transparent", borderColor: "#ffffff66" }]} onPress={() => setOther(true)}><Text style={[s.btn2Text, { color: "#fff" }]}>Corsa / altro</Text></Pressable>
        </View>
        {flex && choose && pd.sessions.map(se => (
          <Pressable key={se.key} style={[s.btn2, { backgroundColor: "transparent", borderColor: "#ffffff66" }]} onPress={() => begin(se.key)}><Text style={[s.btn2Text, { color: "#fff" }]}>{KIND_LABEL[se.key]}{thisWeek.sets.some(w => w.kind === se.key) && <Text> ✓</Text>}</Text></Pressable>
        ))}
      </View>

      <View style={s.card}>
        <Text style={[s.t, { fontWeight: "700" }]}>{cardioText(cardioWeek(ws, today))}</Text>
        <Text style={[s.sub, { marginTop: 4 }]}>{cardioTip(thisWeek.lifts)} È un consiglio, non un obiettivo.</Text>
      </View>

      <View style={s.card}>
        <Text style={[s.section, { marginBottom: 4 }]}>Sedute coi pesi a settimana</Text>
        <Chart n={wk.length} fmtY={v => fmt(v)} xLabels={xl} bars={wk.map(x => x.lifts)} barColors={wk.map(x => (x.lifts >= targetWeek() ? c.accent : x.lifts === 0 ? c.warn : c.sub))} refs={[{ y: targetWeek(), label: "target " + targetWeek(), color: c.accent }]} />
        <Text style={[s.sub, { marginTop: 4 }]}>{done4.length ? `Ultime ${done4.length} settimane complete: ${done4.map(x => x.lifts).join(" · ")}.` : "Settimane complete: —."} Arancione = nessuna seduta.</Text>
      </View>

      <View style={s.card}>
        <Text style={[s.section, { marginBottom: 4 }]}>Esercizi: ultimo carico e forza</Text>
        {pd.sessions.map(se => (
          <View key={se.key}>
            <Text style={[s.label, { marginTop: 8 }]}>{KIND_LABEL[se.key]}</Text>
            {se.ex.map(e => {
              const h = history(ws, e.name), l = h[h.length - 1], sg = suggest(e, ws, from), tr = trend(ws, e.name, from);
              return (
                <View key={e.name} style={[s.row, { borderBottomWidth: 0.5, borderColor: c.line }]}>
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text style={s.t}>{e.name}{e.extra ? "  · extra" : ""}</Text>
                    <Text style={[s.sub, !l && !infoVol().includes(e.group) && { color: c.warn }]}>{l ? `${fmtKg(l.kg)} kg × ${l.reps} · ${dLabel(l.date)} · ${h.length} sedute` : "mai registrato"}</Text>
                    {!!l && <Text style={s.sub}>{sg.note}</Text>}
                  </View>
                  <Text style={{ fontSize: 18, color: tr === "down" ? c.warn : c.accent }}>{arrow(tr)}</Text>
                </View>
              );
            })}
          </View>
        ))}
        {neverDone.length > 0 && <Text style={[s.sub, { marginTop: 8, color: c.warn }]}>Mai fatti nelle ultime settimane: {neverDone.map(x => x.name).join(", ")}.</Text>}
        <Text style={[s.sub, { marginTop: 8 }]}>▲ in crescita · ▬ stabile · ▼ in calo da due sedute (stima 1RM). Se calano, guarda prima sonno, recupero e alimentazione.</Text>
      </View>

      <Acc title="Volume per gruppo (avanzato)">
        {Object.entries(refVol()).map(([g, [lo, hi]]) => {
          const avg = volMean(g), now = volNow[g] || 0, w = Math.min(100, ((avg ?? 0) / hi) * 100);
          return (
            <View key={g} style={{ marginBottom: 10 }}>
              <View style={s.row}><Text style={[s.t, { flex: 1 }]}>{g}</Text><Text style={s.sub}>rif. {lo}-{hi}</Text></View>
              <AnimBar pct={w} color={avg == null || avg >= lo ? c.accent : c.warn} track={c.line} />
              <Text style={s.sub}>media {dash(avg)} a settimana · questa settimana {fmt(now)}</Text>
            </View>
          );
        })}
        {infoVol().map(g => (
          <View key={g} style={{ marginBottom: 10 }}>
            <View style={s.row}><Text style={[s.t, { flex: 1 }]}>{g}</Text><Text style={s.sub}>solo informativo</Text></View>
            <Text style={s.sub}>media {dash(volMean(g))} a settimana · questa settimana {fmt(volNow[g] || 0)}</Text>
          </View>
        ))}
        <Text style={s.sub}>{done4.length ? `Media delle ultime ${done4.length} settimane complete.` : "La media parte dalla prima settimana completa."} Le sedute importate dal foglio valgono le serie del piano.</Text>
      </Acc>

      <View style={s.card}>
        <Text style={[s.section, { marginBottom: 4 }]}>Cronologia</Text>
        {!mine.length && <Text style={s.sub}>{older.length ? `Ancora nessuna seduta dal ${dayText(from, true)}.` : "Ancora nessuna seduta."}</Text>}
        {byDate(mine).map(item)}
        {older.length > 0 && <Pressable style={s.btn2} onPress={() => { smooth(); setOld(!old); }}><Text style={s.btn2Text}>{old ? "▾" : "▸"} Sedute prima del {dayText(from, true)} ({older.length})</Text></Pressable>}
        {old && byDate(older).map(item)}
        <Text style={[s.sub, { marginTop: 8 }]}>Tocca per i dettagli (da lì puoi modificarla), tieni premuto per eliminare.</Text>
      </View>

      <Modal visible={pick} animationType="slide" transparent onRequestClose={() => setPick(false)}>
        <View style={{ flex: 1, backgroundColor: "#0008", justifyContent: "flex-end" }}>
          <View style={[s.card, { marginBottom: 0, borderBottomLeftRadius: 0, borderBottomRightRadius: 0, maxHeight: "85%" }]}>
            <View style={s.row}><Text style={s.h2}>Scegli il piano</Text><Pressable onPress={() => setPick(false)} hitSlop={10}><Text style={[s.t, { color: c.accent, fontWeight: "700" }]}>Chiudi</Text></Pressable></View>
            <ScrollView>
              {PLANS.map(p => (
                <Pressable key={p.id} onPress={async () => { await savePlan(p.id); setPid(p.id); setPick(false); }} style={{ paddingVertical: 10, borderBottomWidth: 0.5, borderColor: c.line }}>
                  <Text style={[s.t, { fontWeight: "800", color: p.id === pid ? c.accent : undefined }]}>{p.id === pid ? "✓ " : ""}{p.name}</Text>
                  <Text style={s.sub}>{p.blurb}</Text>
                  <Text style={s.sub}>{p.sessions.map(x => `${KIND_LABEL[x.key]} (${x.ex.reduce((a, e) => a + e.sets, 0)} serie)`).join(" · ")}</Text>
                </Pressable>
              ))}
              <Text style={[s.sub, { marginTop: 8 }]}>I carichi sono condivisi tra i piani: se un esercizio c'è in più schede, lo storico resta lo stesso. Gli esercizi segnati "extra" si fanno se hai tempo ed energia.</Text>
            </ScrollView>
          </View>
        </View>
      </Modal>
      {log && <Logger key={editW ? editW.id : "new"} kind={log} ws={ws} from={from} date0={editW ? editW.date : today} edit={editW} draft={resume} onClose={close} onSaved={close} />}
      <Modal visible={!!open} animationType="slide" transparent onRequestClose={() => setOpen(null)}>
        <View style={{ flex: 1, backgroundColor: "#0008", justifyContent: "flex-end" }}>
          {open && (
            <View style={[s.card, { marginBottom: 0, borderBottomLeftRadius: 0, borderBottomRightRadius: 0, maxHeight: "80%" }]}>
              <View style={s.row}><Text style={s.h2}>{KIND_LABEL[open.kind]} · {dLabel(open.date)}</Text><Pressable onPress={() => setOpen(null)} hitSlop={10}><Text style={[s.t, { color: c.accent, fontWeight: "700" }]}>Chiudi</Text></Pressable></View>
              <ScrollView>
                {!!minNote(open) && <Text style={[s.sub, { marginBottom: 6 }]}>{minNote(open)}</Text>}
                {[...new Set(open.sets.map(x => x.ex))].map(name => {
                  const rows = open.sets.filter(x => x.ex === name);
                  return <View key={name} style={{ marginBottom: 6 }}><Text style={s.t}>{name}</Text><Text style={s.sub}>{rows.map(x => `${fmtKg(x.kg)}×${x.reps}${x.n && x.n > 1 ? ` (${x.n} serie)` : ""}`).join(" · ")}</Text></View>;
                })}
                {skipOf(open).length > 0 && <Text style={[s.sub, { color: c.warn }]}>Non fatti / non annotati: {skipOf(open).join(", ")}</Text>}
              </ScrollView>
              {isLift(open) && <Pressable style={s.btn} onPress={() => { const w = open; setOpen(null); begin(w.kind as SessionKey, w); }}><Text style={s.btnText}>Modifica seduta</Text></Pressable>}
              <Pressable style={s.btn2} onPress={() => removeW(open)}><Text style={[s.btn2Text, { color: c.warn }]}>Elimina seduta</Text></Pressable>
            </View>
          )}
        </View>
      </Modal>
      {other && <CardioModal today={today} onClose={() => setOther(false)} onSave={saveOther} />}
    </ScrollView>
  );
}
