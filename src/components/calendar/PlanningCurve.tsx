"use client";

import { memo, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import CurveSkeleton from "@/components/calendar/CurveSkeleton";
import { format } from "date-fns";
import { fr } from "date-fns/locale";
import { mixLab } from "@/lib/ringColors";
import { inZone, isLived, lineValue, type CurveDay } from "@/lib/planningCurve";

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
  grid: { top: 10, bottom: 98, labels: 13, pad: 0, r: 5, lw: 3, rT: 7.5, swT: 3.5, rP: 5.5, swP: 1.8, swR: 1.6 },
  /* Mobile (01/12, Gildas : trop haut, trop chargé) : pas de légende ni de bulles, jours sous les points. */
  band: { top: 8, bottom: 52, labels: 28, pad: 33, r: 3.6, lw: 2.2, rT: 5.5, swT: 2.6, rP: 3.8, swP: 1.4, swR: 1.3 },
  compact: { top: 5, bottom: 27, labels: 15, pad: 33, r: 2.6, lw: 1.8, rT: 4, swT: 2, rP: 2.8, swP: 1.1, swR: 1 },
  mini: { top: 4, bottom: 30, labels: 0, pad: 0, r: 2.8, lw: 1.8, rT: 4, swT: 2, rP: 2.8, swP: 1.1, swR: 1 },
};

const DIFF_STOPS: [number, string][] = [[1, "#2f5d8a"], [3, "#3f7f9a"], [4.5, "#4f9e94"], [6, "#5fae7e"], [7.5, "#d6a24a"], [9, "#d44000"], [10, "#8e2a2a"]];
export function diffColor(v: number): string {
  const c = Math.max(1, Math.min(10, v));
  for (let i = 1; i < DIFF_STOPS.length; i++) if (c <= DIFF_STOPS[i][0]) {
    const [a, ca] = DIFF_STOPS[i - 1], [b, cb] = DIFF_STOPS[i];
    return mixLab(ca, cb, (c - a) / (b - a));
  }
  return DIFF_STOPS[DIFF_STOPS.length - 1][1];
}

