"use client";

import { useId } from "react";
import { fmtValue } from "@/lib/objectives";
import type { Trajectory } from "@/lib/objectiveTrajectory";
import { CLR, FONT } from "@/lib/theme";

/* La trajectoire d'un objectif (30/11/2026) : UN dessin, pour les cartes de l'onglet Objectifs (« card ») et la fiche
   du test (« page »). Calcul : lib/objectiveTrajectory.ts. Une idée : battre son record.
   Tes tests aux couleurs de la marque (trait #d44000→#ff8a55, halo, aire ; le record en point blanc cerclé), la ligne blanche « Record à battre » jusqu'au trophée du jour
   du test, la barre d'aujourd'hui, et les dates. Pas de cible, pas de projection. */

const FR_M = ["JANV.", "FÉVR.", "MARS", "AVR.", "MAI", "JUIN", "JUIL.", "AOÛT", "SEPT.", "OCT.", "NOV.", "DÉC."];
const axisLabel = (s: string) => { const d = new Date(`${s}T12:00:00`); return `${d.getDate()} ${FR_M[d.getMonth()]}`; };
const daysTo = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
const MONO = FONT.mono;

const smooth = (P: [number, number][]) => {
  if (P.length < 2) return "";
  let d = `M${P[0][0].toFixed(1)} ${P[0][1].toFixed(1)}`;
  for (let i = 0; i < P.length - 1; i++) {
    const p0 = P[i - 1] ?? P[i], p1 = P[i], p2 = P[i + 1], p3 = P[i + 2] ?? p2;
    d += ` C${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(1)} ${(p1[1] + (p2[1] - p0[1]) / 6).toFixed(1)} ${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(1)} ${(p2[1] - (p3[1] - p1[1]) / 6).toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d;
};

const TRAJECTORY_CSS = `
  .tpo-draw{stroke-dasharray:1;stroke-dashoffset:1;animation:tpoDraw .9s cubic-bezier(.23,1,.32,1) forwards}
  @keyframes tpoDraw{to{stroke-dashoffset:0}}
  .tpo-fade{opacity:0;animation:tpoFade .5s ease-out forwards}
  @keyframes tpoFade{to{opacity:1}}
  .tpo-cone{opacity:0;transform:scaleX(.15);animation:tpoCone .8s cubic-bezier(.23,1,.32,1) .5s forwards}
  @keyframes tpoCone{to{opacity:1;transform:scaleX(1)}}
  .tpo-pop{opacity:0;transform:scale(.3);animation:tpoPop .45s cubic-bezier(.34,1.56,.64,1) forwards}
  @keyframes tpoPop{to{opacity:1;transform:scale(1)}}
  .tpo-pulse{transform-box:fill-box;transform-origin:center;opacity:0;animation:tpoPulse 1.8s ease-out 1.1s infinite}
  @keyframes tpoPulse{0%{transform:scale(1);opacity:.5}100%{transform:scale(2.8);opacity:0}}
  @media (prefers-reduced-motion:reduce){.tpo-draw,.tpo-fade,.tpo-cone,.tpo-pop{animation:none;opacity:1;transform:none;stroke-dashoffset:0}.tpo-pulse{animation:none}}
`;

export default function ObjectiveTrajectory({ t, unit, size = "card", style }: {
  t: Trajectory; unit: string; size?: "card" | "page"; style?: React.CSSProperties;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  if (!t.tests.length || t.best === null) return null;
  const page = size === "page";
  const W = 300, H = page ? 180 : 152, L = 14, R = 286, TOP = page ? 34 : 30, BOT = page ? 146 : 122;
  /* Un seul test : l'axe commence avant lui (un tiers de la durée, au moins 2 semaines) pour laisser la place à
     l'amorce ; sinon, ce test étant souvent le départ, il tombait au bord gauche et l'amorce n'avait aucune longueur. */
  const oneTest = t.tests.length === 1;
  /* Bout droit de l'axe : le jour du test planifié ; sans test planifié (30/11 : pas de date inventée), un peu
     d'avenir après aujourd'hui, juste pour poser le chemin vers le trophée, sans date affichée. */
  const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const end = t.deadline ?? iso(Date.parse(t.today) + Math.max(14, Math.round(daysTo(t.tests[0].date, t.today) * .5)) * 86400000);
  const t0 = oneTest
    ? iso(Date.parse(t.tests[0].date) - Math.max(14, Math.round(daysTo(t.tests[0].date, end) * .45)) * 86400000)
    : t.t0;
  const span = Math.max(7, daysTo(t0, end));
  const fOf = (d: string) => Math.min(1, Math.max(0, daysTo(t0, d) / span));
  const fNow = Math.min(.96, Math.max(.04, fOf(t.today)));
  const X = (f: number) => L + f * (R - L);
  /* Cible choisie (30/11) : prise en compte seulement si elle dépasse le record ; sinon, le chemin générique. */
  const tg = t.plan.target !== null && (t.lower ? t.plan.target < t.best : t.plan.target > t.best) ? t.plan.target : null;
  const vals = [...t.tests.map(q => q.value), ...(tg !== null ? [tg] : [])];
  let lo = Math.min(...vals), hi = Math.max(...vals);
  const pad = Math.max((hi - lo) * .25, Math.abs(hi) * .02, .01); lo -= pad; hi += pad * .4;
  /* Place réservée en haut (HEAD) pour le chemin qui passe au-dessus du record. Mieux = plus haut, chronos compris. */
  const HEAD = 24;
  const Y = (v: number) => { const k = (v - lo) / (hi - lo); return BOT - (t.lower ? 1 - k : k) * (BOT - TOP - HEAD); };
  const tP: [number, number][] = t.tests.map(q => [X(fOf(q.date)), Y(q.value)]);
  /* Un seul test : la courbe monte jusqu'à lui en trait plein, comme les autres (30/11, Gildas : le sportif avait de
     vraies valeurs plus basses avant son record). Pas de point ni de valeur sur l'amorce : seul le test est marqué. */
  const single = tP.length === 1;
  const gx0 = L;
  const ghost = single ? `M${gx0.toFixed(1)} ${(BOT - 4).toFixed(1)} C${((gx0 + tP[0][0]) / 2).toFixed(1)} ${(BOT - 4).toFixed(1)} ${((gx0 + tP[0][0]) / 2).toFixed(1)} ${tP[0][1].toFixed(1)} ${tP[0][0].toFixed(1)} ${tP[0][1].toFixed(1)}` : "";
  const past = single ? ghost : smooth(tP);
  const area = `${past} L${tP[tP.length - 1][0].toFixed(1)} ${BOT + 14} L${(single ? gx0 : tP[0][0]).toFixed(1)} ${BOT + 14} Z`;
  const ry = Y(t.best), nx = X(fNow), cupX = R - 28;  // trophée calé à droite, au-dessus de la date du test
  /* Le chemin (30/11, Gildas) : pointillés du dernier test jusqu'au trophée, posé un peu AU-DESSUS du record. Une
     direction, pas une prédiction : aucune valeur au bout, même écart pour tout le monde. */
  const goalY = tg !== null ? Y(tg) : Math.max(TOP - 8, ry - 22), cupY = goalY - 14;
  const [lx, ly] = tP[tP.length - 1], ex = cupX - 5, dx = ex - lx;
  const path = dx > 24 ? `M${lx.toFixed(1)} ${ly.toFixed(1)} C${(lx + dx * .5).toFixed(1)} ${ly.toFixed(1)} ${(ex - dx * .35).toFixed(1)} ${goalY.toFixed(1)} ${ex.toFixed(1)} ${goalY.toFixed(1)}` : "";
  const lab = (v: number) => fmtValue(v, unit).replace(/\s?(kg|cm|s|m|min)$/, "");
  const real = t.tests.map(q => [X(fOf(q.date)), Y(q.value)] as [number, number]);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ display: "block", width: "100%", height: "auto", overflow: "visible", ...style }}
      role="img" aria-label={`${t.tests.length} test${t.tests.length > 1 ? "s" : ""}, record ${fmtValue(t.best, unit)}${t.deadline ? `, test le ${axisLabel(t.deadline).toLowerCase()}` : ""}`}>
      <style>{TRAJECTORY_CSS}</style>
      <defs>
        <linearGradient id={`${uid}a`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={CLR.accentStrong} stopOpacity=".4" /><stop offset="1" stopColor={CLR.accentStrong} stopOpacity="0" /></linearGradient>
        <linearGradient id={`${uid}n`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity="0" /><stop offset=".5" stopColor="#fff" stopOpacity=".45" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
        <linearGradient id={`${uid}l`} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor={CLR.accent} /><stop offset="1" stopColor={CLR.accentLight} /></linearGradient>
        <linearGradient id={`${uid}c`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={CLR.accentStrong} /><stop offset="1" stopColor={CLR.accent} /></linearGradient>
        <filter id={`${uid}f`} x="-20%" y="-60%" width="140%" height="220%"><feGaussianBlur stdDeviation="4" /></filter>
      </defs>
      {/* Le record : la ligne à dépasser, jusqu'au trophée du jour du test. */}
      <line x1="0" y1={ry} x2={cupX - 6} y2={ry} stroke="rgba(255,255,255,.55)" strokeWidth="1.5" strokeDasharray="2 6" strokeLinecap="round" className="tpo-fade" />
      <text x={L} y={ry - 7} fontSize="10.5" fontWeight="700" fill="rgba(255,255,255,.85)" fontFamily="inherit" className="tpo-fade">Record à battre</text>
      <rect x={nx - 1} y={TOP - 18} width="2" height={BOT - TOP + 30} fill={`url(#${uid}n)`} className="tpo-fade" style={{ animationDelay: ".5s" }} />
      {area && <path d={area} fill={`url(#${uid}a)`} className="tpo-fade" style={{ animationDelay: ".3s" }} />}
      {past && <>
        <path d={past} stroke={CLR.accentStrong} strokeWidth="9" fill="none" strokeLinecap="round" strokeOpacity=".45" filter={`url(#${uid}f)`} pathLength={1} className="tpo-draw" />
        <path d={past} stroke={`url(#${uid}l)`} strokeWidth="3.5" fill="none" strokeLinecap="round" strokeLinejoin="round" pathLength={1} className="tpo-draw" />
      </>}
      {path && <path d={path} stroke={CLR.accentLight} strokeWidth="2.2" strokeDasharray="0.1 6" strokeLinecap="round" fill="none" className="tpo-fade" style={{ animationDelay: ".85s" }} />}
      {real.map(([x, y], k) => {
        const isBest = t.tests[k].value === t.best;
        return (
          <g key={k} className="tpo-pop" style={{ animationDelay: `${.25 + k * .08}s`, transformOrigin: `${x}px ${y}px` }}>
            {isBest && <circle cx={x} cy={y} r="11" fill={CLR.accentStrong} fillOpacity=".25" />}
            <circle cx={x} cy={y} r={isBest ? 5 : 3.5} fill={isBest ? "#fff" : CLR.night} stroke={isBest ? CLR.accentStrong : CLR.accentLight} strokeWidth="2" />
            {page && <text x={x} y={y + 18} textAnchor={k === 0 ? "start" : "middle"} fontSize="9.5" fontWeight="700" fill="rgba(255,255,255,.72)" fontFamily="inherit">{lab(t.tests[k].value)}</text>}
          </g>
        );
      })}
      <g className="tpo-pop" style={{ animationDelay: ".7s", transformOrigin: `${cupX + 14}px ${goalY}px` }}>
        <rect x={cupX} y={cupY} width="28" height="28" rx="9" fill={`url(#${uid}c)`} />
        <path d={`M${cupX + 8} ${cupY + 8}h12v4a6 6 0 01-12 0zM${cupX + 14} ${cupY + 18}v4M${cupX + 10} ${cupY + 23}h8`} stroke="#fff" strokeWidth="2" fill="none" strokeLinecap="round" />
        {tg !== null && <text x={cupX + 14} y={cupY - 6} textAnchor="middle" fontSize="11" fontWeight="800" fill={CLR.accentLight} fontFamily="inherit">{lab(tg)}</text>}
      </g>
      <text x={L} y={H - 4} fontSize="9.5" fill="rgba(255,255,255,.45)" fontFamily={MONO}>{oneTest ? "" : axisLabel(t0)}</text>
      {fNow > .14 && fNow < .82 && <text x={nx} y={H - 4} textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#fff" fontFamily={MONO}>AUJ.</text>}
      {t.deadline && <text x={R} y={H - 4} textAnchor="end" fontSize="9.5" fill="rgba(255,255,255,.45)" fontFamily={MONO}>TEST {axisLabel(t.deadline)}</text>}
    </svg>
  );
}
