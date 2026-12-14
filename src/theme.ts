import { Appearance, useColorScheme, StyleSheet, Platform, useWindowDimensions } from "react-native";

import { useSyncExternalStore } from "react";
import { kvGet, kvSet } from "./db";

/* Temi: ogni palette ha la versione chiara e quella scura. La scelta (palette + chiaro/scuro/automatico) si salva e si cambia dalle Impostazioni. */
export type Mode = "auto" | "light" | "dark";
type P = { bg: string; card: string; text: string; sub: string; line: string; accent: string; accentSoft: string; warn: string; btn: string; btnText: string; hero: string; heroText: string; heroSub: string; heroTrack: string; heroBar: string; shadow: string };
const base = { btnText: "#ffffff", heroText: "#ffffff", heroTrack: "#ffffff33", heroBar: "#ffffff" };
export const PALETTES: Record<string, { name: string; light: P; dark: P }> = {
  bordeaux: { name: "Default",
    light: { ...base, bg: "#faf5f4", card: "#ffffff", text: "#2b1a1d", sub: "#8a7173", line: "#eddedf", accent: "#7a1c38", accentSoft: "#f5e6ea", warn: "#c2610c", btn: "#7a1c38", hero: "#6d1530", heroSub: "#f0c9d3", shadow: "#5a1428" },
    dark: { ...base, bg: "#150f10", card: "#221719", text: "#f6eeee", sub: "#b39ea0", line: "#3a2b2e", accent: "#e58aa2", accentSoft: "#34191f", warn: "#f0a24b", btn: "#a02c4d", hero: "#6d1530", heroSub: "#f0c9d3", shadow: "#000000" } },
  verde: { name: "Verde scuro",
    light: { ...base, bg: "#f2f7f3", card: "#ffffff", text: "#14251b", sub: "#6b8174", line: "#dbe7de", accent: "#1f6b45", accentSoft: "#e3f1e8", warn: "#c2610c", btn: "#1f6b45", hero: "#14472e", heroSub: "#bfe3cd", shadow: "#0f3a24" },
    dark: { ...base, bg: "#0d1511", card: "#16211b", text: "#eaf3ed", sub: "#9db3a5", line: "#263a2f", accent: "#6fcf97", accentSoft: "#17301f", warn: "#f0a24b", btn: "#2a7d4f", hero: "#14472e", heroSub: "#bfe3cd", shadow: "#000000" } },
  blu: { name: "Blu notte",
    light: { ...base, bg: "#f3f6fb", card: "#ffffff", text: "#13203a", sub: "#6b7a95", line: "#dde4f0", accent: "#1f4e8c", accentSoft: "#e4ecf8", warn: "#c2610c", btn: "#1f4e8c", hero: "#173a6b", heroSub: "#c3d6f2", shadow: "#12305c" },
    dark: { ...base, bg: "#0b1018", card: "#141c29", text: "#e9eff9", sub: "#9aa8c0", line: "#243249", accent: "#7db3ff", accentSoft: "#16243b", warn: "#f0a24b", btn: "#2a5fa8", hero: "#173a6b", heroSub: "#c3d6f2", shadow: "#000000" } },
  tramonto: { name: "Tramonto",
    light: { ...base, bg: "#fbf6f1", card: "#ffffff", text: "#2e1a10", sub: "#8c7365", line: "#f0e0d3", accent: "#c2410c", accentSoft: "#fdebdd", warn: "#a16207", btn: "#c2410c", hero: "#9a3412", heroSub: "#fed7aa", shadow: "#7c2d12" },
    dark: { ...base, bg: "#16100c", card: "#231a14", text: "#faefe6", sub: "#b9a292", line: "#3b2c22", accent: "#fb923c", accentSoft: "#38210f", warn: "#facc15", btn: "#c2540f", hero: "#9a3412", heroSub: "#fed7aa", shadow: "#000000" } },
  viola: { name: "Viola",
    light: { ...base, bg: "#f7f4fb", card: "#ffffff", text: "#231638", sub: "#7e7494", line: "#e8e0f3", accent: "#6d28d9", accentSoft: "#efe7fb", warn: "#c2610c", btn: "#6d28d9", hero: "#4c1d95", heroSub: "#ddd6fe", shadow: "#3b1578" },
    dark: { ...base, bg: "#110d18", card: "#1c1526", text: "#f1ebfa", sub: "#ad9fc4", line: "#31254a", accent: "#b794f6", accentSoft: "#2a1d44", warn: "#f0a24b", btn: "#7c3aed", hero: "#4c1d95", heroSub: "#ddd6fe", shadow: "#000000" } },
  grafite: { name: "Grafite",
    light: { ...base, bg: "#f4f4f5", card: "#ffffff", text: "#1c1c1f", sub: "#76767d", line: "#e4e4e7", accent: "#374151", accentSoft: "#eceef1", warn: "#c2610c", btn: "#374151", hero: "#1f2937", heroSub: "#d1d5db", shadow: "#111827" },
    dark: { ...base, bg: "#0e0e10", card: "#1a1a1d", text: "#f3f3f4", sub: "#a1a1a8", line: "#2c2c31", accent: "#d1d5db", accentSoft: "#26272b", warn: "#f0a24b", btn: "#4b5563", hero: "#1f2937", heroSub: "#d1d5db", shadow: "#000000" } },
};
export interface ThemeCfg { mode: Mode; palette: string }
let loaded = false;
let cfg: ThemeCfg = { mode: "auto", palette: "bordeaux" };
const subs = new Set<() => void>();
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
const snap = () => cfg;
const snapLoaded = () => loaded;
/* Fa seguire la scelta anche a tastiera e finestre di sistema (solo iPhone). */
const applyNative = () => { try { (Appearance as any).setColorScheme?.(cfg.mode === "auto" ? null : cfg.mode); } catch {} };
const ICON: Record<string, string | null> = { bordeaux: null, verde: "Verde", blu: "Blu", tramonto: "Tramonto", viola: "Viola", grafite: "Grafite" };
/* L'icona dell'app segue il tema (solo iPhone/Android; iOS mostra da solo un avviso al cambio). */
function applyIcon(palette: string) {
  if (Platform.OS === "web") return;
  try {
    const m = require("expo-alternate-app-icons");
    if (!m.supportsAlternateIcons) return;
    const want = ICON[palette] ?? null;
    if ((m.getAppIconName?.() ?? null) === want) return;
    Promise.resolve(m.setAlternateAppIcon(want)).catch(() => {});
  } catch {}
}
export function setTheme(p: Partial<ThemeCfg>) {
  const prev = cfg.palette; cfg = { ...cfg, ...p }; kvSet("theme", JSON.stringify(cfg)).catch(() => {}); applyNative(); if (cfg.palette !== prev) applyIcon(cfg.palette); subs.forEach(f => f()); }