const smooth = (P: [number, number][]) => {
  if (P.length < 2) return "";
  let d = `M${P[0][0].toFixed(1)} ${P[0][1].toFixed(1)}`;
  for (let i = 0; i < P.length - 1; i++) {
    const p0 = P[i - 1] ?? P[i], p1 = P[i], p2 = P[i + 1], p3 = P[i + 2] ?? p2;
    d += ` C${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(1)} ${(p1[1] + (p2[1] - p0[1]) / 6).toFixed(1)} ${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(1)} ${(p2[1] - (p3[1] - p1[1]) / 6).toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d;
};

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
  const valSig = days.map(d => `${d.value}:${d.zone.low}-${d.zone.high}:${d.real}`).join();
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
        return { ...d, value: l(a.value, d.value), zone: { low: l(a.zone.low, d.zone.low), high: l(a.zone.high, d.zone.high) } };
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
  .tpc-cv-fade{opacity:0;animation:tpcCvFade .45s ease-out forwards}
  @keyframes tpcCvFade{to{opacity:1}}
  .tpc-cv-pulse{transform-box:fill-box;transform-origin:center;animation:tpcCvPulse 1.8s ease-out infinite}
  @keyframes tpcCvPulse{0%{transform:scale(1);opacity:.7}100%{transform:scale(2);opacity:0}}
  @media (prefers-reduced-motion:reduce){.tpc-cv-draw,.tpc-cv-fade{animation:none;opacity:1;stroke-dashoffset:0}.tpc-cv-pulse{animation:none;opacity:0}}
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
  const planColor = diffColor;
  const ready = W > 0 && days.length === 7;
  const big = variant === "grid" || variant === "band";
  const desk = variant === "grid";

  const summary = ready ? (() => {
    const judged = rawDays.filter(d => !d.rest && d.real);
    const ok = judged.filter(inZone).length;
    return judged.length ? `Ta semaine : ${ok} séance${ok > 1 ? "s" : ""} dans la zone sur ${judged.length}` : "Ta semaine : la zone de chaque jour et les séances prévues";
  })() : undefined;

  let body: React.ReactNode = null;
  if (ready) {
    /* Le ruban colle à la vraie zone (± un demi-trait) : un point au-dessus ou en dessous se voit. */
    const pad = big ? 4 : 2;
    const xs = [0, ...days.map((_, i) => X(i)), W];
    const zs = [days[0].zone, ...days.map(d => d.zone), days[6].zone];
    const top: [number, number][] = xs.map((x, i) => [x, Y(zs[i].high) - pad]);
    const bot: [number, number][] = xs.map((x, i) => [x, Y(zs[i].low) + pad]);
    const rb = smooth([...bot].reverse());
    const bandD = `${smooth(top)} L${rb.slice(1)} Z`;
    const lived = days.map((d, i) => ({ d, i })).filter(({ d }) => isLived(d));
    const lastLived = lived.length ? lived[lived.length - 1].i : -1;
    const pastPts: [number, number][] = lived.length ? [[0, Y(lineValue(days[0]))], ...lived.map(({ d, i }) => [X(i), Y(lineValue(d))] as [number, number])] : [];
    const futStart = lastLived >= 0 ? [[X(lastLived), Y(lineValue(days[lastLived]))] as [number, number]] : [[0, Y(lineValue(days[0]))] as [number, number]];
    const futPts: [number, number][] = lastLived < 6 ? [...futStart, ...days.slice(lastLived + 1).map((d, k) => [X(lastLived + 1 + k), Y(lineValue(d))] as [number, number]), [W, Y(lineValue(days[6]))]] : [];
    const yTop = Y(peak), yBot = Y(1);
    const vStops = [...DIFF_STOPS.filter(([v]) => v < peak), [peak, diffColor(peak)] as [number, string]]
      .map(([v, c]) => ({ o: Math.max(0, Math.min(1, (Y(v) - yTop) / (yBot - yTop))), c }));
    const todayIdx = days.findIndex(d => d.when === "today");
    const lockX = locked ? (todayIdx >= 0 ? X(todayIdx) + (aligned ? (col + gap) / 2 : (W - 2 * g.pad) / 12) : days[0].when === "past" ? W : 0) : 0;
    const showLabels = big;

    const lived_ = (
      <>
        <path d={bandD} fill="rgba(95,191,134,.17)" className="tpc-cv-fade" style={{ animationDelay: ".25s" }} />
        {pastPts.length > 1 && <>
          <path d={smooth(pastPts)} fill="none" stroke={`url(#${uid}g)`} strokeWidth={g.lw} strokeLinecap="round" pathLength={1} className="tpc-cv-draw" />
        </>}
        {futPts.length > 1 && <path d={smooth(futPts)} fill="none" stroke={`url(#${uid}g)`} strokeWidth={g.lw * .85} strokeLinecap="round" strokeDasharray={variant === "mini" ? "1 5" : "1 7"} className="tpc-cv-fade" style={{ animationDelay: ".55s" }} />}
        {variant === "grid" && days.map((d, i) => {
          const x = X(i), y = Y(d.value), r = d.when === "today" && !d.real ? g.rT : d.real ? g.r : g.rP;
          return (
            <g key={`c${i}`} className="tpc-cv-fade" style={{ animationDelay: ".35s" }}>
              <line x1={x} x2={x} y1={y + r + 3} y2={H - 3} stroke="rgba(255,255,255,.22)" strokeWidth={1.5} strokeDasharray="2 4" />
              <circle cx={x} cy={H - 3} r={3} fill="rgba(255,255,255,.4)" />
            </g>
          );
        })}
        {days.map((d, i) => {
          const x = X(i), y = Y(d.value);
          const ghost = d.ghost != null && variant !== "mini" && variant !== "compact" ? (() => {
            const up = d.ghost < d.zone.low, gy = Y(d.ghost), ey = up ? Y(d.zone.low) + pad : Y(d.zone.high) - pad;
            const delta = Math.round(d.value - d.ghost);
            return (
              <g key={`g${i}`} className="tpc-cv-fade" style={{ animationDelay: ".6s" }}>
                <circle cx={x} cy={gy} r={g.rP} fill="#0d1114" stroke="rgba(255,255,255,.6)" strokeWidth={g.swP} strokeDasharray="2.5 2.5" />
                <line x1={x} x2={x} y1={gy + (up ? -g.r - 2 : g.r + 2)} y2={ey} stroke="rgba(255,255,255,.6)" strokeWidth={1.4} strokeDasharray="2 3" />
                <text x={x - 10} y={(gy + ey) / 2 + 4} textAnchor="end" fontSize={12} fontWeight={800} fill="#fff" fontFamily="inherit">{delta > 0 ? `+${delta}` : `−${Math.abs(delta)}`}</text>
              </g>
            );
          })() : null;
          const lo = d.zone.low, hi = d.zone.high, outUp = d.value > hi + .01, outDown = d.value < lo - .01;
          const adviceFor = (rr: number) => big && (outUp || outDown) ? (() => {
              const tgt = outUp ? hi : lo, y0 = y + (outUp ? rr + 3 : -rr - 3), y1 = Y(tgt) + (outUp ? -pad : pad), dir = outUp ? 1 : -1;
              const delta = Math.round(tgt - d.value);
              return (
                <g className="tpc-cv-fade" style={{ animationDelay: ".7s" }}>
                  <line x1={x} x2={x} y1={y0} y2={y1} stroke="#fff" strokeWidth={1.6} strokeLinecap="round" />
                  <path d={`M${x - 4} ${y1 - 4 * dir} L${x} ${y1} L${x + 4} ${y1 - 4 * dir}`} fill="none" stroke="#fff" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
                  <text x={x - 9} y={(y0 + y1) / 2 + 4} textAnchor="end" fontSize={12} fontWeight={800} fill="#fff" fontFamily="inherit">{delta > 0 ? `+${delta}` : `−${Math.abs(delta)}`}</text>
                </g>
              );
            })() : null;
          if (d.when === "today" && !d.real) {
            const advice = adviceFor(g.rT);
            return (
              <g key={i}>{ghost}{advice}
                <circle className="tpc-cv-pulse" cx={x} cy={y} r={g.rT} fill="none" stroke="#f0612a" strokeWidth={1.6} />
                <circle cx={x} cy={y} r={g.rT} fill="#fff" stroke="#f0612a" strokeWidth={g.swT} />
              </g>
            );
          }
          if (d.real) {
            const inz = inZone(d);
            /* Prévu en pointillés seulement si le réel est sorti de la zone (±1 dans la zone = comme l'anneau, rien). */
            const planRing = !d.rest && !inz && Math.round(d.plan) !== Math.round(d.value) && (d.ghost == null || Math.round(d.ghost) !== Math.round(d.plan))
              ? <circle cx={x} cy={Y(d.plan)} r={g.rP} fill="#0d1114" stroke={diffColor(d.plan)} strokeWidth={g.swP} strokeDasharray={big ? "2.5 2.5" : "1.6 1.6"} /> : null;
            return (
              <g key={i}>{ghost}{planRing}
                <circle cx={x} cy={y} r={g.r} fill={inz ? "#2a8045" : "#18181b"} stroke="#fff" strokeWidth={g.swR} />
                {d.when === "today" && <circle className="tpc-cv-pulse" cx={x} cy={y} r={g.r + 2} fill="none" stroke="#f0612a" strokeWidth={1.6} />}
              </g>
            );
          }
          return <g key={i}>{ghost}{d.advise ? adviceFor(g.rP) : null}<circle cx={x} cy={y} r={g.rP} fill="#0d1114" stroke={d.rest ? "rgba(255,255,255,.5)" : planColor(d.value)} strokeWidth={g.swP} strokeDasharray={big ? "2.5 2.5" : "1.6 1.6"} /></g>;
        })}
      </>
    );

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
        {desk && <text x={6} y={(top[0][1] + bot[0][1]) / 2 + 3.5} fontSize={10} fontWeight={700} letterSpacing=".06em" fill="rgba(170,230,195,.9)" fontFamily="var(--font-mono), monospace">{zoneLabel}</text>}
        {locked
          ? <>
              <g clipPath={`url(#${uid}l)`} filter={`url(#${uid}b)`} opacity={.7}>{lived_}</g>
              <g clipPath={`url(#${uid}r)`}>{lived_}</g>
            </>
          : lived_}
        {variant === "compact" && days.map((d, i) => {
          const dt = new Date(d.date + "T12:00:00"), today = d.when === "today";
          return (
            <text key={`l${i}`} x={X(i)} y={g.bottom + 15} textAnchor="middle" fontSize={9.5} fontWeight={700} fill={today ? "#ff8a55" : "rgba(255,255,255,.6)"} fontFamily="var(--font-mono), monospace">
              {format(dt, "EEEEE", { locale: fr }).toUpperCase()} {dt.getDate()}
            </text>
          );
        })}
        {variant === "band" && days.map((d, i) => {
          const dt = new Date(d.date + "T12:00:00"), today = d.when === "today";
          return (
            <g key={`l${i}`}>
              <text x={X(i)} y={g.bottom + 18} textAnchor="middle" fontSize={9} fontWeight={700} fill={today ? "#ff8a55" : "rgba(255,255,255,.5)"} fontFamily="var(--font-mono), monospace">{format(dt, "EEEEE", { locale: fr }).toUpperCase()}</text>
              <text x={X(i)} y={g.bottom + 30} textAnchor="middle" fontSize={12} fontWeight={800} fill={today ? "#ff8a55" : "#fff"} fontFamily="inherit">{dt.getDate()}</text>
            </g>
          );
        })}
      </svg>
    );
  }

  return (
    <div ref={wrapRef} style={{ position: "relative", width: "100%", height: H, ...style }}>
      {!ready && (variant === "grid" || variant === "band") && <div style={{ position: "absolute", inset: 0 }}><CurveSkeleton variant={variant} height={H} /></div>}
      {body}
      {/* Sans abonnement, pas de bulle : elles diraient en clair le contenu de la décision (Elite). */}
      {ready && desk && !locked && (() => {
        let prevRight = -Infinity, lift = 0;
        return days.map((d, i) => {
          if (!d.note) return null;
          const w = 34 + d.note.text.length * 6.1, x = X(i) + 14;
          const left = Math.min(x, W - w - 2);
          lift = left < prevRight + 6 ? (lift ? 0 : 26) : 0;
          prevRight = left + w;
          /* Au-dessus de tous les points que la bulle traverse (sinon elle masque le jour d'à côté). */
          const peakOf = (e: CurveDay) => Y(Math.max(e.value, e.zone.high, e.plan, e.ghost ?? 0));
          const under = days.map((e, k) => ({ e, x: X(k) })).filter(o => o.x >= left - 10 && o.x <= left + w + 10);
          const above = Math.min(peakOf(d), ...under.map(o => peakOf(o.e))) - 30 - lift;
          /* Pas la place au-dessus : sous le ruban, au-dessus des points les plus bas qu'elle traverse. */
          const lowOf = (e: CurveDay) => Y(Math.min(e.value, e.zone.low)) + 8;
          const crowded = under.some(o => o.e.date !== d.date);
          const noteTop = above >= 2 || !crowded ? Math.max(2, above) : Math.max(lowOf(d), ...under.map(o => lowOf(o.e))) + lift;
          const warm = d.note.icon === "above" || d.note.icon === "below";
          return (
            <div key={`n${i}`} className="tpc-cv-fade" style={{
              position: "absolute", left, top: Math.max(2, noteTop), height: 22, display: "flex", alignItems: "center", gap: 6, padding: "0 10px 0 8px",
              borderRadius: 11, background: "#16191c", border: `1px solid ${warm ? "rgba(240,97,42,.6)" : "rgba(159,211,236,.45)"}`,
              color: "#fff", fontSize: 11, fontWeight: 700, whiteSpace: "nowrap", pointerEvents: "none", animationDelay: ".8s",
            }}>
              <NoteIcon icon={d.note.icon} />{d.note.text}
            </div>
          );
        });
      })()}
      {ready && onTap && variant !== "mini" && rawDays.map((d, i) => (
        <button key={d.date} type="button" aria-label={dayLabel(d)} onClick={() => onTap(d.date)}
          style={{ position: "absolute", left: X(i) - 22, top: Y(days[i].value) - 22, width: 44, height: 44, padding: 0, border: 0, background: "transparent", borderRadius: "50%", cursor: "pointer" }} />
      ))}
    </div>
  );
}

