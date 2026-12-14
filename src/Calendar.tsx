import React, { useEffect, useState } from "react";
import { LOC, weekLetters } from "./lang";
import { Modal, Pressable, View } from "react-native";
import { Text } from "./i18n";
import { dayMacros, listWorkouts } from "./db";
import { parse, pad, ymd } from "./util";
import { useTheme } from "./theme";


/* Calendario a mese: tocca un giorno per andarci. Puntino pieno = alimenti registrati, anello = allenamento. */
export function Calendar({ visible, value, onPick, onClose }: { visible: boolean; value: string; onPick: (d: string) => void; onClose: () => void }) {
  const { c, s } = useTheme();
  const [month, setMonth] = useState(value.slice(0, 7));
  const [food, setFood] = useState<Set<string>>(new Set());
  const [train, setTrain] = useState<Set<string>>(new Set());
  useEffect(() => { if (visible) setMonth(value.slice(0, 7)); }, [visible, value]);
  useEffect(() => {
    if (!visible) return;
    const from = month + "-01", to = month + "-31";
    dayMacros(from, to).then(r => setFood(new Set(r.filter(x => x.kcal > 0).map(x => x.date))));
    listWorkouts().then(w => setTrain(new Set(w.filter(x => x.date >= from && x.date <= to).map(x => x.date))));
  }, [visible, month]);

  const shift = (n: number) => { const [y, m] = month.split("-").map(Number); const d = new Date(y, m - 1 + n, 1); setMonth(`${d.getFullYear()}-${pad(d.getMonth() + 1)}`); };
  const first = month + "-01", lead = (parse(first).getDay() + 6) % 7;
  const daysIn = new Date(Number(month.slice(0, 4)), Number(month.slice(5)), 0).getDate();
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: daysIn }, (_, i) => `${month}-${pad(i + 1)}`)];
  while (cells.length % 7) cells.push(null);
  const today = ymd(new Date());
  const title = parse(first).toLocaleDateString(LOC(), { month: "long", year: "numeric" });

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: "#0008", justifyContent: "center", padding: 20 }} onPress={onClose}>
        <Pressable style={[s.card, { marginBottom: 0 }]} onPress={() => {}}>
          <View style={[s.row, { marginBottom: 6 }]}>
            <Pressable onPress={() => shift(-1)} hitSlop={14}><Text style={[s.h1, { color: c.accent }]}>‹</Text></Pressable>
            <Text style={[s.h2, { textTransform: "capitalize" }]}>{title}</Text>
            <Pressable onPress={() => shift(1)} hitSlop={14}><Text style={[s.h1, { color: c.accent }]}>›</Text></Pressable>
          </View>
          <View style={{ flexDirection: "row" }}>{weekLetters(true).map((d, i) => <Text key={i} style={[s.sub, { flex: 1, textAlign: "center", fontWeight: "700" }]}>{d}</Text>)}</View>
          {Array.from({ length: cells.length / 7 }, (_, w) => (
            <View key={w} style={{ flexDirection: "row" }}>
              {cells.slice(w * 7, w * 7 + 7).map((d, i) => {
                if (!d) return <View key={i} style={{ flex: 1, height: 46 }} />;
                const sel = d === value, isToday = d === today;
                return (
                  <Pressable key={i} onPress={() => { onPick(d); onClose(); }} style={{ flex: 1, height: 46, alignItems: "center", justifyContent: "center" }}>
                    <View style={{ width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: sel ? c.btn : "transparent", borderWidth: isToday && !sel ? 1.5 : 0, borderColor: c.accent }}>
                      <Text style={{ color: sel ? "#fff" : d > today ? c.sub : c.text, fontWeight: sel || isToday ? "800" : "500", fontSize: 15 }}>{Number(d.slice(8))}</Text>
                    </View>
                    <View style={{ flexDirection: "row", gap: 3, height: 6, marginTop: 1 }}>
                      {food.has(d) && <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: c.accent }} />}
                      {train.has(d) && <View style={{ width: 5, height: 5, borderRadius: 3, borderWidth: 1.5, borderColor: c.warn }} />}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ))}
          <View style={{ flexDirection: "row", gap: 14, marginTop: 6 }}>
            <Text style={s.sub}>● alimenti registrati</Text><Text style={s.sub}>○ allenamento</Text>
          </View>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Pressable style={[s.btn2, { flex: 1 }]} onPress={() => { onPick(today); onClose(); }}><Text style={s.btn2Text}>Oggi</Text></Pressable>
            <Pressable style={[s.btn2, { flex: 1 }]} onPress={onClose}><Text style={s.btn2Text}>Chiudi</Text></Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
