"use client";

import { useState, useId } from "react";
import type { ChartSpec } from "@/lib/metricCards";
import { markPrimingSource } from "@/lib/primingSource";
import { CLR, FS, FW, LS, RADIUS, alpha, FONT, TYPE } from "@/lib/theme";

/* Chart générique d'UN indice (2026-09-28) — le détail qui se déplie sous une carte d'indice de
   l'Accueil. Les charts existants (ZoneSparkline, SparkLineClient) sont composites par
   construction : chacun trace plusieurs métriques ensemble. Ici il en faut un par
   indice, donc un composant piloté par un descripteur (ChartSpec, construit dans metricCards.ts),
   qui reste la source unique des bornes, des bandes, des couleurs et des formats.

   Mêmes conventions que ZoneSparkline, et pour la même raison : viewBox `0 0 400 H` +
   `preserveAspectRatio="none"`, mais TOUT ce qui est texte ou marqueur est rendu en overlay HTML à
   taille fixe en px — un <text> ou un <circle> dans le viewBox scale avec la largeur rendue, donc
   paraît "zoomé" sur une carte large. Seuls les remplissages et les traits restent en SVG. */

const MONTH_FR = ["jan", "fév", "mar", "avr", "mai", "juin", "juil", "aoû", "sep", "oct", "nov", "déc"];
const DAY_FR = ["Dim", "Lun", "Mar", "Mer", "Jeu", "Ven", "Sam"];
const dayLabel = (d: string) => DAY_FR[new Date(d + "T12:00:00").getDay()];
function weekMonthLabel(dateStr: string, weekNum: number) {
  const d = new Date(dateStr + "T12:00:00");
  const m = MONTH_FR[d.getMonth()];
  return `S${weekNum} ${m.charAt(0).toUpperCase()}${m.slice(1)}.`;
}
function formatDateFr(dateStr: string) {
  const d = new Date(dateStr + "T12:00:00");
  return `${DAY_FR[d.getDay()]} ${d.getDate()} ${MONTH_FR[d.getMonth()]}`;
}

