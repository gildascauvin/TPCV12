"use client";
import { CLR, FS, FW, RADIUS } from "@/lib/theme";

/* Visualisations du bilan reprises du POC (2026-11-03, GSXeRzonoyn2UdnD46L9ML v3) : une visu propre à
   chaque thème sous le grand chiffre. Toujours lisibles sans la couleur (plein + coche / pointillé,
   anneau extérieur / intérieur, mots sous chaque case) : Gildas est daltonien. */

const DIM = "rgba(255,255,255,0.6)";

export type Dot = { on: boolean; label: string; onClick?: () => void };

/* Pastilles : pleine avec une marque (✓ ou !) / contour pointillé. */
export function Dots({ items, color, mark = "✓" }: { items: Dot[]; color: string; mark?: string }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 7 }}>
      {items.map((d, i) => (
        <button key={i} type="button" onClick={d.onClick} disabled={!d.onClick} aria-label={d.label}
          style={{ width: 28, height: 28, borderRadius: "50%", padding: 0, boxSizing: "border-box", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "inherit", fontSize: FS.md, fontWeight: FW.heavy, lineHeight: 1,
            background: d.on ? color : "transparent", color: CLR.night, border: d.on ? 0 : "2px dashed rgba(255,255,255,0.6)", cursor: d.onClick ? "pointer" : "default" }}>
          {d.on ? mark : ""}
        </button>
      ))}
    </div>
  );
}

export function Legend({ children }: { children: React.ReactNode }) {
  return <div style={{ fontSize: FS.sm, color: DIM }}>{children}</div>;
}

/* Dessinée à l'échelle 1 (viewBox ≈ largeur de la carte) : à 248 de large, elle était agrandie ×1,5. */
export function DayCurve({ norm, next, after, color, normLabel }: { norm: number; next: number; after: number | null; color: string; normLabel: string }) {
  const vals = [norm, next, ...(after !== null ? [after] : [])];
  const lo = Math.min(...vals) - 3, hi = Math.max(...vals) + 2;
  const y = (v: number) => 30 + (1 - (v - lo) / (hi - lo || 1)) * 44;
  const xs = after !== null ? [40, 170, 300] : [70, 270];
  const labels = ["Soirée", "Lendemain", "2 jours après"].slice(0, vals.length);
  const pts = vals.map((v, i) => [xs[i], y(v)]);
  return (
    <svg viewBox="0 0 340 120" width="100%" style={{ maxWidth: 380, display: "block", margin: "0 auto" }} role="img" aria-label={`Forme ressentie : ${Math.round(norm)} habituelle, ${Math.round(next)} le lendemain d'une soirée${after !== null ? `, ${Math.round(after)} deux jours après` : ""}`}>
      <line x1="10" x2="330" y1={y(norm)} y2={y(norm)} stroke="rgba(255,255,255,.3)" strokeDasharray="3 4" />
      <text x={xs[1]} y={y(norm) - 8} textAnchor="middle" fill={DIM} fontSize="11">{normLabel} {Math.round(norm)}</text>
      <polyline points={pts.map(p => p.join(",")).join(" ")} fill="none" stroke={color} strokeWidth="2.5" strokeLinejoin="round" />
      {pts.map((p, i) => i === 1
        ? <g key={i}><circle cx={p[0]} cy={p[1]} r="6.5" fill={color} stroke="#fff" strokeWidth="2" /><text x={p[0] + 14} y={p[1] + 4} fill="#fff" fontSize="12.5" fontWeight="700">{Math.round(next)}</text></g>
        : <circle key={i} cx={p[0]} cy={p[1]} r="4.5" fill="#fff" />)}
      {labels.map((l, i) => <text key={l} x={xs[i]} y="114" textAnchor="middle" fill={DIM} fontSize="11">{l}</text>)}
    </svg>
  );
}

