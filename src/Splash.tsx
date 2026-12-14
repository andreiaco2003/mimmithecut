import React, { useEffect, useRef, useState } from "react";
import { Animated, Easing, Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import * as Haptics from "expo-haptics";
import { BG, LogoArt } from "./Logo";
import { useTheme, PALETTES } from "./theme";

/* Schermata d'apertura: solo il logo vettoriale (Mimmi nell'atomo che solleva il manubrio), senza scritte.
   Un unico orologio (requestAnimationFrame) guida tutto il disegno; circa 2,4 secondi, un tocco la salta.
   Lo sfondo coincide con quello della schermata di avvio nativa, così il passaggio è continuo. */
const END = 2400;

const tick = (style: Haptics.ImpactFeedbackStyle) => { try { Haptics.impactAsync(style).catch(() => {}); } catch {} };

export function Splash({ onDone }: { onDone: () => void }) {
  const { width } = useWindowDimensions();
  const { ready, pal } = useTheme();
  const size = Math.min(width * 0.86, 380);
  const [t, setT] = useState(0);
  const out = useRef(new Animated.Value(1)).current;
  const closing = useRef(false);

  const close = (ms: number) => {
    if (closing.current) return; closing.current = true;
    Animated.timing(out, { toValue: 0, duration: ms, easing: Easing.out(Easing.quad), useNativeDriver: true }).start(() => onDone());
  };

  useEffect(() => {
    if (!ready) return; // aspetta di sapere il tema, così colori e icona coincidono
    let raf = 0, alive = true;
    const t0 = Date.now();
    const loop = () => {
      if (!alive) return;
      const el = Date.now() - t0;
      setT(el);
      if (el < END + 400) raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    // piccole vibrazioni quando Mimmi solleva il manubrio (in cima a ciascuna alzata)
    const h1 = setTimeout(() => tick(Haptics.ImpactFeedbackStyle.Light), 1150 + 240);
    const h2 = setTimeout(() => tick(Haptics.ImpactFeedbackStyle.Light), 1150 + 720);
    const done = setTimeout(() => close(380), END);
    return () => { alive = false; cancelAnimationFrame(raf); clearTimeout(h1); clearTimeout(h2); clearTimeout(done); };
  }, [ready]);

  const bg = ready ? pal.light.hero : "#111113", soft = ready ? pal.light.heroSub : undefined, nose = ready ? pal.light.accent : undefined;
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: bg, opacity: out, zIndex: 100, alignItems: "center", justifyContent: "center" }]} pointerEvents="auto">
      <Pressable style={StyleSheet.absoluteFill} onPress={() => close(160)} />
      <View pointerEvents="none"><LogoArt t={t} size={size} bg={bg} soft={soft} nose={nose} /></View>
    </Animated.View>
  );
}
