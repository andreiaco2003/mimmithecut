import React, { useEffect, useRef, useState } from "react";
import { LOC } from "./lang";
import { KeyboardAvoidingView, Modal, Platform, Pressable, SafeAreaView, ScrollView, View } from "react-native";
import { Alert, Text, TextInput } from "./i18n";
import { getLabs, saveLabs, Lab } from "./db";
import { Calendar } from "./Calendar";
import { fmt, num, parse, uid, ymd } from "./util";
import { useTheme } from "./theme";

/* Esami del sangue. I range sono indicativi (adulto, uomo): valgono sempre quelli stampati sul referto del tuo laboratorio. */
type M = { k: string; label: string; unit: string; dec: number; lo: number; hi: number };
const MARKERS: M[] = [
  { k: "vitd", label: "Vitamina D (25-OH)", unit: "ng/mL", dec: 0, lo: 30, hi: 100 },
  { k: "b12", label: "Vitamina B12", unit: "pg/mL", dec: 0, lo: 200, hi: 900 },
  { k: "ferr", label: "Ferritina", unit: "ng/mL", dec: 0, lo: 30, hi: 400 },
  { k: "fe", label: "Ferro", unit: "µg/dL", dec: 0, lo: 65, hi: 175 },
  { k: "mg", label: "Magnesio", unit: "mg/dL", dec: 1, lo: 1.7, hi: 2.6 },
  { k: "hb", label: "Emoglobina", unit: "g/dL", dec: 1, lo: 13.5, hi: 17.5 },
  { k: "ctot", label: "Colesterolo totale", unit: "mg/dL", dec: 0, lo: 0, hi: 200 },
  { k: "ldl", label: "Colesterolo LDL", unit: "mg/dL", dec: 0, lo: 0, hi: 115 },
  { k: "hdl", label: "Colesterolo HDL", unit: "mg/dL", dec: 0, lo: 40, hi: 200 },
  { k: "tg", label: "Trigliceridi", unit: "mg/dL", dec: 0, lo: 0, hi: 150 },
  { k: "glu", label: "Glicemia", unit: "mg/dL", dec: 0, lo: 70, hi: 100 },
  { k: "tsh", label: "TSH", unit: "mIU/L", dec: 2, lo: 0.4, hi: 4 },
  { k: "testo", label: "Testosterone totale", unit: "ng/dL", dec: 0, lo: 250, hi: 900 },
];
const dShort = (d: string) => parse(d).toLocaleDateString(LOC(), { day: "numeric", month: "short", year: "2-digit" });
const dLong = (d: string) => parse(d).toLocaleDateString(LOC(), { day: "numeric", month: "long", year: "numeric" });
const rangeTxt = (m: M) => (m.lo <= 0 ? `< ${fmt(m.hi, m.dec)}` : m.hi >= 200 && m.k === "hdl" ? `> ${fmt(m.lo, m.dec)}` : `${fmt(m.lo, m.dec)}–${fmt(m.hi, m.dec)}`);

function Editor({ rec, onClose, onSave, onDelete }: { rec: Lab; onClose: () => void; onSave: (l: Lab) => void; onDelete?: () => void }) {
  const { c, s } = useTheme();
  const [date, setDate] = useState(rec.date);
  const [note, setNote] = useState(rec.note);
  const [cal, setCal] = useState(false);
  const [v, setV] = useState<Record<string, string>>(() => Object.fromEntries(MARKERS.map(m => [m.k, rec.v[m.k] != null ? String(rec.v[m.k]).replace(".", ",") : ""])));
  const save = () => {
    const out: Record<string, number> = {};
    for (const m of MARKERS) { const x = num(v[m.k]); if (v[m.k].trim() && x > 0) out[m.k] = x; }
    if (!Object.keys(out).length) { Alert.alert("Nessun valore", "Inserisci almeno un valore."); return; }
    onSave({ id: rec.id, date, note: note.trim(), v: out });
  };
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={s.screen}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <View style={[s.row, { paddingHorizontal: 16, paddingTop: 8 }]}>
            <Pressable onPress={onClose} hitSlop={10}><Text style={[s.t, { color: c.accent, fontWeight: "700" }]}>Chiudi</Text></Pressable>
            <Text style={s.h2}>Esami</Text>
            <Pressable onPress={save} hitSlop={10}><Text style={[s.t, { color: c.accent, fontWeight: "800" }]}>Salva</Text></Pressable>
          </View>
          <ScrollView contentContainerStyle={s.pad} keyboardShouldPersistTaps="handled">
            <Text style={s.label}>Data del prelievo</Text>
            <Pressable style={[s.btn2, { marginTop: 0, marginBottom: 10, alignItems: "flex-start" }]} onPress={() => setCal(true)}><Text style={s.btn2Text}>{dLong(date)} ▾</Text></Pressable>
            <Text style={[s.sub, { marginBottom: 8 }]}>Compila solo i valori che hai nel referto.</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between" }}>
              {MARKERS.map(m => (
                <View key={m.k} style={{ width: "48%" }}>
                  <Text style={s.label}>{m.label} ({m.unit})</Text>
                  <TextInput style={s.input} value={v[m.k]} onChangeText={x => setV(o => ({ ...o, [m.k]: x }))} keyboardType="decimal-pad" placeholder="—" placeholderTextColor={c.sub} />
                </View>
              ))}
            </View>
            <Text style={s.label}>Note (laboratorio, a digiuno o no)</Text>
            <TextInput style={[s.input, { minHeight: 70 }]} value={note} onChangeText={setNote} multiline placeholder="facoltative" placeholderTextColor={c.sub} />
            <Pressable style={s.btn} onPress={save}><Text style={s.btnText}>Salva esami</Text></Pressable>
            {onDelete && <Pressable style={s.btn2} onPress={onDelete}><Text style={[s.btn2Text, { color: c.warn }]}>Elimina</Text></Pressable>}
          </ScrollView>
        </KeyboardAvoidingView>
        <Calendar visible={cal} value={date} onPick={setDate} onClose={() => setCal(false)} />
      </SafeAreaView>
    </Modal>
  );
}

