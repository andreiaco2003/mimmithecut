import React, { useState } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from "react-native";
import { Text, TextInput } from "./i18n";
import { Entry, MEALS } from "./types";
import { fmt, qtyNum, qtyText } from "./util";
import { FracPicker } from "./ui";
import { useTheme } from "./theme";

/* Modifica una voce già registrata: quantità (i valori si ricalcolano in proporzione) e pasto. */
export function EditEntry({ entry, onClose, onSave, onDelete }: { entry: Entry; onClose: () => void; onSave: (e: Entry) => void; onDelete: () => void }) {
  const { c, s } = useTheme();
  const [qty, setQty] = useState(qtyText(entry.qty, entry.unit));
  const [meal, setMeal] = useState(entry.meal);
  const q = qtyNum(qty), r = entry.qty > 0 ? q / entry.qty : 1;
  const ok = q > 0;
  return (
    <Modal animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: "#0008", justifyContent: "flex-end" }}>
        <View style={[s.screen, { flex: 0, borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: "85%" }]}>
          <ScrollView contentContainerStyle={s.pad} keyboardShouldPersistTaps="handled">
            <View style={s.row}><Text style={s.h2} numberOfLines={2}>{entry.name}</Text><Pressable onPress={onClose} hitSlop={12}><Text style={[s.h1, { color: c.accent }]}>×</Text></Pressable></View>
            <Text style={[s.label, { marginTop: 8 }]}>Quantità ({entry.unit})</Text>
            <TextInput style={s.input} value={qty} onChangeText={setQty} keyboardType="numbers-and-punctuation" autoFocus selectTextOnFocus />
            <FracPicker onPick={setQty} />
            {ok && (
              <View style={[s.chips, { marginBottom: 12 }]}>
                <View style={s.chip}><Text style={s.chipV}>{fmt(entry.kcal * r)}</Text><Text style={s.chipL}>KCAL</Text></View>
                <View style={s.chip}><Text style={s.chipV}>{fmt(entry.p * r, 1)}</Text><Text style={s.chipL}>PROT</Text></View>
                <View style={s.chip}><Text style={s.chipV}>{fmt(entry.c * r, 1)}</Text><Text style={s.chipL}>CARBO</Text></View>
                <View style={s.chip}><Text style={s.chipV}>{fmt(entry.f * r, 1)}</Text><Text style={s.chipL}>GRASSI</Text></View>
              </View>
            )}
            <Text style={s.label}>Pasto</Text>
            <View style={{ flexDirection: "row", gap: 6 }}>
              {MEALS.map(([k, n]) => (
                <Pressable key={k} onPress={() => setMeal(k)} style={[s.btn2, { flex: 1, marginTop: 0, paddingHorizontal: 2, paddingVertical: 10 }, meal === k && s.sel]}><Text style={[s.btn2Text, { fontSize: 13 }]}>{n}</Text></Pressable>
              ))}
            </View>
            <Pressable style={[s.btn, !ok && { opacity: 0.4 }]} onPress={() => ok && onSave({ ...entry, meal, qty: q, kcal: entry.kcal * r, p: entry.p * r, c: entry.c * r, f: entry.f * r, salt: entry.salt != null ? entry.salt * r : entry.salt })}><Text style={s.btnText}>Salva modifica</Text></Pressable>
            <Pressable style={s.btn2} onPress={onDelete}><Text style={[s.btn2Text, { color: c.warn }]}>Elimina voce</Text></Pressable>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
