"use client";

import { memo, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import CurveSkeleton from "@/components/calendar/CurveSkeleton";
import { format } from "date-fns";
import { fr } from "date-fns/locale";
import { braiseColor, mixLab } from "@/lib/ringColors";
import { inZone, type CurveDay } from "@/lib/planningCurve";
import { RECUP_NORM, seanceZoneFor, tipGradient, xOfRecup, zoneGaugeColor, zoneView } from "@/lib/recupRing";
import { CLR, FS, FW, LS, RADIUS, alpha, FONT, TYPE } from "@/lib/theme";

/* La courbe du Programme (01/12/2026) : l'anneau de décision déroulé sur la semaine (calcul :
   lib/planningCurve.ts). Ruban = la zone de chaque jour, trait plein = le vécu, pointillés = le prévu ; couleur = difficulté (bleu facile, rouge
   dur, comme l'arc de l'anneau). Point vert cerclé de blanc dans la zone, sombre hors zone (comme
   le curseur de l'anneau), creux en pointillés pour un prévu.
   Variantes : « grid » posée au-dessus des 7 colonnes de la vue semaine (mêmes centres), « band » en
   tête de la vue colonne mobile (lettres et dates sous les points), « compact » repliée et collée au
   scroll, « mini » une ligne par semaine dans le calendrier du mois. */

export type CurveVariant = "grid" | "band" | "compact" | "mini";

/* Tailles (01/12, Gildas : trait et ronds plus fins, plus élégant ; ronds trop gros sur mobile).
   r = point vécu, rT = aujourd'hui, rP = prévu (creux pointillé) ; sw* = épaisseurs de contour. */
type Geom = { top: number; bottom: number; labels: number; pad: number; r: number; lw: number; rT: number; swT: number; rP: number; swP: number; swR: number };
const GEOM: Record<CurveVariant, Geom> = {
  /* labels de « grid » = les traits pointillés qui descendent de chaque point jusqu'à sa carte (POC).
     Hauteur (01/12, Gildas) : ≈ celle de l'encadré anneau + charge retiré des cartes, les exercices restent
     à la même hauteur qu'avant la courbe ; ≈ 13 px par point de RPE. */
  /* 04/12 (Gildas) : plus basse, les séances remontent dans l'écran. */
  grid: { top: 10, bottom: 80, labels: 13, pad: 0, r: 5, lw: 3, rT: 7.5, swT: 3.5, rP: 5.5, swP: 1.8, swR: 1.6 },
  /* Mobile (01/12, Gildas : trop haut, trop chargé) : pas de légende ni de bulles, jours sous les points. */
  /* 05/12 (Gildas, POC « tête fusionnée ») : le numéro du jour seul sous la barre, la place gagnée va à l'échelle. */
  band: { top: 8, bottom: 58, labels: 16, pad: 33, r: 3.6, lw: 2.2, rT: 5.5, swT: 2.6, rP: 3.8, swP: 1.4, swR: 1.3 },
  compact: { top: 5, bottom: 27, labels: 15, pad: 33, r: 2.6, lw: 1.8, rT: 4, swT: 2, rP: 2.8, swP: 1.1, swR: 1 },
  mini: { top: 4, bottom: 30, labels: 0, pad: 0, r: 2.8, lw: 1.8, rT: 4, swT: 2, rP: 2.8, swP: 1.1, swR: 1 },
};

const DIFF_STOPS: [number, string][] = [[1, "#2f5d8a"], [3, "#3f7f9a"], [4.5, "#4f9e94"], [6, "#5fae7e"], [7.5, "#d6a24a"], [9, CLR.accent], [10, "#8e2a2a"]];
export function diffColor(v: number): string {
  const c = Math.max(1, Math.min(10, v));
  for (let i = 1; i < DIFF_STOPS.length; i++) if (c <= DIFF_STOPS[i][0]) {
    const [a, ca] = DIFF_STOPS[i - 1], [b, cb] = DIFF_STOPS[i];
    return mixLab(ca, cb, (c - a) / (b - a));
  }
  return DIFF_STOPS[DIFF_STOPS.length - 1][1];
}


/* Le trait se dessine à la première ouverture seulement (01/12/2026) : changer de semaine ne rejoue pas l'animation. */
let drawnOnce = false;

const reduceMotion = () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/* La zone et le point d'un jour glissent vers leur nouvelle valeur (point forme fait, décision
   appliquée) au lieu de sauter. Changement de semaine : pas d'animation. */
function useGlidingDays(days: CurveDay[]): CurveDay[] {
  const [shown, setShown] = useState(days);
  const shownRef = useRef(days);
  const raf = useRef(0);
  const sig = days.map(d => d.date).join();
  const valSig = days.map(d => `${d.value}:${d.zone.low}-${d.zone.high}:${d.real}:${d.recup ?? ""}`).join();
  useEffect(() => {
    cancelAnimationFrame(raf.current);
    const from = shownRef.current;
    const sameWeek = from.map(d => d.date).join() === sig;
    if (!sameWeek || reduceMotion()) { shownRef.current = days; setShown(days); return; }
    const t0 = performance.now(), dur = 500;
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      const mix = days.map((d, i) => {
        const a = from[i];
        const l = (x: number, y: number) => x + (y - x) * e;
        return { ...d, value: l(a.value, d.value), zone: { low: l(a.zone.low, d.zone.low), high: l(a.zone.high, d.zone.high) }, recup: d.recup != null && a.recup != null ? l(a.recup, d.recup) : d.recup };
      });
      shownRef.current = mix; setShown(mix);
      if (k < 1) raf.current = requestAnimationFrame(step); else { shownRef.current = days; setShown(days); }
    };
    raf.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, valSig]);
  return shown;
}