/* Frise des jours après une grosse séance : ● séance, − en dessous, ✓ revenu dans la norme. */
export function DayFrise({ steps, color }: { steps: { back: boolean }[]; color: string }) {
  const cells: { k: "s" | "low" | "ok"; label: string }[] = [{ k: "s", label: "Séance" }];
  let back = false;
  for (let d = 1; d <= 3; d++) {
    const st = steps[d - 1];
    if (back || (st && st.back)) { cells.push({ k: "ok", label: back ? `J+${d}` : `J+${d}\nrevenu` }); back = true; }
    else cells.push({ k: "low", label: st ? `J+${d}\nen dessous` : `J+${d}` });
  }
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6 }} role="img" aria-label={cells.map(c => c.label.replace("\n", " ")).join(", ")}>
      {cells.map((c, i) => (
        <div key={i} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 5, fontSize: FS.xs, color: "rgba(255,255,255,0.7)", textAlign: "center", lineHeight: 1.2, whiteSpace: "pre-line" }}>
          <div style={{ width: "100%", height: 46, borderRadius: RADIUS.control, boxSizing: "border-box", display: "flex", alignItems: "center", justifyContent: "center", fontSize: FS.xl, fontWeight: FW.heavy,
            background: c.k === "s" ? "#fff" : c.k === "ok" ? color : "transparent", color: "#062a31", border: c.k === "low" ? "2px dashed rgba(255,255,255,0.55)" : 0 }}>
            {c.k === "s" ? "●" : c.k === "ok" ? "✓" : <span style={{ color: "#fff" }}>−</span>}
          </div>
          {c.label}
        </div>
      ))}
    </div>
  );
}

/* Courbe d'un indice jour par jour dans sa bande (ACWR 0,8-1,3, forme ±8 %), 2026-12-11 : point rond dans la
   bande, losange plus gros au-dessus ou en dessous (lisible sans la couleur). `zones` = mots à droite. */
export function ZoneLine({ points, lo, hi, band, colors, zones, label, fmt, noDates = false }: {
  points: { date: string; v: number }[]; lo: number; hi: number; band: [number, number];
  colors: { below: string; in: string; above: string }; zones?: { at: number; text: string; color: string }[];
  label: string; fmt: (v: number) => string;
  /* Sans les dates sous la courbe (bilan d'exemple de l'onboarding, 12/12). */
  noDates?: boolean;
}) {
  const W = 320, H = zones ? 120 : 78, right = zones ? 64 : 30, plotW = W - right;
  const x = (i: number) => 6 + (i / Math.max(1, points.length - 1)) * (plotW - 12);
  const y = (v: number) => 4 + (hi - Math.max(lo, Math.min(hi, v))) / (hi - lo) * (H - 8);
  const day = (iso: string) => `${Number(iso.slice(8))}/${Number(iso.slice(5, 7))}`;
  const ticks = points.length > 2 ? [0, Math.floor((points.length - 1) / 2), points.length - 1] : [0, points.length - 1];
  const dots = points.length <= 45;
  return (
    <svg viewBox={`0 0 ${W} ${H + (noDates ? 4 : 18)}`} width="100%" style={{ display: "block", overflow: "visible" }} role="img" aria-label={label}>
      <rect x="0" y={y(band[1])} width={plotW} height={y(band[0]) - y(band[1])} rx="6" fill="#fff" opacity=".07" />
      {band.map(b => <line key={b} x1="0" x2={plotW} y1={y(b)} y2={y(b)} stroke="rgba(255,255,255,.28)" strokeDasharray="3 3" />)}
      {zones
        ? zones.map(z => <text key={z.text} x={plotW + 6} y={y(z.at) + 4} fill={z.color} fontSize={FS.xs} fontWeight={FW.bold}>{z.text}</text>)
        : band.map(b => <text key={b} x={plotW + 6} y={y(b) + 4} fill={DIM} fontSize={FS.xs}>{fmt(b)}</text>)}
      <polyline points={points.map((p, i) => `${x(i)},${y(p.v)}`).join(" ")} fill="none" stroke="rgba(255,255,255,.4)" strokeWidth="1.5" strokeLinejoin="round" />
      {points.map((p, i) => {
        const out = p.v < band[0] ? "below" : p.v > band[1] ? "above" : "in";
        if (out === "in") return dots ? <circle key={i} cx={x(i)} cy={y(p.v)} r="2.6" fill={colors.in} /> : null;
        return <rect key={i} x={x(i) - 4} y={y(p.v) - 4} width="8" height="8" fill={colors[out]} transform={`rotate(45 ${x(i)} ${y(p.v)})`} />;
      })}
      {!noDates && ticks.map(i => <text key={i} x={x(i)} y={H + 16} fill={DIM} fontSize={FS.xs} textAnchor="middle">{day(points[i].date)}</text>)}
    </svg>
  );
}
