"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import IsoBox from "@/components/IsoBox";
import { arc, f, INK, iso, pts, type Origin, type Pt3 } from "@/lib/iso";

/*
 * Signature figure: the edge data center itself, drawn as an isometric at the
 * geometry the worked example uses — 2.4 x 3.0 x 2.7 m inside, 1.2 m of
 * clearance in front of the cabinet and 0.9 m behind (BICSI 002 §6.6.4.4),
 * HVAC on the side wall, ceiling supply over the front clearance and return
 * over the rear. Lighting, sensing, cameras, access control and the mechanical
 * plant sit around it and wire back to the cabinet on single pairs.
 *
 * The geometry renders on the server; on the client the runs draw in, pulses
 * keep traveling them, and the legend filters.
 *
 * The rack is drawn 0.6 x 0.9 m on plan and 1.8 m tall: proportioned for the
 * room so it still reads as the hero object, rather than the 12U height used
 * in the dimensioned figure on Examples.
 *
 * Beneath the room, in the same canvas, the cabinet is opened out as its 12U
 * allocation — what the solid blue box holds — joined to the box by a leader.
 * The room is AI OT; the band is AI IT.
 */

const W = 2.4, D = 3.0, H = 2.7, T = 0.1, s = 92, R = 0.15;
// the drawing is centered in the frame; the legend sits below it, not over it
const o: Origin = { cx: 319, cy: 271, s };
const RACK: [number, number, number] = [0.9, 0.9, 0];
const RSZ: [number, number, number] = [0.6, 0.9, 1.8];
const FRONT = 1.8;                       // where the 1.2 m working clearance begins

type Kind = "led" | "room" | "power" | "cool" | "cam" | "access" | "fire" | "mach";
type Glyph = "disc" | "box" | "bar" | "plate" | "tri" | "reader" | "hex" | "meter";
type Dev = { k: Kind; x: number; y: number; z: number; g: Glyph; sz?: [number, number, number] };

const DEVICES: Dev[] = (
  [
    // addressable linear luminaires, across the room clear of the supply and return
    ["led", 0.52, 0.95, 2.64, "bar", [1.30, 0.08, 0.04]],
    ["led", 0.52, 1.95, 2.64, "bar", [1.30, 0.08, 0.04]],
    // the HVAC indoor unit, on the side wall at the modeled height
    ["cool", 0, 0.9, 2.08, "box", [0.2, 0.9, 0.4]],
    // floor-standing mechanical plant
    ["mach", 1.9, 0.14, 0, "box", [0.34, 0.4, 0.62]],
    ["power", 0, 1.3, 1.15, "plate"],
    ["room", 1.2, 0, 2.05, "disc"], ["room", 0, 2.25, 1.7, "disc"], ["room", 1.2, 2.05, 0.05, "disc"],
    ["cam", 0.22, 0.22, 2.48, "tri"], ["cam", 0, 2.7, 2.42, "tri"],
    ["access", 0, 2.55, 1.1, "reader"],
    ["fire", 1.2, 1.25, 2.66, "hex"], ["fire", 0, 0.55, 1.45, "meter"],
  ] as [Kind, number, number, number, Glyph, [number, number, number]?][]
)
  .map(([k, x, y, z, g, sz]) => ({ k, x, y, z, g, sz }))
  .sort((p, q) => p.x + p.y - (q.x + q.y)); // far to near, so nearer devices cover farther ones

/** Single-pair runs leave the cabinet's front face and follow the walls. */
function wireOf({ x, y, z, g, sz }: Dev): Pt3[] | null {
  const rx = RACK[0] + RSZ[0] / 2, ry = RACK[1] + RSZ[1];
  if (g === "bar" && sz) {
    const yc = y + sz[1] / 2;
    return [[rx, ry, 0], [0.12, ry, 0], [0.12, yc, 0], [0.06, yc, H], [x, yc, H]];
  }
  if (g === "box" && sz) {
    if (x <= 0.02) return [[rx, ry, 0], [0.12, ry, 0], [0.12, y + sz[1] / 2, 0], [0, y + sz[1] / 2, Math.max(z - 0.2, 0)]];
    const cx = x + sz[0] / 2;
    return [[rx, ry, 0], [rx, 0.12, 0], [cx, 0.12, 0], [cx, y + sz[1] / 2, 0]];
  }
  if (y <= 0.02) return [[rx, ry, 0], [rx, 0.12, 0], [x, 0.12, 0], [x, 0, 0], [x, 0, Math.max(z - 0.18, 0)]];
  if (x <= 0.02) return [[rx, ry, 0], [0.12, ry, 0], [0.12, y, 0], [0, y, 0], [0, y, Math.max(z - 0.18, 0)]];
  if (z > 2.4) return [[rx, ry, 0], [rx, 0.12, 0], [x, 0.12, 0], [x, 0.06, H], [x, y, H]];
  return [[rx, ry, 0], [rx, y, 0], [x, y, 0], [x, y, z]];
}

