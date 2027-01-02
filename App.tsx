import React, { useCallback, useEffect, useState } from "react";
import { LOC } from "./src/lang";
import { Animated, AppState, Dimensions, Easing, PanResponder, Pressable, SafeAreaView, ScrollView, View } from "react-native";
import { Alert, Text } from "./src/i18n";
import { StatusBar } from "expo-status-bar";
import { AddFlow } from "./src/AddFlow";
import { addEntry, dayEntries, deleteEntry, getSettings, getTemplates, kvGet, kvSet, saveTemplates, setSettings, updateEntry, getSupps, takenOn, setTaken, Supp, saltAdded, setSaltAdded, listWorkouts } from "./src/db";
import { SALT_LIMIT, saltFoods } from "./src/salt";
import { adaptSchedule, dayTarget, totals } from "./src/plan";
import { useAdaptation } from "./src/adapt";
import { maintAt, maintText } from "./src/maint";
import { healthAvailable, readHealth, HealthDay } from "./src/health";
import { DEFAULTS } from "./src/defaults";
import { Entry, MEALS, Settings } from "./src/types";
import { addDays, fmt, parse, uid, ymd, dayDiff } from "./src/util";
import { EditEntry } from "./src/EditEntry";
import { SettingsScreen } from "./src/SettingsScreen";
import { Expiry, expiryReminder, loadExpiry, markInstalled } from "./src/expiry";
import { Draft, draftSets, loadDraft } from "./src/draft";
import { KIND_LABEL } from "./src/workout";
import { Week } from "./src/Week";
import { Trend } from "./src/Trend";
import { Train } from "./src/Train";
import { Calendar } from "./src/Calendar";
import { useScore } from "./src/score";
import { RecapCard, useRecap } from "./src/recap";
import { CountUp, FadeIn, Pop, Ring } from "./src/anim";
import { TabIcon } from "./src/icons";
import { PromptModal } from "./src/ui";
import { Splash } from "./src/Splash";
import { Mimmi, pet } from "./src/Mimmi";
import { moodFor, weekMood, combine } from "./src/mood";
import { useOverview } from "./src/overview";
import { useTheme, loadTheme } from "./src/theme";
import { loadLang } from "./src/i18n";

type Tab = "oggi" | "settimana" | "andamento" | "allenamenti" | "impostazioni";

let suppCache: { supps: Supp[]; taken: { date: string; names: string[] } | null } = { supps: [], taken: null };

