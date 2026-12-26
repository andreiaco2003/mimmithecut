import React, { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, SectionList, Modal, Pressable, SafeAreaView, ScrollView, View } from "react-native";
import { Text, TextInput } from "./i18n";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as ImagePicker from "expo-image-picker";
import { Entry, Food, MEALS, Kind, CATEGORIES, Template } from "./types";
import { loadUsage, mealScore, totalScore, Usage } from "./ranking";
import { addEntry, foodByBarcode, getTemplates, listFoods, saveFood, foodFromItems } from "./db";
import { lookupOFF } from "./off";
import { analyze, analyzePlate } from "./ai";
import { fmt, num, uid, qtyNum, qtyText } from "./util";
import { FracPicker } from "./ui";
import { FoodEdit } from "./Foods";
import { useTheme } from "./theme";

type Mode = "search" | "scan" | "qty" | "unknown" | "new" | "busy" | "edit";
interface Draft { category: string; name: string; unit: "g" | "porzione"; base: string; kcal: string; p: string; c: string; f: string; kind: Kind; barcode: string; note: string | null; estimated: boolean; salt: string }
const emptyDraft = (barcode = ""): Draft => ({ category: "Altro", name: "", unit: "g", base: "100", kcal: "", p: "", c: "", f: "", kind: "food", barcode, note: null, estimated: false, salt: "" });


function Btn({ s, label, onPress, primary }: { s: any; label: string; onPress: () => void; primary?: boolean }) {
  return <Pressable onPress={onPress} style={primary ? s.btn : s.btn2}><Text style={primary ? s.btnText : s.btn2Text}>{label}</Text></Pressable>;
}
function Field({ s, c, label, value, onChange, kb, auto }: { s: any; c: any; label: string; value: string; onChange: (v: string) => void; kb?: "decimal-pad" | "numeric" | "default" | "numbers-and-punctuation"; auto?: boolean }) {
  return <View><Text style={s.label}>{label}</Text><TextInput autoFocus={auto} selectTextOnFocus={auto} style={s.input} value={value} onChangeText={onChange} keyboardType={kb || "default"} placeholderTextColor={c.sub} /></View>;
}