const ITEMS = DEVICES.map((d) => {
  const w = wireOf(d);
  const path = w ? "M" + w.map((q) => iso(o, q[0], q[1], q[2] ?? 0).map(f).join(" ")).join("L") : "";
  const dist = w ? w.reduce((a, q, i) => (i ? a + Math.abs(q[0] - w[i - 1][0]) + Math.abs(q[1] - w[i - 1][1]) : 0), 0) : 0;
  return { ...d, path, dist };
});

// rounded plan: a quarter circle of radius R at each corner of the floor, and where the two walls meet
const at = (ring: [number, number][], z: number): Pt3[] => ring.map((q) => [q[0], q[1], z]);
const FLOOR = [...arc(W - R, R, R, -90, 0), ...arc(W - R, D - R, R, 0, 90), ...arc(R, D - R, R, 90, 180), ...arc(R, R, R, 180, 270)];
const CORNER = arc(R, R, R, 180, 270);
const WALL_RUN: [number, number][] = [[0, D - R], ...CORNER, [W - R, 0]];
const mix = (t: number) =>
  "#" + [[0xe9, 0xf2], [0xe7, 0xf1], [0xdf, 0xec]].map(([u, v]) => Math.round(u + (v - u) * t).toString(16).padStart(2, "0")).join("");
const gridLine = (p: [number, number], q: [number, number]) => {
  const m = iso(o, p[0], p[1]), n = iso(o, q[0], q[1]);
  return { x1: f(m[0]), y1: f(m[1]), x2: f(n[0]), y2: f(n[1]) };
};
const edge = { stroke: INK, strokeWidth: 1, strokeLinejoin: "round" as const };

// ceiling supply over the front clearance, return over the rear
const CEIL: [number, number][] = [[0.15, 0.75], [2.1, 2.7]];
// the door, drawn on the floor as a swing
const [DA, DB] = [1.4, 2.2];
const SWING = Array.from({ length: 17 }, (_, i) => {
  const t = (i / 16) * (Math.PI / 2);
  return [DA + (DB - DA) * Math.cos(t), D - (DB - DA) * Math.sin(t)] as [number, number];
});

function Glyph({ d }: { d: Dev }) {
  const p = iso(o, d.x, d.y, d.z);
  const line = { fill: "#FFFFFE", stroke: INK, strokeWidth: 1.25 };
  switch (d.g) {
    case "bar": {
      const a = iso(o, d.x, d.y + d.sz![1], d.z), b = iso(o, d.x + d.sz![0], d.y + d.sz![1], d.z);
      return (
        <>
          <IsoBox o={o} at={[d.x, d.y, d.z]} size={d.sz!} tones={["#FFF6CC", "#E6CF6A", "#FFFBEA"]} />
          <line x1={f(a[0])} y1={f(a[1])} x2={f(b[0])} y2={f(b[1])} stroke="#F2C200" strokeWidth={1.8} strokeLinecap="round" />
        </>
      );
    }
    case "box":
      return <IsoBox o={o} at={[d.x, d.y, d.z]} size={d.sz!} tones={d.k === "mach" ? ["#F2F1EC", "#D9D6CB", "#EFEDE5"] : undefined} />;
    case "disc":
      return <circle cx={f(p[0])} cy={f(p[1])} r={6} {...line} />;
    case "tri":
      return <path d={`M${f(p[0] - 7)} ${f(p[1] - 4)}h14l-7 10z`} strokeLinejoin="round" {...line} />;
    case "hex": {
      const r = 6.5;
      const dd = "M" + [0, 1, 2, 3, 4, 5].map((i) => f(p[0] + r * Math.cos((Math.PI / 3) * i + Math.PI / 6)) + " " + f(p[1] + r * Math.sin((Math.PI / 3) * i + Math.PI / 6))).join("L") + "Z";
      return <path d={dd} {...line} />;
    }
    case "reader":
      return (
        <>
          <rect x={f(p[0] - 5)} y={f(p[1] - 7)} width={10} height={14} rx={2} {...line} />
          <circle cx={f(p[0] + 1.5)} cy={f(p[1])} r={1.6} fill={INK} />
        </>
      );
    default:
      return <rect x={f(p[0] - 6)} y={f(p[1] - 8)} width={12} height={16} rx={2} {...line} />;
  }
}

