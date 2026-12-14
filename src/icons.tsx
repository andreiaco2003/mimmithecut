import React from "react";
import { View } from "react-native";

export type TabName = "oggi" | "settimana" | "andamento" | "allenamenti" | "impostazioni";
/* Icone disegnate con semplici forme (nessuna libreria): stesso spessore di linea, stessa griglia da 26 px. Piene quando la scheda è attiva. */
export function TabIcon({ name, color, active, bg }: { name: TabName; color: string; active: boolean; bg: string }) {
  const L = 2; // spessore linea
  const box = { width: 26, height: 26, alignItems: "center" as const, justifyContent: "center" as const };
  if (name === "oggi")
    return (
      <View style={box}>
        <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: L, borderColor: color, alignItems: "center", justifyContent: "center" }}>
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: active ? color : bg, borderWidth: active ? 0 : L, borderColor: color }} />
        </View>
      </View>
    );
  if (name === "settimana")
    return (
      <View style={box}>
        <View style={{ width: 22, height: 21, borderRadius: 5, borderWidth: L, borderColor: color, overflow: "hidden" }}>
          <View style={{ height: 6, backgroundColor: color, opacity: active ? 1 : 0.35 }} />
          <View style={{ flexDirection: "row", gap: 3, marginTop: 3, paddingHorizontal: 3 }}>
            {[0, 1, 2].map(i => <View key={i} style={{ width: 3, height: 3, borderRadius: 1, backgroundColor: color }} />)}
          </View>
        </View>
      </View>
    );
  if (name === "andamento")
    return (
      <View style={[box, { flexDirection: "row", alignItems: "flex-end", gap: 3, paddingBottom: 2 }]}>
        {[9, 15, 21].map((h, i) => <View key={i} style={{ width: 5, height: h, borderRadius: 2, backgroundColor: color, opacity: active ? 1 : 0.55 + i * 0.15 }} />)}
      </View>
    );
  if (name === "allenamenti")
    return (
      <View style={[box, { flexDirection: "row", gap: 1.5 }]}>
        <View style={{ width: 4, height: 18, borderRadius: 2, backgroundColor: color }} />
        <View style={{ width: 4, height: 11, borderRadius: 2, backgroundColor: color }} />
        <View style={{ width: 6, height: L, backgroundColor: color }} />
        <View style={{ width: 4, height: 11, borderRadius: 2, backgroundColor: color }} />
        <View style={{ width: 4, height: 18, borderRadius: 2, backgroundColor: color }} />
      </View>
    );
  // impostazioni: tre cursori
  return (
    <View style={[box, { gap: 5 }]}>
      {[7, 15, 10].map((x, i) => (
        <View key={i} style={{ width: 22, height: 5, justifyContent: "center" }}>
          <View style={{ height: L, backgroundColor: color, borderRadius: 1 }} />
          <View style={{ position: "absolute", left: x - 2, width: 5, height: 5, borderRadius: 3, backgroundColor: active ? color : bg, borderWidth: active ? 0 : L, borderColor: color }} />
        </View>
      ))}
    </View>
  );
}
