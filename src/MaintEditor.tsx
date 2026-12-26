import React, { useState } from "react";
import { Pressable, View } from "react-native";
import { Alert, Text, TextInput } from "./i18n";
import { LOC } from "./lang";
import { Calendar } from "./Calendar";
import { parseKcal } from "./budget";
import { MAINT_KCAL, maintError } from "./maint";
import { Maint, Settings } from "./types";
import { fmt, parse, ymd } from "./util";
import { useTheme } from "./theme";

const day = (d: string) => parse(d).toLocaleDateString(LOC(), { day: "numeric", month: "short", year: "numeric" });

/* Elenco dei periodi di mantenimento, con aggiunta, modifica ed eliminazione. Si salva subito, senza il pulsante "Salva" degli Obiettivi. */
export function MaintEditor({ settings, onChange }: { settings: Settings; onChange: (s: Settings) => Promise<void> }) {
  const { c, s } = useTheme();
  const list = settings.maint ?? [], today = ymd(new Date());
  const [edit, setEdit] = useState<{ i: number | null; from: string; to: string; kcal: string; name: string } | null>(null); // i = null: periodo nuovo
  const [cal, setCal] = useState<"from" | "to" | null>(null);
  const store = (m: Maint[]) => onChange({ ...settings, maint: m.sort((a, b) => a.from.localeCompare(b.from)) });
  const save = async () => {
    if (!edit) return;
    const others = list.filter((_, i) => i !== edit.i), name = edit.name.trim().slice(0, 40);
    const m: Maint = { from: edit.from, to: edit.to, kcal: parseKcal(edit.kcal), ...(name ? { name } : {}) };
    const err = maintError(m, others, settings.minTarget);
    if (err) { Alert.alert("Periodo non salvato", err); return; }
    await store([...others, m]); setEdit(null);
  };
  const remove = (i: number) => Alert.alert("Eliminare il periodo?", "Quei giorni tornano al target normale e contano di nuovo per gli extra.", [
    { text: "Annulla", style: "cancel" },
    { text: "Elimina", style: "destructive", onPress: async () => { await store(list.filter((_, j) => j !== i)); setEdit(null); } },
  ]);
  return (
    <View style={{ marginTop: 18, paddingTop: 14, borderTopWidth: 1, borderColor: c.line }}>
      <Text style={s.h2}>Periodi di mantenimento</Text>
      <Text style={[s.sub, { marginTop: 4, marginBottom: 6 }]}>In quei giorni il target è quello del periodo, senza taglio, e quello che mangi non cambia il conto degli extra. Poi torna da solo il target normale.</Text>
      {list.map((m, i) => (
        <Pressable key={m.from} onPress={() => setEdit({ i, from: m.from, to: m.to, kcal: String(m.kcal), name: m.name ?? "" })} style={[s.row, { paddingVertical: 8, borderBottomWidth: 0.5, borderColor: c.line }]}>
          <View style={{ flex: 1, paddingRight: 8 }}>
            {!!m.name && <Text style={[s.t, { fontWeight: "700" }]}>{m.name}</Text>}
            <Text style={s.t}><Text>{day(m.from)}</Text> – <Text>{day(m.to)}</Text></Text>
            <Text style={s.sub}>{fmt(m.kcal)} kcal al giorno</Text>
          </View>
          <Text style={[s.t, { color: c.accent, fontWeight: "700" }]}>Cambia</Text>
        </Pressable>
      ))}
      {!edit ? <Pressable style={s.btn2} onPress={() => setEdit({ i: null, from: today, to: today, kcal: String(MAINT_KCAL), name: "" })}><Text style={s.btn2Text}>Aggiungi un periodo</Text></Pressable> : (
        <View style={{ marginTop: 12 }}>
          <View style={{ flexDirection: "row", gap: 8, marginBottom: 12 }}>
            {(["from", "to"] as const).map(k => (
              <View key={k} style={{ flex: 1 }}>
                <Text style={s.label}>{k === "from" ? "Primo giorno" : "Ultimo giorno"}</Text>
                <Pressable style={[s.btn2, { marginTop: 0, paddingHorizontal: 8 }]} onPress={() => setCal(k)}><Text style={s.btn2Text}>{day(edit[k])}</Text></Pressable>
              </View>
            ))}
          </View>
          <Text style={s.label}>Kcal al giorno</Text>
          <TextInput style={s.input} value={edit.kcal} onChangeText={v => setEdit({ ...edit, kcal: v })} keyboardType="number-pad" />
          <Text style={s.label}>Nome (facoltativo)</Text>
          <TextInput style={s.input} value={edit.name} onChangeText={v => setEdit({ ...edit, name: v })} placeholder="es. Vacanze" placeholderTextColor={c.sub} />
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Pressable style={[s.btn2, { flex: 1 }]} onPress={() => setEdit(null)}><Text style={s.btn2Text}>Annulla</Text></Pressable>
            <Pressable style={[s.btn, { flex: 1 }]} onPress={save}><Text style={s.btnText}>Salva il periodo</Text></Pressable>
          </View>
          {edit.i != null && <Pressable style={s.btn2} onPress={() => remove(edit.i!)}><Text style={[s.btn2Text, { color: c.warn }]}>Elimina il periodo</Text></Pressable>}
          <Calendar visible={cal != null} value={cal ? edit[cal] : today} onPick={d => setEdit(e => e && cal ? { ...e, [cal]: d, ...(cal === "from" && e.to < d ? { to: d } : {}) } : e)} onClose={() => setCal(null)} />
        </View>
      )}
    </View>
  );
}