const LEGEND: { k: Kind | ""; label: string; icon: React.ReactNode }[] = [
  { k: "", label: "AI OT", icon: <><rect x="2.5" y="2.5" width="4.5" height="4.5" rx="1" className="sv" /><rect x="9" y="2.5" width="4.5" height="4.5" rx="1" className="sv" /><rect x="2.5" y="9" width="4.5" height="4.5" rx="1" className="sv" /><rect x="9" y="9" width="4.5" height="4.5" rx="1" className="sv" /></> },
  { k: "led", label: "LED lighting", icon: <><rect x="2.5" y="6" width="11" height="4" rx="1.4" className="sv" /><path d="M5 12.5v1.5M8 12.5v1.5M11 12.5v1.5" className="sv" /></> },
  { k: "room", label: "Room sensors", icon: <circle cx="8" cy="8" r="5" className="sv" /> },
  { k: "power", label: "Power", icon: <rect x="3" y="4" width="10" height="8" rx="1" className="sv" /> },
  { k: "cool", label: "Cooling", icon: <><circle cx="8" cy="8" r="5.5" className="sv" /><path d="M8 3v10M3 8h10" className="sv" /></> },
  { k: "cam", label: "Cameras", icon: <path d="M3 4h10L8 12z" className="sv" /> },
  { k: "access", label: "Access control", icon: <><rect x="4" y="2" width="8" height="12" className="sv" /><circle cx="10" cy="8" r="1" fill="#17160F" /></> },
  { k: "fire", label: "Fire and energy", icon: <path d="M8 2.5l5 2.9v5.2l-5 2.9-5-2.9V5.4z" className="sv" /> },
  { k: "mach", label: "Machines", icon: <path d="M8 2l5.5 3v6L8 14l-5.5-3V5z M8 8l5.5-3M8 8v6M8 8L2.5 5" className="sv" /> },
];

/* ---- the cabinet, opened out ------------------------------------------------
 * The room above is AI OT. The band below is the same cabinet the drawing shows
 * as a solid blue box, unrolled into its 12U allocation, joined to the box by a
 * leader. Yellow is the AI OT accent throughout the site (ANSI/TIA-606 auxiliary
 * circuits), so this reads in the cabinet's own blue.
 */
const CAB = iso(o, RACK[0] + RSZ[0], RACK[1] + RSZ[1], 0);   // the box's near-bottom corner
const BX = 36, BW = 518, BY = 568, BH = 64;                  // the cabinet bar
const CX = BX + 8, CW = BW - 16, CY = BY + 10, CH = BH - 20; // the 12U field inside it
const U = CW / 12;
const ux = (u: number) => CX + u * U;
const uw = (n: number) => n * U - 3;
const BLUE = "#3A5A9C";

function Vents({ u }: { u: number }) {
  const x = ux(u), w = uw(2);
  return (
    <g>
      <rect x={f(x)} y={CY} width={f(w)} height={CH} rx={3} fill="#F2F1EC" stroke="#D6D3C7" />
      {[587, 594, 601].map((y) => <line key={y} x1={f(x + 10)} y1={y} x2={f(x + w - 10)} y2={y} stroke="#B8B5A8" />)}
      <text x={f(x + w / 2)} y={616} textAnchor="middle" className="svt cab-xs">vents</text>
    </g>
  );
}

