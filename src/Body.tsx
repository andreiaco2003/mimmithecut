import React, { useEffect, useRef, useState } from "react";
import { LOC } from "./lang";
import { KeyboardAvoidingView, Modal, Platform, Pressable, SafeAreaView, ScrollView, View } from "react-native";
import { Alert, Text, TextInput } from "./i18n";
import Svg, { Circle, G, Line, Text as SvgText } from "react-native-svg";
import { getBody, saveBody } from "./db";
import { Calendar } from "./Calendar";
import { Body } from "./types";
import { fmt, num, parse, uid, ymd } from "./util";
import { useTheme } from "./theme";

type NK = Exclude<keyof Body, "id" | "date" | "note">;
const FIELDS: { k: NK; label: string; unit: string; dec: number; group: "bia" | "circ" }[] = [
  { k: "weight", label: "Peso", unit: "kg", dec: 1, group: "bia" },
  { k: "fatKg", label: "Massa grassa", unit: "kg", dec: 1, group: "bia" },
  { k: "fatPct", label: "Massa grassa", unit: "%", dec: 1, group: "bia" },
  { k: "leanKg", label: "Massa magra", unit: "kg", dec: 1, group: "bia" },
  { k: "muscleKg", label: "Massa muscolare", unit: "kg", dec: 1, group: "bia" },
  { k: "bcm", label: "BCM", unit: "kg", dec: 1, group: "bia" },
  { k: "waterL", label: "Acqua totale", unit: "L", dec: 1, group: "bia" },
  { k: "ecwL", label: "Acqua extracell.", unit: "L", dec: 1, group: "bia" },
  { k: "icwL", label: "Acqua intracell.", unit: "L", dec: 1, group: "bia" },
  { k: "phase", label: "Angolo di fase", unit: "°", dec: 1, group: "bia" },
  { k: "bmr", label: "BMR", unit: "kcal", dec: 0, group: "bia" },
  { k: "rz", label: "Resistenza Rz", unit: "Ω", dec: 0, group: "bia" },
  { k: "xc", label: "Reattanza Xc", unit: "Ω", dec: 0, group: "bia" },
  { k: "adiposeKg", label: "Tessuto adiposo", unit: "kg", dec: 1, group: "bia" },
  { k: "ecmKg", label: "Massa extracell. (ECM)", unit: "kg", dec: 1, group: "bia" },
  { k: "bcmi", label: "BCMI", unit: "", dec: 0, group: "bia" },
  { k: "nak", label: "Na/K", unit: "", dec: 1, group: "bia" },
  { k: "waist", label: "Vita", unit: "cm", dec: 1, group: "circ" },
  { k: "arm", label: "Braccio", unit: "cm", dec: 1, group: "circ" },
  { k: "thigh", label: "Gamba", unit: "cm", dec: 1, group: "circ" },
  { k: "calf", label: "Polpaccio", unit: "cm", dec: 1, group: "circ" },
];
const dShort = (d: string) => parse(d).toLocaleDateString(LOC(), { day: "numeric", month: "short", year: "2-digit" });
const dLong = (d: string) => parse(d).toLocaleDateString(LOC(), { day: "numeric", month: "long", year: "numeric" });