const todayIso = () => { const t = new Date(); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`; };
const W = 400, PAD_L = 8, PAD_R = 10, PAD_TOP = 12, PAD_BOT = 22;

/* Courbes de contexte (17/12, POC récup × charge) : les autres séries de l'onglet, en blanc pâle derrière la courbe active.
   `group` absent = même échelle que la courbe active ; un même `group` = cadrées ensemble sur la hauteur du chart (forme d'une
   série d'une autre unité, jamais lue en valeur). */
export type ChartGhost = { values: (number | null)[]; group?: string };
/* Jours marqués sur la courbe (comportements notés). */
export type ChartMark = { i: number; color: string; dy?: number };

export default function MetricChart({ spec: specIn, height, weekLabels, locked = false, onUnlock, exampleNote, picked = null, onPick, ghosts = [], marks = [], lineColor }: {
  spec: ChartSpec;
  /* Couleur de la série active quand d'autres courbes sont en fond (sinon la couleur de zone). */
  lineColor?: string;
  ghosts?: ChartGhost[];
  marks?: ChartMark[];
  /* Sélection d'un jour au clic (charts "pairs", 2026-10-17) : le parent affiche le détail dessous. */
  picked?: number | null;
  onPick?: (i: number) => void;
  height?: number;
  weekLabels?: boolean;
  /* Freemium (2026-09-30) : seule la série de données est floutée — zones, légendes, axes et dates
     restent nets — avec une action par chart. Pas de survol ni de marqueurs en mode verrouillé. */
  locked?: boolean;
  onUnlock?: () => void;
  /* Données d'exemple (2026-10-01) : mention centrée au milieu du chart, à la place du bouton du
     mode flouté — la courbe reste nette. */
  exampleNote?: string;
}) {
  const H = height ?? 200;
  const spec = lineColor ? { ...specIn, lineColor } : specIn;
  const [hover, setHover] = useState<number | null>(null);
  const gradId = `mc-grad-${useId().replace(/:/g, "")}`;
  const blurId = `${gradId}-blur`;

  const { values: vals, dates, zones, fmt, colorAt } = spec;
  const n = vals.length;
  const ov = spec.overlay?.values ?? [];
  const real = [...vals, ...ov, ...ghosts.filter(g => !g.group).flatMap(g => g.values)].filter((v): v is number => v !== null);
  /* Sans ticks, le tracé démarre juste après le liseré (4, comme ZoneSparkline) : à 8 il restait un
     écart visible entre la légende verticale et le chart sur les indices sans bande de fond. */
  const padL = spec.showTicks ? 34 : PAD_L;
  const plotW = W - padL - PAD_R, plotH = H - PAD_TOP - PAD_BOT;

  /* Cadrage. Sans `autoScale` : l'échelle déclarée. Avec : la plage réellement occupée, élargie
     d'une marge et d'un `minSpan` plancher, puis reclampée dans les bornes physiques de l'indice —
     un ACWR ne doit jamais s'afficher négatif parce que la fenêtre est étroite. */
  const refV = spec.refLine?.value;
  const dataMin = real.length ? Math.min(...real, refV ?? Infinity) : spec.lo;
  const dataMax = real.length ? Math.max(...real, refV ?? -Infinity) : (spec.hi ?? 1);
  let lo = spec.lo;
  let hi = spec.hi ?? (real.length ? dataMax * 1.12 : 1);
  if (spec.autoScale && real.length) {
    const span = Math.max(dataMax - dataMin, spec.minSpan ?? ((dataMax - dataMin) || 1));
    const mid = (dataMin + dataMax) / 2;
    lo = Math.max(mid - span / 2 - span * 0.1, spec.lo);
    hi = spec.hi !== null && spec.hi !== undefined ? Math.min(mid + span / 2 + span * 0.1, spec.hi) : mid + span / 2 + span * 0.1;
    if (hi - lo < 1e-6) { lo = spec.lo; hi = spec.hi ?? dataMax * 1.12; }
  }
  const toX = (i: number) => padL + (n <= 1 ? plotW / 2 : (i / (n - 1)) * plotW);
  const toY = (v: number) => PAD_TOP + (1 - (Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo || 1)) * plotH;
  const pctX = (i: number) => (toX(i) / W) * 100;
  const pctY = (v: number) => (toY(v) / H) * 100;

  const known = vals.map((v, i) => (v !== null ? { i, v } : null)).filter((p): p is { i: number; v: number } => p !== null);
  /* Segments contigus : un trou (historique insuffisant) ne doit jamais être relié en ligne droite
     par-dessus le vide — même découpage que ZoneSparkline et SparkLineClient. */
  const segments: { i: number; v: number }[][] = [];
  for (const p of known) {
    const last = segments[segments.length - 1];
    if (last && p.i === last[last.length - 1].i + 1) last.push(p);
    else segments.push([p]);
  }
  const pts = (seg: { i: number; v: number }[]) => seg.map(p => `${toX(p.i).toFixed(1)},${toY(p.v).toFixed(1)}`).join(" ");
  const ovKnown = ov.map((v, i) => (v !== null ? { i, v } : null)).filter((p): p is { i: number; v: number } => p !== null);
  const ovSegments: { i: number; v: number }[][] = [];
  for (const p of ovKnown) {
    const last = ovSegments[ovSegments.length - 1];
    if (last && p.i === last[last.length - 1].i + 1) last.push(p);
    else ovSegments.push([p]);
  }

  /* Pastilles sur chaque jour, à trou au centre — même rendu que la courbe Forme en prod
     (SparkLineClient : fond sombre + bordure colorée). Au-delà de 31 jours on retombe sur les 3
     marqueurs de la prod (dernier point, point survolé, point isolé) : 90 pastilles rendraient la
     courbe illisible, et c'est exactement pour ça qu'elles avaient été réduites sur ZoneSparkline. */
  const markerIdx = new Set<number>(known.map(p => p.i));
  /* Un point par jour à toutes les densités (2026-09-28, Gildas : "à 90 j j'ai plus de points
     colorés") — on rétrécit au lieu de supprimer, c'est la couleur du point qui porte la zone. */
  const markerSize = n > 60 ? 5 : n > 31 ? 6 : n > 14 ? 8 : 11;

  /* Courbes de contexte : chemins découpés aux trous, chacune sur son échelle (voir ChartGhost). */
  const ghostPaths = ghosts.map(g => {
    let y = (v: number) => toY(v);
    if (g.group) {
      const pool = ghosts.filter(x => x.group === g.group).flatMap(x => x.values).filter((v): v is number => v !== null);
      const gMin = Math.min(...pool), gMax = Math.max(...pool), span = gMax - gMin || 1;
      y = v => PAD_TOP + plotH * 0.1 + (1 - (v - gMin) / span) * plotH * 0.8;
    }
    let d = "", prev = false;
    g.values.forEach((v, i) => {
      if (v === null) { prev = false; return; }
      d += `${prev ? "L" : "M"}${toX(i).toFixed(1)} ${y(v).toFixed(1)} `;
      prev = true;
    });
    return d;
  });
  /* Style du POC (17/12) : un trait, sans pastille à chaque jour ; seuls le dernier point, le jour survolé et un point isolé en gardent une. */
  const plainLine = spec.kind === "line" || spec.kind === "area" || (spec.kind === "dots" && !!spec.link);
  if (plainLine) {
    markerIdx.clear();
    segments.forEach(sg => { if (sg.length === 1) markerIdx.add(sg[0].i); });
    if (known.length) markerIdx.add(known[known.length - 1].i);
    if (hover !== null) markerIdx.add(hover);
  }

  const tickVals = [0, 0.25, 0.5, 0.75, 1].map(f => lo + (hi - lo) * f);
  const labelStep = n > 10 ? Math.ceil(n / 7) : 1;
  let weekNum = 0;

  return (
    <div
      style={{ position: "relative" as const, width: "100%" }}
      onMouseLeave={() => setHover(null)}
      onClick={e => {
        if (locked || !onPick || !known.length) return;
        const r = e.currentTarget.getBoundingClientRect();
        const x = ((e.clientX - r.left) / r.width) * W;
        const raw = ((x - padL) / plotW) * (n - 1);
        // Jour le plus proche qui a une valeur : une colonne fait quelques pixels sur un téléphone.
        const best = known.reduce((a, p) => (Math.abs(p.i - raw) < Math.abs(a.i - raw) ? p : a));
        onPick(best.i);
      }}
      onMouseMove={e => {
        if (locked) return;
        const r = e.currentTarget.getBoundingClientRect();
        const x = ((e.clientX - r.left) / r.width) * W;
        const i = Math.round(((x - padL) / plotW) * (n - 1));
        setHover(i >= 0 && i < n ? i : null);
      }}
    >
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" style={{ display: "block", width: "100%", aspectRatio: `${W} / ${H}`, maxHeight: H * 1.15, cursor: onPick ? "pointer" : "crosshair" }} aria-hidden="true">
        {spec.kind === "area" && spec.gradient && (
          <defs>
            <linearGradient id={gradId} gradientUnits="userSpaceOnUse" x1="0" y1={PAD_TOP} x2="0" y2={PAD_TOP + plotH}>
              {spec.gradient.map(g => <stop key={g.offset} offset={`${g.offset}%`} stopColor={g.color} />)}
            </linearGradient>
          </defs>
        )}

        {/* Zones : un liseré vertical coloré à gauche (la légende), et une bande de fond UNIQUEMENT
            là où elle informe — la zone optimale pour l'ACWR, les zones à éviter pour la monotonie
            et la contrainte. Tout colorer ferait un fond arc-en-ciel qui ne dit rien. */}
        {zones?.map(z => {
          const yt = toY(Math.min(hi, z.to)), yb = toY(Math.max(lo, z.from));
          if (yb - yt <= 0.5) return null;
          const filled = spec.bandZones?.includes(z.label);
          return (
            <g key={z.label}>
              {/* La bande démarre juste après le liseré (x=3) et non à padL : un espace entre les
                  deux les faisait lire comme deux éléments sans rapport. */}
              {/* 16/12 (POC récup × charge) : plus de liseré vertical ; la bande teintée là où elle informe, ailleurs
                  un simple trait de seuil, le nom de la zone à droite dans sa couleur. */}
              {filled && <rect x={0} y={yt} width={W - PAD_R} height={yb - yt} fill={z.color} opacity={spec.neutralBand ? 0.09 : 0.12} />}
              {!filled && z.from > lo && <line x1={0} y1={yb} x2={W - PAD_R} y2={yb} stroke={z.color} strokeOpacity={0.35} strokeWidth={1} strokeDasharray="2 4" />}
            </g>
          );
        })}
        <line x1={0} y1={PAD_TOP + plotH} x2={W - PAD_R} y2={PAD_TOP + plotH} stroke="rgba(255,255,255,.14)" strokeWidth={1} />
        {spec.showTicks && tickVals.map(v => (
          <line key={v} x1={padL} y1={toY(v)} x2={W - PAD_R} y2={toY(v)} stroke="rgba(255,255,255,.07)" strokeWidth={1} />
        ))}

        {/* Frontières de zone en pointillé (récupération) : la courbe porte déjà la couleur de zone,
            une bande en plus ne ferait que redire la même chose. */}
        {spec.boundaryLines?.map(b => (
          b > lo && b < hi
            ? <line key={b} x1={padL} y1={toY(b)} x2={W - PAD_R} y2={toY(b)} stroke="rgba(255,255,255,.42)" strokeWidth={1.2} strokeDasharray="4 4" />
            : null
        ))}

        {spec.refLine && spec.refLine.value <= hi && (
          <line x1={padL} y1={toY(spec.refLine.value)} x2={W - PAD_R} y2={toY(spec.refLine.value)} stroke="rgba(255,255,255,.45)" strokeWidth={1.2} strokeDasharray="5 4" />
        )}

        {locked && <defs><filter id={blurId} x="-10%" y="-30%" width="120%" height="160%"><feGaussianBlur stdDeviation="7" /></filter></defs>}
        <g filter={locked ? `url(#${blurId})` : undefined} opacity={locked ? 0.55 : 1}>
        {spec.kind === "bars" && spec.values2 && spec.color2 && vals.map((v, i) => {
          const v2 = spec.values2![i] ?? null;
          if (v === null && v2 === null) return null;
          const bw = Math.max(1.5, Math.min(9, (plotW / n) * 0.3));
          const base = toY(lo);
          return (
            <g key={i}>
              {v !== null && <rect x={toX(i) - bw - 0.5} y={toY(v)} width={bw} height={Math.max(1.5, base - toY(v))} rx={1.5} fill={colorAt(v)} opacity={0.9} />}
              {v2 !== null && <rect x={toX(i) + 0.5} y={toY(v2)} width={bw} height={Math.max(1.5, base - toY(v2))} rx={1.5} fill={spec.color2} opacity={0.9} />}
            </g>
          );
        })}
        {spec.kind === "bars" && !(spec.values2 && spec.color2) && vals.map((v, i) => {
          if (v === null || (spec.barsFrom == null && v <= lo)) return null;
          const bw = Math.max(2, Math.min(10, (plotW / n) * 0.42));
          // barsFrom : bâtons signés qui partent d'une ligne de base (écarts) au lieu du bas du chart.
          const base = toY(spec.barsFrom ?? lo), y = toY(v);
          return <rect key={i} x={toX(i) - bw / 2} y={Math.min(y, base)} width={bw} height={Math.max(1.5, Math.abs(base - y))} rx={Math.min(3, bw / 2)} fill={colorAt(v)} opacity={0.9} />;
        })}

        {spec.kind === "area" && segments.map((seg, k) => (
          <path key={k} d={`M ${pts(seg).split(" ").join(" L ")} L ${toX(seg[seg.length - 1].i).toFixed(1)},${toY(lo).toFixed(1)} L ${toX(seg[0].i).toFixed(1)},${toY(lo).toFixed(1)} Z`} fill={spec.gradient ? `url(#${gradId})` : colorAt(seg[seg.length - 1].v)} opacity={0.22} />
        ))}

        {ghostPaths.map((d, k) => d && <path key={`g${k}`} d={d} fill="none" stroke="#fff" strokeOpacity={0.18} strokeWidth={1.2} strokeLinejoin="round" strokeLinecap="round" />)}
        {(spec.kind === "area" || spec.kind === "line" || (spec.kind === "dots" && spec.link)) && segments.map((seg, k) => (
          seg.length > 1 ? (
            <polyline
              key={`l${k}`} points={pts(seg)} fill="none"
              stroke={spec.kind === "dots" ? spec.lineColor ?? colorAt(seg[seg.length - 1].v) : spec.lineColor ?? (spec.gradient && spec.kind === "area" ? `url(#${gradId})` : colorAt(seg[seg.length - 1].v))}
              strokeWidth={2.4}
              strokeLinecap="round" strokeLinejoin="round"
            />
          ) : null
        ))}
        {spec.overlay && ovSegments.map((seg, k) => (
          seg.length > 1 ? (
            <polyline key={`o${k}`} points={pts(seg)} fill="none" stroke={spec.overlay!.color} strokeWidth={2.2} strokeDasharray="6 5" strokeLinecap="round" strokeLinejoin="round" />
          ) : null
        ))}
        </g>

        {hover !== null && (
          <line x1={toX(hover)} y1={0} x2={toX(hover)} y2={H - PAD_BOT} stroke="rgba(255,255,255,.5)" strokeWidth={1} />
        )}
      </svg>

      {/* ── overlay HTML : texte et marqueurs, à taille fixe ── */}
      <div style={{ position: "absolute", inset: 0, pointerEvents: "none" as const }}>
        {!locked && exampleNote && <ExampleNote text={exampleNote} />}
        {locked && onUnlock && (
          <button
            onClick={e => { e.stopPropagation(); markPrimingSource("insight", { ifEmpty: true }); onUnlock(); }}
            style={{ position: "absolute", left: "50%", top: "44%", transform: "translate(-50%, -50%)", pointerEvents: "auto" as const, zIndex: 5, border: "1px solid rgba(255,255,255,.25)", cursor: "pointer", color: "#fff", fontSize: FS.sm, fontWeight: FW.heavy, borderRadius: RADIUS.pill, padding: "7px 13px", background: alpha(CLR.night, 0.7), whiteSpace: "nowrap" as const }}
          >
            Activer l&apos;ajustement
          </button>
        )}
        {/* Nom de zone ET seuil d'entrée : "ÉLEVÉE" ne dit pas à partir de quand, "ÉLEVÉE ≥ 2,00"
            si. Pas de seuil sur la zone du bas, qui n'en a pas (elle part du plancher de l'axe). */}
        {zones?.filter(z => z.to > lo && z.from < hi).map(z => (
          <div key={z.label} style={{ position: "absolute", left: padL + 2, top: `${z.from > lo ? pctY(z.from) : pctY(Math.min(hi, z.to))}%`, transform: z.from > lo ? "translateY(calc(-100% - 3px))" : "translateY(3px)", fontFamily: FONT.mono, fontSize: FS["3xs"], fontWeight: FW.bold, letterSpacing: LS.caps, color: `color-mix(in srgb, ${z.color} 70%, #fff)`, whiteSpace: "nowrap" as const }}>
            {z.label}
            {z.from > lo && <span style={{ opacity: 0.75, fontWeight: FW.semibold }}>{` ≥ ${fmt(z.from)}`}</span>}
          </div>
        ))}
        {spec.showTicks && tickVals.map(v => (
          <div key={`t${v}`} style={{ position: "absolute", left: 0, top: `${pctY(v)}%`, transform: "translateY(-50%)", width: 30, textAlign: "right" as const, fontFamily: FONT.mono, fontSize: FS["2xs"], color: "rgba(255,255,255,.38)" }}>
            {fmt(v).replace(/\s*(UA|\/100)$/, "")}
          </div>
        ))}

        {/* Légende de la ligne de repère (séance moyenne 4 sem.) — sans elle, un pointillé au milieu
            du chart ne dit pas ce qu'il représente. */}
        {spec.refLine && spec.refLine.value <= hi && (
          <div style={{ position: "absolute", left: "50%", top: `${pctY(spec.refLine.value)}%`, transform: "translate(-50%, -100%)", marginTop: -3, fontFamily: FONT.mono, fontSize: FS["3xs"], color: "rgba(255,255,255,.55)", whiteSpace: "nowrap" as const }}>
            {spec.refLine.label}
          </div>
        )}

        {!locked && spec.kind === "pairs" && known.map(p => {
          const b = spec.values2?.[p.i] ?? null;
          const ya = pctY(p.v), yb = b == null ? ya : pctY(b);
          const sel = picked === p.i || hover === p.i;
          return (
            <div key={p.i}>
              {sel && <div style={{ position: "absolute", left: `${pctX(p.i)}%`, top: 0, bottom: `${(PAD_BOT / H) * 100}%`, width: 14, transform: "translateX(-50%)", borderRadius: RADIUS.chip, background: "rgba(255,255,255,.10)" }} />}
              {b != null && <div style={{ position: "absolute", left: `${pctX(p.i)}%`, top: `${Math.min(ya, yb)}%`, height: `${Math.abs(ya - yb)}%`, width: 3, transform: "translateX(-50%)", borderRadius: RADIUS.chip, background: spec.pairColorAt?.(p.i) ?? "rgba(255,255,255,.45)" }} />}
              {b != null && <div style={{ position: "absolute", left: `${pctX(p.i)}%`, top: `${yb}%`, width: 8, height: 8, borderRadius: "50%", transform: "translate(-50%,-50%)", background: CLR.night, border: "2px solid #fff" }} />}
              <div style={{ position: "absolute", left: `${pctX(p.i)}%`, top: `${ya}%`, width: 10, height: 10, borderRadius: "50%", transform: "translate(-50%,-50%)", background: b == null ? "rgba(255,255,255,.3)" : colorAt(p.v) }} />
            </div>
          );
        })}

        {!locked && spec.kind !== "bars" && spec.kind !== "pairs" && known.filter(p => markerIdx.has(p.i)).map(p => {
          const size = hover === p.i ? markerSize + 3 : markerSize;
          return (
            <div key={p.i} style={{
              position: "absolute", left: `calc(${pctX(p.i)}% - ${size / 2}px)`, top: `calc(${pctY(p.v)}% - ${size / 2}px)`,
              width: size, height: size, borderRadius: "50%",
              background: spec.lineColor ?? CLR.ink, border: `${hover === p.i ? 3 : markerSize <= 6 ? 2 : 2.5}px solid ${spec.lineColor ?? colorAt(p.v)}`,
            }} />
          );
        })}
        {!locked && marks.map((m, k) => vals[m.i] != null && (
          <div key={`m${k}`} style={{ position: "absolute", left: `${pctX(m.i)}%`, top: `calc(${pctY(vals[m.i] as number)}% + ${m.dy ?? 0}px)`, width: 11, height: 11, borderRadius: "50%", transform: "translate(-50%,-50%)", background: m.color, border: `2px solid ${CLR.night}` }} />
        ))}
        {!locked && spec.overlay && ovKnown.map(p => {
          const size = hover === p.i ? markerSize + 3 : markerSize;
          return (
            <div key={`o${p.i}`} style={{
              position: "absolute", left: `calc(${pctX(p.i)}% - ${size / 2}px)`, top: `calc(${pctY(p.v)}% - ${size / 2}px)`,
              width: size, height: size, borderRadius: "50%", background: CLR.night, border: `${markerSize <= 6 ? 2 : 2.5}px solid ${spec.overlay!.color}`,
            }} />
          );
        })}

        {dates.map((d, i) => {
          if (i % labelStep !== 0 && i !== n - 1) return null;
          if (weekLabels) weekNum += 1;
          return (
            <div key={d} style={{ position: "absolute", left: `${pctX(i)}%`, bottom: 0, transform: i === 0 ? "none" : i === n - 1 ? "translateX(-100%)" : "translateX(-50%)", fontFamily: FONT.mono, fontSize: FS["2xs"], color: "rgba(255,255,255,.38)", whiteSpace: "nowrap" as const }}>
              {!weekLabels && i === n - 1 && d === todayIso() ? <b style={{ color: "#fff" }}>Auj.</b> : weekLabels ? weekMonthLabel(d, weekNum) : dayLabel(d)}
            </div>
          );
        })}

        {hover !== null && (vals[hover] ?? ov[hover] ?? null) !== null && (
          <div style={{ position: "absolute", left: `${pctX(hover)}%`, top: `${pctY((vals[hover] ?? ov[hover]) as number)}%`, transform: "translate(-50%, calc(-100% - 10px))", background: "rgba(18,18,18,.92)", backdropFilter: "blur(10px)", WebkitBackdropFilter: "blur(10px)", border: "1px solid rgba(255,255,255,.13)", borderRadius: RADIUS.control, padding: "7px 11px", whiteSpace: "nowrap" as const, boxShadow: "0 8px 24px rgba(0,0,0,.5)", zIndex: 20 }}>
            <div style={{ fontFamily: FONT.mono, fontSize: FS.xs, color: "rgba(255,255,255,.5)" }}>{formatDateFr(dates[hover])}</div>
            {vals[hover] !== null && fmt(vals[hover] as number) !== "" && <div style={{ fontFamily: FONT.mono, fontSize: FS.base, fontWeight: FW.bold, color: spec.lineColor ?? colorAt(vals[hover] as number) }}>{fmt(vals[hover] as number)}</div>}
            {spec.tooltipExtra?.(hover) && <div style={{ fontSize: FS.sm, color: "rgba(255,255,255,.55)", marginTop: 2 }}>{spec.tooltipExtra(hover)}</div>}
          </div>
        )}
      </div>
    </div>
  );
}