function AppInner() {
  const { c, s, wide, dark } = useTheme();
  const [tab, setTab] = useState<Tab>("oggi");
  const [settings, setSet] = useState<Settings>(DEFAULTS);
  const [date, setDate] = useState(ymd(new Date()));
  /* Scorrere con il dito a sinistra/destra sfoglia i giorni come le pagine di un libro: la pagina segue il dito,
     esce di lato e il giorno nuovo entra dall'altra parte (a sinistra = giorno dopo, a destra = giorno prima). */
  const dateRef = React.useRef(date); dateRef.current = date;
  const pageX = React.useRef(new Animated.Value(0)).current;
  const pending = React.useRef<number>(0);          // direzione del giorno in arrivo, 0 = nessuna
  const busy = React.useRef(false);
  const W = () => Dimensions.get("window").width;
  const slideIn = React.useCallback(() => {
    const dir = pending.current; if (!dir) return;
    pending.current = 0;
    pageX.setValue(dir * W());
    Animated.timing(pageX, { toValue: 0, duration: 260, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start(() => { busy.current = false; });
  }, [pageX]);
  const go = React.useCallback((dir: number) => {
    if (busy.current) return;
    busy.current = true;
    Animated.timing(pageX, { toValue: -dir * W(), duration: 170, easing: Easing.in(Easing.quad), useNativeDriver: true }).start(() => {
      pending.current = dir; setDate(addDays(dateRef.current, dir));
      setTimeout(slideIn, 700); // se i dati tardano, entra comunque
    });
  }, [pageX, slideIn]);
  const back = () => Animated.spring(pageX, { toValue: 0, friction: 8, tension: 90, useNativeDriver: true }).start();
  const swipe = React.useRef(PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_e, g) => !busy.current && !pet.active && Math.abs(g.dx) > 18 && Math.abs(g.dx) > Math.abs(g.dy) * 2,
    onPanResponderTerminationRequest: () => false,
    onPanResponderMove: (_e, g) => { if (!busy.current) pageX.setValue(g.dx); },
    onPanResponderRelease: (_e, g) => {
      if (busy.current) return;
      if ((Math.abs(g.dx) > W() * 0.28 || Math.abs(g.vx) > 0.6) && Math.abs(g.dx) > Math.abs(g.dy)) {
        const dir = g.dx < 0 ? 1 : -1; busy.current = true;
        Animated.timing(pageX, { toValue: -dir * W(), duration: 140, easing: Easing.out(Easing.quad), useNativeDriver: true }).start(() => { pending.current = dir; setDate(addDays(dateRef.current, dir)); setTimeout(slideIn, 700); });
      } else back();
    },
    onPanResponderTerminate: () => back(),
  })).current;
  const [items, setItems] = useState<Entry[]>([]);
  const [health, setHealth] = useState<{ date: string; d: HealthDay | null } | null>(null);
  const [itemsDate, setItemsDate] = useState("");
  const [saltA, setSaltA] = useState<{ date: string; g: number } | null>(null);
  const [supps, setSupps] = useState<Supp[]>(suppCache.supps);
  const [taken, setTakenS] = useState<{ date: string; names: string[] } | null>(suppCache.taken);
  const [adding, setAdding] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [editing, setEditing] = useState<Entry | null>(null);
  const [undo, setUndo] = useState<Entry | null>(null);
  const [naming, setNaming] = useState<string | null>(null);
  const [expiry, setExpiry] = useState<Expiry | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null); // seduta iniziata e non salvata
  const [lastBackup, setLastBackup] = useState<string | null>(null);
  const [cal, setCal] = useState(false);
  /* iOS tiene l'app in memoria: se la riapri in un giorno nuovo, passa a oggi. Con una finestra aperta non cambia giorno,
     così una voce iniziata prima di mezzanotte resta nel suo giorno: si aggiorna al rientro successivo. */
  const [seenDay, setSeenDay] = useState(ymd(new Date()));
  const [wake, setWake] = useState(0); // cresce a ogni ritorno in primo piano: fa rileggere Salute
  const inModal = !!adding || !!editing || !!naming || cal;
  useEffect(() => {
    const sub = AppState.addEventListener("change", st => {
      const now = ymd(new Date());
      if (st === "active") setWake(x => x + 1);
      if (st === "active" && now !== seenDay && !inModal) { setSeenDay(now); setDate(now); }
    });
    return () => sub.remove();
  }, [seenDay, inModal]);

  const reload = useCallback(async () => { const x = await dayEntries(date); setItems(x); setItemsDate(date); }, [date]);
  useEffect(() => {
    getSettings().then(x => { setSet(x); setReady(true); });
    loadTheme(); loadLang();
    (async () => { setExpiry(await loadExpiry()); setLastBackup(await kvGet("last_backup")); setDraft(await loadDraft(await listWorkouts())); })();
  }, [tab]);
  useEffect(() => { if (!undo) return; const h = setTimeout(() => setUndo(null), 7000); return () => clearTimeout(h); }, [undo]);
  useEffect(() => { reload(); }, [reload]);
  useEffect(() => { if (itemsDate === date && pending.current) slideIn(); }, [itemsDate, date, slideIn]);
  useEffect(() => {
    (async () => { const sp = await getSupps(), nm = await takenOn(date); suppCache = { supps: sp, taken: { date, names: nm } }; setSupps(sp); setTakenS({ date, names: nm }); setSaltA({ date, g: await saltAdded(date) }); })();
  }, [date, tab]);
  useEffect(() => {
    if (!healthAvailable) return;
    let on = true; // una risposta arrivata dopo il cambio di giorno, o superata da una lettura più nuova, si ignora
    readHealth(date).then(d => { if (on) setHealth({ date, d }); });
    return () => { on = false; };
  }, [date, wake]);

  const ad = useAdaptation(settings, items);
  const score = useScore(settings, items, wake);
  const ov = useOverview(settings, items.length + tab, wake); // anche al cambio scheda: allenamenti o piano possono essere cambiati
  const [recap, closeRecap] = useRecap(settings, items, wake);
  if (!ready) return <View style={s.screen} />;
  const hd = health && health.date === date ? health.d : undefined; // undefined = ancora in lettura
  const activeSupps = supps.filter(x => date >= x.from);
  const takenNow = taken && taken.date === date ? taken.names : [];
  const t = totals(items);
  // Il recupero cambia di giorno in giorno: per ogni data uso quello del calendario di recupero (passato = quello che valeva allora, futuro = previsione)
  const sched = adaptSchedule(settings, ymd(new Date()), ad.eaten), adjOf: Record<string, number> = {};
  for (const r of sched.rows) adjOf[r.date] = r.adj;
  const tg = dayTarget(settings, date, adjOf[date] ?? 0), tgNext = dayTarget(settings, addDays(date, 1), adjOf[addDays(date, 1)] ?? 0);
  const mt = maintAt(settings, date), mtNow = !!maintAt(settings, ymd(new Date()));
  const left = tg.target - t.k, pct = Math.min(100, Math.max(0, (t.k / tg.target) * 100));
  const nowD = new Date();
  const dayV = date <= ymd(nowD) ? moodFor({ eaten: t.k, target: tg.target, prot: t.p, protMin: settings.protMin, hour: nowD.getHours(), isToday: date === ymd(nowD), hasItems: items.some(x => x.type === "food"), maint: !!mt }) : null;
  const verdict = dayV ? combine(dayV, date === ymd(nowD) ? weekMood(ov, settings, mtNow) : null) : null;
  const label = date === ymd(new Date()) ? "Oggi" : parse(date).toLocaleDateString(LOC(), { weekday: "short", day: "numeric", month: "short" });

  const expMsg = expiryReminder(expiry);
  const backupAge = lastBackup ? dayDiff(ymd(new Date()), lastBackup) : null;
  const reminders: string[] = [];
  if (expMsg) reminders.push(expMsg);
  if (backupAge == null || backupAge >= 7) reminders.push(backupAge == null ? "Non hai ancora fatto un backup: Impostazioni → Esporta backup." : `Ultimo backup ${backupAge} giorni fa.`);
  const afterChange = async () => {
    const it = await dayEntries(date); setItems(it);
  };
  const remove = async (x: Entry) => { await deleteEntry(x.id); setEditing(null); setUndo(x); afterChange(); };
  const restore = async () => { if (!undo) return; await addEntry(undo); setUndo(null); afterChange(); };
  const copyYesterday = async (meal: string, name: string) => {
    const prev = (await dayEntries(addDays(date, -1))).filter(x => x.meal === meal && x.type === "food");
    if (!prev.length) { Alert.alert("Niente da copiare", "Ieri non hai registrato alimenti a " + name.toLowerCase() + "."); return; }
    for (const x of prev) await addEntry({ ...x, id: uid(), date });
    afterChange();
  };
  const saveTemplate = async (meal: string, name: string) => {
    const list = items.filter(x => x.meal === meal && x.type === "food");
    const tp = await getTemplates();
    await saveTemplates([...tp, { id: uid(), name, meal, items: list.map(({ id, date: _d, meal: _m, ...rest }) => rest) }]);
    setNaming(null); Alert.alert("Pasto tipo salvato", name + ": lo trovi in cima quando aggiungi un alimento.");
  };
  const Today = (
    <View style={{ flex: 1, overflow: "hidden" }} {...(wide ? {} : swipe.panHandlers)}>
    <Animated.View style={{ flex: 1, transform: [{ translateX: pageX }] }}>
    <ScrollView contentContainerStyle={s.pad} style={{ opacity: itemsDate === date ? 1 : 0.35 }}>
      <View style={[s.row, { marginBottom: 8 }]}>
        <Pressable onPress={() => go(-1)} hitSlop={12}><Text style={[s.h1, { color: c.accent }]}>‹</Text></Pressable>
        <Pressable onPress={() => setCal(true)} hitSlop={8}><Text style={s.h1}>{label} <Text style={{ color: c.accent, fontSize: 18 }}>▾</Text></Text></Pressable>
        <Pressable onPress={() => go(1)} hitSlop={12}><Text style={[s.h1, { color: c.accent }]}>›</Text></Pressable>
      </View>

      {recap && date === ymd(new Date()) && <RecapCard r={recap} onClose={closeRecap} showScore={settings.showScore} />}

      {verdict && (
        <View style={[s.card, { paddingVertical: 12 }]}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
            <Mimmi mood={verdict.mood} />
            <View style={{ flex: 1 }}>
              <Text style={[s.t, { fontWeight: "800", fontSize: 17 }]}>{verdict.title}</Text>
              <Text style={[s.sub, { marginTop: 3 }]}>{verdict.line}</Text>
            </View>
          </View>
          {verdict.wk && (
            <View style={{ marginTop: 12, borderTopWidth: 1, borderTopColor: c.line, paddingTop: 10 }}>
              <Text style={[s.sub, { fontWeight: "700", marginBottom: 6 }]}>{verdict.wk.headline}</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                {verdict.wk.chips.map(ch => (
                  <View key={ch.label} style={[s.pill, ch.ok === false && { backgroundColor: c.line }]}>
                    <Text style={[s.pillT, ch.ok === false && { color: c.warn }]}>{ch.label} {ch.value}</Text>
                  </View>
                ))}
              </View>
              {verdict.wk.tips.slice(0, 2).map((tp, i) => <Text key={i} style={[s.t, { marginTop: 8 }]}>• {tp.text}</Text>)}
            </View>
          )}
        </View>
      )}
      {draft && (
        <Pressable style={[s.banner, { marginBottom: 12 }]} onPress={() => setTab("allenamenti")}>
          <Text style={s.t}>{draft.edit ? "Modifica non finita" : "Seduta non finita"}: {KIND_LABEL[draft.kind]}, {draftSets(draft)} serie fatte.</Text>
          <Text style={[s.sub, { color: c.accent, fontWeight: "700", marginTop: 6 }]}>Vai ad Allenamenti</Text>
        </Pressable>
      )}
      {reminders.length > 0 && (
        <View style={[s.banner, { marginBottom: 12 }]}>
          {reminders.map((r, i) => <Text key={i} style={[s.t, i > 0 && { marginTop: 6 }]}>{r}</Text>)}
          {expMsg && !expiry?.real && <Pressable onPress={async () => { await markInstalled(); setExpiry(await loadExpiry()); }}><Text style={[s.sub, { color: c.accent, fontWeight: "700", marginTop: 6 }]}>Ho appena reinstallato l'app</Text></Pressable>}
        </View>
      )}

      <View style={s.hero}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
          <Ring size={140} thick={5} ticks={56} pct={pct} color={left < 0 ? c.warn : c.heroBar} track={c.heroTrack}>
            <Text style={[s.heroBig, { fontSize: 34 }]}><CountUp value={Math.abs(left)} format={fmt} /></Text>
            <Text style={s.heroSub}>{left >= 0 ? "kcal rimaste" : "kcal oltre"}</Text>
          </Ring>
          <View style={{ flex: 1 }}>
            <Text style={s.heroSub}>Mangiate</Text>
            <Text style={[s.heroT, { fontSize: 22, fontWeight: "800" }]}>{fmt(t.k)}</Text>
            <Text style={[s.heroSub, { marginTop: 10 }]}>Target di oggi</Text>
            <Text style={[s.heroT, { fontSize: 22, fontWeight: "800" }]}>{fmt(tg.target)}</Text>
          </View>
        </View>
        {mt && <Text style={[s.heroT, { marginTop: 12, fontWeight: "700" }]}><Text>{maintText(mt)}</Text>{!!mt.name && <Text> · {mt.name}</Text>}</Text>}
        <Text style={[s.heroSub, { marginTop: mt ? 4 : 12 }]}>{`Base ${fmt(tg.base)}` + (tg.rec > 0 ? ` − recupero ${fmt(tg.rec)}` : "") + (tg.extra > 0 ? ` − extra ${fmt(tg.extra)}` : "") + (tg.rec === 0 && tg.extra === 0 ? ", nessun recupero oggi" : "")}{tgNext ? ` · domani ${fmt(tgNext.target)}` : ""}</Text>
      </View>

      <View style={s.chips}>
        {([
          { l: "PROTEINE", v: t.p, pct: (t.p / Math.max(1, settings.protGoal)) * 100, sub: `/ ${settings.protGoal} g`, ok: t.p >= settings.protMin },
          { l: "CARBO", v: t.c, pct: t.k > 0 ? ((t.c * 4) / t.k) * 100 : 0, sub: t.k > 0 ? `${fmt(((t.c * 4) / t.k) * 100)}% kcal` : "g", ok: false },
          { l: "GRASSI", v: t.f, pct: t.k > 0 ? ((t.f * 9) / t.k) * 100 : 0, sub: t.k > 0 ? `${fmt(((t.f * 9) / t.k) * 100)}% kcal` : "g", ok: false },
        ]).map(m => (
          <View key={m.l} style={[s.chip, { backgroundColor: c.card, paddingVertical: 12 }]}>
            <Ring size={78} thick={3} ticks={36} pct={m.pct} color={m.l === "PROTEINE" ? c.accent : c.sub} track={c.line}>
              <Text style={[s.chipV, m.ok && { color: c.accent }]}>{fmt(m.v)}</Text>
              <Text style={[s.sub, { fontSize: 10 }]}>g</Text>
            </Ring>
            <Text style={s.chipL}>{m.l}</Text>
            <Text style={[s.sub, { fontSize: 11 }]} numberOfLines={1}>{m.sub}</Text>
          </View>
        ))}
      </View>

      {score && score.total != null && (
        <View style={[s.pill, { alignSelf: "center", marginTop: 12, marginBottom: 12 }]}><Text style={s.pillT}>Ultimi 7 giorni: {score.label}</Text></View>
      )}

      {t.stima > 0 && (
        <View style={[s.card, { marginTop: 12 }]}>
          <View style={s.row}><Text style={s.sub}>Di cui extra stimati (già nel totale)</Text><Text style={s.sub}>{fmt(t.stima)} kcal</Text></View>
        </View>
      )}

      {healthAvailable && (
        <View style={s.card}>
          <Text style={[s.section, { marginBottom: 4 }]}>Salute · Apple Watch</Text>
          {hd === undefined ? (
            <View style={s.chips}>
              <View style={s.chip}><Text style={s.chipV}>…</Text><Text style={s.chipL}>PASSI</Text></View>
              <View style={s.chip}><Text style={s.chipV}>…</Text><Text style={s.chipL}>KCAL ATTIVE</Text></View>
              <View style={s.chip}><Text style={s.chipV}>…</Text><Text style={s.chipL}>PESO KG</Text></View>
            </View>
          ) : hd && (hd.steps != null || hd.activeKcal != null || hd.weightKg != null) ? (
            <View style={s.chips}>
              <View style={s.chip}><Text style={s.chipV}>{hd.steps != null ? fmt(hd.steps) : "—"}</Text><Text style={s.chipL}>PASSI</Text></View>
              <View style={s.chip}><Text style={s.chipV}>{hd.activeKcal != null ? fmt(hd.activeKcal) : "—"}</Text><Text style={s.chipL}>KCAL ATTIVE</Text></View>
              <View style={s.chip}><Text style={[s.chipV, hd.weightKg == null && { fontSize: 13 }]}>{hd.weightKg != null ? fmt(hd.weightKg, 1) : "non pesato"}</Text><Text style={s.chipL}>PESO KG</Text></View>
            </View>
          ) : <><Text style={s.sub}>Nessun dato. Collega Salute in Impostazioni.</Text><Text style={[s.sub, { marginTop: 4 }]}>Peso: non pesato</Text></>}

        </View>
      )}

      {activeSupps.length > 0 && (
        <View style={s.card}>
          <Text style={[s.section, { marginBottom: 6 }]}>Integratori</Text>
          <View style={[s.chips, { flexWrap: "wrap" }]}>
            {activeSupps.map(x => {
              const on = takenNow.includes(x.name);
              return (
                <Pressable key={x.name} onPress={async () => { const nx = on ? takenNow.filter(n => n !== x.name) : [...takenNow, x.name]; setTakenS({ date, names: nx }); suppCache.taken = { date, names: nx }; await setTaken(date, nx); }}
                  style={[s.chip, { flex: 0, paddingHorizontal: 18, borderWidth: 1.5, borderColor: on ? c.accent : c.line, backgroundColor: on ? c.accentSoft : c.card }]}>
                  <Text style={[s.chipV, { fontSize: 15, color: on ? c.accent : c.text }]}>{on ? "✓ " : ""}{x.name}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}

      <View style={s.card}>
        {(() => {
          const food = saltFoods(items.filter(x => x.date === date)).byDay[date] || 0, add = saltA && saltA.date === date ? saltA.g : 0, tot = food + add, pct = (tot / SALT_LIMIT) * 100;
          const bump = async (d: number) => { const g = Math.max(0, Math.round((add + d) * 10) / 10); setSaltA({ date, g }); await setSaltAdded(date, g); };
          return (
            <>
              <View style={s.row}><Text style={s.h2}>Sale</Text><View style={s.pill}><Text style={s.pillT}>{fmt(tot, 1)} g / {SALT_LIMIT} g</Text></View></View>
              <View style={{ height: 6, borderRadius: 3, backgroundColor: c.line, marginVertical: 8, overflow: "hidden" }}>
                <View style={{ height: 6, borderRadius: 3, width: `${Math.min(100, pct)}%`, backgroundColor: pct > 100 ? c.warn : c.accent }} />
              </View>
              <Text style={s.sub}>Dagli alimenti ~{fmt(food, 1)} g (stima dal nome) · aggiunto {fmt(add, 1)} g</Text>
              <View style={[s.chips, { marginTop: 8, flexWrap: "wrap" }]}>
                {([["− 0,5", -0.5], ["+ 0,5 g", 0.5], ["+ 1 g", 1], ["+ 2 g", 2]] as [string, number][]).map(([l, d]) => (
                  <Pressable key={l} onPress={() => bump(d)} style={[s.chip, { flex: 0, paddingHorizontal: 16, borderWidth: 1.5, borderColor: c.line, backgroundColor: c.card }]}><Text style={[s.chipV, { fontSize: 15 }]}>{l}</Text></Pressable>
                ))}
              </View>
              <Text style={[s.sub, { marginTop: 6 }]}>Segna il sale che aggiungi tu (cottura, tavola, acqua della pasta): un pizzico è circa 0,5 g, un cucchiaino raso circa 5 g.</Text>
            </>
          );
        })()}
      </View>

      {MEALS.map(([key, name]) => {
        const list = items.filter(x => x.meal === key);
        return (
          <View key={key} style={s.card}>
            <View style={s.row}><Text style={s.h2}>{name}</Text><View style={s.pill}><Text style={s.pillT}>{fmt(list.reduce((a, x) => a + x.kcal, 0))} kcal · P {fmt(list.reduce((a, x) => a + x.p, 0))}</Text></View></View>
            {!list.length && <Text style={s.sub}>Niente ancora.</Text>}
            {list.map(x => (
              <Pressable key={x.id} onPress={() => setEditing(x)} onLongPress={() => remove(x)}>
                <View style={s.row}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.t}>{x.name}{x.type === "recupero" ? "  · recupero" : x.type === "stima" ? "  · stima" : ""}{x.est ? "  · macro stimati" : ""}</Text>
                    <Text style={s.sub}>{fmt(x.qty, x.qty % 1 ? 1 : 0)} {x.unit} · P {fmt(x.p, 1)} · C {fmt(x.c, 1)} · G {fmt(x.f, 1)}</Text>
                  </View>
                  <Text style={[s.t, { fontWeight: "700" }]}>{fmt(x.kcal)}</Text>
                </View>
              </Pressable>
            ))}
            <Pressable onPress={() => setAdding(key)} style={s.btn2}><Text style={s.btn2Text}>+ Aggiungi a {name.toLowerCase()}</Text></Pressable>
            <View style={{ flexDirection: "row", gap: 16, marginTop: 10, justifyContent: "center" }}>
              {!list.some(x => x.type === "food") && <Pressable onPress={() => copyYesterday(key, name)} hitSlop={8}><Text style={[s.sub, { color: c.accent, fontWeight: "600" }]}>↺ Copia da ieri</Text></Pressable>}
              {list.some(x => x.type === "food") && <Pressable onPress={() => setNaming(key)} hitSlop={8}><Text style={[s.sub, { color: c.accent, fontWeight: "600" }]}>☆ Salva come pasto tipo</Text></Pressable>}
            </View>
          </View>
        );
      })}
      <Text style={[s.sub, { textAlign: "center", marginBottom: 8 }]}>Tocca una voce per modificarla, tienila premuta per eliminarla.</Text>
    </ScrollView>
    </Animated.View>
    </View>
  );

  return (
    <SafeAreaView style={[s.screen, wide && { flexDirection: "row" }]}>
      <StatusBar style={dark ? "light" : "dark"} />
      {wide && (
        <View style={{ width: 232, backgroundColor: c.card, borderRightWidth: 1, borderColor: c.line, paddingTop: 28, paddingHorizontal: 14 }}>
          <Text style={[s.h1, { color: c.accent, marginBottom: 22, marginLeft: 10 }]}>MimmitheCUT</Text>
          {([["oggi", "Oggi"], ["settimana", "Settimana"], ["andamento", "Andamento"], ["allenamenti", "Allenamenti"], ["impostazioni", "Impostazioni"]] as [Tab, string][]).map(([k, lb]) => (
            <Pressable key={k} onPress={() => setTab(k)} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 11, paddingHorizontal: 12, borderRadius: 12, marginBottom: 4, backgroundColor: tab === k ? c.accentSoft : "transparent" }}>
              <View style={{ width: 28, alignItems: "center" }}><TabIcon name={k} color={tab === k ? c.accent : c.sub} active={tab === k} bg={tab === k ? c.accentSoft : c.card} /></View>
              <Text style={{ fontSize: 16, color: tab === k ? c.accent : c.text, fontWeight: tab === k ? "800" : "500" }}>{lb}</Text>
            </Pressable>
          ))}
        </View>
      )}
      <View style={{ flex: 1 }}>
      <FadeIn key={tab}>
        {tab === "oggi" && Today}
        {tab === "settimana" && <Week settings={settings} />}
        {tab === "andamento" && <Trend settings={settings} />}
        {tab === "allenamenti" && <Train settings={settings} />}
        {tab === "impostazioni" && <SettingsScreen settings={settings} onChange={async x => { await setSettings(x); setSet(x); }} onImported={() => { reload(); getSettings().then(setSet); }} />}
      </FadeIn>
      {undo && tab === "oggi" && (
        <View style={{ position: "absolute", left: 16, right: 16, bottom: 78, backgroundColor: c.text, borderRadius: 14, padding: 14, flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <Text style={{ color: c.bg, flex: 1 }} numberOfLines={1}>Eliminato: {undo.name}</Text>
          <Pressable onPress={restore} hitSlop={10}><Text style={{ color: c.accentSoft, fontWeight: "800" }}>ANNULLA</Text></Pressable>
        </View>
      )}
      {!wide && <View style={s.tab}>
        {([["oggi", "", "Oggi"], ["settimana", "", "Settimana"], ["andamento", "", "Andamento"], ["allenamenti", "", "Allena"], ["impostazioni", "", "Opzioni"]] as [Tab, string, string][]).map(([k, , lb]) => (
          <Pressable key={k} onPress={() => setTab(k)} style={s.tabItem}>
            <Pop on={tab === k} style={{ height: 26, justifyContent: "center" }}><TabIcon name={k} color={tab === k ? c.accent : c.sub} active={tab === k} bg={c.card} /></Pop>
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={[s.tabLabel, { color: tab === k ? c.accent : c.sub, fontWeight: tab === k ? "700" : "500" }]}>{lb}</Text>
          </Pressable>
        ))}
      </View>}
      </View>
      {adding && <AddFlow meal={adding} date={date} onClose={() => setAdding(null)} onDone={afterChange} />}
      {editing && <EditEntry entry={editing} onClose={() => setEditing(null)} onDelete={() => remove(editing)} onSave={async e => { await updateEntry(e); setEditing(null); afterChange(); }} />}
      <Calendar visible={cal} value={date} onPick={setDate} onClose={() => setCal(false)} />
      <PromptModal visible={!!naming} title="Nome del pasto tipo" placeholder="es. Colazione solita" onCancel={() => setNaming(null)} onSubmit={v => naming && saveTemplate(naming, v)} />
    </SafeAreaView>
  );
}

/* Apertura: prima il logo animato, sopra l'app che intanto si carica. */
export default function App() {
  const [splash, setSplash] = useState(true);
  return (
    <View style={{ flex: 1 }}>
      <AppInner />
      {splash && <Splash onDone={() => setSplash(false)} />}
    </View>
  );
}