function Panel({ u, ports }: { u: number; ports: number }) {
  const x = ux(u), w = uw(1);
  return (
    <g>
      <rect x={f(x)} y={CY} width={f(w)} height={CH} rx={3} fill="#FFFFFE" stroke={INK} />
      {Array.from({ length: ports }, (_, i) => (
        <line key={i} x1={f(x + 7)} y1={588 + i * 8} x2={f(x + w - 7)} y2={588 + i * 8} stroke="#A3A094" />
      ))}
    </g>
  );
}

function RackBand() {
  const node = { x: ux(4), w: uw(4) }, ups = { x: ux(10), w: uw(2) };
  const bay = (node.w - 12 - 5 * 3) / 6;
  return (
    <g className="cab-band">
      {/* the leader: out of the blue box in the room, down to the bar */}
      <circle cx={f(CAB[0])} cy={f(CAB[1])} r={2.6} fill={BLUE} />
      <path d={`M${f(CAB[0])} ${f(CAB[1])}V${BY}`} fill="none" stroke={BLUE} strokeWidth={1.2} strokeDasharray="1 3" />
      {/* heading */}
      <g transform={`translate(${BX} 540)`}>
        <rect x={0} y={1} width={11} height={8} rx={1.5} fill={BLUE} />
        <path d="M2.4 1V-1.1A3.1 3.1 0 0 1 8.6-1.1V1" fill="none" stroke={BLUE} strokeWidth={1.5} />
      </g>
      <text x={BX + 19} y={550} className="svb" fill={INK}>AI IT — runs the business</text>
      <text x={BX + BW} y={550} textAnchor="end" className="svt">the 12U cabinet, opened out</text>
      {/* the cabinet */}
      <rect x={BX} y={BY} width={BW} height={BH} rx={10} fill={BLUE} stroke={INK} />
      <rect x={BX + 4} y={BY + 4} width={BW - 8} height={BH - 8} rx={7} fill="#2B467F" stroke="none" />
      <Panel u={0} ports={2} />
      <Panel u={1} ports={3} />
      <Vents u={2} />
      <Vents u={8} />
      {/* the AI node */}
      <g>
        <rect x={f(node.x)} y={CY} width={f(node.w)} height={CH} rx={3} fill="#1C2A4D" stroke={INK} />
        <rect x={f(node.x)} y={CY} width={3.5} height={CH} fill="#F2C200" />
        <text x={f(node.x + 11)} y={591} className="svt cab-s" fill="#FBFBF8">AI node</text>
        <text x={f(node.x + node.w - 8)} y={591} textAnchor="end" className="svm cab-xs" fill="#F2C200">EDA</text>
        {Array.from({ length: 6 }, (_, i) => (
          <rect key={i} x={f(node.x + 8 + i * (bay + 3))} y={598} width={f(bay)} height={16} rx={2}
            fill="#FFFFFE" fillOpacity={0.06} stroke="#7F93C0" strokeWidth={0.8} />
        ))}
      </g>
      {/* the UPS */}
      <g>
        <rect x={f(ups.x)} y={CY} width={f(ups.w)} height={CH} rx={3} fill="#F2C200" stroke={INK} />
        <text x={f(ups.x + ups.w / 2)} y={594} textAnchor="middle" className="svt cab-s" fill={INK}>UPS</text>
        <text x={f(ups.x + ups.w / 2)} y={608} textAnchor="middle" className="svt cab-xs" fill="#8C6E00">Electrical</text>
      </g>
      {/* what each bay is, on ticks below the bar */}
      <path d={`M${f(ux(0) + uw(1) / 2)} ${BY + BH}v29`} stroke="#A3A094" fill="none" />
      <text x={f(ux(0) + uw(1) / 2 - 7)} y={672} className="svt cab-s">Demarcation · MDA</text>
      {/* the leader threads on through the bar, so the label reads off the node */}
      <path d={`M${f(CAB[0])} ${BY + BH}v11`} stroke="#A3A094" fill="none" />
      <text x={f(CAB[0])} y={654} textAnchor="middle" className="svt cab-s">accelerators, storage</text>
      <text x={BX + BW} y={654} textAnchor="end" className="svm cab-s">12U · 1.37 kW</text>
      <path d={`M${f(ux(1) + uw(1) / 2)} ${BY + BH}v11`} stroke="#A3A094" fill="none" />
      <text x={f(ux(1) + uw(1) / 2 - 7)} y={654} className="svt cab-s">Switch · HDA</text>
    </g>
  );
}