/* Mention "Exemple" centrée sur un chart (2026-10-01) — même emplacement que l'action du mode
   flouté. Réutilisée par les tests et la carte Comportements. */
export function ExampleNote({ text, top = "44%", compact = false }: { text?: string; top?: string; compact?: boolean }) {
  if (compact) {
    /* Petits aperçus (cartes repliées, lignes de liste, jauges de tests) : une seule pastille. */
    return (
      <div style={{
        ...TYPE.eyebrowSm, position: "absolute", left: "50%", top, transform: "translate(-50%, -50%)", zIndex: 5, pointerEvents: "none",
        color: "#7dd3fc", whiteSpace: "nowrap", border: "1px solid rgba(125,211,252,.35)", borderRadius: RADIUS.pill,
        padding: "3px 8px", background: alpha(CLR.night, 0.82),
      }}>🔎 Exemple</div>
    );
  }
  return (
    <div style={{
      position: "absolute", left: "50%", top, transform: "translate(-50%, -50%)", zIndex: 5, pointerEvents: "none",
      textAlign: "center", maxWidth: "86%", border: "1px solid rgba(125,211,252,.35)", borderRadius: RADIUS.block,
      padding: "8px 13px", background: alpha(CLR.night, 0.78), boxShadow: "0 8px 22px rgba(0,0,0,.35)",
    }}>
      <div style={{ ...TYPE.eyebrow, color: "#7dd3fc" }}>🔎 Exemple</div>
      {text && <div style={{ fontSize: FS.sm, fontWeight: FW.semibold, color: "rgba(255,255,255,.85)", lineHeight: 1.35, marginTop: 2 }}>{text}</div>}
    </div>
  );
}
