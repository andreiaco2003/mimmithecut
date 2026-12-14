import React, { useEffect, useState } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from "react-native";
import { Text, TextInput } from "./i18n";
import { useTheme } from "./theme";

/* Piccola finestra con un campo di testo (Alert.prompt esiste solo su iOS). */
export function PromptModal({ visible, title, initial, placeholder, onSubmit, onCancel }: { visible: boolean; title: string; initial?: string; placeholder?: string; onSubmit: (v: string) => void; onCancel: () => void }) {
  const { c, s } = useTheme();
  const [v, setV] = useState(initial || "");
  useEffect(() => { if (visible) setV(initial || ""); }, [visible, initial]);
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: "#0008", justifyContent: "center", padding: 24 }}>
        <View style={[s.card, { marginBottom: 0 }]}>
          <Text style={[s.h2, { marginBottom: 10 }]}>{title}</Text>
          <TextInput style={s.input} value={v} onChangeText={setV} autoFocus placeholder={placeholder} placeholderTextColor={c.sub} onSubmitEditing={() => v.trim() && onSubmit(v.trim())} />
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Pressable style={[s.btn2, { flex: 1 }]} onPress={onCancel}><Text style={s.btn2Text}>Annulla</Text></Pressable>
            <Pressable style={[s.btn, { flex: 1 }]} onPress={() => v.trim() && onSubmit(v.trim())}><Text style={s.btnText}>Salva</Text></Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

import { smooth } from "./anim";

/* Sezione richiudibile: tiene le Impostazioni corte e lascia le opzioni avanzate a un tocco. */
export function Acc({ title, children, open: o = false, first }: { title: string; children: React.ReactNode; open?: boolean; first?: boolean }) {
  const { c, s } = useTheme();
  const [open, setOpen] = useState(o);
  return (
    <View style={[s.card, { paddingVertical: 12 }, first && { marginTop: 12 }]}>
      <Pressable onPress={() => { smooth(); setOpen(!open); }} style={[s.row, { paddingVertical: 2 }]} hitSlop={6}>
        <Text style={s.section}>{title}</Text>
        <Text style={{ color: c.accent, fontSize: 22, fontWeight: "600", marginLeft: 8 }}>{open ? "−" : "+"}</Text>
      </Pressable>
      {open && <View style={{ marginTop: 6 }}>{children}</View>}
    </View>
  );
}

/* Scelta rapida di una frazione: prima "diviso in" (2, 3, 4, 6, 8…), poi quante parti ne hai mangiate. Scrive "3/8". */
export function FracPicker({ onPick }: { onPick: (v: string) => void }) {
  const { s } = useTheme();
  const [d, setD] = useState(8);
  const chip = (on: boolean) => [s.btn2, { marginTop: 0, marginRight: 6, paddingVertical: 8, paddingHorizontal: 14, minWidth: 44 }, on && s.sel];
  return (
    <View style={{ marginBottom: 10 }}>
      <Text style={s.label}>Frazione: diviso in</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {[2, 3, 4, 5, 6, 8, 10, 12, 16].map(x => <Pressable key={x} onPress={() => setD(x)} style={chip(d === x)}><Text style={s.btn2Text}>{x}</Text></Pressable>)}
      </ScrollView>
      <Text style={[s.label, { marginTop: 8 }]}>Ne ho mangiate (su {d})</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {Array.from({ length: d }, (_, i) => i + 1).map(n => <Pressable key={n} onPress={() => onPick(n === d ? "1" : n + "/" + d)} style={chip(false)}><Text style={s.btn2Text}>{n}/{d}</Text></Pressable>)}
      </ScrollView>
    </View>
  );
}