const CURVE_CSS = `
  .tpc-cv-draw{stroke-dasharray:1;stroke-dashoffset:1;animation:tpcCvDraw .8s cubic-bezier(.23,1,.32,1) forwards}
  @keyframes tpcCvDraw{to{stroke-dashoffset:0}}
  .tpc-cv-grow{transform-box:fill-box;transform-origin:50% 100%;animation:tpcCvGrow .6s cubic-bezier(.23,1,.32,1) both}
  @keyframes tpcCvGrow{from{transform:scaleY(0)}}
  .tpc-cv-fade{opacity:0;animation:tpcCvFade .45s ease-out forwards}
  @keyframes tpcCvFade{to{opacity:1}}
  .tpc-cv-pulse{transform-box:fill-box;transform-origin:center;animation:tpcCvPulse 1.8s ease-out infinite}
  @keyframes tpcCvPulse{0%{transform:scale(1);opacity:.7}100%{transform:scale(2);opacity:0}}
  @media (prefers-reduced-motion:reduce){.tpc-cv-draw,.tpc-cv-fade,.tpc-cv-grow{animation:none;opacity:1;stroke-dashoffset:0;transform:none}.tpc-cv-pulse{animation:none;opacity:0}}
`;

function dayLabel(d: CurveDay): string {
  const name = d.label ?? format(new Date(d.date + "T12:00:00"), "EEEE d", { locale: fr });
  if (d.rest) return `${name} : repos`;
  if (d.when === "future" || !d.real) return `${name} : séance prévue, zone ${d.zone.low} à ${d.zone.high}`;
  return `${name} : ${inZone(d) ? "dans la zone" : d.value > d.zone.high ? "au-dessus de la zone" : "sous la zone"}`;
}

