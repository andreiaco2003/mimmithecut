import React, { useState } from "react";
import { LayoutChangeEvent, View } from "react-native";
import { Text } from "./i18n";
import { useTheme } from "./theme";

export interface Ser { values: (number | null)[]; color: string; width?: number; dots?: boolean }
export interface Ref { y: number; label?: string; color?: string }

/* Grafico senza librerie: barre e linee disegnate con View. Asse x = indici 0..n-1. */
export interface Band { lo: (number | null)[]; hi: (number | null)[]; color: string }
export function Chart({ n, bars, barColors, lines = [], refs = [], bands = [], vmarks = [], fmtY, xLabels, height = 150, zero }: {
  n: number; bars?: (number | null)[]; barColors?: string[]; lines?: Ser[]; refs?: Ref[]; bands?: Band[]; vmarks?: { i: number; color: string }[];
  fmtY: (v: number) => string; xLabels: { i: number; text: string }[]; height?: number; zero?: boolean;
}) {
  const { c, s } = useTheme();
  const [w, setW] = useState(0);
  const padL = 42, padR = 8, padT = 8, padB = 20;
  const vals: number[] = [];
  for (const v of bars || []) if (v != null) vals.push(v);
  for (const l of lines) for (const v of l.values) if (v != null) vals.push(v);
  for (const r of refs) vals.push(r.y);
  for (const b of bands) for (const v of [...b.lo, ...b.hi]) if (v != null) vals.push(v);
  const empty = !vals.length;
  let lo = empty ? 0 : Math.min(...vals), hi = empty ? 1 : Math.max(...vals);
  if (bars || zero) lo = Math.min(lo, 0);
  if (hi === lo) { hi += 1; lo -= 1; }
  const m = (hi - lo) * 0.08; if (!(bars || zero)) lo -= m; hi += m;
  const plotW = Math.max(0, w - padL - padR), plotH = height - padT - padB;
  const X = (i: number) => padL + ((i + 0.5) * plotW) / Math.max(1, n);
  const Y = (v: number) => padT + plotH * (1 - (v - lo) / (hi - lo));
  const grid = [lo, (lo + hi) / 2, hi];
  const bw = Math.max(2, (plotW / Math.max(1, n)) * 0.7);

  return (
    <View style={{ height }} onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)}>
      {w > 0 && !empty && (
        <>
          {grid.map((g, k) => (
            <View key={k} style={{ position: "absolute", left: padL, right: padR, top: Y(g), borderTopWidth: 0.5, borderColor: c.line }}>
              <Text style={[s.sub, { position: "absolute", left: -padL, top: -8, width: padL - 6, textAlign: "right", fontSize: 10 }]}>{fmtY(g)}</Text>
            </View>
          ))}
          {bands.map((b, k) => b.lo.map((lo, i) => { const hi = b.hi[i]; return lo == null || hi == null ? null : <View key={"bd" + k + "-" + i} style={{ position: "absolute", left: X(i) - plotW / Math.max(1, n) / 2, width: plotW / Math.max(1, n) + 0.5, top: Y(hi), height: Math.max(1, Y(lo) - Y(hi)), backgroundColor: b.color, opacity: 0.16 }} />; }))}
          {vmarks.map((m, k) => <View key={"vm" + k} style={{ position: "absolute", left: X(m.i), top: padT, height: plotH, borderLeftWidth: 1, borderStyle: "dashed", borderColor: m.color }} />)}
          {bars?.map((v, i) => v == null ? null : (
            <View key={"b" + i} style={{ position: "absolute", left: X(i) - bw / 2, width: bw, top: Y(Math.max(v, 0)), height: Math.max(1.5, Math.abs(Y(v) - Y(0))), backgroundColor: barColors?.[i] || c.accent, borderRadius: 2, opacity: 0.85 }} />
          ))}
          {refs.map((r, k) => (
            <View key={"r" + k} style={{ position: "absolute", left: padL, right: padR, top: Y(r.y), borderTopWidth: 1.2, borderStyle: "dashed", borderColor: r.color || c.sub }}>
              {r.label ? <Text style={{ position: "absolute", right: 0, top: -13, fontSize: 10, color: r.color || c.sub }}>{r.label}</Text> : null}
            </View>
          ))}
          {lines.map((l, k) => {
            const pts: { x: number; y: number }[] = []; const segs: React.ReactNode[] = []; let prev: { x: number; y: number } | null = null;
            l.values.forEach((v, i) => {
              if (v == null) { prev = null; return; }
              const p = { x: X(i), y: Y(v) }; pts.push(p);
              if (prev) {
                const dx = p.x - prev.x, dy = p.y - prev.y, len = Math.sqrt(dx * dx + dy * dy), th = l.width || 2;
                segs.push(<View key={"s" + k + "-" + i} style={{ position: "absolute", left: (p.x + prev.x) / 2 - len / 2, top: (p.y + prev.y) / 2 - th / 2, width: len, height: th, backgroundColor: l.color, borderRadius: th / 2, transform: [{ rotate: Math.atan2(dy, dx) + "rad" }] }} />);
              }
              prev = p;
            });
            const showDots = l.dots ?? n <= 45;
            return (
              <React.Fragment key={"l" + k}>
                {segs}
                {showDots && pts.map((p, i) => <View key={"d" + k + "-" + i} style={{ position: "absolute", left: p.x - 2.5, top: p.y - 2.5, width: 5, height: 5, borderRadius: 3, backgroundColor: l.color }} />)}
              </React.Fragment>
            );
          })}
          {xLabels.map(x => <Text key={x.i} style={[s.sub, { position: "absolute", top: height - padB + 4, left: X(x.i) - 22, width: 44, textAlign: "center", fontSize: 10 }]}>{x.text}</Text>)}
        </>
      )}
      {!empty ? null : <Text style={[s.sub, { textAlign: "center", marginTop: height / 2 - 8 }]}>Nessun dato nel periodo</Text>}
    </View>
  );
}

export function Legend({ items }: { items: { color: string; text: string; dashed?: boolean }[] }) {
  const { s } = useTheme();
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: 8 }}>
      {items.map((it, i) => (
        <View key={i} style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
          <View style={{ width: 14, height: it.dashed ? 0 : 3, borderTopWidth: it.dashed ? 1.5 : 0, borderStyle: "dashed", borderColor: it.color, backgroundColor: it.dashed ? undefined : it.color, borderRadius: 2 }} />
          <Text style={[s.sub, { fontSize: 11 }]}>{it.text}</Text>
        </View>
      ))}
    </View>
  );
}