type CurveProps = Parameters<typeof PlanningCurveImpl>[0];
const sameDays = (a: CurveDay[], b: CurveDay[]) => a === b || (a.length === b.length && a.every((d, i) => {
  const e = b[i];
  return d.date === e.date && d.value === e.value && d.plan === e.plan && d.real === e.real && d.rest === e.rest && d.when === e.when
    && d.zone.low === e.zone.low && d.zone.high === e.zone.high && d.ghost === e.ghost && d.missed === e.missed && d.advise === e.advise
    && (d.note?.text ?? null) === (e.note?.text ?? null);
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
        background: "rgba(16,22,26,.94)", backdropFilter: "blur(10px)", WebkitBackdropFilter: "blur(10px)",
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

function NoteIcon({ icon }: { icon: NonNullable<CurveDay["note"]>["icon"] }) {
  if (icon === "moon") return <svg width="12" height="12" viewBox="-6 -6 12 12" aria-hidden="true"><path d="M2.6 -4.6 A5 5 0 1 0 4.8 2.2 A4 4 0 0 1 2.6 -4.6 Z" fill="#9fd3ec" /></svg>;
  if (icon === "behavior") return <span aria-hidden style={{ width: 6, height: 6, borderRadius: "50%", background: "#9fd3ec" }} />;
  const up = icon === "up" || icon === "above";
  return <span aria-hidden style={{ fontSize: 12, lineHeight: 1, color: icon === "above" || icon === "below" ? "#ff8a55" : "#9fd3ec" }}>{up ? "↑" : "↓"}</span>;
}

