import React, { useCallback, useEffect, useMemo, useState } from "react";
import { FlatList, Modal, Pressable, SafeAreaView, ScrollView, View } from "react-native";
import { Alert, Text, TextInput } from "./i18n";
import { deleteFood, listFoods, mergeFoods, saveFood } from "./db";
import { findDuplicates } from "./duplicates";
import { CATEGORIES, Food, Unit } from "./types";
import { fmt, num } from "./util";
import { useTheme } from "./theme";

const UNITS: [Unit, string][] = [["g", "grammi"], ["ml", "ml"], ["porzione", "porzione"], ["cucchiai", "cucchiai"]];
const show = (n: number | null | undefined) => (n == null ? "" : String(Math.round(n * 100) / 100));
const info = (f: Food) => `${fmt(f.kcal)} kcal · P ${fmt(f.p, 1)} · C ${fmt(f.c, 1)} · G ${fmt(f.f, 1)} ogni ${fmt(f.base)} ${f.unit}`;

/* Chiede conferma e unisce: resta `keep`, l'altro sparisce. */
function askMerge(keep: Food, drop: Food, done: (f: Food) => void) {
  const lost = keep.barcode && drop.barcode && keep.barcode !== drop.barcode ? ` Il codice a barre ${drop.barcode} non verrà più riconosciuto.` : "";
  Alert.alert("Unire i due alimenti?", `Resta "${keep.name}" (${info(keep)}). "${drop.name}" viene eliminato. Le voci già nel diario non cambiano valori.${lost} Non si può annullare.`, [
    { text: "Annulla", style: "cancel" },
    { text: "Unisci", style: "destructive", onPress: async () => { try { done(await mergeFoods(keep, drop)); } catch (e: any) { Alert.alert("Unione non riuscita", String(e?.message || e)); } } },
  ]);
}

function FoodRow({ f, onPress }: { f: Food; onPress: () => void }) {
  const { c, s } = useTheme();
  return (
    <Pressable onPress={onPress} style={[s.row, { borderBottomWidth: 0.5, borderColor: c.line }]}>
      <View style={{ flex: 1, paddingRight: 8 }}><Text style={s.t}>{f.name}</Text><Text style={s.sub}>{info(f)}</Text></View>
      <Text style={{ fontSize: 22, color: c.accent }}>›</Text>
    </Pressable>
  );
}
function Field({ label, value, onChange, kb }: { label: string; value: string; onChange: (v: string) => void; kb?: "decimal-pad" | "numeric" }) {
  const { s } = useTheme();
  return <View><Text style={s.label}>{label}</Text><TextInput style={s.input} value={value} onChangeText={onChange} keyboardType={kb || "default"} /></View>;
}

/* Scheda di un alimento: modifica, unione ed eliminazione. onDone riceve l'alimento che resta, o null se è stato eliminato. */
export function FoodEdit({ food, foods, onDone, onBack }: { food: Food; foods: Food[]; onDone: (f: Food | null) => void; onBack: () => void }) {
  const { c, s } = useTheme();
  const [d, setD] = useState({ name: food.name, base: show(food.base), kcal: show(food.kcal), p: show(food.p), c: show(food.c), f: show(food.f), salt: show(food.salt), barcode: food.barcode || "" });
  const [unit, setUnit] = useState<Unit>(food.unit);
  const [cat, setCat] = useState(food.category);
  const [merging, setMerging] = useState(false);
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const set = (k: keyof typeof d) => (v: string) => setD(x => ({ ...x, [k]: v }));
  const others = foods.filter(x => x.id !== food.id && x.name.toLowerCase().includes(q.trim().toLowerCase()));

  const save = async () => {
    // un campo non toccato tiene il valore preciso, senza l'arrotondamento mostrato
    const val = (k: "base" | "kcal" | "p" | "c" | "f") => (d[k] === show(food[k]) ? food[k] : num(d[k]));
    if (!d.name.trim() || !(val("base") > 0) || !d.kcal.trim()) { setMsg("Servono almeno nome, quantità di riferimento e kcal."); return; }
    const barcode = d.barcode.replace(/\D/g, "") || null;
    const twin = barcode && foods.find(x => x.id !== food.id && x.barcode === barcode);
    if (twin) { setMsg(`Questo codice a barre è già di "${twin.name}": se sono lo stesso prodotto, uniscili.`); return; }
    const f: Food = { ...food, name: d.name.trim(), unit, base: val("base"), kcal: val("kcal"), p: val("p"), c: val("c"), f: val("f"), salt: d.salt.trim() === "" ? null : d.salt === show(food.salt) ? food.salt : num(d.salt), barcode, category: cat };
    try { await saveFood(f); onDone(f); } catch (e: any) { setMsg("Salvataggio non riuscito: " + (e?.message || e)); }
  };
  const remove = () => Alert.alert("Eliminare l'alimento?", `"${food.name}" sparisce dall'elenco. Le voci già nel diario restano.`, [
    { text: "Annulla", style: "cancel" },
    { text: "Elimina", style: "destructive", onPress: async () => { await deleteFood(food.id); onDone(null); } },
  ]);

  if (merging) return (
    <View style={{ flex: 1, paddingHorizontal: 16 }}>
      <Text style={[s.t, { marginBottom: 8 }]}>Quale alimento è un doppione di "{food.name}"? Quello che tocchi viene eliminato.</Text>
      <TextInput style={s.input} value={q} onChangeText={setQ} placeholder="Cerca alimento" placeholderTextColor={c.sub} autoCapitalize="none" />
      <FlatList data={others} keyExtractor={x => x.id} keyboardShouldPersistTaps="handled" renderItem={({ item }) => <FoodRow f={item} onPress={() => askMerge(food, item, onDone)} />} />
      <Pressable style={s.btn2} onPress={() => setMerging(false)}><Text style={s.btn2Text}>Indietro</Text></Pressable>
    </View>
  );
  return (
    <ScrollView contentContainerStyle={s.pad} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      <Text style={[s.sub, { marginBottom: 8 }]}>Le modifiche valgono da ora in poi: le voci già nel diario restano com'erano.</Text>
      {msg && <View style={s.banner}><Text style={[s.t, { color: c.warn }]}>{msg}</Text></View>}
      <Field label="Nome" value={d.name} onChange={set("name")} />
      <Text style={s.label}>Unità</Text>
      <View style={{ flexDirection: "row", gap: 6, marginBottom: 10 }}>
        {UNITS.map(([u, n]) => <Pressable key={u} onPress={() => setUnit(u)} style={[s.btn2, { flex: 1, marginTop: 0, paddingHorizontal: 2, paddingVertical: 10 }, unit === u && s.sel]}><Text style={[s.btn2Text, { fontSize: 13 }]}>{n}</Text></Pressable>)}
      </View>
      <Field label="Quantità di riferimento" value={d.base} onChange={set("base")} kb="decimal-pad" />
      <Field label="kcal" value={d.kcal} onChange={set("kcal")} kb="decimal-pad" />
      <Field label="Proteine (g)" value={d.p} onChange={set("p")} kb="decimal-pad" />
      <Field label="Carboidrati (g)" value={d.c} onChange={set("c")} kb="decimal-pad" />
      <Field label="Grassi (g)" value={d.f} onChange={set("f")} kb="decimal-pad" />
      <Field label="Sale (g, facoltativo: dalla tabella nutrizionale)" value={d.salt} onChange={set("salt")} kb="decimal-pad" />
      <Field label="Codice a barre (facoltativo)" value={d.barcode} onChange={set("barcode")} kb="numeric" />
      <Text style={s.label}>Categoria</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
        {CATEGORIES.map(x => <Pressable key={x} onPress={() => setCat(x)} style={[s.btn2, { marginTop: 0, paddingVertical: 6, paddingHorizontal: 10 }, cat === x && s.sel]}><Text style={[s.btn2Text, { fontSize: 13 }]}>{x}</Text></Pressable>)}
      </View>
      <Pressable style={s.btn} onPress={save}><Text style={s.btnText}>Salva modifiche</Text></Pressable>
      <Pressable style={s.btn2} onPress={() => setMerging(true)}><Text style={s.btn2Text}>Unisci con un doppione</Text></Pressable>
      <Pressable style={s.btn2} onPress={remove}><Text style={[s.btn2Text, { color: c.warn }]}>Elimina alimento</Text></Pressable>
      <Pressable style={s.btn2} onPress={onBack}><Text style={s.btn2Text}>Indietro</Text></Pressable>
    </ScrollView>
  );
}