export default function PremisesFigure() {
  const svgRef = useRef<SVGSVGElement>(null);
  const [filter, setFilter] = useState<Kind | null>(null);
  const pick = useCallback((k: Kind | "" | null) => setFilter((cur) => (!k || cur === k ? null : k)), []);
  const hit = (k: Kind) => (filter === k ? " hit" : "");

  // one orchestrated moment, then always moving: runs draw out from the cabinet, pulses keep traveling them
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const runs = [...svg.querySelectorAll<SVGPathElement>("path.run:not(.pulse)")];
    const pulses = [...svg.querySelectorAll<SVGPathElement>("path.run.pulse")];
    const devs = [...svg.querySelectorAll<SVGGElement>("g.dev")];
    const anims: Animation[] = [];
    const loops: Animation[] = [];
    ITEMS.forEach((it, i) => {
      const rp = runs[i], gd = devs[i], pp = pulses[i];
      const delay = 300 + it.dist * 70;
      if (rp && !reduce) {
        const L = rp.getTotalLength();
        rp.style.strokeDasharray = `${L}`;
        rp.style.strokeDashoffset = `${L}`;
        anims.push(rp.animate([{ strokeDashoffset: L }, { strokeDashoffset: 0 }], { duration: 520, delay, easing: "cubic-bezier(.2,0,0,1)", fill: "forwards" }));
      }
      if (gd && !reduce) {
        gd.style.opacity = "0";
        const fade = gd.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 250, delay: delay + 560, fill: "forwards" });
        anims.push(fade);
      }
      if (!pp) return;
      const L = pp.getTotalLength() ?? 0;
      pp.style.strokeDasharray = `14 ${Math.max(L - 14, 1)}`;
      if (reduce) { pp.style.opacity = "0"; return; }
      loops.push(pp.animate([{ strokeDashoffset: L }, { strokeDashoffset: 0 }], { duration: 2600 + it.dist * 120, delay: delay + 700, iterations: Infinity, easing: "linear" }));
    });
    return () => { [...anims, ...loops].forEach((a) => a.cancel()); };
  }, []);

  return (
    <figure className="relative lg:col-span-6" aria-labelledby="iso-cap">
      <div className="mod relative overflow-hidden">
        <div className="relative aspect-[590/680]">
          <svg
            ref={svgRef}
            id="premises"
            className={"absolute left-0 top-0 block w-full" + (filter ? " dim" : "")}
            viewBox="0 0 590 680"
            role="img"
            aria-labelledby="iso-t"
            onClick={() => filter && setFilter(null)}
          >
            <title id="iso-t">Isometric of the edge data center: a locked cabinet on the center line of a 2.4 by 3.0 by 2.7 meter room, with 1.2 meters of clearance in front of it and 0.9 meters behind. Addressable LED luminaires, room sensors, power, an HVAC unit on the side wall with a ceiling supply and return, cameras, access control, fire and energy devices and mechanical plant are distributed through the room and wired back to the cabinet on single pairs. Beneath the room the cabinet is opened out as its twelve rack units: demarcation, a switch, blanking and vent panels, a four-unit AI node of accelerators and storage, and a two-unit UPS.</title>
            <g>
              {/* floor, the working clearance in front of the cabinet, and a faint module grid */}
              <polygon points={pts(o, FLOOR)} fill="#FFFFFE" {...edge} />
              <polygon points={pts(o, [[0, FRONT], [W, FRONT], ...arc(W - R, D - R, R, 0, 90), ...arc(R, D - R, R, 90, 180)])} fill="#FFFBEA" stroke="none" />
              {[0.6, 1.2, 1.8].map((i) => <line key={"x" + i} {...gridLine([i, 0], [i, D])} stroke="#ECEAE2" />)}
              {[0.6, 1.2, 1.8, 2.4].map((j) => <line key={"y" + j} {...gridLine([0, j], [W, j])} stroke="#ECEAE2" />)}
              {/* cutaway walls: left and back faces joined by a curved corner, shaded between the two, then one outline */}
              <polygon points={pts(o, [...at([[0, R], [0, D - R]], 0), ...at([[0, D - R], [0, R]], H)])} fill="#E9E7DF" stroke="none" />
              <polygon points={pts(o, [...at([[R, 0], [W - R, 0]], 0), ...at([[W - R, 0], [R, 0]], H)])} fill="#F2F1EC" stroke="none" />
              {CORNER.slice(0, -1).map((c, i) => {
                const n = CORNER[i + 1], tone = mix((i + 0.5) / (CORNER.length - 1));
                return <polygon key={i} points={pts(o, [[c[0], c[1], 0], [n[0], n[1], 0], [n[0], n[1], H], [c[0], c[1], H]])} fill={tone} stroke={tone} strokeWidth={0.6} strokeLinejoin="round" />;
              })}
              <polygon points={pts(o, [...at(WALL_RUN, 0), ...at([...WALL_RUN].reverse(), H)])} fill="none" {...edge} />
              {/* thickness: the two cut ends, then the cap following the curve */}
              <polygon points={pts(o, [[W - R, -T, 0], [W - R, 0, 0], [W - R, 0, H], [W - R, -T, H]])} fill="#FFFFFE" {...edge} />
              <polygon points={pts(o, [[-T, D - R, 0], [0, D - R, 0], [0, D - R, H], [-T, D - R, H]])} fill="#FFFFFE" {...edge} />
              <polygon points={pts(o, [...at(WALL_RUN, H), ...at([[W - R, -T], ...arc(R, R, R + T, 270, 180), [-T, D - R]], H)])} fill="#FFFFFE" {...edge} />
              {/* ceiling supply over the front clearance, return over the rear */}
              {CEIL.map(([y0, y1], i) => (
                <polygon key={i} points={pts(o, [[0.6, y0, H], [1.8, y0, H], [1.8, y1, H], [0.6, y1, H]])} fill="none" stroke="#A3A094" strokeWidth={1.1} strokeDasharray="5 4" />
              ))}
              {/* the door, in the front wall */}
              <polyline points={pts(o, SWING)} fill="none" stroke="#A3A094" strokeWidth={1.1} />
              <line {...gridLine([DA, D], [DA, D - (DB - DA)])} stroke={INK} strokeWidth={1.4} />
            </g>
            <g>{ITEMS.map((it, i) => <path key={i} d={it.path} className={"run" + hit(it.k)} data-k={it.k} />)}</g>
            <g>{ITEMS.map((it, i) => <path key={i} d={it.path} className={"run pulse" + hit(it.k)} data-k={it.k} />)}</g>
            <g>
              <g><IsoBox o={o} at={RACK} size={RSZ} tones={["#5577BC", "#3A5A9C", "#6A8BCB"]} edge="#F2C200" /></g>
              {ITEMS.map((it, i) => (
                <g key={i} className={"dev" + hit(it.k)} data-k={it.k}><Glyph d={it} /></g>
              ))}
            </g>
            <RackBand />
          </svg>
        </div>
        {/* legend = AI OT column, doubles as a filter; AI OT shows the whole room */}
        <div className="m-3 rounded-in border border-line bg-surface p-1.5">
          <p className="px-2 pb-1 pt-1 text-xs font-medium text-muted">AI OT — runs the infrastructure</p>
          <div id="legend" className="grid grid-cols-2 gap-0.5" role="group" aria-label="AI OT">
            {LEGEND.map((l) => (
              <button key={l.k || "all"} type="button" className="lg" data-k={l.k} aria-pressed={(filter ?? "") === l.k} onClick={() => pick(l.k)}>
                <svg width="16" height="16" aria-hidden="true">{l.icon}</svg>
                <span><b className="font-medium">{l.label}</b></span>
              </button>
            ))}
          </div>
        </div>
      </div>
      <figcaption id="iso-cap" className="mt-4 max-w-xl text-base text-muted">
        The operational layer spans both, because the sensors and actuators the AI acts on are distributed through the edge data center, not confined to the cabinet.
      </figcaption>
    </figure>
  );
}