export function LabsCard() {
  const { c, s } = useTheme();
  const tbl = useRef<any>(null);
  const [list, setList] = useState<Lab[]>([]);
  const [ready, setReady] = useState(false);
  const [edit, setEdit] = useState<Lab | null>(null);
  useEffect(() => { getLabs().then(x => { setList(x); setReady(true); }); }, []);
  const persist = async (n: Lab[]) => { n = [...n].sort((a, b) => a.date.localeCompare(b.date)); await saveLabs(n); setList(n); };
  const upsert = async (l: Lab) => { await persist([...list.filter(x => x.id !== l.id), l]); setEdit(null); };
  const del = (l: Lab) => Alert.alert("Eliminare gli esami?", dLong(l.date), [{ text: "Annulla", style: "cancel" }, { text: "Elimina", style: "destructive", onPress: async () => { await persist(list.filter(x => x.id !== l.id)); setEdit(null); } }]);
  if (!ready) return null;

  const cols = list.slice(-4);
  const shown = MARKERS.filter(m => cols.some(r => r.v[m.k] != null));
  const out = (m: M, x: number) => x < m.lo || x > m.hi;

  return (
    <View style={s.card}>
      <View style={s.row}>
        <Text style={s.section}>Esami del sangue</Text>
        <Pressable onPress={() => setEdit({ id: uid(), date: ymd(new Date()), note: "", v: {} })} hitSlop={10}><Text style={[s.t, { color: c.accent, fontWeight: "700" }]}>+ Nuovi</Text></Pressable>
      </View>
      {!list.length && <Text style={s.sub}>Nessun esame inserito. Con vitamina D, B12, ferritina, magnesio e il resto del referto puoi seguire l'andamento nel tempo accanto a BIA e peso.</Text>}
      {!!shown.length && (
        <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }} ref={tbl} onContentSizeChange={() => tbl.current?.scrollToEnd({ animated: false })}>
            <View>
              <View style={{ flexDirection: "row" }}>
                <Text style={[s.sub, { width: 150 }]} />
                <Text style={[s.sub, { width: 74, textAlign: "right" }]}>range</Text>
                {cols.map(r => <Pressable key={r.id} onPress={() => setEdit(r)} onLongPress={() => del(r)} style={{ width: 74 }}><Text style={[s.sub, { fontWeight: "700", color: c.accent, textAlign: "right" }]}>{dShort(r.date)}</Text></Pressable>)}
              </View>
              {shown.map(m => (
                <View key={m.k} style={{ flexDirection: "row", paddingVertical: 5, borderTopWidth: 0.5, borderColor: c.line }}>
                  <Text style={[s.t, { width: 150, fontSize: 13 }]}>{m.label} <Text style={s.sub}>{m.unit}</Text></Text>
                  <Text style={[s.sub, { width: 74, textAlign: "right", fontSize: 12 }]}>{rangeTxt(m)}</Text>
                  {cols.map(r => { const x = r.v[m.k]; return <Text key={r.id} style={[s.t, { width: 74, textAlign: "right", fontSize: 13 }, x != null && out(m, x) && { color: c.warn, fontWeight: "700" }]}>{x != null ? fmt(x, m.dec) : "—"}</Text>; })}
                </View>
              ))}
            </View>
          </ScrollView>
          <Text style={[s.sub, { marginTop: 8 }]}>Tocca una data per modificare, tienila premuta per eliminare. Il colore evidenzia i valori fuori dal range indicativo qui accanto: i range cambiano da laboratorio a laboratorio e valgono quelli del tuo referto. Un valore fuori range non è una diagnosi: se ti torna, parlane con il medico o il nutrizionista.</Text>
        </>
      )}
      {edit && <Editor rec={edit} onClose={() => setEdit(null)} onSave={upsert} onDelete={list.some(x => x.id === edit.id) ? () => del(edit) : undefined} />}
    </View>
  );
}
