import React, { useEffect, useRef, useState } from "react";
import { Animated, Easing, LayoutAnimation, Platform, StyleProp, TextStyle, UIManager, View, ViewStyle } from "react-native";
import { Text } from "./i18n";

if (Platform.OS === "android" && UIManager.setLayoutAnimationEnabledExperimental) UIManager.setLayoutAnimationEnabledExperimental(true);
/** Da chiamare subito prima di un setState che apre/chiude/aggiunge elementi: l'interfaccia scorre invece di scattare. */
export const smooth = () => LayoutAnimation.configureNext(LayoutAnimation.create(220, "easeInEaseOut", "opacity"));

/** Dissolvenza con piccolo scorrimento verso l'alto, ogni volta che cambia `key`. */
export function FadeIn({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => { Animated.timing(v, { toValue: 1, duration: 260, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start(); }, [v]);
  return <Animated.View style={[{ flex: 1, opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }, style]}>{children}</Animated.View>;
}

/** Barra di avanzamento che si riempie con una transizione morbida. */
export function AnimBar({ pct, color, track, height = 8 }: { pct: number; color: string; track?: string; height?: number }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => { Animated.timing(v, { toValue: Math.max(0, Math.min(100, pct)), duration: 650, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start(); }, [pct, v]);
  return (
    <View style={{ height, borderRadius: height / 2, overflow: "hidden", marginVertical: 8, backgroundColor: track }}>
      <Animated.View style={{ height, borderRadius: height / 2, backgroundColor: color, width: v.interpolate({ inputRange: [0, 100], outputRange: ["0%", "100%"] }) }} />
    </View>
  );
}

/** Numero che scorre dal valore precedente a quello nuovo. */
export function CountUp({ value, format, style }: { value: number; format: (n: number) => string; style?: StyleProp<TextStyle> }) {
  const v = useRef(new Animated.Value(value)).current;
  const [shown, setShown] = useState(value);
  useEffect(() => {
    const id = v.addListener(({ value: x }) => setShown(x));
    Animated.timing(v, { toValue: value, duration: 600, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
    return () => v.removeListener(id);
  }, [value, v]);
  return <Text style={style}>{format(Math.round(shown))}</Text>;
}

/** Piccolo "rimbalzo" quando `on` diventa vero (spunta di una serie, icona della scheda attiva). */
export function Pop({ on, children, style }: { on: boolean; children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const v = useRef(new Animated.Value(1)).current;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (on) { v.setValue(0.7); Animated.spring(v, { toValue: 1, friction: 4, tension: 160, useNativeDriver: true }).start(); }
  }, [on, v]);
  return <Animated.View style={[{ transform: [{ scale: v }] }, style]}>{children}</Animated.View>;
}

/** Anello a tacche (senza librerie grafiche): si riempie con transizione morbida. `children` va al centro. */
export function Ring({ size, pct, color, track, ticks = 48, thick = 5, children }: { size: number; pct: number; color: string; track: string; ticks?: number; thick?: number; children?: React.ReactNode }) {
  const v = useRef(new Animated.Value(0)).current;
  const [n, setN] = useState(0);
  const last = useRef(0);
  useEffect(() => {
    const id = v.addListener(({ value }) => { const k = Math.round((Math.max(0, Math.min(100, value)) / 100) * ticks); if (k !== last.current) { last.current = k; setN(k); } });
    Animated.timing(v, { toValue: pct, duration: 800, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
    return () => v.removeListener(id);
  }, [pct, ticks, v]);
  const r = size / 2 - thick * 1.6, len = thick * 2.4;
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      {Array.from({ length: ticks }, (_, i) => (
        <View key={i} style={{ position: "absolute", width: thick, height: len, borderRadius: thick / 2, backgroundColor: i < n ? color : track, transform: [{ rotate: `${(360 / ticks) * i}deg` }, { translateY: -r }] }} />
      ))}
      {children}
    </View>
  );
}

/** Coriandoli: piovono una sola volta, poi restano invisibili. */
export function Confetti({ colors, count = 26 }: { colors: string[]; count?: number }) {
  const parts = useRef(Array.from({ length: count }, (_, i) => ({ x: Math.random() * 100, size: 6 + Math.random() * 6, delay: Math.random() * 500, dur: 1400 + Math.random() * 900, rot: (Math.random() - 0.5) * 6, color: colors[i % colors.length], v: new Animated.Value(0) }))).current;
  useEffect(() => { parts.forEach(p => Animated.timing(p.v, { toValue: 1, duration: p.dur, delay: p.delay, easing: Easing.in(Easing.quad), useNativeDriver: true }).start()); }, [parts]);
  return (
    <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, overflow: "hidden" }}>
      {parts.map((p, i) => (
        <Animated.View key={i} style={{ position: "absolute", left: p.x + "%", top: -20, width: p.size, height: p.size * 1.6, borderRadius: 2, backgroundColor: p.color, opacity: p.v.interpolate({ inputRange: [0, 0.1, 0.85, 1], outputRange: [0, 1, 1, 0] }), transform: [{ translateY: p.v.interpolate({ inputRange: [0, 1], outputRange: [0, 700] }) }, { rotate: p.v.interpolate({ inputRange: [0, 1], outputRange: ["0deg", p.rot * 180 + "deg"] }) }] }} />
      ))}
    </View>
  );
}