function PlanningCurveImpl({ days: rawDays, variant, gap = 12, locked = false, onTap, style, zoneLabel = "TA ZONE" }: {
  /* Côté coach : « SA ZONE ». */
  zoneLabel?: string;
  days: CurveDay[];
  variant: CurveVariant;
  /* Écart entre les colonnes (variantes « grid » et « mini », alignées sur une grille de 7). */
  gap?: number;
  /* Sans abonnement : comme les anneaux de décision, le vécu et aujourd'hui sont floutés, le prévu reste net. */
  locked?: boolean;
  onTap?: (date: string) => void;
  style?: React.CSSProperties;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const wrapRef = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(0);
  useLayoutEffect(() => {
    const el = wrapRef.current; if (!el) return;
    setW(el.clientWidth);
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const days = useGlidingDays(rawDays);
  const [animate] = useState(() => !drawnOnce);
  useEffect(() => { drawnOnce = true; }, []);
  const g = GEOM[variant];
  const H = g.bottom + 8 + g.labels;
  /* Frise d'événements au-dessus des barres (04/12, POC) : grande vue et mobile seulement. */
  /* Masquée les semaines sans événement (04/12) : pas de ligne vide. */
  const anyEvent = rawDays.some(d => (d.events ?? []).length > 0);
  /* Séance épurée E (08/12/2026) : la frise collée en haut (compact) garde aussi les événements. */
  const LANE = !anyEvent ? 0 : variant === "grid" ? 42 : variant === "band" || variant === "compact" ? 30 : 0;
  const [openEv, setOpenEv] = useState<string | null>(null);
  const aligned = variant === "grid" || variant === "mini";
  const col = aligned ? (W - 6 * gap) / 7 : 0;
  const X = (i: number) => aligned ? i * (col + gap) + col / 2 : g.pad + (i * (W - 2 * g.pad)) / 6;
  /* Échelle FIXE, la même toutes les semaines (01/12, revue dataviz : comparer une semaine à l'autre) :
     3 → 9 prend la hauteur, le repos (1 → 3) est une fine ligne de base en bas, un 10 touche le haut. */
  const peak = 9;
  const REST_SHARE = 0.12;
  const Y = (v: number) => {
    const c = Math.max(1, Math.min(peak, v));
    const t = c <= 3 ? ((c - 1) / 2) * REST_SHARE : REST_SHARE + ((c - 3) / (peak - 3)) * (1 - REST_SHARE);
    return g.bottom - t * (g.bottom - g.top);
  };
  /* Couleur = difficulté, comme le long de l'arc de l'anneau (01/12, Gildas) : bas = bleu, dur = rouge,
     quelle que soit la zone. Dégradé vertical (palette Braise étalée sur l'échelle 1-10). */
  const ready = W > 0 && days.length === 7;
  const big = variant === "grid" || variant === "band";
  const desk = variant === "grid";

  const summary = ready ? (() => {
    const judged = rawDays.filter(d => !d.rest && d.real);
    const ok = judged.filter(inZone).length;
    return judged.length ? `Ta semaine : ${ok} séance${ok > 1 ? "s" : ""} dans la zone sur ${judged.length}` : "Ta semaine : la zone de chaque jour et les séances prévues";
  })() : undefined;

  let body: React.ReactNode = null;
  /* Barre du jour : point d'arrivée du zoom depuis l'anneau d'Aujourd'hui (lib/tabZoom.ts). */
  let zoomBox: { left: number; top: number; width: number; height: number } | null = null;
  if (ready) {
    /* Le cadre de zone déborde d'un demi-trait : une barre au ras de la zone reste lisible. */
    const pad = variant === "mini" ? 2 : 1.5;
    const yTop = Y(peak), yBot = Y(1);
    const vStops = [...DIFF_STOPS.filter(([v]) => v < peak), [peak, diffColor(peak)] as [number, string]]
      .map(([v, c]) => ({ o: Math.max(0, Math.min(1, (Y(v) - yTop) / (yBot - yTop))), c }));
    const todayIdx = days.findIndex(d => d.when === "today");
    const lockX = locked ? (todayIdx >= 0 ? X(todayIdx) + (aligned ? (col + gap) / 2 : (W - 2 * g.pad) / 12) : days[0].when === "past" ? W : 0) : 0;
    const showLabels = big;

    /* Barres (03/12/2026, POC « Se projeter ») : une barre par jour, la zone du jour en cadre pointillé vert
       derrière, comme le secteur OPTIMAL de l'anneau. Couleur de la barre = l'arc de l'anneau (bleu sous la
       zone, vert dedans, braise au-dessus). Repos : petite barre dans sa petite zone. Prévu : barre pâle en
       pointillés. Séance manquée : cadre vide en pointillés. */
    const step = aligned ? col + gap : (W - 2 * g.pad) / 6;
    const bw = Math.max(4, Math.min(desk ? 54 : 22, step * (variant === "mini" ? .34 : .38)));
    /* Cadre ajusté à la barre (05/12, retour d'une novice : zones pas assez précises) : on voit si le haut de la barre est dedans. */
    const zw = variant === "mini" ? Math.min(step * .92, bw * 2) : Math.min(step * .92, bw + (desk ? 14 : 8));
    const base = Y(1), rr = Math.min(desk ? 10 : 6, bw / 2);
    if (todayIdx >= 0 && variant !== "mini") {
      const dz = days[todayIdx], top = Math.min(Math.min(base - 3, Y(dz.value)), Y(dz.zone.high) - pad) - 4;
      zoomBox = { left: X(todayIdx) - zw / 2, top: LANE + top, width: zw, height: base - top + 2 };
    }
    const barD = (x: number, v: number) => {
      const y = Math.min(base - 3, Y(v)), r = Math.min(rr, (base - y) / 2);
      return `M${x - bw / 2} ${base} L${x - bw / 2} ${y + r} Q${x - bw / 2} ${y} ${x - bw / 2 + r} ${y} L${x + bw / 2 - r} ${y} Q${x + bw / 2} ${y} ${x + bw / 2} ${y + r} L${x + bw / 2} ${base} Z`;
    };
    /* « TA ZONE » sur le premier jour d'entraînement dont la barre ne dépasse pas la zone. */
    const labelDay = days.findIndex(d => !(d.real && !d.rest && !inZone(d)) && !d.rest);
    const lived_ = (
      <>
        {variant === "grid" && days.map((d, i) => (
          <g key={`c${i}`} className="tpc-cv-fade" style={{ animationDelay: ".35s" }}>
            <line x1={X(i)} x2={X(i)} y1={base + 3} y2={H - 3} stroke="rgba(255,255,255,.22)" strokeWidth={1.5} strokeDasharray="2 4" />
            <circle cx={X(i)} cy={H - 3} r={3} fill="rgba(255,255,255,.4)" />
          </g>
        ))}
        <line x1={X(0) - zw / 2} x2={X(6) + zw / 2} y1={base} y2={base} stroke="rgba(255,255,255,.14)" strokeWidth={1} />
        {/* Le petit fond vert de la zone (POC), derrière la barre ; le cadre pointillé blanc passe par-dessus. */}
        {days.map((d, i) => (
          <rect key={`zf${i}`} className="tpc-cv-fade" style={{ animationDelay: ".2s" }} x={X(i) - zw / 2} y={Y(d.zone.high) - pad} width={zw} height={Math.max(3, Y(d.zone.low) - Y(d.zone.high) + 2 * pad)} rx={desk ? 9 : 5} fill="rgba(95,174,126,.13)" />
        ))}
        {days.map((d, i) => {
          const x = X(i), v = d.missed ? d.plan : d.value, y = Y(v);
          const gid = `${uid}b${i}`;
          const grad = (
            <defs><linearGradient id={gid} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={base} y2={Math.min(base - 3, y)}>
              {[0, .2, .4, .6, .8, 1].map(t => <stop key={t} offset={t} stopColor={braiseColor(v <= 3 ? v : 3 + (v - 3) * t, d.zone.low, d.zone.high)} />)}
            </linearGradient></defs>
          );
          const ghost = d.ghost != null && variant !== "mini" && variant !== "compact" ? (() => {
            const up = d.ghost < d.zone.low, gy = Y(d.ghost), ey = up ? Y(d.zone.low) + pad : Y(d.zone.high) - pad;
            const delta = Math.round(d.value - d.ghost);
            return (
              <g className="tpc-cv-fade" style={{ animationDelay: ".6s" }}>
                <line x1={x - zw / 2} x2={x + zw / 2} y1={gy} y2={gy} stroke="rgba(255,255,255,.6)" strokeWidth={1.4} strokeDasharray="3 3" />
                <line x1={x} x2={x} y1={gy + (up ? -2 : 2)} y2={ey} stroke="rgba(255,255,255,.6)" strokeWidth={1.4} strokeDasharray="2 3" />
                <text x={x - zw / 2 - 4} y={(gy + ey) / 2 + 4} textAnchor="end" fontSize={12} fontWeight={800} fill="#fff" fontFamily="inherit">{delta > 0 ? `+${delta}` : `−${Math.abs(delta)}`}</text>
              </g>
            );
          })() : null;
          const lo = d.zone.low, hi = d.zone.high, outUp = d.value > hi + .01, outDown = d.value < lo - .01;
          const advice = big && (outUp || outDown) && ((d.when === "today" && !d.real) || (!d.real && d.advise)) ? (() => {
            /* La flèche conseillée longe la barre (à gauche), du haut de la barre jusqu'au bord de la zone. */
            const tgt = outUp ? hi : lo, y0 = y, y1 = Y(tgt) + (outUp ? -pad : pad), dir = outUp ? 1 : -1, ax = x - bw / 2 - (desk ? 10 : 6);
            const delta = Math.round(tgt - d.value);
            return (
              <g className="tpc-cv-fade" style={{ animationDelay: ".7s" }}>
                <line x1={ax} x2={ax} y1={y0} y2={y1} stroke="#fff" strokeWidth={1.6} strokeLinecap="round" />
                <path d={`M${ax - 4} ${y1 - 4 * dir} L${ax} ${y1} L${ax + 4} ${y1 - 4 * dir}`} fill="none" stroke="#fff" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
                <text x={ax - 6} y={(y0 + y1) / 2 + 4} textAnchor="end" fontSize={12} fontWeight={800} fill="#fff" fontFamily="inherit">{delta > 0 ? `+${delta}` : `−${Math.abs(delta)}`}</text>
              </g>
            );
          })() : null;
          const grow = { animationDelay: `${(.15 + i * .05).toFixed(2)}s` };
          if (d.missed) return <g key={i}>{ghost}<path d={barD(x, v)} fill="none" stroke="rgba(255,255,255,.4)" strokeWidth={.9} strokeDasharray={big ? "3 3" : "1.5 2"} className="tpc-cv-fade" style={grow} /></g>;
          if (!d.real) {
            const today = d.when === "today";
            return (
              <g key={i}>{grad}{ghost}
                {today && <rect className="tpc-cv-pulse" x={x - bw / 2 - 4} y={y - 4} width={bw + 8} height={base - y + 4} rx={rr + 3} fill="none" stroke="#f0612a" strokeWidth={1.4} />}
                <path d={barD(x, v)} className="tpc-cv-grow" style={grow} fill={`url(#${gid})`} fillOpacity={today ? 1 : .28}
                  stroke={today ? "none" : "rgba(255,255,255,.4)"} strokeWidth={.9} strokeDasharray={today ? undefined : big ? "3 3" : "1.5 2"} />
                {advice}
              </g>
            );
          }
          return (
            <g key={i}>{grad}{ghost}
              <path d={barD(x, v)} className="tpc-cv-grow" style={grow} fill={`url(#${gid})`} />
              {d.when === "today" && <rect className="tpc-cv-pulse" x={x - bw / 2 - 4} y={y - 4} width={bw + 8} height={base - y + 4} rx={rr + 3} fill="none" stroke="#f0612a" strokeWidth={1.4} />}
            </g>
          );
        })}
        {/* La zone par-dessus la barre, comme sur l'anneau : cadre blanc en pointillés fins (04/12, Gildas : moins gros). */}
        {days.map((d, i) => (
          <rect key={`z${i}`} className="tpc-cv-fade" style={{ animationDelay: ".2s" }} x={X(i) - zw / 2} y={Y(d.zone.high) - pad} width={zw} height={Math.max(3, Y(d.zone.low) - Y(d.zone.high) + 2 * pad)} rx={desk ? 9 : 5}
            fill="none" stroke={variant === "mini" ? "rgba(255,255,255,.55)" : "rgba(255,255,255,.75)"} strokeWidth={variant === "mini" ? .6 : 1.1} strokeDasharray={variant === "mini" ? "1.5 2" : "2 1.5"} />
        ))}
        {/* Curseur de l'anneau en haut de la barre (05/12) : vert plein dans la zone, sombre hors zone, creux pointillé
            pour une séance prévue. La forme double la couleur (daltonisme), plus besoin de « TROP DUR ». */}
        {variant !== "mini" && days.map((d, i) => {
          if (d.rest || d.missed) return null;
          const cy = Math.min(base - 3, Y(d.value)), r = desk ? 5 : variant === "compact" ? 2.6 : 3.8;
          return d.real
            ? <circle key={`k${i}`} className="tpc-cv-fade" style={{ animationDelay: ".6s" }} cx={X(i)} cy={cy} r={r} fill={inZone(d) ? CLR.successDeep : CLR.ink} stroke="#fff" strokeWidth={1.2} />
            : <circle key={`k${i}`} className="tpc-cv-fade" style={{ animationDelay: ".6s" }} cx={X(i)} cy={cy} r={r} fill={CLR.night} stroke="#fff" strokeWidth={1.1} strokeDasharray={d.when === "today" ? undefined : "1.6 1.6"} />;
        })}
      </>
    );

    /* Jauge récup × séance (16/12/2026, POC « récup × charge ») : une jauge par jour. La récup (bleue) la remplit, vive
       quand elle est mesurée ; la zone de la séance se pose dessus, pointillée si prévue, pleine si faite, verte si la récup
       tombe dedans, rouge si la séance est au-dessus, bleue si elle est en dessous. Ligne pointillée = ta norme. */
    const recupMode = rawDays.some(d => d.recup !== undefined);
    /* 17/12 : même échelle 0-100 que l'anneau et le graphique Récupération (ta norme = 50), la zone de séance comprise. */
    const D = (v: number) => xOfRecup(v) / 10;
    const recup_ = recupMode ? (
      <>
        <line x1={X(0) - zw / 2} x2={X(6) + zw / 2} y1={Y(D(RECUP_NORM))} y2={Y(D(RECUP_NORM))} stroke="rgba(255,255,255,.22)" strokeWidth={1} strokeDasharray="3 4" className="tpc-cv-fade" />
        {days.map((d, i) => {
          const x = X(i), grow = { animationDelay: `${(.15 + i * .05).toFixed(2)}s` }, gid = `${uid}r${i}`;
          const rv = d.recup ?? null, rd = rv != null ? D(rv) : null, y = rd != null ? Math.min(base - 3, Y(rd)) : base;
          const track = <path d={barD(x, peak)} fill="rgba(255,255,255,.06)" />;
          /* 18/12 (Gildas) : zone affichée de 20 points au plus, qui suit la récup du jour (zoneView) ; barre en dégradé
             selon cette zone (rouge avant, vert au milieu, bleu après). Sans récup : centrée sur la zone. */
          const zx = d.rest ? null : (() => { const z = seanceZoneFor(Math.round(d.missed ? d.plan : d.value), { typical: d.typical ?? null }), r = { lo: xOfRecup(z.low), hi: xOfRecup(z.high) };
            return zoneView(r, rv != null ? xOfRecup(rv) : (r.lo + r.hi) / 2); })();
          const bar = rv != null ? <>
            <defs><linearGradient id={gid} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={base} y2={y}>
              {[0, .2, .4, .6, .8, 1].map(t => <stop key={t} offset={t} stopColor={tipGradient(zoneGaugeColor(rd! * 10, zx, d.typical ?? 50), t, CLR.ink)} />)}
            </linearGradient></defs>
            <path d={barD(x, rd!)} className="tpc-cv-grow" style={grow} fill={`url(#${gid})`} />
          </> : null;
          if (d.rest) return <g key={i}>{track}{bar}</g>;
          const dLo = zx!.lo / 10, dHi = Math.max(zx!.hi / 10, dLo + 0.6);
          return (
            <g key={i}>{track}{bar}
              {d.when === "today" && <rect className="tpc-cv-pulse" x={x - zw / 2 - 3} y={Y(dHi) - 3} width={zw + 6} height={Y(dLo) - Y(dHi) + 6} rx={desk ? 10 : 6} fill="none" stroke="#f0612a" strokeWidth={1.2} />}
              <rect className="tpc-cv-fade" style={{ animationDelay: ".3s" }} x={x - zw / 2} y={(Y(dLo) + Y(dHi)) / 2 - Math.max(9, Y(dLo) - Y(dHi)) / 2} width={zw} height={Math.max(9, Y(dLo) - Y(dHi))} rx={desk ? 9 : 5}
                fill="transparent" stroke="rgba(255,255,255,.7)"
                strokeWidth={variant === "compact" || variant === "mini" ? 1 : 1.5} strokeDasharray="3 2.5" />
            </g>
          );
        })}
      </>
    ) : null;

    body = (
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ display: "block", overflow: "visible" }} role="img" aria-label={summary}>
        {animate && <style>{CURVE_CSS}</style>}
        {!animate && <style>{".tpc-cv-pulse{transform-box:fill-box;transform-origin:center;animation:tpcCvPulse 1.8s ease-out infinite}@keyframes tpcCvPulse{0%{transform:scale(1);opacity:.7}100%{transform:scale(2);opacity:0}}@media (prefers-reduced-motion:reduce){.tpc-cv-pulse{animation:none;opacity:0}}"}</style>}
        <defs>
          <linearGradient id={`${uid}g`} gradientUnits="userSpaceOnUse" x1="0" y1={yTop} x2="0" y2={yBot}>
            {[...vStops].sort((a, b) => a.o - b.o).map((st, k) => <stop key={k} offset={st.o} stopColor={st.c} />)}
          </linearGradient>
          <filter id={`${uid}f`} x="-10%" y="-50%" width="120%" height="200%"><feGaussianBlur stdDeviation="3" /></filter>
          {locked && <>
            <clipPath id={`${uid}l`}><rect x={-20} y={-20} width={Math.max(0, lockX + 20)} height={H + 40} /></clipPath>
            <clipPath id={`${uid}r`}><rect x={lockX} y={-20} width={Math.max(0, W - lockX + 20)} height={H + 40} /></clipPath>
            <filter id={`${uid}b`}><feGaussianBlur stdDeviation="5" /></filter>
          </>}
        </defs>
        {desk && !recupMode && labelDay >= 0 && <text x={X(labelDay) - zw / 2 + 2} y={Math.min(Y(days[labelDay].zone.high) - pad, Y(days[labelDay].value)) - 8} fontSize={10} fontWeight={700} letterSpacing=".12em" fill="rgba(255,255,255,.8)" fontFamily={FONT.mono}>{zoneLabel}</text>}
        {locked
          ? <>
              <g clipPath={`url(#${uid}l)`} filter={`url(#${uid}b)`} opacity={.7}>{recup_ ?? lived_}</g>
              <g clipPath={`url(#${uid}r)`}>{recup_ ?? lived_}</g>
            </>
          : recup_ ?? lived_}
        {variant === "compact" && days.map((d, i) => {
          const dt = new Date(d.date + "T12:00:00"), today = d.when === "today";
          return (
            <text key={`l${i}`} x={X(i)} y={g.bottom + 15} textAnchor="middle" fontSize={9.5} fontWeight={700} fill={today ? CLR.accentLight : "rgba(255,255,255,.6)"} fontFamily={FONT.mono}>
              {format(dt, "EEEEE", { locale: fr }).toUpperCase()} {dt.getDate()}
            </text>
          );
        })}
        {variant === "band" && days.map((d, i) => {
          const dt = new Date(d.date + "T12:00:00"), today = d.when === "today";
          return (
            <text key={`l${i}`} x={X(i)} y={g.bottom + 16} textAnchor="middle" fontSize={12} fontWeight={800} fill={today ? CLR.accentLight : "#fff"} fontFamily="inherit">{dt.getDate()}</text>
          );
        })}
      </svg>
    );
  }

  return (
    <div ref={wrapRef} data-zoom={variant === "mini" ? undefined : "week"} style={{ position: "relative", width: "100%", height: H + LANE, ...style }}>
      {zoomBox && <div data-zoom="day" aria-hidden style={{ position: "absolute", ...zoomBox, pointerEvents: "none" }} />}
      {!ready && (variant === "grid" || variant === "band") && <div style={{ position: "absolute", inset: 0 }}><CurveSkeleton variant={variant} height={H} /></div>}
      {LANE > 0 && ready && <Lane days={rawDays} X={X} W={W} step={aligned ? col + gap : (W - 2 * g.pad) / 6} desk={desk} open={openEv} setOpen={setOpenEv} locked={locked} />}
      <div style={{ position: "absolute", left: 0, right: 0, top: LANE }}>{body}</div>
      {/* Sans abonnement, pas de bulle : elles diraient en clair le contenu de la décision (Elite). */}
      {ready && onTap && variant !== "mini" && rawDays.map((d, i) => (
        <button key={d.date} type="button" aria-label={dayLabel(d)} onClick={() => onTap(d.date)}
          style={{ position: "absolute", left: X(i) - 22, top: LANE + Math.min(Y(days[i].value), Y(days[i].zone.high)) - 10, width: 44, height: Math.max(44, Y(1) - Math.min(Y(days[i].value), Y(days[i].zone.high)) + 10), padding: 0, border: 0, background: "transparent", borderRadius: "50%", cursor: "pointer" }} />
      ))}
    </div>
  );
}

type CurveProps = Parameters<typeof PlanningCurveImpl>[0];
const sameDays = (a: CurveDay[], b: CurveDay[]) => a === b || (a.length === b.length && a.every((d, i) => {
  const e = b[i];
  return d.date === e.date && d.value === e.value && d.plan === e.plan && d.real === e.real && d.rest === e.rest && d.when === e.when
    && d.zone.low === e.zone.low && d.zone.high === e.zone.high && d.ghost === e.ghost && d.missed === e.missed && d.advise === e.advise
    && (d.note?.text ?? null) === (e.note?.text ?? null) && (d.events ?? []).map(x => x.label).join() === (e.events ?? []).map(x => x.label).join() && (d.recup ?? null) === (e.recup ?? null);
}));
/* `onTap` est une nouvelle fonction à chaque rendu de la page : on garde la dernière dans une référence, sans redessiner. */
function PlanningCurveTap(props: CurveProps) {
  const tapRef = useRef(props.onTap); tapRef.current = props.onTap;
  const [stableTap] = useState(() => (date: string) => tapRef.current?.(date));
  return <PlanningCurveMemo {...props} onTap={props.onTap ? stableTap : undefined} />;
}
const PlanningCurveMemo = memo(PlanningCurveImpl, (a, b) =>
  a.variant === b.variant && a.gap === b.gap && a.locked === b.locked && a.zoneLabel === b.zoneLabel && !!a.onTap === !!b.onTap && sameDays(a.days, b.days));
export default PlanningCurveTap;

/* Tête de la vue colonne mobile (01/12/2026, POC PocRingMob / PocRingMobScroll) : la courbe en grand,
   puis repliée en une ligne collée en haut de l'écran dès qu'elle sort au défilement. */
export function PlanningCurveBand({ days, locked, onTap }: { days: CurveDay[]; locked?: boolean; onTap?: (date: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const io = new IntersectionObserver(([e]) => setStuck(!e.isIntersecting && e.boundingClientRect.top < 0), { threshold: 0 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <>
      <div ref={ref}><PlanningCurveTap days={days} variant="band" locked={locked} onTap={onTap} /></div>
      <div aria-hidden={!stuck} style={{
        position: "fixed", left: 0, right: 0, top: 0, zIndex: 60, paddingTop: "env(safe-area-inset-top, 0px)",
        background: alpha(CLR.ink, 0.94), backdropFilter: "blur(10px)", WebkitBackdropFilter: "blur(10px)",
        borderBottom: "1px solid rgba(255,255,255,.08)",
        transform: stuck ? "translateY(0)" : "translateY(-110%)", transition: "transform .22s cubic-bezier(.23,1,.32,1)",
        pointerEvents: stuck ? "auto" : "none",
      }}>
        <div style={{ maxWidth: 560, margin: "0 auto", padding: "4px 14px" }}>
          {stuck && <PlanningCurveTap days={days} variant="compact" locked={locked} onTap={onTap} />}
        </div>
      </div>
    </>
  );
}

/* Frise d'événements (04/12/2026, POC « Se projeter ») : une ligne, un emoji par événement posé sur le jour où
   il s'est passé. Les comportements se déclarent au point forme du lendemain : ils sont posés la veille (voir
   curveNotes). Au tap : le détail et ce que la séance du lendemain en a fait. Remplace les bulles de contexte.
   Sans abonnement, les jours vécus restent flous comme les barres. */
function Lane({ days, X, W, step, desk, open, setOpen, locked }: { days: CurveDay[]; X: (i: number) => number; W: number; step: number; desk: boolean; open: string | null; setOpen: (k: string | null) => void; locked: boolean }) {
  const b = desk ? 30 : 22, y = 4;
  const dayName = (iso: string) => format(new Date(iso + "T12:00:00"), "EEEE d", { locale: fr }).toUpperCase();
  const chips = days.flatMap((d, i) => {
    /* Mobile : deux emojis au plus le même soir, puis « +N » (la colonne fait ≈ 50 px). */
    const all = d.events ?? [], cap = desk ? 4 : 2;
    const ev = all.length > cap ? [...all.slice(0, cap - 1), { icon: `+${all.length - cap + 1}`, label: all.slice(cap - 1).map(e => e.label).join(", ") }] : all, n = ev.length;
    /* Plusieurs le même jour : côte à côte, centrés sur le jour, resserrés si la colonne est étroite. */
    const sp = Math.min(desk ? 96 : b + 6, (step * .96) / Math.max(1, n));
    return ev.map((e, k) => ({ d, i, e, x: X(i) + (k - (n - 1) / 2) * sp, key: `${d.date}:${k}`, label: false }));  /* 04/12 : plus de libellé sous l'emoji, même en desktop (ils se chevauchaient) ; le détail est au tap. */
  });
  const sel = chips.find(c => c.key === open);
  return (
    <>
      <div aria-hidden style={{ position: "absolute", left: 6, right: 6, top: y + b / 2 - 1, height: 2, borderRadius: RADIUS.chip, background: "rgba(159,211,236,.28)" }} />
      {chips.map(c => {
        const on = open === c.key;
        return (
          <button key={c.key} type="button" onClick={() => setOpen(on ? null : c.key)} aria-label={`${dayName(c.d.date)} : ${c.e.label}`}
            style={{ position: "absolute", left: c.x, top: y, transform: "translateX(-50%)", display: "flex", flexDirection: "column", alignItems: "center", gap: 4, background: "transparent", padding: 0, cursor: "pointer", zIndex: 3, filter: locked ? "blur(4px)" : undefined }}>
            <span style={{ width: b, height: b, borderRadius: desk ? RADIUS.control : RADIUS.chip, display: "grid", placeItems: "center", fontSize: desk ? FS.lg : FS.xs, fontWeight: FW.black, color: CLR.ink, background: on || c.e.icon.startsWith("+") ? "#fff" : "#2f6d8f", boxShadow: `0 0 0 ${desk ? 4 : 3}px #142a34${on ? ", 0 0 0 " + (desk ? 6 : 5) + "px #9fd3ec" : ""}` }}>{c.e.icon}</span>
            {c.label && <span style={{ ...TYPE.eyebrowSm, color: "rgba(159,211,236,.95)", whiteSpace: "nowrap" }}>{c.e.label}</span>}
          </button>
        );
      })}
      {sel && (() => {
        const all = sel.d.events ?? [], nextNote = days[sel.i + 1]?.note ?? null;
        const w = Math.min(280, W - 8), left = Math.max(4, Math.min(W - w - 4, sel.x - 40));
        return (
          <div role="dialog" onClick={() => setOpen(null)} style={{ position: "absolute", zIndex: 8, left, top: y + b + 10, width: w, background: CLR.ink, border: "1px solid rgba(159,211,236,.5)", borderRadius: RADIUS.block, padding: "12px 14px", boxShadow: "0 18px 40px rgba(0,0,0,.5)", display: "flex", flexDirection: "column", gap: 6, color: "#fff", cursor: "pointer" }}>
            <span style={{ fontFamily: FONT.mono, fontSize: FS["2xs"], fontWeight: FW.bold, letterSpacing: LS.capsWide, color: "rgba(255,255,255,.5)" }}>{dayName(sel.d.date)}</span>
            <span style={{ display: "flex", flexWrap: "wrap", gap: "4px 14px", fontSize: FS.md, fontWeight: FW.bold }}>{all.map(e => <span key={e.label}>{e.icon} {e.label}</span>)}</span>
            {nextNote && <span style={{ fontSize: FS.base, color: "rgba(255,255,255,.7)", lineHeight: 1.4 }}>Le lendemain : {nextNote.text.split(" · ")[0].toLowerCase()}.</span>}
          </div>
        );
      })()}
    </>
  );
}
