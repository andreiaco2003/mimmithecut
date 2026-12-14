import React from "react";
import Svg, { Circle, Ellipse, G, Line, Path, Polygon, Rect } from "react-native-svg";

/* Logo vettoriale: Mimmi come nucleo di un atomo (fisica) che solleva un manubrio (fitness).
   È una funzione del tempo `t` (ms dall'inizio): la usa lo splash. Con t ≥ ~2000 la figura è ferma e completa. */
export const BG = "#6d1530", PINK = "#f0c9d3", NOSE = "#a3234d";

const cl = (x: number) => Math.max(0, Math.min(1, x));
const ease3 = (x: number) => 1 - Math.pow(1 - x, 3);
const back = (x: number) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };
const rot = (x: number, y: number, cx: number, cy: number, deg: number): [number, number] => {
  const a = (deg * Math.PI) / 180, dx = x - cx, dy = y - cy;
  return [cx + dx * Math.cos(a) - dy * Math.sin(a), cy + dx * Math.sin(a) + dy * Math.cos(a)];
};
const pts = (a: [number, number][]) => a.map(p => p[0].toFixed(2) + "," + p[1].toFixed(2)).join(" ");

const C = 75, RX = 60, RY = 24;
const BASE = [0, Math.PI, 0], OMEGA = [0.0042, -0.0035, 0.0052];

export function LogoArt({ t, size, bg = BG, soft = PINK, nose = NOSE }: { t: number; size: number; bg?: string; soft?: string; nose?: string }) {
  // atomo: ruota fino a posarsi (tre orbite a 60°: dopo 180° la figura coincide) e cresce
  const p = ease3(cl(t / 1500)), spin = -180 * (1 - p), s = 0.55 + 0.45 * p, aOp = cl(t / 450);
  const orbit = (d: number) => {
    const n = 120, out: string[] = [];
    for (let i = 0; i <= n; i++) {
      const f = (i / n) * 2 * Math.PI;
      const [x, y] = rot(C + RX * Math.cos(f) * s, C + RY * Math.sin(f) * s, C, C, d + spin);
      out.push((i ? "L" : "M") + x.toFixed(2) + " " + y.toFixed(2));
    }
    return out.join("") + "Z";
  };
  const electron = (k: number) => {
    const th = BASE[k] + OMEGA[k] * t;
    return rot(C + RX * Math.cos(th) * s, C + RY * Math.sin(th) * s, C, C, k * 60 + spin);
  };

  // Mimmi: compare con un rimbalzo, ammicca, muove un orecchio
  const cOp = cl((t - 350) / 250), cs = 0.4 + 0.6 * back(cl((t - 350) / 650));
  const wig = t > 1500 && t < 1720 ? 9 * Math.sin(((t - 1500) / 220) * Math.PI * 2) : 0;
  const earL = (a: [number, number][]) => a.map(([x, y]) => rot(x, y, 62, 74, wig));
  const blink = t > 1050 && t < 1180 ? 1 - 0.9 * Math.sin(((t - 1050) / 130) * Math.PI) : 1;
  const wink = t > 1900 && t < 2150 ? 1 - 0.95 * Math.sin(((t - 1900) / 250) * Math.PI) : 1;
  const eyeL = 3.6 * Math.min(blink, wink), eyeR = 3.6 * blink;

  // manubrio: compare e viene sollevato due volte
  const dOp = cl((t - 800) / 300), dS = 0.6 + 0.4 * dOp;
  const u = (t - 1150) / 480, lift = u >= 0 && u <= 2 ? Math.abs(Math.sin(Math.PI * u)) : 0;
  const dy = -9 * lift;

  const earLpts: [number, number][] = [[53, 74], [55, 48], [72, 58]], earLin: [number, number][] = [[58, 67], [59, 55], [67, 60]];
  const earRpts: [number, number][] = [[97, 74], [95, 48], [78, 58]], earRin: [number, number][] = [[92, 67], [91, 55], [83, 60]];

  return (
    <Svg width={size} height={size} viewBox="0 0 150 150">
      <G opacity={aOp}>
        {[0, 60, 120].map(d => <Path key={d} d={orbit(d)} fill="none" stroke={soft} strokeWidth={3} strokeLinejoin="round" />)}
        {[0, 1, 2].map(k => { const [x, y] = electron(k); return <Circle key={k} cx={x} cy={y} r={5.5 * s} fill="#fff" />; })}
      </G>

      <G opacity={cOp} transform={`translate(${C - C * cs} ${78 - 78 * cs}) scale(${cs})`}>
        <Polygon points={pts(earL(earLpts))} fill="#fff" stroke="#fff" strokeWidth={2} strokeLinejoin="round" />
        <Polygon points={pts(earRpts)} fill="#fff" stroke="#fff" strokeWidth={2} strokeLinejoin="round" />
        <Polygon points={pts(earL(earLin))} fill={soft} />
        <Polygon points={pts(earRin)} fill={soft} />
        <Circle cx={75} cy={78} r={25} fill="#fff" />
        <Ellipse cx={66} cy={76} rx={3} ry={eyeL} fill={bg} />
        <Ellipse cx={84} cy={76} rx={3} ry={eyeR} fill={bg} />
        <Polygon points="72,84 78,84 75,88" fill={nose} />
        <Path d="M75 88 Q75 91.5 72 91.5 M75 88 Q75 91.5 78 91.5" fill="none" stroke={nose} strokeWidth={1} strokeLinecap="round" />
        <Line x1={51} y1={83} x2={38} y2={80} stroke={soft} strokeWidth={1.3} strokeLinecap="round" />
        <Line x1={51} y1={87} x2={38} y2={90} stroke={soft} strokeWidth={1.3} strokeLinecap="round" />
        <Line x1={99} y1={83} x2={112} y2={80} stroke={soft} strokeWidth={1.3} strokeLinecap="round" />
        <Line x1={99} y1={87} x2={112} y2={90} stroke={soft} strokeWidth={1.3} strokeLinecap="round" />
      </G>

      <G opacity={dOp} transform={`translate(${C} ${112 + dy}) scale(${dS}) translate(${-C} -112)`}>
        <Line x1={50} y1={112} x2={100} y2={112} stroke="#fff" strokeWidth={3.2} strokeLinecap="round" />
        <Rect x={47} y={104} width={5} height={16} rx={2} fill={soft} />
        <Rect x={98} y={104} width={5} height={16} rx={2} fill={soft} />
        <Rect x={41} y={101} width={6} height={22} rx={2.5} fill={soft} />
        <Rect x={103} y={101} width={6} height={22} rx={2.5} fill={soft} />
      </G>
    </Svg>
  );
}