/* Elenco completo degli alimenti, con i possibili doppioni in cima. */
export function FoodsModal({ onClose }: { onClose: () => void }) {
  const { c, s } = useTheme();
  const [foods, setFoods] = useState<Food[] | null>(null);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<Food | null>(null);
  const reload = useCallback(async () => setFoods((await listFoods()).filter(x => x.kind === "food")), []);
  useEffect(() => { reload(); }, [reload]);
  const dups = useMemo(() => findDuplicates(foods || []), [foods]);
  const term = q.trim().toLowerCase();
  const list = (foods || []).filter(x => x.name.toLowerCase().includes(term) || x.barcode === term);
  return (
    <Modal animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={s.screen}>
        <View style={[s.row, { paddingHorizontal: 16 }]}>
          <Text style={s.h1}>{sel ? "Modifica alimento" : "I tuoi alimenti"}</Text>
          <Pressable onPress={onClose} accessibilityLabel="Chiudi" hitSlop={10}><Text style={[s.h1, { color: c.accent }]}>×</Text></Pressable>
        </View>
        {sel ? <FoodEdit key={sel.id} food={sel} foods={foods || []} onBack={() => setSel(null)} onDone={() => { setSel(null); reload(); }} /> : (
          <View style={{ flex: 1, paddingHorizontal: 16 }}>
            <TextInput style={s.input} value={q} onChangeText={setQ} placeholder="Cerca alimento o codice" placeholderTextColor={c.sub} autoCapitalize="none" />
            <FlatList data={list} keyExtractor={x => x.id} keyboardShouldPersistTaps="handled"
              ListEmptyComponent={foods ? <Text style={s.sub}>Nessun risultato.</Text> : undefined}
              ListHeaderComponent={!term && dups.length > 0 ? (
                <View style={{ marginBottom: 8 }}>
                  <Text style={s.section}>Possibili doppioni ({dups.length})</Text>
                  <Text style={[s.sub, { marginBottom: 6 }]}>Tocca quello da tenere: l'altro viene unito.</Text>
                  {dups.slice(0, 20).map(([a, b]) => (
                    <View key={a.id + b.id} style={[s.card, { paddingVertical: 4 }]}>
                      <FoodRow f={a} onPress={() => askMerge(a, b, reload)} />
                      <FoodRow f={b} onPress={() => askMerge(b, a, reload)} />
                    </View>
                  ))}
                  <Text style={[s.section, { marginTop: 8 }]}>Tutti gli alimenti</Text>
                </View>
              ) : undefined}
              renderItem={({ item }) => <FoodRow f={item} onPress={() => setSel(item)} />} />
          </View>
        )}
      </SafeAreaView>
    </Modal>
  );
}
