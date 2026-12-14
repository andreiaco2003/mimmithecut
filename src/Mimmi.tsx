import React, { useEffect, useRef, useState } from "react";
import { Animated, Easing, PanResponder, Text as RNText, View } from "react-native";
import Svg, { Circle, G, Path, Polygon, Text as SvgText } from "react-native-svg";
import * as Haptics from "expo-haptics";
import { NOSE, PINK } from "./Logo";
import { useTheme } from "./theme";
import { Mood } from "./mood";

/* Mimmi (la testa bianca del logo) con sei espressioni. Respira (su e giù), ammicca ogni tanto e muove un orecchio. Un tocco la fa saltellare. */
/* Vero mentre un dito accarezza Mimmi: la pagina non deve scambiarlo per uno scorrimento tra i giorni. */
export const pet = { active: false };

export function Mimmi({ mood: moodIn, size = 84 }: { mood: Mood; size?: number }) {
  const { c } = useTheme();
  const BG = c.hero;
  const [petting, setPetting] = useState(false);
  const mood: Mood = petting ? "happy" : moodIn;
  const tilt = useRef(new Animated.Value(0)).current;
  const [hearts, setHearts] = useState<{ id: number; x: number; v: Animated.Value }[]>([]);
  const hid = useRef(0), dist = useRef(0), last = useRef({ x: 0, y: 0 }), since = useRef(0), endT = useRef<any>(null);
  const spawn = (x: number) => {
    const v = new Animated.Value(0), id = ++hid.current;
    setHearts(h => [...h.slice(-5), { id, x, v }]);
    Animated.timing(v, { toValue: 1, duration: 1100, easing: Easing.out(Easing.quad), useNativeDriver: true }).start(() => setHearts(h => h.filter(q => q.id !== id)));
  };

  const bob = useRef(new Animated.Value(0)).current;
  const hop = useRef(new Animated.Value(0)).current;
  const [blink, setBlink] = useState(false);
  const [twitch, setTwitch] = useState(false);

  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(bob, { toValue: 1, duration: 1300, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.timing(bob, { toValue: 0, duration: 1300, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
    ]));
    loop.start();
    let alive = true, n = 0;
    const id = setInterval(() => {
      if (!alive) return; n++;
      setBlink(true); setTimeout(() => alive && setBlink(false), 140);
      if (n % 3 === 0) { setTwitch(true); setTimeout(() => alive && setTwitch(false), 220); }
    }, 3400);
    return () => { alive = false; clearInterval(id); loop.stop(); };
  }, [bob]);

  const jump = () => {
    try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}); } catch {}
    Animated.sequence([
      Animated.timing(hop, { toValue: 1, duration: 130, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.spring(hop, { toValue: 0, friction: 4, tension: 140, useNativeDriver: true }),
    ]).start();
  };

  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: e => { pet.active = true; dist.current = 0; since.current = 0; last.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY }; clearTimeout(endT.current); },
    onPanResponderMove: (e, g) => {
      const { pageX: x, pageY: y } = e.nativeEvent, d = Math.hypot(x - last.current.x, y - last.current.y);
      last.current = { x, y }; dist.current += d; since.current += d;
      if (dist.current > 14) setPetting(true);
      tilt.setValue(Math.max(-1, Math.min(1, g.dx / 40)));
      if (since.current > 26) { since.current = 0; try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft).catch(() => {}); } catch {} spawn(20 + Math.random() * 40); }
    },
    onPanResponderRelease: () => {
      const wasPet = dist.current > 14;
      pet.active = false;
      Animated.spring(tilt, { toValue: 0, friction: 6, useNativeDriver: true }).start();
      if (wasPet) endT.current = setTimeout(() => setPetting(false), 900); else jumpRef.current();
    },
    onPanResponderTerminate: () => { pet.active = false; setPetting(false); Animated.spring(tilt, { toValue: 0, useNativeDriver: true }).start(); },
  })).current;
  const jumpRef = useRef(jump); jumpRef.current = jump;

  const eyesOpen = !blink && (mood === "happy" || mood === "good" || mood === "meh" || mood === "worried");
  const arcUp = mood === "happy" || (blink && mood === "good");
  const stroke = { stroke: BG, strokeWidth: 3.2, strokeLinecap: "round" as const, fill: "none" };
  const dx = mood === "meh" ? 2 : 0; // sguardo di lato quando è perplessa
  const earTilt = mood === "meh" || mood === "worried" ? 14 : twitch ? -10 : 0;

  return (
    <View style={[{ width: size, height: size }, { userSelect: "none" } as any]} {...pan.panHandlers}>
      <Animated.View style={{
        width: size, height: size, borderRadius: size * 0.28, backgroundColor: BG, alignItems: "center", justifyContent: "center", overflow: "hidden",
        transform: [
          { translateY: Animated.add(bob.interpolate({ inputRange: [0, 1], outputRange: [1.5, -2.5] }), hop.interpolate({ inputRange: [0, 1], outputRange: [0, -10] })) },
          { scale: bob.interpolate({ inputRange: [0, 1], outputRange: [1, 1.025] }) },
          { rotate: tilt.interpolate({ inputRange: [-1, 1], outputRange: ["-9deg", "9deg"] }) },
        ],
      }}>
        <Svg width={size * 0.92} height={size * 0.92} viewBox="0 0 120 120">
          {/* orecchie */}
          <G rotation={earTilt} origin="42, 50"><Polygon points="27,54 29,15 55,34" fill="#fff" stroke="#fff" strokeWidth={3} strokeLinejoin="round" /><Polygon points="33,46 34,26 46,35" fill={PINK} /></G>
          <Polygon points="93,54 91,15 65,34" fill="#fff" stroke="#fff" strokeWidth={3} strokeLinejoin="round" />
          <Polygon points="87,46 86,26 74,35" fill={PINK} />
          {/* testa */}
          <Circle cx={60} cy={66} r={38} fill="#fff" />
          {/* guance */}
          {(mood === "happy" || mood === "calm") && <><Circle cx={36} cy={76} r={6} fill={PINK} opacity={0.8} /><Circle cx={84} cy={76} r={6} fill={PINK} opacity={0.8} /></>}
          {/* occhi */}
          {mood === "sleepy" || mood === "calm" ? (
            <>
              <Path d={mood === "calm" ? "M39 64 Q46 70 53 64" : "M40 65 L53 65"} {...stroke} />
              <Path d={mood === "calm" ? "M67 64 Q74 70 81 64" : "M67 65 L80 65"} {...stroke} />
            </>
          ) : arcUp ? (
            <>
              <Path d="M39 66 Q46 57 53 66" {...stroke} />
              <Path d="M67 66 Q74 57 81 66" {...stroke} />
            </>
          ) : eyesOpen ? (
            <>
              <G><Path d={`M${46 + dx} 58 a4.4 6.4 0 1 0 0.01 0`} fill={BG} /><Path d={`M${74 + dx} 58 a4.4 6.4 0 1 0 0.01 0`} fill={BG} /></G>
              {mood === "worried" && <><Path d="M38 52 L52 48" {...stroke} strokeWidth={2.4} /><Path d="M82 52 L68 48" {...stroke} strokeWidth={2.4} /></>}
            </>
          ) : (
            <><Path d="M41 64 L51 64" {...stroke} /><Path d="M69 64 L79 64" {...stroke} /></>
          )}
          {/* naso e bocca */}
          <Polygon points="55,74 65,74 60,80" fill={NOSE} />
          {mood === "happy" && <Path d="M50 83 Q60 94 70 83 Q60 86 50 83 Z" fill={NOSE} stroke={NOSE} strokeWidth={2} strokeLinejoin="round" />}
          {mood === "good" && <Path d="M52 84 Q60 90 68 84" {...stroke} strokeWidth={2.6} stroke={NOSE} />}
          {mood === "calm" && <Path d="M53 84 Q60 89 67 84" {...stroke} strokeWidth={2.6} stroke={NOSE} />}
          {mood === "meh" && <Path d="M52 86 Q56 82 60 86 Q64 90 68 86" {...stroke} strokeWidth={2.4} stroke={NOSE} />}
          {mood === "worried" && <Path d="M53 88 Q60 82 67 88" {...stroke} strokeWidth={2.6} stroke={NOSE} />}
          {mood === "sleepy" && <Path d="M54 85 L66 85" {...stroke} strokeWidth={2.4} stroke={NOSE} />}
          {/* baffi */}
          <Path d="M20 76 L38 79 M20 88 L38 84 M100 76 L82 79 M100 88 L82 84" stroke="#e7d5da" strokeWidth={1.8} strokeLinecap="round" />
          {mood === "sleepy" && <SvgText x={92} y={36} fontSize={16} fontWeight="800" fill={PINK}>z</SvgText>}
        </Svg>
      </Animated.View>
      {hearts.map(h => (
        <Animated.View key={h.id} pointerEvents="none" style={{ position: "absolute", left: h.x, top: 0, opacity: h.v.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 1, 0] }), transform: [{ translateY: h.v.interpolate({ inputRange: [0, 1], outputRange: [6, -34] }) }, { scale: h.v.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1.2] }) }] }}>
          <RNText style={{ fontSize: 17, color: c.accent }}>♥</RNText>
        </Animated.View>
      ))}
    </View>
  );
}