/* Biavector: R/H e Xc/H (Ω/m) delle visite con Rz e Xc. Senza ellissi di riferimento: si legge lo spostamento tra visite. */
function Vector({ list, heightCm }: { list: Body[]; heightCm: number }) {
  const { c, s } = useTheme();
  const pts = list.filter(b => b.rz && b.xc).map(b => ({ d: b.date, r: b.rz! / (heightCm / 100), x: b.xc! / (heightCm / 100) }));
  if (pts.length < 2) return null;
  const W = 300, H = 170, L = 34, B = 22, T = 8, R = 8;
  const rs = pts.map(p => p.r), xs = pts.map(p => p.x);
  const r0 = Math.floor((Math.min(...rs) - 15) / 10) * 10, r1 = Math.ceil((Math.max(...rs) + 15) / 10) * 10;
  const x0 = Math.floor((Math.min(...xs) - 3) / 2) * 2, x1 = Math.ceil((Math.max(...xs) + 3) / 2) * 2;
  const px = (r: number) => L + ((r - r0) / (r1 - r0)) * (W - L - R);
  const py = (x: number) => T + (1 - (x - x0) / (x1 - x0)) * (H - T - B);
  const lastP = pts[pts.length - 1], prevP = pts[pts.length - 2];
  return (
    <View style={{ marginTop: 14 }}>
      <Text style={s.section}>Biavector (R/H e Xc/H)</Text>
      <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`}>
        <Line x1={L} y1={T} x2={L} y2={H - B} stroke={c.line} strokeWidth={1} />
        <Line x1={L} y1={H - B} x2={W - R} y2={H - B} stroke={c.line} strokeWidth={1} />
        <SvgText x={W - R} y={H - 6} fontSize={9} fill={c.sub} textAnchor="end">R/H Ω/m</SvgText>
        <SvgText x={L + 2} y={T + 8} fontSize={9} fill={c.sub}>Xc/H</SvgText>
        {pts.map((p, i) => i > 0 && <Line key={"l" + i} x1={px(pts[i - 1].r)} y1={py(pts[i - 1].x)} x2={px(p.r)} y2={py(p.x)} stroke={c.sub} strokeWidth={1} strokeDasharray="3,3" />)}
        {pts.map((p, i) => (
          <G key={p.d}>
            <Circle cx={px(p.r)} cy={py(p.x)} r={i === pts.length - 1 ? 5 : 4} fill={i === pts.length - 1 ? c.accent : c.sub} />
            <SvgText x={px(p.r)} y={py(p.x) - 8} fontSize={9} fill={c.text} textAnchor="middle">{dShort(p.d)}</SvgText>
          </G>
        ))}
      </Svg>
      <Text style={s.sub}>Ultimo spostamento: R/H {fmt(lastP.r - prevP.r, 0)} Ω/m, Xc/H {fmt(lastP.x - prevP.x, 1)} Ω/m. Spostamento a sinistra e in basso lungo l'asse maggiore dell'ellisse = più acqua (vettore più corto), non più tessuto: con BIA fatte a orari diversi la massa magra può risultare sovrastimata e il grasso sottostimato. Mancano le ellissi di riferimento della popolazione.</Text>
    </View>
  );
}

function NumField({ label, unit, value, onChange }: { label: string; unit: string; value: string; onChange: (v: string) => void }) {
  const { c, s } = useTheme();
  return (
    <View style={{ width: "48%" }}>
      <Text style={s.label}>{label} ({unit})</Text>
      <TextInput style={s.input} value={value} onChangeText={onChange} keyboardType="decimal-pad" placeholder="—" placeholderTextColor={c.sub} />
    </View>
  );
}

function Editor({ rec, onClose, onSave, onDelete }: { rec: Body; onClose: () => void; onSave: (b: Body) => void; onDelete?: () => void }) {
  const { c, s } = useTheme();
  const [date, setDate] = useState(rec.date);
  const [note, setNote] = useState(rec.note);
  const [v, setV] = useState<Record<string, string>>(() => Object.fromEntries(FIELDS.map(f => [f.k, rec[f.k] != null ? String(rec[f.k]).replace(".", ",") : ""])));
  const [cal, setCal] = useState(false);
  const save = () => {
    const b: Body = { id: rec.id, date, note: note.trim() };
    for (const f of FIELDS) { const x = num(v[f.k]); if (v[f.k].trim() && x > 0) (b as any)[f.k] = x; }
    if (b.fatPct == null && b.fatKg != null && b.weight) b.fatPct = Math.round((b.fatKg / b.weight) * 1000) / 10;
    onSave(b);
  };
  const part = (g: "bia" | "circ") => (
    <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between" }}>
      {FIELDS.filter(f => f.group === g).map(f => <NumField key={f.k} label={f.label} unit={f.unit} value={v[f.k]} onChange={x => setV(o => ({ ...o, [f.k]: x }))} />)}
    </View>
  );
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={s.screen}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <View style={[s.row, { paddingHorizontal: 16, paddingTop: 8 }]}>
            <Pressable onPress={onClose} hitSlop={10}><Text style={[s.t, { color: c.accent, fontWeight: "700" }]}>Chiudi</Text></Pressable>
            <Text style={s.h2}>Visita</Text>
            <Pressable onPress={save} hitSlop={10}><Text style={[s.t, { color: c.accent, fontWeight: "800" }]}>Salva</Text></Pressable>
          </View>
          <ScrollView contentContainerStyle={s.pad} keyboardShouldPersistTaps="handled">
            <Text style={s.label}>Data</Text>
            <Pressable style={[s.btn2, { marginTop: 0, marginBottom: 10, alignItems: "flex-start" }]} onPress={() => setCal(true)}><Text style={s.btn2Text}>{dLong(date)} ▾</Text></Pressable>
            <Text style={[s.section, { marginBottom: 6 }]}>BIA</Text>
            {part("bia")}
            <Text style={[s.section, { marginBottom: 6 }]}>Circonferenze</Text>
            {part("circ")}
            <Text style={s.label}>Condizioni e note (orario, digiuno, strumento)</Text>
            <TextInput style={[s.input, { minHeight: 70 }]} value={note} onChangeText={setNote} multiline placeholder="facoltative" placeholderTextColor={c.sub} />
            <Pressable style={s.btn} onPress={save}><Text style={s.btnText}>Salva visita</Text></Pressable>
            {onDelete && <Pressable style={s.btn2} onPress={onDelete}><Text style={[s.btn2Text, { color: c.warn }]}>Elimina visita</Text></Pressable>}
          </ScrollView>
        </KeyboardAvoidingView>
        <Calendar visible={cal} value={date} onPick={setDate} onClose={() => setCal(false)} />
      </SafeAreaView>
    </Modal>
  );
}

export function BodyCard({ heightCm }: { heightCm: number }) {
  const { c, s } = useTheme();
  const tbl = useRef<any>(null);
  const [list, setList] = useState<Body[]>([]);
  const [ready, setReady] = useState(false);
  const [edit, setEdit] = useState<Body | null>(null);
  useEffect(() => { getBody().then(async x => {
    setList(x); setReady(true);
  }); }, []);
  const persist = async (n: Body[]) => { n = [...n].sort((a, b) => a.date.localeCompare(b.date)); await saveBody(n); setList(n); };
  const upsert = async (b: Body) => { await persist([...list.filter(x => x.id !== b.id), b]); setEdit(null); };
  const del = (b: Body) => Alert.alert("Eliminare la visita?", dLong(b.date), [{ text: "Annulla", style: "cancel" }, { text: "Elimina", style: "destructive", onPress: async () => { await persist(list.filter(x => x.id !== b.id)); setEdit(null); } }]);
  if (!ready) return null;

  const last = list[list.length - 1];
  const prevOf = (k: NK) => { for (let i = list.length - 2; i >= 0; i--) if (list[i][k] != null) return list[i]; return null; };
  const cols = list.slice(-5);
  const shown = FIELDS.filter(f => cols.some(r => r[f.k] != null));
  const dl = (k: NK, dec: number) => { const cur = last?.[k]; const p = prevOf(k); if (cur == null || !p) return ""; const d = cur - (p[k] as number); return (d > 0 ? "+" : "") + fmt(d, dec); };

  return (
    <View style={s.card}>
      <View style={s.row}>
        <Text style={s.section}>Visite e BIA</Text>
        <Pressable onPress={() => setEdit({ id: uid(), date: ymd(new Date()), note: "" })} hitSlop={10}><Text style={[s.t, { color: c.accent, fontWeight: "700" }]}>+ Nuova</Text></Pressable>
      </View>
      {last && (
        <>
          <Text style={[s.sub, { marginBottom: 6 }]}>Ultima: {dLong(last.date)}. Le variazioni sono rispetto alla visita precedente con lo stesso dato.</Text>
          <View style={s.chips}>
            {([["fatPct", "% GRASSO", 1], ["fatKg", "KG GRASSO", 1], ["leanKg", "KG MAGRA", 1], ["waist", "VITA CM", 1]] as [NK, string, number][]).map(([k, lb, dec]) => (
              <View key={k} style={s.chip}><Text style={s.chipV}>{last[k] != null ? fmt(last[k] as number, dec) : "—"}</Text><Text style={s.chipL}>{lb}</Text>{!!dl(k, dec) && <Text style={[s.sub, { fontSize: 11 }]}>{dl(k, dec)}</Text>}</View>
            ))}
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 12 }} ref={tbl} onContentSizeChange={() => tbl.current?.scrollToEnd({ animated: false })}>
            <View>
              <View style={{ flexDirection: "row" }}>
                <Text style={[s.sub, { width: 118 }]} />
                {cols.map(r => <Pressable key={r.id} onPress={() => setEdit(r)} onLongPress={() => del(r)} style={{ width: 78 }}><Text style={[s.sub, { fontWeight: "700", color: c.accent, textAlign: "right" }]}>{dShort(r.date)}</Text></Pressable>)}
              </View>
              {shown.map(f => (
                <View key={f.k} style={{ flexDirection: "row", paddingVertical: 5, borderTopWidth: 0.5, borderColor: c.line }}>
                  <Text style={[s.t, { width: 118, fontSize: 13 }]}>{f.label} <Text style={s.sub}>{f.unit}</Text></Text>
                  {cols.map(r => <Text key={r.id} style={[s.t, { width: 78, textAlign: "right", fontSize: 13 }]}>{r[f.k] != null ? fmt(r[f.k] as number, f.dec) : "—"}</Text>)}
                </View>
              ))}
            </View>
          </ScrollView>
          <Text style={[s.sub, { marginTop: 8 }]}>Tocca una data per modificare, tienila premuta per eliminare. Le BIA fatte in condizioni diverse (orario, cibo, acqua) non sono confrontabili al decimale: guarda la tendenza insieme a vita, foto e prestazioni.</Text>
          {last.note ? <Text style={[s.sub, { marginTop: 6 }]}>Note ultima visita: {last.note}</Text> : null}
        </>
      )}
      <Vector list={list} heightCm={heightCm} />
      {edit && <Editor rec={edit} onClose={() => setEdit(null)} onSave={upsert} onDelete={list.some(x => x.id === edit.id) ? () => del(edit) : undefined} />}
    </View>
  );
}