export async function loadTheme() {
  try { const v = await kvGet("theme"); if (v) { const o = JSON.parse(v); cfg = { mode: ["auto", "light", "dark"].includes(o.mode) ? o.mode : "auto", palette: PALETTES[o.palette] ? o.palette : "bordeaux" }; applyNative(); subs.forEach(f => f()); } } catch {}
  loaded = true; subs.forEach(f => f());
}

export function useTheme() {
  const th = useSyncExternalStore(subscribe, snap, snap);
  const ready = useSyncExternalStore(subscribe, snapLoaded, snapLoaded);
  const system = useColorScheme() === "dark";
  const dark = th.mode === "auto" ? system : th.mode === "dark";
  const { width } = useWindowDimensions();
  /* Sito su schermo largo: barra laterale e schede su 2-3 colonne invece del telefono. */
  const wide = Platform.OS === "web" && width >= 900;
  const cols = width >= 1600 ? 3 : 2;
  const pal = PALETTES[th.palette] || PALETTES.bordeaux;
  const c: P = dark ? pal.dark : pal.light;
  const s = StyleSheet.create({
    screen: { flex: 1, backgroundColor: c.bg },
    pad: wide ? ({ display: "block", columnCount: cols, columnGap: 20, padding: 28, paddingTop: 20, paddingBottom: 56 } as any) : { padding: 16, paddingTop: 4, paddingBottom: 40 },
    card: { ...(wide ? ({ breakInside: "avoid" } as any) : {}), backgroundColor: c.card, borderRadius: 18, padding: 16, marginBottom: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: c.line, shadowColor: c.shadow, shadowOpacity: dark ? 0 : 0.07, shadowRadius: 10, shadowOffset: { width: 0, height: 3 } },
    hero: { backgroundColor: c.hero, borderRadius: 22, padding: 20, marginBottom: 14, shadowColor: c.shadow, shadowOpacity: 0.25, shadowRadius: 14, shadowOffset: { width: 0, height: 6 } },
    heroBig: { fontSize: 46, fontWeight: "800", color: c.heroText, letterSpacing: -1 },
    heroSub: { fontSize: 13, color: c.heroSub },
    heroT: { fontSize: 15, color: c.heroText, fontWeight: "600" },
    h1: { fontSize: 24, fontWeight: "800", color: c.text, letterSpacing: -0.4 },
    h2: { fontSize: 17, fontWeight: "700", color: c.text, flexShrink: 1 },
    t: { fontSize: 15, color: c.text, flexShrink: 1 },
    sub: { fontSize: 13, color: c.sub, flexShrink: 1 },
    big: { fontSize: 34, fontWeight: "700", color: c.text },
    row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 8 },
    input: { borderWidth: 1, borderColor: c.line, borderRadius: 12, padding: 13, fontSize: 16, color: c.text, backgroundColor: c.card, marginBottom: 10 },
    label: { fontSize: 13, color: c.sub, marginBottom: 4, fontWeight: "600" },
    btn: { backgroundColor: c.btn, borderRadius: 14, paddingVertical: 14, paddingHorizontal: 16, alignItems: "center", marginTop: 8 },
    btnText: { color: c.btnText, fontWeight: "700", fontSize: 16 },
    btn2: { borderRadius: 14, paddingVertical: 13, paddingHorizontal: 16, alignItems: "center", justifyContent: "center", marginTop: 8, borderWidth: 1.5, borderColor: c.line, backgroundColor: c.card },
    btn2Text: { color: c.accent, fontSize: 16, fontWeight: "600" },
    bar: { height: 8, borderRadius: 4, backgroundColor: c.line, overflow: "hidden", marginVertical: 8 },
    banner: { backgroundColor: c.accentSoft, borderRadius: 12, padding: 12, marginBottom: 10 },
    chips: { flexDirection: "row", gap: 8, marginTop: 6 },
    chip: { flex: 1, backgroundColor: c.accentSoft, borderRadius: 12, paddingVertical: 10, alignItems: "center" },
    chipV: { fontSize: 17, fontWeight: "700", color: c.text },
    chipL: { fontSize: 10, color: c.sub, marginTop: 2, fontWeight: "600", letterSpacing: 0.3 },
    pill: { backgroundColor: c.accentSoft, borderRadius: 999, paddingVertical: 4, paddingHorizontal: 10 },
    pillT: { fontSize: 12, color: c.accent, fontWeight: "700" },
    section: { flexShrink: 1, fontSize: 12, fontWeight: "800", color: c.accent, textTransform: "uppercase", letterSpacing: 0.8 },
    tab: { flexDirection: "row", borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.line, backgroundColor: c.card },
    tabItem: { flex: 1, alignItems: "center", paddingTop: 8, paddingBottom: 12 },
    tabIcon: { fontSize: 22, lineHeight: 26, textAlign: "center" },
    tabLabel: { fontSize: 11, lineHeight: 14, marginTop: 2 },
    sel: { borderColor: c.accent, backgroundColor: c.accentSoft },
  });
  return { c, s, wide, dark, th, ready, pal };
}