export function AddFlow({ meal, date, onClose, onDone }: { meal: string; date: string; onClose: () => void; onDone: () => void }) {
  const { c, s } = useTheme();
  const [mode, setMode] = useState<Mode>("search");
  const [foods, setFoods] = useState<Food[]>([]);
  const [q, setQ] = useState("");
  const [food, setFood] = useState<Food | null>(null);
  const [qty, setQty] = useState("");
  const [code, setCode] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState(false);
  const [draft, setDraft] = useState<Draft>(emptyDraft());
  const [qtyNew, setQtyNew] = useState("100");
  const [perm, askPerm] = useCameraPermissions();
  const [scanned, setScanned] = useState(false);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [templates, setTemplates] = useState<Template[]>([]);

  const loadAll = async () => { const f = await listFoods(); setFoods(f.filter(x => x.kind === "food")); setUsage(await loadUsage(f)); setTemplates(await getTemplates()); };
  useEffect(() => { loadAll(); }, []);
  const mealLabel = MEALS.find(m => m[0] === meal)![1];
  const term = q.trim().toLowerCase();
  const sections = useMemo(() => {
    const u = usage; if (!u) return [];
    const byScore = (a: Food, b: Food) => mealScore(u, b, meal) - mealScore(u, a, meal) || totalScore(u, b) - totalScore(u, a) || a.name.localeCompare(b.name);
    if (term) {
      const res = foods.filter(x => x.name.toLowerCase().includes(term) || x.barcode === term).sort(byScore);
      return [{ title: res.length + " risultati", data: res }];
    }
    const used = new Set<string>(); const out: { title: string; data: Food[] }[] = [];
    const add = (title: string, list: Food[]) => { const l = list.filter(x => !used.has(x.id)); l.forEach(x => used.add(x.id)); if (l.length) out.push({ title, data: l }); };
    add("★ Preferiti", foods.filter(x => x.pinned).sort(byScore));
    add("Spesso a " + mealLabel.toLowerCase(), foods.filter(x => mealScore(u, x, meal) > 0 && x.kind === "food").sort(byScore).slice(0, 10));
    add("Recenti", u.recent.map(id => foods.find(x => x.id === id)).filter((x): x is Food => !!x).slice(0, 6));
    for (const cat of CATEGORIES) add(cat, foods.filter(x => x.category === cat).sort((a, b) => a.name.localeCompare(b.name)));
    return out;
  }, [foods, usage, term, meal, mealLabel]);

  async function log(f: Food, quantity: number) {
    const r = quantity / f.base;
    const e: Entry = { id: uid(), date, meal, foodId: f.id, name: f.name, qty: quantity, unit: f.unit, kcal: f.kcal * r, p: f.p * r, c: f.c * r, f: f.f * r, type: f.kind, est: f.estimated, salt: f.salt != null ? f.salt * r : null };
    await addEntry(e); onDone(); onClose();
  }
  async function templateToFood(tp: Template) {
    const f = foodFromItems(tp.name, tp.items);
    await saveFood(f);
    setFoods(await listFoods().then(l => l.filter(x => x.kind === "food")));
    setFood(f); setQty("1"); setMode("qty");
  }
  async function addTemplate(tp: Template) {
    for (const it of tp.items) await addEntry({ ...it, id: uid(), date, meal });
    onDone(); onClose();
  }
  function pick(f: Food) { setFood(f); setQty(qtyText(f.base, f.unit)); setMode("qty"); }

  async function onCode(codeRead: string) {
    setMode("busy"); setMsg("Cerco il prodotto…");
    const own = await foodByBarcode(codeRead);
    if (own) { pick(own); return; }
    const off = await lookupOFF(codeRead);
    if (off) { setDraft({ ...emptyDraft(codeRead), name: off.name, kcal: String(Math.round(off.kcal * 10) / 10), p: String(Math.round(off.p * 10) / 10), c: String(Math.round(off.c * 10) / 10), f: String(Math.round(off.f * 10) / 10), salt: off.salt != null ? String(Math.round(off.salt * 100) / 100) : "", note: "Dati da Open Food Facts (per 100 g). Controllali con la confezione prima di salvare." }); setCode(codeRead); setMode("new"); return; }
    setCode(codeRead); setErr(false); setMsg(null); setMode("unknown");
  }

  async function photo(kind: "label" | "ingredients" | "plate") {
    const p = await ImagePicker.requestCameraPermissionsAsync();
    if (!p.granted) { setErr(true); setMsg("Serve il permesso alla fotocamera."); return; }
    const r = await ImagePicker.launchCameraAsync({ base64: true, quality: 0.6, mediaTypes: ["images"] });
    if (r.canceled || !r.assets[0]?.base64) return;
    setMode("busy"); setMsg(kind === "label" ? "Leggo la tabella nutrizionale…" : kind === "plate" ? "Stimo il piatto (porzioni, ingredienti, condimenti)…" : "Stimo i macro dagli ingredienti…");
    try {
      if (kind === "plate") {
        const pl = await analyzePlate(r.assets[0].base64);
        const k = pl.prudente > 0 ? pl.prudente : pl.kcal, sc = k / pl.kcal;
        const lines = pl.voci.map(v => `• ${v.nome}${v.grammi ? " ~" + Math.round(v.grammi) + " g" : ""}: ${Math.round(v.kcal)} kcal`).join("\n");
        const note = `STIMA DA FOTO (affidabilità ${pl.affidabilita}). Valore centrale ${Math.round(pl.kcal)} kcal${pl.range ? ", intervallo " + Math.round(pl.range[0]) + "–" + Math.round(pl.range[1]) : ""}; registro il valore prudente ${Math.round(k)} kcal.\n${lines}\n${pl.ipotesi}${pl.fattori.length ? "\nPesano di più: " + pl.fattori.join("; ") + "." : ""}`;
        setDraft({ ...emptyDraft(), name: "Stima " + pl.nome, unit: "porzione", base: "1", kcal: String(Math.round(k)), p: String(Math.round(pl.p * sc * 10) / 10), c: String(Math.round(pl.c * sc * 10) / 10), f: String(Math.round(pl.f * sc * 10) / 10), note, estimated: true });
        setQtyNew("1"); setCode(null); setMode("new"); return;
      }
      const a = await analyze(kind, r.assets[0].base64);
      const v = a.per100; const t = (x: number | null) => (x == null ? "" : String(Math.round(x * 100) / 100));
      let note: string;
      if (kind === "label") {
        const miss = (["kcal", "p", "c", "f"] as const).filter(k => v[k] == null);
        note = "Valori letti dall'etichetta, per 100 g. Controllali prima di salvare." + (miss.length ? " Non leggibili: " + miss.join(", ") + "." : "") + (a.note ? " " + a.note : "");
      } else {
        note = "STIMA dagli ingredienti, affidabilità " + (a.reliability || "media") + "." + (a.range ? ` Intervallo kcal: ${Math.round(a.range[0])}–${Math.round(a.range[1])}.` : "") + " " + (a.note || "") + " Non è un dato di etichetta: l'errore può arrivare al 15–25%.";
      }
      setDraft({ ...emptyDraft(code || ""), kcal: t(v.kcal), p: t(v.p), c: t(v.c), f: t(v.f), note, estimated: kind === "ingredients" });
      setMode("new");
    } catch (e: any) { setErr(true); setMsg(e.message || "Analisi non riuscita."); setMode("unknown"); }
  }

  async function saveNew(how: "log" | "save" | "once") {
    const base = num(draft.base);
    if (!draft.name.trim() || !(base > 0) || draft.kcal === "") { setErr(true); setMsg("Servono almeno nome, quantità di riferimento e kcal."); return; }
    const f: Food = { id: uid(), name: draft.name.trim(), unit: draft.unit, base, kcal: num(draft.kcal), p: num(draft.p), c: num(draft.c), f: num(draft.f), kind: draft.kind, barcode: draft.barcode.replace(/\D/g, "") || null, estimated: draft.estimated, salt: draft.salt.trim() === "" ? null : num(draft.salt), category: draft.kind === "food" ? draft.category : "Stime", pinned: false, uses: {} };
    if (how !== "save") { const qn = qtyNum(qtyNew); if (!(qn > 0)) { setErr(true); setMsg("Scrivi quanto ne mangi."); return; } }
    setMsg(null);
    if (how === "once") {
      const qn = qtyNum(qtyNew), r = qn / base;
      await addEntry({ id: uid(), date, meal, foodId: null, name: f.name, qty: qn, unit: f.unit, kcal: f.kcal * r, p: f.p * r, c: f.c * r, f: f.f * r, type: f.kind, est: f.estimated, salt: f.salt != null ? f.salt * r : null });
      onDone(); onClose(); return;
    }
    await saveFood(f);
    if (how === "log") await log(f, qtyNum(qtyNew));
    else { setFoods(await listFoods()); pick(f); }
  }

  return (
    <Modal animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={s.screen}>
        <View style={[s.row, { paddingHorizontal: 16 }]}>
          <Text style={s.h1}>{mode === "new" ? "Nuovo alimento" : mode === "edit" ? "Modifica alimento" : "Aggiungi a " + mealLabel}</Text>
          <Pressable onPress={onClose} accessibilityLabel="Chiudi"><Text style={[s.h1, { color: c.accent }]}>×</Text></Pressable>
        </View>

        {mode === "busy" && <View style={{ padding: 24, alignItems: "center" }}><ActivityIndicator /><Text style={[s.t, { marginTop: 12 }]}>{msg}</Text></View>}

        {mode === "search" && (
          <View style={{ flex: 1, paddingHorizontal: 16 }}>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <TextInput style={[s.input, { flex: 1 }]} value={q} onChangeText={setQ} placeholder="Cerca alimento o codice" placeholderTextColor={c.sub} autoCapitalize="none" />
              <Pressable onPress={async () => { if (!perm?.granted) { const r = await askPerm(); if (!r.granted) return; } setScanned(false); setMode("scan"); }} style={[s.btn, { marginTop: 0, marginBottom: 10, paddingVertical: 12 }]} accessibilityLabel="Scansiona codice a barre"><Text style={s.btnText}>▥ Scansiona</Text></Pressable>
            </View>
            <View style={{ flexDirection: "row", gap: 8, marginBottom: 6 }}>
              <Pressable onPress={() => photo("plate")} style={[s.btn2, { flex: 1, marginTop: 0, paddingVertical: 10 }]}><Text style={[s.btn2Text, { fontSize: 14 }]}>📷 Foto piatto</Text></Pressable>
              <Pressable onPress={() => { setDraft({ ...emptyDraft(), unit: "porzione", base: "1" }); setQtyNew("1"); setCode(null); setMode("new"); }} style={[s.btn2, { flex: 1, marginTop: 0, paddingVertical: 10 }]}><Text style={[s.btn2Text, { fontSize: 14 }]}>⚡ Voce veloce</Text></Pressable>
            </View>
            {!term && templates.length > 0 && (
              <View style={{ marginBottom: 4 }}>
                <Text style={[s.section, { marginTop: 6, marginBottom: 6 }]}>Pasti tipo</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                  {[...templates].sort((a, b) => Number(b.meal === meal) - Number(a.meal === meal)).map(tp => (
                    <Pressable key={tp.id} onPress={() => addTemplate(tp)} style={[s.card, { marginBottom: 6, marginRight: 8, paddingVertical: 10, minWidth: 130 }]}>
                      <Text style={s.t} numberOfLines={1}>{tp.name}</Text>
                      <Text style={s.sub}>{fmt(tp.items.reduce((a, x) => a + x.kcal, 0))} kcal · P {fmt(tp.items.reduce((a, x) => a + x.p, 0))}</Text>
                      <Pressable onPress={() => templateToFood(tp)} hitSlop={6}><Text style={[s.sub, { color: c.accent, fontWeight: "600", marginTop: 4 }]}>→ Alimento (con frazioni)</Text></Pressable>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>
            )}
            <SectionList sections={sections} keyExtractor={x => x.id} keyboardShouldPersistTaps="handled" stickySectionHeadersEnabled
              ListEmptyComponent={<Text style={s.sub}>{foods.length ? "Nessun risultato." : "Ancora nessun alimento: importalo da Impostazioni o crealo qui sotto."}</Text>}
              renderSectionHeader={({ section }) => <View style={{ backgroundColor: c.bg, paddingTop: 10, paddingBottom: 4 }}><Text style={s.section}>{section.title}</Text></View>}
              renderItem={({ item }) => (
                <Pressable onPress={() => { setFood(item); setQty(qtyText(usage?.lastQty[item.id] ?? item.base, item.unit)); setMode("qty"); }} style={[s.row, { borderBottomWidth: 0.5, borderColor: c.line }]}>
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text style={s.t} numberOfLines={1}>{item.name}</Text>
                    <Text style={s.sub}>{fmt(item.kcal)} kcal · P {fmt(item.p, 1)} ogni {fmt(item.base)} {item.unit}{item.kind !== "food" ? " · stima" : ""}{item.estimated ? " · macro stimati" : ""}</Text>
                  </View>
                  <Text style={{ fontSize: 22, color: c.accent }}>›</Text>
                </Pressable>
              )} />
            {/^\d{8,14}$/.test(term) && !sections.some(x => x.data.length) && <Btn s={s} primary label={"Codice " + term + " non trovato: cercalo online"} onPress={() => onCode(term)} />}
            <Btn s={s} label="+ Nuovo alimento" onPress={() => { setDraft(emptyDraft()); setCode(null); setMode("new"); }} />
          </View>
        )}

        {mode === "scan" && (
          <View style={{ flex: 1 }}>
            <CameraView style={{ flex: 1 }} facing="back"
              barcodeScannerSettings={{ barcodeTypes: ["ean13", "ean8", "upc_a", "upc_e"] }}
              onBarcodeScanned={scanned ? undefined : (r) => { setScanned(true); onCode(r.data); }} />
            <View style={{ padding: 16 }}><Text style={[s.sub, { textAlign: "center" }]}>Inquadra le barre del prodotto</Text><Btn s={s} label="Annulla" onPress={() => setMode("search")} /></View>
          </View>
        )}

        {mode === "qty" && food && (
          <ScrollView contentContainerStyle={s.pad} keyboardShouldPersistTaps="handled">
            <View style={s.hero}>
              <Text style={[s.heroSub, { marginBottom: 4 }]}>{mealLabel}</Text>
              <Text style={[s.heroT, { fontSize: 20 }]}>{food.name}</Text>
              <Text style={[s.heroBig, { marginTop: 10 }]}>{qtyNum(qty) > 0 ? fmt(food.kcal * qtyNum(qty) / food.base) : "—"}<Text style={s.heroSub}>  kcal</Text></Text>
              <Text style={s.heroSub}>{fmt(food.kcal)} kcal · P {fmt(food.p, 1)} · C {fmt(food.c, 1)} · G {fmt(food.f, 1)}{food.salt != null ? ` · sale ${fmt(food.salt, 2)} g` : ""} ogni {fmt(food.base)} {food.unit}</Text>
            </View>
            <Field s={s} c={c} auto label={"Quantità (" + food.unit + ")" + (qtyNum(qty) > 0 && qty.includes("/") ? " = " + fmt(qtyNum(qty), 3) : "")} value={qty} onChange={setQty} kb="numbers-and-punctuation" />
            <FracPicker onPick={setQty} />
            {qtyNum(qty) > 0 && (
              <View style={s.chips}>
                <View style={s.chip}><Text style={s.chipV}>{fmt(food.p * qtyNum(qty) / food.base, 1)}</Text><Text style={s.chipL}>PROTEINE</Text></View>
                <View style={s.chip}><Text style={s.chipV}>{fmt(food.c * qtyNum(qty) / food.base, 1)}</Text><Text style={s.chipL}>CARBO</Text></View>
                <View style={s.chip}><Text style={s.chipV}>{fmt(food.f * qtyNum(qty) / food.base, 1)}</Text><Text style={s.chipL}>GRASSI</Text></View>
              </View>
            )}
            <Btn s={s} primary label="Aggiungi" onPress={() => qtyNum(qty) > 0 && log(food, qtyNum(qty))} />
            <Btn s={s} label="Modifica alimento" onPress={() => setMode("edit")} />
            <Btn s={s} label="Indietro" onPress={() => setMode("search")} />
          </ScrollView>
        )}

        {mode === "edit" && food && <FoodEdit food={food} foods={foods} onBack={() => setMode("qty")} onDone={f => { loadAll(); if (f) pick(f); else setMode("search"); }} />}

        {mode === "unknown" && (
          <ScrollView contentContainerStyle={s.pad}>
            <Text style={s.h2}>{code ? "Prodotto non trovato" : "Aggiungi un alimento"}</Text>
            {msg && <View style={s.banner}><Text style={[s.t, err && { color: c.warn }]}>{msg}</Text></View>}
            {code && <Text style={[s.sub, { marginVertical: 8 }]}>Codice {code}. Lo aggiungi una volta sola: la prossima scansione lo trova.</Text>}
            <Text style={s.sub}>Se ha la tabella nutrizionale, fotografala. Se non ce l'ha (pane fresco, gastronomia), fotografa l'elenco ingredienti e stimo i macro.</Text>
            <Btn s={s} primary label="Foto tabella nutrizionale" onPress={() => photo("label")} />
            <Btn s={s} label="Foto ingredienti (stima)" onPress={() => photo("ingredients")} />
            <Btn s={s} label="Inserisci a mano" onPress={() => { setDraft(emptyDraft(code || "")); setMsg(null); setMode("new"); }} />
            <Btn s={s} label="Indietro" onPress={() => { setMsg(null); setMode("search"); }} />
          </ScrollView>
        )}

        {mode === "new" && (
          <ScrollView contentContainerStyle={s.pad} keyboardShouldPersistTaps="handled">
            {draft.note && <View style={s.banner}><Text style={s.t}>{draft.note}</Text></View>}
            {msg && <View style={s.banner}><Text style={[s.t, { color: c.warn }]}>{msg}</Text></View>}
            <Field s={s} c={c} label="Nome (lo scrivi tu)" value={draft.name} onChange={v => setDraft({ ...draft, name: v })} />
            <View style={{ flexDirection: "row", gap: 8, marginBottom: 10 }}>
              {(["g", "porzione"] as const).map(u => (
                <Pressable key={u} onPress={() => { setDraft({ ...draft, unit: u, base: u === "g" ? "100" : "1" }); setQtyNew(u === "g" ? "100" : "1"); }} style={[s.btn2, { flex: 1, marginTop: 0 }, draft.unit === u && s.sel]}><Text style={s.btn2Text}>{u === "g" ? "grammi" : "porzione"}</Text></Pressable>
              ))}
            </View>
            <Field s={s} c={c} label="Quantità di riferimento" value={draft.base} onChange={v => setDraft({ ...draft, base: v })} kb="decimal-pad" />
            <Field s={s} c={c} label="kcal" value={draft.kcal} onChange={v => setDraft({ ...draft, kcal: v })} kb="decimal-pad" />
            <Field s={s} c={c} label="Proteine (g)" value={draft.p} onChange={v => setDraft({ ...draft, p: v })} kb="decimal-pad" />
            <Field s={s} c={c} label="Carboidrati (g)" value={draft.c} onChange={v => setDraft({ ...draft, c: v })} kb="decimal-pad" />
            <Field s={s} c={c} label="Grassi (g)" value={draft.f} onChange={v => setDraft({ ...draft, f: v })} kb="decimal-pad" />
            <Field s={s} c={c} label="Sale (g, facoltativo: dalla tabella nutrizionale)" value={draft.salt} onChange={v => setDraft({ ...draft, salt: v })} kb="decimal-pad" />
            <Field s={s} c={c} label="Codice a barre (facoltativo)" value={draft.barcode} onChange={v => setDraft({ ...draft, barcode: v })} kb="numeric" />
            <Text style={s.label}>Categoria</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
              {CATEGORIES.map(cat => (
                <Pressable key={cat} onPress={() => setDraft({ ...draft, category: cat })} style={[s.btn2, { marginTop: 0, paddingVertical: 6, paddingHorizontal: 10 }, draft.category === cat && s.sel]}><Text style={[s.btn2Text, { fontSize: 13 }]}>{cat}</Text></Pressable>
              ))}
            </View>
            <Field s={s} c={c} label="Quanto ne mangi adesso (stessa unità; anche 3/8)" value={qtyNew} onChange={setQtyNew} kb="numbers-and-punctuation" />
            <FracPicker onPick={setQtyNew} />
            <Btn s={s} primary label="Salva tra gli alimenti e aggiungi" onPress={() => saveNew("log")} />
            <Btn s={s} label="Solo oggi (non salvare tra gli alimenti)" onPress={() => saveNew("once")} />
            <Btn s={s} label="Solo salva" onPress={() => saveNew("save")} />
            <Btn s={s} label="Indietro" onPress={() => { setMsg(null); setMode(code ? "unknown" : "search"); }} />
          </ScrollView>
        )}
      </SafeAreaView>
    </Modal>
  );
}
