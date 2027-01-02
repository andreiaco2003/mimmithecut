import React, { useEffect, useState } from "react";
import { Platform, Pressable, ScrollView, Share, View } from "react-native";
import { Alert, Text, TextInput, setLang, useLangValue } from "./i18n";
import * as Clipboard from "expo-clipboard";
import { File, Paths } from "expo-file-system";
import { exportAll, listWorkouts, getApiKey, getTemplates, importAll, kvGet, kvSet, saveFood, saveTemplates, foodFromItems, setApiKey, getSupps, saveSupps, Supp, dayMacros } from "./db";
import { connectHealth, healthAvailable, readRange } from "./health";
import { Settings, Template } from "./types";
import { addDays, fmt, isYmd, num, parse, ymd, dayDiff } from "./util";
import { LOC } from "./lang";
import { dayText, pathStart } from "./path";
import { liftRows } from "./sheet";
import { useTheme, setTheme, PALETTES, Mode } from "./theme";
import { Acc } from "./ui";
import { FoodsModal } from "./Foods";
import { MaintEditor } from "./MaintEditor";
import { EXPIRY_DAYS, Expiry, expiryText, loadExpiry, markInstalled } from "./expiry";


export function SettingsScreen({ settings, onChange, onImported }: { settings: Settings; onChange: (s: Settings) => Promise<void>; onImported: () => void }) {
  const { c, s, dark, th } = useTheme();
  const curLang = useLangValue();
  const SHEET0 = ymd(new Date()); // prima riga dati del Diario (riga 2)
  const [shFrom, setShFrom] = useState(SHEET0);
  const [shUrl, setShUrl] = useState(""); const [shTok, setShTok] = useState("");
  useEffect(() => { kvGet("sheet_url").then(v => v && setShUrl(v)); kvGet("sheet_tok").then(v => v && setShTok(v)); }, []);
  const [shTo, setShTo] = useState(addDays(ymd(new Date()), -1));
  const [key, setKey] = useState("");
  const [hasKey, setHasKey] = useState(false);
  const [goal, setGoal] = useState(String(settings.protGoal));
  const [min, setMin] = useState(String(settings.protMin));
  const [tk, setTk] = useState(String(settings.targetKg || ""));
  const [ht, setHt] = useState(String(settings.heightCm));
  const [age, setAge] = useState(String(settings.age));
  const [ada, setAda] = useState(settings.adaptive);
  const [cap, setCap] = useState(String(settings.adaptCap));
  const [minT, setMinT] = useState(String(settings.minTarget));
  const [ps, setPs] = useState(settings.sheetRow0Date);
  const [adf, setAdf] = useState(settings.adaptFrom);
  const [rEnd, setREnd] = useState(settings.recoveryEnd);
  const [sc, setSc] = useState(settings.showScore);
  /* Quando le impostazioni cambiano da fuori (ripristino di un backup) i campi le seguono: altrimenti "Salva" rimetterebbe i valori vecchi. */
  const settingsKey = JSON.stringify({ ...settings, maint: undefined }); // i periodi si salvano a parte: non devono azzerare i campi non ancora salvati
  useEffect(() => {
    setGoal(String(settings.protGoal)); setMin(String(settings.protMin)); setTk(String(settings.targetKg || ""));
    setHt(String(settings.heightCm)); setAge(String(settings.age)); setAda(settings.adaptive); setCap(String(settings.adaptCap)); setMinT(String(settings.minTarget));
    setPs(settings.sheetRow0Date); setAdf(settings.adaptFrom); setREnd(settings.recoveryEnd); setSc(settings.showScore);
  }, [settingsKey]);
  const [msg, setMsg] = useState<string | null>(null);
  const [tpls, setTpls] = useState<Template[]>([]);
  const [supps, setSupps] = useState<Supp[]>([]);
  const [newSupp, setNewSupp] = useState("");
  const [expiry, setExpiry] = useState<Expiry | null>(null);
  const [foodsOpen, setFoodsOpen] = useState(false);
  const [lastBackup, setLastBackup] = useState<string | null>(null);
  useEffect(() => { getApiKey().then(k => setHasKey(!!k)); getTemplates().then(setTpls); getSupps().then(setSupps); loadExpiry().then(setExpiry); kvGet("last_backup").then(setLastBackup); }, []);

  const save = async () => {
    const hc = Math.round(num(ht)), ag = Math.round(num(age));
    if (!(hc >= 120 && hc <= 230) || !(ag >= 14 && ag <= 100)) { Alert.alert("Dati non salvati", "Controlla altezza (120-230 cm) ed età (14-100 anni)."); return; }
    const path = ps.trim(), from = adf.trim(), end = rEnd.trim();
    if ((path && !isYmd(path)) || (from && !isYmd(from)) || (end && !isYmd(end))) { Alert.alert("Dati non salvati", "Scrivi le date come AAAA-MM-GG, per esempio 2027-01-31."); return; }
    if (from && end && end < from) { Alert.alert("Dati non salvati", "La fine del recupero viene prima del giorno da cui conti gli extra."); return; }
    await onChange({ ...settings, sheetRow0Date: path, protGoal: num(goal) || 140, protMin: num(min) || 130, targetKg: num(tk), adaptive: ada, adaptCap: num(cap) || 100, minTarget: num(minT) || 1800, recoveryEnd: end, adaptFrom: from, showScore: sc, heightCm: hc, age: ag });
    setMsg("Salvato.");
  };

  const doBackup = async (how: "share" | "copy") => {
    try {
    const json = await exportAll();
    if (how === "copy") await Clipboard.setStringAsync(json);
    else {
      /* File vero con data e ora nel nome: Backup-2026-12-07_01-44.json */
      const n = new Date(), z = (x: number) => String(x).padStart(2, "0");
      const name = `Backup-${n.getFullYear()}-${z(n.getMonth() + 1)}-${z(n.getDate())}_${z(n.getHours())}-${z(n.getMinutes())}.json`;
      if (Platform.OS === "web") {
        const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([json], { type: "application/json" })); a.download = name; a.click();
        await kvSet("last_backup", ymd(new Date())); setLastBackup(ymd(new Date())); setMsg("Backup scaricato: " + name); return;
      }
      const f = new File(Paths.cache, name);
      if (f.exists) f.delete();
      f.create(); f.write(json);
      const res = await Share.share({ url: f.uri });
      if (res.action === Share.dismissedAction) { setMsg("Backup non salvato: hai chiuso la finestra senza scegliere dove metterlo."); return; }
    }
    await kvSet("last_backup", ymd(new Date())); setLastBackup(ymd(new Date()));
    setMsg(how === "copy" ? "Backup copiato negli appunti: incollalo in Note o in un file." : "Backup esportato.");
    } catch (e: any) { setMsg("Backup non riuscito: " + (e?.message || e)); }
  };
  /* Copia negli appunti i dati dei giorni scelti, nell'ordine delle colonne del Diario di CUT_DAJE!, da incollare nella cella indicata. */
  const doSheet = async (what: "macro" | "peso") => {
    const f = shFrom.trim(), t2 = shTo.trim();
    if (!isYmd(f) || !isYmd(t2) || f > t2) { setMsg("Scrivi le date come AAAA-MM-GG, dalla prima all'ultima."); return; }
    const n = dayDiff(t2, f) + 1;
    if (n > 120) { setMsg("Massimo 120 giorni alla volta."); return; }
    const days = Array.from({ length: n }, (_, i) => addDays(f, i));
    let rows: string[], col: string;
    if (what === "macro") {
      const m = await dayMacros(f, t2); const by: Record<string, { kcal: number; p: number; c: number; f: number }> = {};
      for (const r of m) by[r.date] = r;
      rows = days.map(d => (by[d] && by[d].kcal > 0 ? [by[d].kcal, by[d].p, by[d].c, by[d].f].map(x => String(Math.round(x))).join("\t") : "\t\t\t")); col = "F";
    } else {
      const h = healthAvailable ? await readRange(f, t2) : null; const w: Record<string, number[]> = {};
      for (const x of h?.weights || []) (w[x.date] ||= []).push(x.kg);
      rows = days.map(d => (w[d] ? (w[d].reduce((a, b) => a + b, 0) / w[d].length).toFixed(2).replace(".", ",") : "")); col = "D";
    }
    await Clipboard.setStringAsync(rows.join("\n"));
    if (what === "macro") { await kvSet("sheet_last", t2); }
    setMsg(`Copiati ${n} giorni (${f} → ${t2}). Nel foglio Diario seleziona la cella ${col}${2 + dayDiff(f, SHEET0)} e incolla (⌘V). ${what === "macro" ? "Kcal, proteine, carboidrati e grassi: sono le colonne F-I." : "Sono i pesi: le celle senza pesata restano vuote."}`);
  };
  /* Invia i giorni scelti allo script Apps Script del foglio, che li scrive nelle colonne D, F, G, H, I del Diario trovando la riga dalla data. */
  const doSend = async () => {
    const f = shFrom.trim(), t2 = shTo.trim();
    if (!/^https:\/\/script\.google\.com\/.+\/exec$/.test(shUrl.trim())) { setMsg("Incolla l'indirizzo dello script (finisce con /exec)."); return; }
    if (!isYmd(f) || !isYmd(t2) || f > t2 || dayDiff(t2, f) + 1 > 120) { setMsg("Date non valide (AAAA-MM-GG, massimo 120 giorni)."); return; }
    await kvSet("sheet_url", shUrl.trim()); await kvSet("sheet_tok", shTok.trim());
    setMsg("Invio in corso…");
    try {
      const m = await dayMacros(f, t2); const by: Record<string, { kcal: number; p: number; c: number; f: number }> = {};
      for (const r of m) by[r.date] = r;
      const h = healthAvailable ? await readRange(f, t2) : null; const w: Record<string, number[]> = {};
      for (const x of h?.weights || []) (w[x.date] ||= []).push(x.kg);
      const days = Array.from({ length: dayDiff(t2, f) + 1 }, (_, i) => addDays(f, i));
      const rows = days.map(d => ({
        date: d,
        kcal: by[d] && by[d].kcal > 0 ? Math.round(by[d].kcal) : null, p: by[d] && by[d].kcal > 0 ? Math.round(by[d].p) : null,
        c: by[d] && by[d].kcal > 0 ? Math.round(by[d].c) : null, f: by[d] && by[d].kcal > 0 ? Math.round(by[d].f) : null,
        kg: w[d] ? Math.round(w[d].reduce((a, b) => a + b, 0) / w[d].length * 100) / 100 : null,
        st: h?.steps?.[d] ? Math.round(h.steps[d] / 10) * 10 : null, // arrotondati alla decina
      })).filter(r => r.kcal != null || r.kg != null || r.st != null);
      if (!rows.length) { setMsg(`Nessun dato da inviare tra ${f} e ${t2}: controlla le date.`); return; }
      const res = await fetch(shUrl.trim(), { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ token: shTok.trim(), rows }) });
      const j = await res.json();
      if (!j.ok) { setMsg("Il foglio ha risposto: " + (j.error || "errore")); return; }
      await kvSet("sheet_last", t2);
      setMsg(`Foglio aggiornato: inviati ${rows.length} giorni, ${j.written} scritti${j.missing?.length ? `, ${j.missing.length} senza riga nel foglio (${j.missing.slice(0, 3).join(", ")}${j.missing.length > 3 ? "…" : ""})` : ""}.`);
    } catch (e: any) { setMsg("Invio non riuscito: " + (e?.message || e)); }
  };
  /* Tutte le sedute di pesi, una riga per serie, per la scheda Import pesi: non usa le date Dal/Al. */
  const doLifts = async () => {
    const r = liftRows(await listWorkouts(), pathStart(settings), ymd(new Date()));
    if (!r.sets) { setMsg(`Nessuna seduta di pesi dal ${dayText(pathStart(settings), true)}.`); return; }
    await Clipboard.setStringAsync(r.text);
    setMsg(`Copiate ${r.sets} serie di ${r.sessions} sedute. Nel foglio apri Import pesi, seleziona A2 e incolla.`);
  };
  const afterRestore = () => { getTemplates().then(setTpls); getSupps().then(setSupps); onImported(); };
  const doRestoreFile = async () => {
    if (Platform.OS === "web") {
      const inp = document.createElement("input"); inp.type = "file"; inp.accept = ".json,application/json,text/plain";
      inp.onchange = async () => { try { const fl = inp.files?.[0]; if (!fl) return; const r = await importAll(await fl.text()); setMsg(`Ripristinati ${r.foods} alimenti, ${r.entries} voci, ${r.templates} pasti tipo.`); afterRestore(); } catch (e: any) { setMsg(e?.message || "Non riesco a leggere il file."); } };
      inp.click(); return;
    }
    try {
      const pick = await File.pickFileAsync({ mimeTypes: ["application/json", "text/plain"] } as any);
      if (pick.canceled || !pick.result) return;
      const txt = await (pick.result as File).text();
      const r = await importAll(txt);
      setMsg(`Ripristinati ${r.foods} alimenti, ${r.entries} voci, ${r.templates} pasti tipo.`); afterRestore();
    } catch (e: any) { setMsg(e?.message || "Non riesco a leggere il file."); }
  };
  const doRestore = async () => {
    const txt = await Clipboard.getStringAsync();
    Alert.alert("Ripristinare dagli appunti?", "Aggiunge o aggiorna alimenti e voci del backup; non cancella nulla di quello che c'è già.", [
      { text: "Annulla", style: "cancel" },
      { text: "Ripristina", onPress: async () => { try { const r = await importAll(txt); setMsg(`Ripristinati ${r.foods} alimenti, ${r.entries} voci, ${r.templates} pasti tipo.`); afterRestore(); } catch (e: any) { setMsg(e.message); } } },
    ]);
  };

  return (
    <ScrollView contentContainerStyle={s.pad} keyboardShouldPersistTaps="handled">
      <Text style={s.h1}>Impostazioni</Text>
      {msg && <View style={[s.banner, { marginTop: 10 }]}><Text style={s.t}>{msg}</Text></View>}

      <Acc title="Aspetto e temi" first>
        <Text style={s.label}>Lingua</Text>
        <View style={{ flexDirection: "row", gap: 8, marginBottom: 14 }}>
          {([["it", "Italiano"], ["en", "English"]] as ["it" | "en", string][]).map(([l, n]) => (
            <Pressable key={l} onPress={() => setLang(l)} style={[s.btn2, { flex: 1, marginTop: 0, paddingHorizontal: 6 }, curLang === l && { backgroundColor: c.accentSoft, borderColor: c.accent }]}>
              <Text style={[s.btn2Text, { fontSize: 15 }, curLang === l && { fontWeight: "800" }]}>{n}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={s.label}>Modalità</Text>
        <View style={{ flexDirection: "row", gap: 8 }}>
          {([["auto", "Automatica"], ["light", "Giorno"], ["dark", "Notte"]] as [Mode, string][]).map(([m, l]) => (
            <Pressable key={m} onPress={() => setTheme({ mode: m })} style={[s.btn2, { flex: 1, marginTop: 0, paddingHorizontal: 6 }, th.mode === m && { backgroundColor: c.accentSoft, borderColor: c.accent }]}>
              <Text style={[s.btn2Text, { fontSize: 15 }, th.mode === m && { fontWeight: "800" }]}>{l}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={[s.sub, { marginTop: 6 }]}>{th.mode === "auto" ? "Segue l'impostazione dell'iPhone." : th.mode === "dark" ? "Sempre scuro, anche se l'iPhone è in modalità giorno." : "Sempre chiaro, anche se l'iPhone è in modalità notte."}</Text>
        <Text style={[s.label, { marginTop: 14 }]}>Tema colori</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
          {Object.entries(PALETTES).map(([k, p]) => {
            const v = dark ? p.dark : p.light, on = th.palette === k;
            return (
              <Pressable key={k} onPress={() => setTheme({ palette: k })} style={{ width: "30%", flexGrow: 1, borderRadius: 14, borderWidth: on ? 2.5 : 1, borderColor: on ? c.accent : c.line, backgroundColor: v.bg, padding: 8 }}>
                <View style={{ flexDirection: "row", gap: 4, marginBottom: 6 }}>
                  <View style={{ flex: 1, height: 26, borderRadius: 8, backgroundColor: v.hero }} />
                  <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: v.accent }} />
                </View>
                <View style={{ height: 8, borderRadius: 4, backgroundColor: v.card, marginBottom: 6, borderWidth: 1, borderColor: v.line }} />
                <Text numberOfLines={1} style={{ fontSize: 12, fontWeight: on ? "800" : "600", color: v.text }}>{p.name}{on ? " ✓" : ""}</Text>
              </Pressable>
            );
          })}
        </View>
      </Acc>

      <Acc title="Scadenza app e backup">
        {!expiry && <Text style={s.sub}>Nel browser l'app non scade. Su iPhone, con l'account Apple gratuito, va reinstallata dal Mac ogni {EXPIRY_DAYS} giorni.</Text>}
        {expiry?.real && (
          <>
            <Text style={s.t}>La firma scade {expiryText(expiry)}.</Text>
            <Text style={s.sub}>Dopo, l'app non si apre finché non la reinstalli dal Mac (i dati restano). Se reinstalli e la data non cambia, Xcode ha riusato la firma di prima.</Text>
          </>
        )}
        {expiry && !expiry.real && (
          <>
            <Text style={s.sub}>Non riesco a leggere la scadenza della firma. Contando {EXPIRY_DAYS} giorni dall'installazione, scade circa {expiryText(expiry)}: poi va reinstallata dal Mac (i dati restano).</Text>
            <Pressable style={s.btn2} onPress={async () => { await markInstalled(); setExpiry(await loadExpiry()); setMsg("Ok, riparte il conto dei " + EXPIRY_DAYS + " giorni da oggi."); }}><Text style={s.btn2Text}>Ho appena reinstallato l'app</Text></Pressable>
          </>
        )}
        <Text style={[s.sub, { marginTop: 12 }]}>Ultimo backup: {lastBackup || "mai"}. Salva il backup fuori dal telefono ogni tanto, e sempre prima di reinstallare.</Text>
        <Pressable style={s.btn} onPress={() => doBackup("share")}><Text style={s.btnText}>Esporta backup</Text></Pressable>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Pressable style={[s.btn2, { flex: 1 }]} onPress={() => doBackup("copy")}><Text style={s.btn2Text}>Copia backup</Text></Pressable>
          <Pressable style={[s.btn2, { flex: 1 }]} onPress={doRestore}><Text style={s.btn2Text}>Ripristina dagli appunti</Text></Pressable>
        </View>
        <Pressable style={s.btn2} onPress={doRestoreFile}><Text style={s.btn2Text}>Ripristina da file</Text></Pressable>
      </Acc>

      <Acc title="Alimenti">
        <Text style={s.sub}>Correggi, elimina o unisci gli alimenti salvati. Le voci già nel diario non cambiano.</Text>
        <Pressable style={s.btn} onPress={() => setFoodsOpen(true)}><Text style={s.btnText}>Gestisci gli alimenti</Text></Pressable>
        {foodsOpen && <FoodsModal onClose={() => setFoodsOpen(false)} />}
      </Acc>

      <Acc title={`Pasti tipo (${tpls.length})`}>
        {!tpls.length && <Text style={s.sub}>Nessuno. Su Oggi, in un pasto con voci, tocca "Salva come pasto tipo".</Text>}
        {tpls.map(tp => (
          <View key={tp.id} style={s.row}>
            <View style={{ flex: 1 }}><Text style={s.t}>{tp.name}</Text><Text style={s.sub}>{tp.items.length} voci · {fmt(tp.items.reduce((a, x) => a + x.kcal, 0))} kcal · P {fmt(tp.items.reduce((a, x) => a + x.p, 0))}</Text></View>
            <Pressable hitSlop={10} onPress={() => Alert.alert("Convertire in alimento?", tp.name + " diventa un alimento da 1 porzione (" + fmt(tp.items.reduce((a, x) => a + x.kcal, 0)) + " kcal): poi lo registri anche a frazioni, es. 3/8.", [{ text: "Annulla", style: "cancel" }, { text: "Converti", onPress: async () => { await saveFood(foodFromItems(tp.name, tp.items)); Alert.alert("Fatto", "Lo trovi tra gli alimenti, categoria Altro."); } }])} style={{ marginRight: 14 }}><Text style={[s.sub, { color: c.accent, fontWeight: "600" }]}>→ Alimento</Text></Pressable>
            <Pressable hitSlop={10} onPress={() => Alert.alert("Eliminare?", tp.name, [{ text: "Annulla", style: "cancel" }, { text: "Elimina", style: "destructive", onPress: async () => { const n = tpls.filter(x => x.id !== tp.id); await saveTemplates(n); setTpls(n); } }])}><Text style={[s.sub, { color: c.warn }]}>Elimina</Text></Pressable>
          </View>
        ))}
      </Acc>

      <Acc title={`Integratori (${supps.length})`}>
        <Text style={s.sub}>Su Oggi compare una spunta per ogni integratore, dal giorno indicato in poi; in Settimana vedi in quanti giorni l'hai preso. Rimuovere un integratore non cancella le spunte già fatte.</Text>
        {supps.map(x => (
          <View key={x.name} style={s.row}>
            <View style={{ flex: 1 }}><Text style={s.t}>{x.name}</Text><Text style={s.sub}>dal {x.from}</Text></View>
            <Pressable hitSlop={10} onPress={() => Alert.alert("Rimuovere?", x.name, [{ text: "Annulla", style: "cancel" }, { text: "Rimuovi", style: "destructive", onPress: async () => { const n = supps.filter(y => y.name !== x.name); await saveSupps(n); setSupps(n); } }])}><Text style={[s.sub, { color: c.warn }]}>Rimuovi</Text></Pressable>
          </View>
        ))}
        <TextInput style={[s.input, { marginTop: 8 }]} value={newSupp} onChangeText={setNewSupp} placeholder="Nome (es. Omega-3, Vitamina D)" placeholderTextColor={c.sub} />
        <Pressable style={s.btn} onPress={async () => { const nm = newSupp.trim(); if (!nm || supps.some(y => y.name.toLowerCase() === nm.toLowerCase())) return; const n = [...supps, { name: nm, from: ymd(new Date()) }]; await saveSupps(n); setSupps(n); setNewSupp(""); }}><Text style={s.btnText}>Aggiungi da oggi</Text></Pressable>
      </Acc>

      <Acc title="Foglio CUT_DAJE!">
        <Text style={s.sub}>Scrive i giorni scelti nel Diario di CUT_DAJE! (peso, kcal, proteine, carboidrati, grassi, passi arrotondati alla decina) trovando la riga dalla data. Kcal e macro sono quelli veri (senza il recupero virtuale); le altre stime restano incluse.</Text>
        <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>
          <View style={{ flex: 1 }}><Text style={s.label}>Dal</Text><TextInput style={s.input} value={shFrom} onChangeText={setShFrom} autoCapitalize="none" placeholder="AAAA-MM-GG" /></View>
          <View style={{ flex: 1 }}><Text style={s.label}>Al</Text><TextInput style={s.input} value={shTo} onChangeText={setShTo} autoCapitalize="none" placeholder="AAAA-MM-GG" /></View>
        </View>
        <Text style={s.label}>Indirizzo dello script (…/exec)</Text>
        <TextInput style={s.input} value={shUrl} onChangeText={setShUrl} autoCapitalize="none" autoCorrect={false} placeholder="https://script.google.com/macros/s/…/exec" />
        <Text style={s.label}>Codice segreto (lo stesso dello script)</Text>
        <TextInput style={s.input} value={shTok} onChangeText={setShTok} autoCapitalize="none" autoCorrect={false} secureTextEntry />
        <Pressable style={s.btn} onPress={doSend}><Text style={s.btnText}>Aggiorna il foglio ora</Text></Pressable>
        <Text style={[s.sub, { marginTop: 8 }]}>Oppure, senza script, copia a mano:</Text>
        <Pressable style={s.btn2} onPress={() => doSheet("macro")}><Text style={s.btn2Text}>Copia kcal e macro (colonne F-I)</Text></Pressable>
        <Pressable style={s.btn2} onPress={() => doSheet("peso")}><Text style={s.btn2Text}>Copia i pesi (colonna D)</Text></Pressable>
        <Pressable style={s.btn2} onPress={doLifts}><Text style={s.btn2Text}>Copia le sedute di pesi (scheda Import pesi)</Text></Pressable>
        <Text style={[s.sub, { marginTop: 8 }]}>Le date partono dall'ultimo giorno già copiato. Il foglio parte dal {parse(SHEET0).toLocaleDateString(LOC(), { day: "numeric", month: "long" })} nella riga 2: l'app ti dice in quale cella incollare. Non tocco le colonne con le formule.</Text>
      </Acc>

      <Acc title="Salute e Apple Watch">
        <Text style={s.sub}>{healthAvailable ? "Passi, calorie attive e peso arrivano da Salute; l'Apple Watch li sincronizza lì da solo." : "Su questo telefono non è disponibile (Android: Health Connect non ancora collegato)."}</Text>
        {healthAvailable && <Pressable style={s.btn} onPress={async () => setMsg((await connectHealth()) ? "Salute collegata. Torna su Oggi." : "Autorizzazione non concessa.")}><Text style={s.btnText}>Collega Salute</Text></Pressable>}
      </Acc>

      <Acc title="Foto con Claude">
        <Text style={s.sub}>Per tabella nutrizionale, ingredienti e foto del piatto serve una chiave API Anthropic tua (console.anthropic.com). Resta nel Keychain del telefono. {hasKey ? "Chiave presente." : "Non ancora inserita."}</Text>
        <TextInput style={[s.input, { marginTop: 8 }]} value={key} onChangeText={setKey} placeholder="sk-ant-…" placeholderTextColor={c.sub} autoCapitalize="none" autoCorrect={false} secureTextEntry />
        <Pressable style={s.btn} onPress={async () => { await setApiKey(key.trim()); setHasKey(!!key.trim()); setKey(""); setMsg(key.trim() ? "Chiave salvata." : "Chiave rimossa."); }}><Text style={s.btnText}>Salva chiave</Text></Pressable>
      </Acc>

      <Acc title="Obiettivi">
        <Text style={s.label}>Proteine obiettivo / minimo (g)</Text>
        <View style={{ flexDirection: "row", gap: 8 }}><TextInput style={[s.input, { flex: 1 }]} value={goal} onChangeText={setGoal} keyboardType="numeric" /><TextInput style={[s.input, { flex: 1 }]} value={min} onChangeText={setMin} keyboardType="numeric" /></View>
        <Pressable onPress={() => setSc(!sc)} style={[s.btn2, { marginTop: 0, marginBottom: 6 }, sc && s.sel]}><Text style={s.btn2Text}>{sc ? "✓ " : ""}Mostra il punteggio settimanale</Text></Pressable>
        <Text style={[s.sub, { marginBottom: 10 }]}>Un punteggio da 0 a 100 sugli ultimi 7 giorni chiusi, mai sul singolo giorno. Se non ti serve, spegnilo.</Text>
        <Pressable onPress={() => setAda(!ada)} style={[s.btn2, { marginTop: 0, marginBottom: 6 }, ada && s.sel]}><Text style={s.btn2Text}>{ada ? "✓ " : ""}Adegua il target agli extra</Text></Pressable>
        <Text style={[s.sub, { marginBottom: 10 }]}>Se mangi più del piano, l'eccesso si spalma sui giorni restanti con un tetto giornaliero. Non c'è nessun premio se mangi meno, e il giorno in corso non cambia mentre mangi. Nessun digiuno o cardio extra: è solo un piccolo taglio ripartito. Cambiamenti grandi di target spettano al nutrizionista.</Text>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <View style={{ flex: 1 }}><Text style={s.label}>Tetto (kcal/giorno)</Text><TextInput style={s.input} value={cap} onChangeText={setCap} keyboardType="numeric" /></View>
          <View style={{ flex: 1 }}><Text style={s.label}>Target minimo</Text><TextInput style={s.input} value={minT} onChangeText={setMinT} keyboardType="numeric" /></View>
        </View>
        <Text style={s.label}>Inizio del percorso</Text>
        <TextInput style={s.input} value={ps} onChangeText={setPs} placeholder={pathStart({ sheetRow0Date: "" })} placeholderTextColor={c.sub} autoCapitalize="none" />
        <Text style={[s.sub, { marginBottom: 10 }]}>Da qui partono medie, grafici, confronti e massimi. I dati di prima restano nel calendario, nello storico e nel backup.</Text>
        <Text style={s.label}>Conta gli extra dal giorno</Text>
        <TextInput style={s.input} value={adf} onChangeText={setAdf} placeholder="AAAA-MM-GG" placeholderTextColor={c.sub} autoCapitalize="none" />
        <Text style={s.label}>Recupera gli extra fino al</Text>
        <TextInput style={s.input} value={rEnd} onChangeText={setREnd} placeholder="AAAA-MM-GG" placeholderTextColor={c.sub} autoCapitalize="none" />
        <Text style={s.label}>Peso obiettivo (kg)</Text>
        <TextInput style={s.input} value={tk} onChangeText={setTk} keyboardType="decimal-pad" />
        <View style={{ flexDirection: "row", gap: 8 }}>
          <View style={{ flex: 1 }}><Text style={s.label}>Altezza (cm)</Text><TextInput style={s.input} value={ht} onChangeText={setHt} keyboardType="numeric" /></View>
          <View style={{ flex: 1 }}><Text style={s.label}>Età</Text><TextInput style={s.input} value={age} onChangeText={setAge} keyboardType="numeric" /></View>
        </View>
        <Text style={[s.sub, { marginBottom: 10 }]}>Altezza ed età servono a stimare quanto consumi.</Text>
        <Pressable style={s.btn} onPress={save}><Text style={s.btnText}>Salva</Text></Pressable>
        <MaintEditor settings={settings} onChange={onChange} />
      </Acc>
    </ScrollView>
  );
}
