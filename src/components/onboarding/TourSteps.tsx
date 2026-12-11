"use client";

/* Visite des 3 onglets dans l'onboarding (06/12/2026, POC « Se projeter » Xj5bDDG2NowLZeitdE2LiA, LOCAL derrière
   ?tour=1). Gildas : « le produit EST l'onboarding, mis en scène ». Chaque écran est la page de l'app (vrais
   composants : ProgressionCurve d'Objectifs, PlanningCurve du Programme, barre d'onglets), avec la feuille claire
   du bas qui pose la question. 1 clic = 1 écran, rien de présélectionné. */

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import DestinationSheet from "@/components/objectives/DestinationSheet";
import ObjectivesHub from "@/components/objectives/ObjectivesHub";
import TestsPanel from "@/components/tests/TestsPanel";
import BilanCarousel, { Bars, GLOW, KICKER, LEVER_WHEN, PHOTO_ACCENT, PhotoBanner, photoFor, sportPhotoFor } from "@/components/bilan/BilanCarousel";
import { ZoneLine, DayCurve } from "@/components/bilan/BilanViz";
import { ImpactBar, impactPill } from "@/components/conseils/ImpactBar";
import { BEHAVIOR_META } from "@/lib/behaviors";
import type { BilanSlide } from "@/lib/bilan";
import { exampleBilan, tourBilan } from "@/lib/bilanExample";
import type { MetricKey } from "@/lib/testNorms";
import type { ProgramTemplate } from "@/types";
import PlanningCurveTap from "@/components/calendar/PlanningCurve";
import { planCurveDays } from "@/lib/planningCurve";
import { VecuFrame, Pill, DarkOption, useReducedMotion, LockPhone, Sheet } from "@/components/onboarding/VecuSteps";
import type { VecuFamily } from "@/lib/vecuModel";
import DecisionRing from "@/components/sessions/DecisionRing";
import { metricLabel } from "@/lib/objectives";
import { addDaysIso } from "@/lib/progressionCurve";
import { dayPlan, daysReaction } from "@/lib/vecuModel";
import { SHADOW, CLR, FS, FW, LS, RADIUS, GRAD, alpha, FONT } from "@/lib/theme";
import { logFor, applyFeel, activeCount, valueTxt, fmtNum, paceTxt, FEEL_LABEL, FEEL_ORDER, type Feel, type LineLog } from "@/lib/liveSets";
import { parseLine } from "@/lib/exerciseParser";
import { DemoHero } from "@/components/sessions/ExerciseDemo";
import { chargeColor } from "@/lib/ringColors";
import { sportIllustration } from "@/lib/sportPhoto";
import { haptic } from "@/lib/native";

const INK = CLR.ink;
const MONO = FONT.mono;
const DISPLAY = FONT.display;
const EASE = "cubic-bezier(.23,1,.32,1)";
const FR_DAYS = ["lun.", "mar.", "mer.", "jeu.", "ven.", "sam.", "dim."];
const FR_MONTHS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
type Progress = [number, number, number];

/** Jour de test proposé : dans `weeks` semaines, ramené au lundi. */
export function testDateIn(weeks: number, today: string): string {
  const d = new Date(`${addDaysIso(today, weeks * 7)}T12:00:00`);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}
const dateWords = (iso: string) => { const d = new Date(`${iso}T12:00:00`); return `${FR_DAYS[(d.getDay() + 6) % 7]} ${d.getDate()} ${FR_MONTHS[d.getMonth()]}`; };

/* ── Cadre : la page de l'onglet, la feuille claire du bas, la barre d'onglets de l'app dessous. ── */
/* ── Objectifs, construits depuis l'écran des heures (POC « Se projeter », 06/12, Gildas : « les écrans du POC sont
   meilleurs ») : la courbe des heures reste à l'écran, la ligne AVANT se raccourcit jusqu'à AUJ., le 🏆 prend le
   nom de l'objectif, glisse à sa date, puis la marge OPTIMAL se pose. Un seul composant pour les 4 temps : React le
   garde monté d'un écran à l'autre, ce qui laisse jouer les transitions. ── */
/* 06/12 soir (Gildas : « les courbes font petites vs prod ») : plus haute, plus pentue, pleine largeur. */
const CV = { W: 331, H: 214, base: 140, x0: 4, xe: 309, xz: 112, slope: 0.56 };
const xTro = (w: number | null) => !w ? 302 : CV.xz + (302 - CV.xz) * Math.min(1, Math.max(0.35, w / 16));
const yOf = (x: number) => CV.base - (x - CV.xz) * CV.slope;
const ANGLE = -Math.atan(CV.slope) * 180 / Math.PI;
const CV_TOP = { effort: 292, goal: 64, date: 64, traj: 150 } as const;
export type ObjStage = keyof typeof CV_TOP;
const weeksTo = (today: string, iso: string) => Math.max(1, Math.round((new Date(`${iso}T12:00:00`).getTime() - new Date(`${today}T12:00:00`).getTime()) / (7 * 864e5)));

/* La zone optimale de la trajectoire (POC hf-chat, 09/12) : elle part du début, AUJ. elle est au-dessus de sa ligne
   restée à plat (la sortie de route), puis la trajectoire prévue y revient. */
const yOpt = (x: number) => CV.base - (x - CV.x0) * (CV.base - yOf(302)) / (302 - CV.x0);
const AMBER = CLR.warn;
function TourCurve({ stage, weeks, date, name, inline = false, top, start = null }: { stage: ObjStage; weeks: number | null; date: string | null; name: string | null; inline?: boolean; top?: number | null; start?: string | null }) {
  /* Objectifs sans objectif choisi (POC) : la même ligne à plat que l'effort, AUJ. au bout. */
  /* 11/12 (POC « Version actuelle ») : à l'objectif, la ligne s'arrête déjà à AUJ., sans trophée tant qu'il n'est pas choisi. */
  const eff = stage === "effort";
  const [drawn, setDrawn] = useState(!eff);
  useEffect(() => { if (!eff) { setDrawn(true); return; } setDrawn(false); const t = window.setTimeout(() => setDrawn(true), 60); return () => clearTimeout(t); }, [eff]);
  const x = weeks && stage !== "goal" && !eff ? xTro(weeks) : 302;
  const on = !!name && !eff, traj = stage === "traj", ys = yOf(302);
  const xj = CV.xz + 90;
  const T = `transform .9s ${EASE}, opacity .6s`;
  return (
    <div aria-hidden style={inline ? { position: "relative", pointerEvents: "none", padding: "40px 0 0" } : { position: "absolute", left: 0, right: 0, top: 0, transform: `translateY(${top ?? CV_TOP[stage]}px)`, transition: `transform .9s ${EASE}`, pointerEvents: "none" }}>
      <svg viewBox={`0 0 ${CV.W} ${CV.H}`} width="100%" style={{ display: "block", overflow: "visible" }}>
        <defs>
          <linearGradient id="tcAv" gradientUnits="userSpaceOnUse" x1={CV.x0} x2={CV.xe} y1="0" y2="0"><stop offset="0" stopColor={CLR.info} stopOpacity=".5" /><stop offset="1" stopColor={CLR.accentLight} /></linearGradient>
          <radialGradient id="tcHl"><stop offset="0" stopColor={alpha(CLR.warnLight, 0.5)} /><stop offset="1" stopColor={alpha(CLR.warnLight, 0)} /></radialGradient>
        </defs>
        <g style={{ transformOrigin: `${CV.x0}px 0`, transform: `scaleX(${eff ? 1 : (CV.xz - CV.x0) / (CV.xe - CV.x0)})`, transition: T }}>
          <rect x={CV.x0} y={CV.base - 9} width={CV.xe - CV.x0} height={18} rx={9} fill="rgba(95,174,126,.13)" />
          <path d={`M${CV.x0} ${CV.base} L${CV.xe} ${CV.base}`} stroke={traj ? AMBER : "url(#tcAv)"} strokeWidth={3.6} strokeLinecap="round" fill="none"
            style={{ strokeDasharray: 310, strokeDashoffset: drawn ? 0 : 310, transition: "stroke-dashoffset 1.4s .35s cubic-bezier(.4,0,.2,1)" }} />
        </g>
        <text x={CV.x0 + 2} y={CV.base - 17} fontFamily="ui-monospace,Menlo" fontSize={10} fontWeight={700} letterSpacing={1.2} fill="rgba(255,255,255,.45)" style={{ opacity: traj ? 0 : 1, transition: "opacity .4s" }}>AVANT</text>
        {/* Trajectoire : la zone optimale depuis le début, l'écart à AUJ. (sortie de route), le retour prévu. */}
        <g style={{ opacity: traj ? 1 : 0, transition: "opacity .6s .2s" }}>
          <path d={`M${CV.x0} ${yOpt(CV.x0) - 9} L302 ${yOpt(302) - 9} L302 ${yOpt(302) + 9} L${CV.x0} ${yOpt(CV.x0) + 9}Z`} fill="rgba(95,191,134,.18)" stroke={alpha(CLR.successLight, 0.8)} strokeWidth={1.2} strokeDasharray="3 3" />
          {(() => { const lx = CV.xz + 96, a = Math.atan2(yOpt(302) - yOpt(CV.x0), 302 - CV.x0) * 180 / Math.PI; return (
            <text x={lx} y={yOpt(lx) - 13} transform={`rotate(${a} ${lx} ${yOpt(lx) - 13})`} fontFamily="ui-monospace,Menlo" fontSize={10} fontWeight={700} letterSpacing={1.2} fill={alpha(CLR.successLight, 0.9)}>OPTIMAL</text>); })()}
          <path d={`M${CV.xz} ${CV.base - 9} L${CV.xz} ${yOpt(CV.xz) + 9}`} fill="none" stroke={CLR.warnLight} strokeWidth={2} strokeDasharray="2 3" />
          <text x={CV.xz - 14} y={CV.base + 22} textAnchor="end" fontFamily="ui-monospace,Menlo" fontSize={9.5} fontWeight={700} letterSpacing={1} fill={CLR.warnLight}>SORTIE DE ROUTE</text>
          <path d={`M${CV.xz} ${CV.base} C ${CV.xz + 40} ${CV.base}, ${CV.xz + 55} ${yOpt(xj) + 4}, ${xj} ${yOpt(xj)}`} fill="none" stroke="#fff" strokeWidth={2.6} strokeDasharray="5 6" strokeLinecap="round"
            style={{ strokeDashoffset: traj ? 0 : 60, transition: "stroke-dashoffset 1.2s .6s" }} />
        </g>
        <g style={{ opacity: eff || traj || !name ? 0 : 1, transformOrigin: `${CV.xz}px ${CV.base}px`, transform: `scaleX(${(x - CV.xz) / (302 - CV.xz)})`, transition: T }}>
          <path d={`M${CV.xz} ${CV.base - 9} L302 ${ys - 9} L302 ${ys + 9} L${CV.xz} ${CV.base + 9}Z`} fill="rgba(95,174,126,.13)" style={{ opacity: traj ? 1 : 0, transition: "opacity .6s" }} />
          <path d={`M${CV.xz} ${CV.base} L302 ${ys}`} stroke="rgba(255,255,255,.55)" strokeWidth={1.6} strokeDasharray="4 5" fill="none" />
        </g>
        <text x={CV.xz + 40} y={yOf(CV.xz + 40) - 15} transform={`rotate(${ANGLE} ${CV.xz + 40} ${yOf(CV.xz + 40) - 15})`} fontFamily="ui-monospace,Menlo" fontSize={10} fontWeight={700} letterSpacing={1.2}
          fill={alpha(CLR.successLight, 0.85)} style={{ opacity: 0 }}>OPTIMAL</text>
        <g style={{ opacity: eff || !on ? 0 : 1, transform: `translate(${x}px,${yOf(x)}px)`, transition: T }}>
          <line x1={0} x2={0} y1={17} y2={CV.base + 44 - yOf(x)} stroke="rgba(255,255,255,.22)" strokeWidth={1.5} strokeDasharray="2 4" />
          <circle r={46} fill="url(#tcHl)" style={{ opacity: on ? 1 : 0, transition: "opacity .6s" }} />
          <rect data-tour-tro x={-15} y={-15} width={30} height={30} rx={8.5} fill={on ? CLR.accentStrong : "rgba(255,255,255,.06)"} stroke={on ? "none" : "rgba(255,255,255,.4)"} strokeDasharray="3 3"
            style={{ transformBox: "fill-box", transformOrigin: "center", transform: on ? "scale(1)" : "scale(.92)", transition: `transform .5s cubic-bezier(.34,1.4,.5,1), fill .3s` }} />
          <text y={5} textAnchor="middle" fontSize={14} fill="rgba(255,255,255,.6)">{on ? "🏆" : "?"}</text>
          <text x={15} y={-36} textAnchor="end" fontSize={12.5} fontWeight={800} fill="#fff">{on ? name : ""}</text>
          <text x={15} y={-23} textAnchor="end" fontFamily="ui-monospace,Menlo" fontSize={10} fontWeight={700} fill={CLR.warnLight} style={{ opacity: weeks && stage !== "goal" && !eff ? 1 : 0, transition: "opacity .6s" }}>
            {date ? dateWords(date).toUpperCase() : ""}
          </text>
        </g>
        <g style={{ transform: `translateX(${eff ? CV.xe : CV.xz}px)`, transition: T, opacity: eff && !drawn ? 0 : 1 }}>
          <line x1={0} x2={0} y1={20} y2={CV.base + 44} stroke="rgba(255,255,255,.4)" strokeWidth={1.5} />
          <text y={CV.base + 58} textAnchor="middle" fontFamily="ui-monospace,Menlo" fontSize={10.5} fontWeight={700} fill="#fff">AUJ.</text>
          {start && traj && <text y={CV.base + 22} x={14} fontFamily="ui-monospace,Menlo" fontSize={11} fontWeight={800} fill="#fff">{start}</text>}
          <circle cy={CV.base} r={13} fill={traj ? AMBER : CLR.accentLight} opacity={0.25} />
          <circle cy={CV.base} r={6.5} fill="#fff" stroke={traj ? AMBER : CLR.accentLight} strokeWidth={3} />
        </g>
      </svg>
      {/* Point d'accroche du zoom vers le Programme (lib/tabZoom, comme ProgressionCurve) : le point AUJ. */}
      {!eff && !inline && <div data-zoom="dot" style={{ position: "absolute", left: `${(CV.xz / CV.W) * 100}%`, top: `${(CV.base / CV.H) * 100}%`, width: 30, height: 30, transform: "translate(-50%,-50%)" }} />}
    </div>
  );
}

/** La trajectoire tracée (objectif nommé, date du test), pour le paiement. */
export function TrajectoryVisual({ today, goal, date }: { today: string; goal: string | null; date: string | null }) {
  return <TourCurve inline stage="traj" weeks={date ? weeksTo(today, date) : 16} date={date} name={goal} />;
}

/* Texte qui s'écrit (07/12 nuit, Gildas : « les textes qui s'écrivent c'est pas mal ») : lettre à lettre avec un
   curseur, le texte complet réservé dès le départ (pas de saut de mise en page), tout de suite si mouvement réduit. */
export function Typed({ text, start = true, speed = 26, delay = 0, onDone }: { text: string; start?: boolean; speed?: number; delay?: number; onDone?: () => void }) {
  const [n, setN] = useState(0);
  const doneRef = useRef(onDone); doneRef.current = onDone;
  useEffect(() => {
    if (!start) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) { setN(text.length); doneRef.current?.(); return; }
    let i = 0, iv = 0;
    const t = window.setTimeout(() => { iv = window.setInterval(() => { i++; setN(i); if (i >= text.length) { clearInterval(iv); doneRef.current?.(); } }, speed); }, delay);
    return () => { clearTimeout(t); clearInterval(iv); };
  }, [text, start, speed, delay]);
  return (
    <span style={{ position: "relative", display: "inline-block" }}>
      <span aria-hidden style={{ visibility: "hidden" }}>{text}</span>
      <span aria-hidden style={{ position: "absolute", inset: 0 }}>{text.slice(0, n)}{start && n < text.length && <span aria-hidden style={{ display: "inline-block", width: 2, height: "1em", marginLeft: 1, verticalAlign: "-0.12em", background: CLR.accentStrong }} />}</span>
      <span className="sr-only" style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>{text}</span>
    </span>
  );
}

/* Écran de génération (07/12 nuit) : le vrai générateur tourne pendant qu'on montre ses étapes. On attend au moins
   la fin des étapes et au plus 12 s (le programme se rattrape à la fin de l'onboarding s'il n'est pas prêt). */
export function TourGenerating({ steps, wait, onDone, progress }: { steps: string[]; wait: Promise<unknown> | null; onDone: () => void; progress: Progress }) {
  const [k, setK] = useState(0);
  const done = useRef(onDone); done.current = onDone;
  useEffect(() => {
    const ts = steps.map((_, i) => window.setTimeout(() => setK(i + 1), 650 * (i + 1)));
    const min = new Promise(r => window.setTimeout(r, 650 * steps.length + 450));
    const max = new Promise(r => window.setTimeout(r, 12000));
    let live = true;
    Promise.race([Promise.all([min, (wait ?? Promise.resolve()).catch(() => null)]), max]).then(() => { if (live) done.current(); });
    return () => { live = false; ts.forEach(clearTimeout); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <VecuFrame progress={progress}>
      <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", maxWidth: 400, width: "100%", margin: "0 auto" }}>
        <div style={{ fontFamily: MONO, fontSize: FS.xs, fontWeight: FW.bold, letterSpacing: LS.capsWide, textTransform: "uppercase", color: "rgba(255,255,255,.55)" }}>Programme</div>
        <h2 className="vc-rise" style={{ fontFamily: DISPLAY, fontSize: FS["6xl"], fontWeight: FW.black, letterSpacing: LS.tight, lineHeight: 1.1, margin: "12px 0 28px" }}>On construit ton programme.</h2>
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {steps.map((t, i) => {
            const ok = k > i, cur = k === i;
            return (
              <div key={t} style={{ display: "flex", alignItems: "center", gap: 12, opacity: ok || cur ? 1 : 0.35, transition: `opacity .4s ${EASE}` }}>
                <span aria-hidden style={{ width: 24, height: 24, borderRadius: RADIUS.control, flexShrink: 0, display: "grid", placeItems: "center", fontSize: FS.base, fontWeight: FW.black,
                  background: ok ? GRAD.cta : "transparent", border: ok ? "none" : "2px solid rgba(255,255,255,.3)", color: "#fff",
                  animation: cur ? "vcPulse 1s ease-in-out infinite" : undefined }}>{ok ? "✓" : ""}</span>
                <span style={{ fontSize: FS.xl, fontWeight: FW.bold, lineHeight: 1.35 }}><Typed text={t} start={ok || cur} speed={22} /></span>
              </div>
            );
          })}
        </div>
        <style>{`@keyframes vcPulse{0%,100%{opacity:.5}50%{opacity:1}}`}</style>
      </div>
    </VecuFrame>
  );
}

function CountUp({ to }: { to: number }) {
  const [v, setV] = useState(0);
  useEffect(() => {
    const t0 = performance.now(), id = window.setInterval(() => {
      const p = Math.min(1, (performance.now() - t0) / 1400); setV(Math.round(to * (1 - Math.pow(1 - p, 3))));
      if (p >= 1) clearInterval(id);
    }, 30);
    return () => clearInterval(id);
  }, [to]);
  return <>{v}</>;
}

export function ObjectivesTourScreen({ stage, today, sportWord, hours, stagLabel, reaction, sport, sexe, poidsKg, freq, days, goal, date, priority = null, priorityTag, priorityTagFor, priorityNames, startValue, onSkipGoal, onGoal, onDate, onNext, onBack, progress }: {
  priority?: MetricKey | MetricKey[] | null; priorityTag?: string; priorityTagFor?: (m: MetricKey) => string | undefined; priorityNames?: { names: string[]; tag: string }; onSkipGoal?: () => void;
  /* /o/ : sa vraie valeur au point AUJ. quand il choisit le test qu'il vient de faire. */
  startValue?: string | null;
  stage: ObjStage; today: string; sportWord: string; hours: number; stagLabel: string | null; reaction: string;
  sport: string | null; sexe: "homme" | "femme" | null; poidsKg: number | null; freq: number; days: number[];
  /** Objectif choisi : « metric:backSquat ». */
  goal: string | null; date: string | null;
  onGoal: (id: string) => void; onDate: (iso: string, weeks: number) => void; onNext: () => void; onBack?: () => void; progress: Progress;
}) {
  const g = goal ? { label: metricLabel(goal.replace(/^metric:/, "") as MetricKey) } : null;
  const eff = stage === "effort";
  const weeks = date ? weeksTo(today, date) : null;
  const h2: React.CSSProperties = { fontFamily: DISPLAY, fontWeight: FW.heavy, letterSpacing: LS.tighter, lineHeight: 1.1, margin: 0, textWrap: "balance" } as React.CSSProperties;
  /* La feuille d'Objectifs de la prod (DestinationSheet, 06/12 soir, Gildas : « le même bottom sheet ») : repliée,
     les 3 tests conseillés ; tirée (« tous les tests »), tout le catalogue du sport par qualité. */
  /* Feuille repliée à l'arrivée (07/12, Gildas), la 1re rangée de cartes visible ; tirée = tout le catalogue. */
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<MetricKey | null>(null);
  /* Bilan du lundi en plein écran (08/12, Gildas : « obj, puis bilan full screen ») : le bouton de la trajectoire
     l'ouvre, son bouton collé mène à la suite. */
  const [example, setExample] = useState<number | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  /* 11/12 (Gildas) : sur la trajectoire, le graphe centré verticalement entre le texte et le bouton. */
  const wrapRef = useRef<HTMLDivElement>(null), headRef = useRef<HTMLDivElement>(null);
  const [trajTop, setTrajTop] = useState<number | null>(null);
  useEffect(() => {
    if (stage !== "traj") { setTrajTop(null); return; }
    const fit = () => {
      const w = wrapRef.current, h = headRef.current;
      if (!w || !h) return;
      const head = h.offsetTop + h.offsetHeight, curveH = w.clientWidth * CV.H / CV.W, avail = w.clientHeight - head - 76;
      setTrajTop(Math.round(head + Math.max(8, (avail - curveH) / 2)));
    };
    const t = window.setTimeout(fit, 30);
    window.addEventListener("resize", fit);
    return () => { clearTimeout(t); window.removeEventListener("resize", fit); };
  }, [stage]);
  const [portal, setPortal] = useState(false);
  useEffect(() => setPortal(true), []);
  useEffect(() => { setOpen(false); setPicked(null); }, [stage]);
  /* Repliée : la feuille défile jusqu'aux cartes (recherche et filtres au-dessus, visibles une fois tirée). */
  /* Le clic sur une carte : elle s'entoure (état « suivi » de la prod), la feuille se replie, puis l'écran suivant. */
  /* 12/12 (Gildas : « la transition du POC est meilleure ») : comme le POC, la photo de la carte s'envole jusqu'au
     trophée au bout de la courbe, le trophée se remplit (🏆 + nom du test), puis la trajectoire. */
  const lastCard = useRef<HTMLElement | null>(null);
  const [trophy, setTrophy] = useState<string | null>(null);
  useEffect(() => { setTrophy(null); }, [stage]);
  const pickGoal = (metric: MetricKey) => {
    if (picked) return;
    setPicked(metric);
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const card = lastCard.current, tro = document.querySelector("[data-tour-tro]");
    const img = card?.querySelector("img")?.getAttribute("src");
    if (!reduce && card && tro && img) {
      const a = card.getBoundingClientRect(), z = tro.getBoundingClientRect();
      const fly = document.createElement("div");
      Object.assign(fly.style, { position: "fixed", zIndex: "2147483200", left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px`, height: `${a.height}px`, borderRadius: "22px",
        backgroundImage: `url(${img})`, backgroundSize: "cover", backgroundPosition: "center", boxShadow: "0 20px 50px rgba(0,0,0,.5)", pointerEvents: "none",
        transition: `left .8s ${EASE}, top .8s ${EASE}, width .8s ${EASE}, height .8s ${EASE}, border-radius .8s ${EASE}, opacity .8s ease` });
      document.body.appendChild(fly);
      window.setTimeout(() => { setOpen(false); }, 120);
      requestAnimationFrame(() => requestAnimationFrame(() => Object.assign(fly.style, { left: `${z.left}px`, top: `${z.top}px`, width: `${z.width}px`, height: `${z.height}px`, borderRadius: "9px", opacity: ".2" })));
      window.setTimeout(() => fly.remove(), 900);
    } else window.setTimeout(() => setOpen(false), 120);
    window.setTimeout(() => { setTrophy(metricLabel(metric)); haptic("success"); }, reduce ? 0 : 750);
    window.setTimeout(() => onGoal(`metric:${metric}`), reduce ? 300 : 1500);
  };
  /* Les vraies cartes de tests de l'onglet Objectifs (TestsPanel « objectives » dans ObjectivesHub, comme /conseils),
     sans lecture ni écriture (fixture vide) : taper un test puis « le tester » choisit l'objectif. */
  /* 12/12 (Gildas) : « Voir tous les tests », comme la liste complète des sports : tout le catalogue de son sport
     dans une feuille blanche ; un tap choisit, comme une carte. */
  const [all, setAll] = useState(false);
  const allTests = all && portal ? createPortal(
    <div role="dialog" aria-modal="true" aria-label="Tous les tests" onClick={() => setAll(false)}
      style={{ position: "fixed", inset: 0, zIndex: 2147483100, background: "rgba(0,0,0,.55)", display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
      <div onClick={e => e.stopPropagation()} className="vc-pop" style={{ width: "100%", maxWidth: 480, maxHeight: "86dvh", display: "flex", flexDirection: "column", overflow: "hidden", background: CLR.night, color: "#fff", borderRadius: "30px 30px 0 0", boxShadow: `${SHADOW.modal}, 0 0 0 1px rgba(255,255,255,.1)` }}>
        <div style={{ flexShrink: 0, display: "flex", justifyContent: "space-between", alignItems: "center", padding: "20px 24px 8px" }}>
          <b style={{ fontSize: FS["3xl"], fontWeight: FW.heavy }}>Tous les tests</b>
          <button type="button" onClick={() => setAll(false)} aria-label="Fermer" style={{ background: "none", border: 0, fontSize: FS["5xl"], lineHeight: 1, cursor: "pointer", color: "#fff", padding: 4 }}>×</button>
        </div>
        <div style={{ overflowY: "auto", padding: "4px 24px calc(24px + env(safe-area-inset-bottom, 0px))" }}>
          <ObjectivesHub initial={[]} sport={sport} sexe={sexe} poidsKg={poidsKg} persist={false} hideRail noFollow
            data={{ tests: [], results: [], strengthReps: [], sessions: [], wellness: [], freqTarget: freq }}>
            {api => <TestsPanel light onDarkPage layout="objectives" ownerId="" subject={{ subjectUserId: "" }} fixture={{ merged: [], results: [] }} sport={sport} sexe={sexe} poidsKg={poidsKg}
              objectives={{ ...api, isFollowed: m => m === picked, onCardPick: m => { setAll(false); pickGoal(m); }, onPlan: m => { setAll(false); pickGoal(m); }, planTest: m => <Defer run={() => { setAll(false); pickGoal(m); }} /> }} />}
          </ObjectivesHub>
        </div>
      </div>
    </div>, document.body) : null;
  const sheetBody = stage === "goal"
    ? <div onPointerDownCapture={e => { lastCard.current = (e.target as HTMLElement).closest("[role=listitem]"); }}><ObjectivesHub initial={[]} sport={sport} sexe={sexe} poidsKg={poidsKg} persist={false} hideRail noFollow
        data={{ tests: [], results: [], strengthReps: [], sessions: [], wellness: [], freqTarget: freq }}>
        {api => <TestsPanel onlyTop onSkipTop={onSkipGoal} topCard={{ w: 228, h: 232, vivid: true }} topPriority={priority} topPriorityTag={priorityTag} topPriorityTagFor={priorityTagFor} topPriorityNames={priorityNames} light layout="objectives" ownerId="" subject={{ subjectUserId: "" }} fixture={{ merged: [], results: [] }}
          sport={sport} sexe={sexe} poidsKg={poidsKg} onDarkPage
          objectives={{ ...api, isFollowed: m => m === picked, onCardPick: pickGoal, onPlan: pickGoal, planTest: m => <Defer run={() => pickGoal(m)} /> }} />}
      </ObjectivesHub></div>
    : <DatePick key="date" today={today} onPick={onDate} />;
  const chrome = portal && !eff ? createPortal(<>
    {stage === "date" && (
      <DestinationSheet key={stage} narrow open={open} onOpenChange={setOpen} light label="Tes objectifs" scrollerRef={scroller} more="ta date"
        collapsedH="calc(260px + env(safe-area-inset-bottom,0px))" title="Tu le testes quand ?" sub={g?.label ?? ""}>
        {sheetBody}
      </DestinationSheet>
    )}
    {example != null && <BilanFull today={today} days={days} sport={sport} startAt={example} cta="Construire mon programme" onCta={() => { setExample(null); onNext(); }} onClose={() => setExample(null)} />}
  </>, document.body) : null;
  return (
    <VecuFrame onBack={onBack} progress={progress} glow noScroll sheet={chrome}>
      <div ref={wrapRef} style={{ position: "relative", flex: 1, display: "flex", flexDirection: "column", maxWidth: 400, width: "100%", margin: "0 auto", paddingBottom: stage === "traj" ? "calc(12px + env(safe-area-inset-bottom, 0px))" : 0 }}>
        {/* Les deux en-têtes restent montés et se fondent l'un dans l'autre (POC) : la courbe, elle, ne bouge pas de place. */}
        <div ref={headRef} style={{ position: "relative", minHeight: 96 }}>
          <div style={{ position: "absolute", inset: 0, opacity: eff ? 1 : 0, transform: eff ? "none" : "translateY(-14px)", transition: `opacity .45s, transform .6s ${EASE}`, pointerEvents: "none" }}>
            <div className="vc-rise" style={{ fontFamily: MONO, fontSize: FS.xs, fontWeight: FW.bold, letterSpacing: LS.capsWide, textTransform: "uppercase", color: CLR.accentPale, marginTop: 6 }}>Ton effort en {sportWord}</div>
            <div className="vc-rise" style={{ fontFamily: DISPLAY, fontSize: FS.d5, fontWeight: FW.heavy, lineHeight: 0.9, letterSpacing: "-0.05em", fontVariantNumeric: "tabular-nums", marginTop: 12, animationDelay: ".1s",
              background: `linear-gradient(90deg,${CLR.accentPale},#ff5a14)`, WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" }}>
              <CountUp to={hours} /> h
            </div>
            <h2 className="vc-rise" style={{ ...h2, fontSize: FS["4xl"], fontWeight: FW.bold, marginTop: 8, animationDelay: ".25s" }}>
              {stagLabel ? `d'entraînement depuis ${stagLabel}. Toujours le même niveau.` : "investies ces 3 derniers mois."}
            </h2>
          </div>
          <div style={{ opacity: eff ? 0 : 1, transform: eff ? "translateY(14px)" : "none", transition: `opacity .5s .25s, transform .7s .25s ${EASE}` }}>
            {/* 11/12 (POC « Version actuelle ») : la trajectoire s'annonce comme une bonne nouvelle. */}
            <div key={stage === "traj" ? "kt" : "kp"} className={eff ? undefined : "vc-rise"} style={{ fontFamily: MONO, fontSize: FS.xs, fontWeight: FW.bold, letterSpacing: LS.capsWide, textTransform: "uppercase", color: "rgba(255,255,255,.55)", marginTop: 6 }}>{stage === "traj" ? "Bonne nouvelle" : "Objectifs"}</div>
            <h2 key={stage === "traj" ? "t" : "p"} className={eff ? undefined : "vc-rise"} style={{ ...h2, fontSize: FS["6xl"], marginTop: 12 }}>{stage === "traj" ? "Ta progression redémarre aujourd'hui." : stage === "goal" ? "Choisis ce que tu veux faire progresser." : "Ta progression"}</h2>
            {stage === "traj" && <p className="vc-rise" style={{ fontSize: FS.lg, lineHeight: 1.45, color: "rgba(255,255,255,.72)", margin: "10px 0 0", animationDelay: ".2s" }}>Ton plateau, c&apos;est une sortie de route. Chaque séance dans ta zone t&apos;y ramène.</p>}
          </div>
        </div>
        <TourCurve stage={stage} weeks={weeks} date={date} name={g?.label ?? trophy} top={trajTop} start={startValue ?? null} />
        <div style={{ flex: 1 }} />
        {eff && <>
          <p className="vc-rise" style={{ fontSize: FS.xl, lineHeight: 1.45, color: "rgba(255,255,255,.72)", margin: "0 0 20px", animationDelay: "2.1s" }}>{reaction}</p>
          <div className="vc-rise" style={{ animationDelay: "2.4s", paddingBottom: "calc(8px + env(safe-area-inset-bottom, 0px))" }}><Pill onClick={onNext}>Changer ça</Pill></div>
        </>}
        {/* 11/12 (POC « Version actuelle ») : les cartes de tests sur la page, sans feuille ; « Passer » en lien. */}
        {stage === "goal" && (
          <div className="vc-rise" style={{ position: "relative", zIndex: 2, animationDelay: ".5s", paddingBottom: "calc(8px + env(safe-area-inset-bottom, 0px))" }}>
            {sheetBody}
            {/* 12/12 : « Choisir plus tard » = dernière carte du carrousel (façon Opal) ; ici, le catalogue complet. */}
            <button type="button" onClick={() => setAll(true)} style={{ display: "block", margin: "14px auto 0", background: "none", border: 0, padding: 6, color: "rgba(255,255,255,.7)", fontSize: FS.sm, fontWeight: FW.bold, textDecoration: "underline", cursor: "pointer", fontFamily: "inherit" }}>Voir tous les tests</button>
            {allTests}
          </div>
        )}
        {stage === "traj" && <div className="vc-rise" style={{ animationDelay: "2.2s" }}><Pill onClick={onNext}>Relancer ma progression</Pill></div>}
      </div>
    </VecuFrame>
  );
}

/* Date du test : un seul sélecteur de date (06/12 soir, Gildas), puis la valider. */
function DatePick({ today, onPick }: { today: string; onPick: (iso: string, weeks: number) => void }) {
  const [d, setD] = useState<string>(testDateIn(12, today));
  return (
    <div className="vc-rise" style={{ animationDelay: ".12s" }}>
      <label style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, border: `1.5px solid ${INK}`, borderRadius: RADIUS.block, padding: "12px 14px", background: "#fff", fontSize: FS.lg, fontWeight: FW.bold }}>
        <span>🗓️ {dateWords(d)}</span>
        <input type="date" value={d} min={addDaysIso(today, 14)} aria-label="Date du test"
          onChange={e => { const v = e.target.value; if (v && v > today) setD(v); }}
          style={{ border: 0, fontSize: FS.xl, fontWeight: FW.bold, color: INK, background: "transparent", fontFamily: "inherit" }} />
      </label>
      <div style={{ marginTop: 12 }}><Pill onClick={() => onPick(d, weeksTo(today, d))}>C&apos;est ma date</Pill></div>
    </div>
  );
}

function Defer({ run }: { run: () => void }) { useEffect(() => { run(); }, []); return null; } // eslint-disable-line react-hooks/exhaustive-deps

/* Le bilan du lundi en plein écran (06/12 soir, Gildas : « le vrai bilan ») : BilanCarousel de l'app, sur un bilan
   d'exemple calculé par le vrai moteur (lib/bilanExample), qu'on swipe ; un bouton collé en bas passe à la suite. */
export function BilanFull({ today, days, sport, cta, onCta, onClose, startAt = 0 }: { today: string; days: number[]; sport: string | null; cta: string; onCta: () => void; onClose: () => void; startAt?: number }) {
  const bilan = useMemo(() => exampleBilan(today, days), [today, days]);
  return (
    <BilanCarousel userId="" kind="week" anchor={bilan.period.start} today={today} source="home_card" preset={{ bilan, sport }} onClose={onClose} startAt={startAt}
      footer={<><div style={{ textAlign: "center", fontSize: FS.sm, color: "rgba(255,255,255,.55)", marginBottom: 8 }}>Exemple · swipe pour voir la suite</div><Pill onClick={onCta}>{cta}</Pill></>} />
  );
}

/* Ses 7 prochains jours, depuis le VRAI programme généré : comme l'assignation de l'onboarding (acclimatation), les
   séances de S1 des jours restants de cette semaine, allégées, puis S1 à partir de lundi ; un lundi, S1 entière. */
const DAY_KEYS = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];

/* Programme (08/12 soir, Gildas : « pas besoin de montrer le prog, juste le brief du sheet suffit ») : le résumé de
   la feuille Programme de prod (ProgramPreview) et, dessous, les noms de ses séances des 7 prochains jours. */
/* Essaim de la construction (12/12, Gildas : « joue plutôt sur l'essaim ») : les points de l'anneau (bleu récup,
   orange charge) tournent autour du centre, se resserrent et s'allument à chaque facteur validé, puis sont aspirés
   en spirale au centre (merge) et s'éclatent : le programme apparaît. */
function BuildSwarm({ f, merge }: { f: number; merge: boolean }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const live = useRef({ f, mergeAt: null as number | null });
  live.current.f = f;
  if (merge && live.current.mergeAt == null) live.current.mergeAt = performance.now();
  useEffect(() => {
    const c = cv.current; if (!c) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const N = 72, born = performance.now();
    const P = Array.from({ length: N }, (_, i) => ({ a: (i / N) * 2 * Math.PI, sd: Math.random(), ty: i & 1, r: 0 }));
    let raf = 0, last = born, ff = 0;
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      const g = c.getContext("2d"), dpr = Math.min(2, window.devicePixelRatio || 1), w = c.clientWidth, h = c.clientHeight;
      if (g && w) {
        if (c.width !== Math.round(w * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
        g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
        const L = live.current, cx = w / 2, cy = h / 2, t = reduce ? 0 : now / 1000;
        ff += (L.f - ff) * Math.min(1, dt * 3);
        const me = L.mergeAt != null && !reduce ? (now - L.mergeAt) / 1000 : -1;
        const arrive = reduce ? 1 : Math.min(1, (now - born) / 1100);
        P.forEach(q => {
          q.a += dt * (0.35 + 0.5 * q.sd) * (1 + 0.8 * ff) * (q.ty ? 1 : -1) * 0.6;
          const R = (64 - 14 * ff) + Math.sin(t * (1.4 + q.sd) + 7 * q.sd) * (8 + 6 * q.sd) + (q.ty ? 6 : -6);
          if (!q.r) q.r = reduce ? R : R + 90 + 80 * q.sd;
          q.r += (R - q.r) * Math.min(1, dt * (arrive < 1 ? 2.4 : 4));
          let x = cx + q.r * Math.cos(q.a), y = cy + q.r * Math.sin(q.a), al = (0.35 + 0.55 * ff * (0.6 + 0.4 * q.sd)) * Math.min(1, arrive * 1.4);
          let sz = 1.8 + 1.4 * q.sd + 0.8 * ff;
          if (me >= 0) {
            const inK = Math.min(1, me / 0.55), ease = 1 - Math.pow(1 - inK, 3), sp = q.a + me * 9;
            const out = Math.max(0, (me - 0.55) / 0.5), burst = out * (120 + 90 * q.sd);
            const rr = q.r * (1 - ease) + burst;
            x = cx + rr * Math.cos(sp); y = cy + rr * Math.sin(sp);
            al *= 1 - Math.min(1, out * 1.2); sz *= 1 + 0.6 * ease;
          }
          if (q.ty && ff > 0.3) { g.beginPath(); g.arc(x, y, sz * 2.6, 0, 2 * Math.PI); g.fillStyle = `rgba(255,120,40,${(0.16 * ff * al).toFixed(3)})`; g.fill(); }
          g.beginPath(); g.arc(x, y, sz, 0, 2 * Math.PI);
          g.fillStyle = q.ty ? `rgba(246,128,64,${al.toFixed(2)})` : `rgba(128,184,204,${al.toFixed(2)})`; g.fill();
        });
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={cv} aria-hidden style={{ position: "absolute", left: "50%", top: "50%", width: 360, height: 360, transform: "translate(-50%,-50%)", pointerEvents: "none" }} />;
}
export function ProgramTourScreen({ today, days, sport, goal, template, wait, accent, from = null, onNext, onBack, progress }: {
  /* /p/ (11/12 soir) : le programme claimé, point de départ de la version sur mesure. */
  from?: string | null;
  today: string; days: number[]; sport: string; emoji: string; goal: string | null; testDate: string | null; template: ProgramTemplate | null;
  /* La génération en cours (POC hf-chat, 09/12 : la construction se voit sur l'écran du Programme, plus d'écran à part). */
  wait?: Promise<unknown> | null; accent?: string | null;
  onNext: () => void; onBack?: () => void; progress: Progress;
}) {
  /* Une ligne par jour d'entraînement (lundi d'abord), le nom de la séance du générateur ce jour-là. */
  const weekList = useMemo(() => {
    const ds = (days.length ? days : [0, 2, 4]).slice().sort((x, y) => x - y), plan = dayPlan(ds), w = template?.weeks[0];
    return ds.slice(0, 5).map((d, j) => {
      const sess = (w?.[DAY_KEYS[d]] ?? []).find(x => x.type !== "test" && x.target_difficulty > 0);
      return { d, name: sess ? sess.name.split(" — ")[0] : `Séance ${j + 1}`, hard: plan[d] !== "legere" };
    });
  }, [days, template]);
  const n = days.length || 3;
  const rows: [string, string][] = [
    ...(from ? [["Point de départ", from] as [string, string]] : []),
    ["Objectif", goal ?? accent ?? "Ta progression"],
    ["Périodisation", goal ? "Par blocs, jusqu'au test" : "Par blocs de 3 semaines"],
    ["Accent", accent ?? sport],
    ["Semaine", `${n} séance${n > 1 ? "s" : ""}, sur tes jours`],
  ];
  /* Chaque ligne se remplit puis se coche ; prêt quand les lignes sont faites ET le programme généré (≤ 12 s). */
  const [k, setK] = useState(wait === undefined ? rows.length * 2 : 0);
  const [ready, setReady] = useState(wait === undefined);
  const [merge, setMerge] = useState(false);
  useEffect(() => {
    if (wait === undefined) return;
    const ts: number[] = [];
    rows.forEach((_, i) => { ts.push(window.setTimeout(() => setK(i * 2 + 1), 300 + i * 850), window.setTimeout(() => setK(i * 2 + 2), 300 + i * 850 + 700)); });
    ts.push(window.setTimeout(() => setMerge(true), 300 + rows.length * 850 + 250));
    const min = new Promise(r => window.setTimeout(r, 300 + rows.length * 850 + 1050));
    const max = new Promise(r => window.setTimeout(r, 12000));
    let live = true;
    Promise.race([Promise.all([min, (wait ?? Promise.resolve()).catch(() => null)]), max]).then(() => { if (live) setReady(true); });
    return () => { live = false; ts.forEach(clearTimeout); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const kick: React.CSSProperties = { fontFamily: MONO, fontSize: FS.xs, fontWeight: FW.bold, letterSpacing: LS.capsWide, textTransform: "uppercase", color: "rgba(255,255,255,.55)" };
  /* 11/12 (POC « Version actuelle ») : prêt, la semaine en barres du Planning (PlanningCurveTap « band ») ; la zone de
     sa 1re séance bouge au rythme d'une forme qui change, puis « Activer le suivi de ma forme » mène à l'heure de demain. */
  /* 11/12 soir (Gildas) : le bouton mène droit au point forme ; l'heure de demain se pose après le bilan. */
  return (
    <VecuFrame onBack={onBack} progress={progress} noScroll foot={<div style={{ opacity: ready ? 1 : 0, pointerEvents: ready ? "auto" : "none", transition: "opacity .4s .6s" }}><Pill onClick={onNext}>Faire mon point forme</Pill></div>}>
      <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", maxWidth: 460, width: "100%", margin: "0 auto" }}>
        <h2 key={ready ? "r" : "b"} className="vc-rise" style={{ fontFamily: DISPLAY, fontSize: FS["5xl"], fontWeight: FW.heavy, letterSpacing: LS.tighter, lineHeight: 1.15, margin: "6px 0 0", textWrap: "balance" } as React.CSSProperties}>
          {ready ? "Ton programme te garde sur ta trajectoire." : "On construit ton programme."}
        </h2>
        {ready && <p className="vc-rise" style={{ fontSize: FS.lg, lineHeight: 1.45, color: "rgba(255,255,255,.72)", margin: "10px 0 0", animationDelay: ".15s" }}>Chaque jour, la charge s&apos;adapte à ton niveau de forme.</p>}
        {!ready ? (
          /* 12/12 (Gildas : « j'aime pas les jauges ») : ses facteurs tournent en orbite autour d'un noyau aux couleurs
             de l'app, se valident un à un, puis se rejoignent au centre : le programme apparaît. */
          <div aria-live="polite" style={{ flex: 1, minHeight: 300, position: "relative" }}>
            <style>{`@keyframes tbSpin{to{transform:rotate(360deg)}}@keyframes tbSpinR{to{transform:rotate(-360deg)}}
              @media (prefers-reduced-motion: reduce){.tb-spin,.tb-spinr{animation:none!important}}`}</style>
            <div className="tb-spin" style={{ position: "absolute", zIndex: 1, left: "50%", top: "50%", width: 0, height: 0, transformOrigin: "0 0", animation: "tbSpin 14s linear infinite" }}>
              {rows.map(([key, val], i) => {
                const a = (i / rows.length) * 2 * Math.PI - Math.PI / 2, R = 118;
                const x = merge ? 0 : Math.cos(a) * R, y = merge ? 0 : Math.sin(a) * R;
                const on = k >= i * 2 + 1, ok = k >= i * 2 + 2;
                return (
                  <div key={key} style={{ position: "absolute", left: x, top: y, width: 0, height: 0,
                    transition: `left .7s ${EASE}, top .7s ${EASE}, opacity .5s ${merge ? ".25s" : "0s"}`, opacity: merge ? 0 : 1 }}>
                    <div className="tb-spinr" style={{ position: "absolute", left: 0, top: 0, width: 0, height: 0, transformOrigin: "0 0", animation: "tbSpinR 14s linear infinite" }}>
                      <div style={{ transform: `translate(-50%,-50%) scale(${merge ? 0.4 : on ? 1 : 0.88})`, transition: `transform .6s ${EASE}, background-color .3s, border-color .3s, opacity .3s`,
                        width: 118, padding: "9px 10px", borderRadius: RADIUS.block, textAlign: "center", opacity: on ? 1 : 0.45,
                        background: ok ? alpha(CLR.accentStrong, 0.2) : "rgba(255,255,255,.06)", border: `1.5px solid ${ok ? alpha(CLR.accentLight, 0.75) : "rgba(255,255,255,.12)"}`,
                        boxShadow: ok ? `0 6px 22px ${alpha(CLR.accentStrong, 0.35)}` : "none" }}>
                        <div style={{ ...kick, fontSize: FS["2xs"], color: ok ? CLR.accentPale : "rgba(255,255,255,.55)" }}>{ok ? "✓ " : ""}{key}</div>
                        <div style={{ marginTop: 3, fontSize: FS.sm, fontWeight: FW.heavy, lineHeight: 1.2, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" } as React.CSSProperties}>{val}</div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            <BuildSwarm f={rows.length ? Math.floor(k / 2) / rows.length : 1} merge={merge} />
          </div>
        ) : (
          /* 12/12 (Gildas : « trop proche du titre ») : la semaine centrée entre le titre et le bouton. */
          <div className="vc-rise" style={{ animationDelay: ".3s", flex: 1, minHeight: 0, display: "flex", flexDirection: "column", justifyContent: "center", paddingBottom: 12 }}>
            <FormeWeek days={days} />
            {/* 11/12 soir (Gildas) : la liste colle aux barres, mêmes jours, Dure/Légère comme la barre du jour. */}
            <div style={{ marginTop: 14, display: "flex", flexDirection: "column", gap: 6 }}>
              {weekList.map((x, j) => (
                <div key={x.d} className="vc-rise" style={{ display: "grid", gridTemplateColumns: "42px 1fr auto", alignItems: "center", padding: "11px 14px", borderRadius: RADIUS.control, background: "rgba(255,255,255,.06)", animationDelay: `${0.9 + j * 0.08}s` }}>
                  <span style={{ fontFamily: MONO, fontSize: FS.xs, fontWeight: FW.bold, color: CLR.accentPale, textTransform: "uppercase" }}>{DAY_KEYS[x.d]}</span>
                  <b style={{ minWidth: 0, fontSize: FS.md, fontWeight: FW.bold, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{x.name}</b>
                  <span style={{ fontFamily: MONO, fontSize: FS["2xs"], fontWeight: FW.bold, letterSpacing: LS.wide, textTransform: "uppercase", color: "rgba(255,255,255,.55)" }}>{x.hard ? "Dure" : "Légère"}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </VecuFrame>
  );
}

/* La semaine en barres du Planning (POC « Version actuelle », 11/12) : la zone de sa 1re séance suit une forme qui
   change (nuit courte, normale, grande forme), avec le pourquoi dessous. */
const FCYC: { pct: number; shift: number; why: string }[] = [
  { pct: -10, shift: -1, why: "Nuit courte : la charge s'allège." },
  { pct: 0, shift: 0, why: "Forme normale : la séance suit ton plan." },
  { pct: 5, shift: 1, why: "Grande forme : la séance monte d'un cran." },
];
function FormeWeek({ days }: { days: number[] }) {
  /* POC « Version actuelle » : barres Dure/Légère avec leur zone ; une séance à la fois bouge au rythme d'une forme
     qui change (nuit courte, normale, grande forme), le pourquoi dessous. */
  const reduced = useReducedMotion();
  const plan = dayPlan(days.length ? days : [0, 2, 4]);
  const cols = Object.keys(plan).map(Number).sort((a, b) => a - b);
  const [k, setK] = useState(-1);
  useEffect(() => {
    if (reduced) { setK(0); return; }
    const t0 = window.setTimeout(() => setK(0), 900), t = window.setInterval(() => setK(x => x + 1), 2200);
    return () => { clearTimeout(t0); clearInterval(t); };
  }, [reduced]);
  const act = k >= 0 ? cols[k % cols.length] : -1, f = k >= 0 ? FCYC[k % FCYC.length] : null;
  const L = ["L", "M", "M", "J", "V", "S", "D"];
  const tag = (n: number) => n > 0 ? `+${n} %` : n < 0 ? `−${Math.abs(n)} %` : "0 %";
  return (
    <div style={{ marginTop: 18 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7,minmax(0,1fr))", gap: 8, height: 150, alignItems: "end", marginBottom: 26 }}>
        {L.map((l, i) => {
          const t = plan[i], nom = t === "dure" ? 92 : t === "legere" ? 54 : 0, z = t === "dure" ? [78, 108] : [42, 66];
          const on = i === act && f, h = on ? Math.round(nom * (1 + f!.pct / 100 * (f!.pct < 0 ? 1.4 : 1.6))) : nom;
          return (
            <div key={i} style={{ position: "relative", height: "100%", display: "flex", flexDirection: "column", justifyContent: "flex-end", alignItems: "center" }}>
              {t && <div style={{ position: "absolute", left: -2, right: -2, bottom: z[0], height: z[1] - z[0], borderRadius: RADIUS.chip, background: "rgba(95,191,134,.18)", border: "1.2px dashed rgba(126,226,160,.85)" }} />}
              <div className="vc-grow" style={{ position: "relative", width: "100%", height: t ? h : 8, borderRadius: RADIUS.chip, transformOrigin: "bottom", animationDelay: `${0.2 + i * 0.07}s`,
                background: !t ? "rgba(255,255,255,.1)" : on && f!.pct > 0 ? "linear-gradient(0deg,#2f5d8a,#4f9e94 45%,#5fae7e 75%,#d6a24a)" : "linear-gradient(0deg,#2f5d8a,#3f7f9a 35%,#4f9e94 70%,#5fae7e)",
                boxShadow: on ? "0 0 0 2px #fff" : "none", transition: `height .7s ${EASE}, box-shadow .3s` }} />
              {t && <span style={{ position: "absolute", left: "50%", bottom: h + 8, transform: `translate(-50%,${on ? 0 : 6}px)`, opacity: on ? 1 : 0, whiteSpace: "nowrap", fontFamily: MONO, fontSize: FS.xs, fontWeight: FW.heavy, padding: "5px 7px", borderRadius: RADIUS.pill, background: "#fff",
                color: f && f.pct < 0 ? CLR.accentStrong : f && f.pct > 0 ? CLR.successDeep : CLR.ink, transition: `opacity .3s, transform .4s ${EASE}, bottom .7s ${EASE}` }}>{on ? tag(f!.pct) : ""}</span>}
              <em style={{ position: "absolute", bottom: -20, fontFamily: MONO, fontSize: FS.xs, fontStyle: "normal", fontWeight: FW.bold, color: "rgba(255,255,255,.55)" }}>{l}</em>
            </div>
          );
        })}
      </div>
      <div aria-live="polite" style={{ minHeight: 18, fontSize: FS.base, color: CLR.accentPale, textAlign: "center" }}>{f?.why ?? ""}</div>
    </div>
  );
}

/* ── Gabarit des questions d'avant la frustration (09/12, Gildas : « pas de cohérence graphique entre les écrans » ;
   le modèle des jours est « bon et simple ») : rubrique, titre, sous-titre qui s'écrit (la réaction à son choix
   remplace la consigne, le temps de la lire), illustration, choix en bas, « Continuer ». Jamais « Touche pour
   continuer ». ── */
export function TourQuestion({ kicker, title, sub, say, illus, children, canNext, onNext, onBack, progress, cta = "Continuer" }: {
  kicker: string; title: string; sub: string; say?: string | null; illus?: React.ReactNode; children: React.ReactNode;
  /* 12/12 (Gildas : « trouve mieux pour tous les continuer ») : un bouton qui dit ce qu'il valide. */
  cta?: string; canNext: boolean; onNext: () => void; onBack?: () => void; progress: Progress;
}) {
  return (
    <VecuFrame onBack={onBack} progress={progress} foot={<Pill disabled={!canNext} onClick={onNext}>{cta}</Pill>}>
      <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 18, maxWidth: 560, width: "100%", margin: "0 auto" }}>
        <div style={{ marginTop: 8 }}>
          <div style={{ fontFamily: MONO, fontSize: FS.xs, fontWeight: FW.bold, letterSpacing: LS.capsWide, textTransform: "uppercase", color: "rgba(255,255,255,.55)" }}>{kicker}</div>
          <h2 key={title} className="vc-rise" style={{ margin: "6px 0 0", fontFamily: DISPLAY, fontSize: FS["6xl"], fontWeight: FW.heavy, letterSpacing: LS.tighter, lineHeight: 1.1, textWrap: "balance" } as React.CSSProperties}>{title}</h2>
          <div style={{ minHeight: 44, marginTop: 8, fontSize: FS.xl, lineHeight: 1.4, color: say ? "#fff" : "rgba(255,255,255,.7)", fontWeight: say ? FW.semibold : FW.semibold }}>
            {say ? <Typed key={say} text={say} speed={18} /> : sub}
          </div>
        </div>
        <div style={{ flex: 1, minHeight: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>{illus}</div>
        <div>{children}</div>
      </div>
    </VecuFrame>
  );
}

/* ── Fil de conversation (09/12/2026, POC Xj5bDDG2 hf-chat ; 10/12, Gildas : « plus proche d'Opal », vidéo d'Opal) :
   tout s'écrit, la question comme la réaction, à la même taille ; les choix n'arrivent qu'une fois la question écrite ;
   sa réponse s'affiche en vert dans le fil ; la réaction s'écrit, une pause, puis la question suivante. Les échanges
   passés remontent et s'estompent. Ton « ingénieur de course ». Le même composant sert à toutes les questions d'avant
   la frustration (et au prénom / à l'email) : React le garde monté d'un écran à l'autre. ── */
export type FeedPast = { q: string; a?: string | null; say?: string | null };
const FEED_SPEED = 30;
const feedText: React.CSSProperties = { fontSize: FS["2xl"], fontWeight: FW.semibold, lineHeight: 1.4, margin: 0 };
export function TourFeed({ past, q, a = null, say, onSaid, sayIllus, children, cta, onBack, progress, pulse = 0 }: {
  past: FeedPast[]; q: string;
  /* Sa réponse, écrite en vert sous la question. */
  a?: string | null;
  /* null tant qu'il n'a pas répondu ; "" = réponse sans réaction (on enchaîne vite). */
  say: string | null; onSaid?: () => void; sayIllus?: React.ReactNode;
  children?: React.ReactNode; cta?: React.ReactNode; onBack?: () => void; progress: Progress; pulse?: number;
}) {
  const [reduced, setReduced] = useState(false);
  useEffect(() => { setReduced(!!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches); }, []);
  /* L'anneau du haut (celui du présignup, en petit, dans sa zone) réagit à chaque réponse. */
  const [bump, setBump] = useState(false);
  useEffect(() => { if (!pulse || reduced) return; setBump(true); const t = window.setTimeout(() => setBump(false), 260); return () => clearTimeout(t); }, [pulse, reduced]);
  const fade = "linear-gradient(to bottom, transparent 0, #000 90px)";
  return (
    <VecuFrame onBack={onBack} progress={progress} noScroll>
      <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", maxWidth: 460, width: "100%", margin: "0 auto" }}>
        <div aria-hidden style={{ width: 128, margin: "2px auto 0", flexShrink: 0, transform: bump ? "scale(1.06)" : "none", transition: `transform .26s ${EASE}` }}>
          <DecisionRing readOnly onChange={() => {}} fluid ambient hideLegend hideHint bare value={6} zoneLow={5} zoneHigh={7} glow={CLR.successDeep} />
        </div>
        <FeedTurn key={`${past.length}:${q}`} past={past} q={q} a={a} say={say} onSaid={onSaid} sayIllus={sayIllus} cta={cta} fade={fade}>{children}</FeedTurn>
      </div>
    </VecuFrame>
  );
}
function FeedLines({ p }: { p: FeedPast }) {
  return <>
    {p.q && <p style={feedText}>{p.q}</p>}
    {p.a && <p style={{ ...feedText, color: CLR.successLight, marginTop: 10 }}>{p.a}</p>}
    {p.say && <p style={{ ...feedText, marginTop: 10 }}>{p.say}</p>}
  </>;
}
function FeedTurn({ past, q, a, say, onSaid, sayIllus, cta, fade, children }: { past: FeedPast[]; q: string; a: string | null; say: string | null; onSaid?: () => void; sayIllus?: React.ReactNode; cta?: React.ReactNode; fade: string; children?: React.ReactNode }) {
  const [qDone, setQDone] = useState(!q);
  const saidRef = useRef(onSaid); saidRef.current = onSaid;
  /* Réponse sans réaction : on enchaîne vite. */
  useEffect(() => { if (say !== "") return; const t = window.setTimeout(() => saidRef.current?.(), 450); return () => clearTimeout(t); }, [say]);
  /* 12/12 (Gildas : « passe trop vite ») : le temps de lecture suit la longueur de la réaction (1,1 s pour une
     phrase courte, jusqu'à 3,2 s pour la plus longue). */
  const sayDone = () => { window.setTimeout(() => saidRef.current?.(), Math.min(3200, Math.max(1100, (say?.length ?? 0) * 22))); };
  const answered = say != null;
  /* 12/12 (Gildas) : le fil se remonte au doigt. Collé en bas tant qu'il ne remonte pas lire. */
  const box = useRef<HTMLDivElement>(null), inner = useRef<HTMLDivElement>(null), pinned = useRef(true);
  useEffect(() => {
    const b = box.current, i = inner.current; if (!b || !i) return;
    b.scrollTop = b.scrollHeight;
    const ro = new ResizeObserver(() => { if (pinned.current) b.scrollTop = b.scrollHeight; });
    ro.observe(i); return () => ro.disconnect();
  }, []);
  return <>
    <div ref={box} onScroll={e => { const b = e.currentTarget; pinned.current = b.scrollHeight - b.scrollTop - b.clientHeight < 24; }}
      style={{ flex: 1.15, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", scrollbarWidth: "none", maskImage: fade, WebkitMaskImage: fade }}>
     <div ref={inner} style={{ minHeight: "100%", display: "flex", flexDirection: "column", justifyContent: "flex-end", gap: 22, paddingTop: 90, paddingBottom: 18 }}>
      {past.filter(p => p.q || p.say).map((p, k) => (
        <div key={`p${k}`} style={{ opacity: 0.32, flexShrink: 0 }}><FeedLines p={p} /></div>
      ))}
      <div style={{ flexShrink: 0 }}>
        {q && <p style={feedText}><Typed text={q} speed={FEED_SPEED} delay={250} onDone={() => setQDone(true)} /></p>}
        {a && <p className="vc-fade" style={{ ...feedText, color: CLR.successLight, marginTop: 10 }}>{a}</p>}
        {say ? <p role="status" style={{ ...feedText, marginTop: q ? 10 : 0 }}><Typed text={say} speed={FEED_SPEED} delay={a ? 450 : 150} onDone={sayDone} /></p> : null}
        {say && sayIllus ? <div className="vc-fade" style={{ marginTop: 14 }}>{sayIllus}</div> : null}
      </div>
     </div>
    </div>
    <div style={{ flexShrink: 0, opacity: qDone && !answered ? 1 : 0, transform: qDone ? "none" : "translateY(14px)", transition: `opacity .35s, transform .45s ${EASE}`, pointerEvents: qDone && !answered ? "auto" : "none", display: answered ? "none" : undefined }}>{children}</div>
    <div style={{ flex: 1, minHeight: 24 }} />
    <div style={{ flexShrink: 0, minHeight: 52, paddingBottom: "calc(6px + env(safe-area-inset-bottom, 0px))", opacity: qDone && !answered && cta ? 1 : 0, pointerEvents: qDone && !answered && cta ? "auto" : "none", transition: "opacity .3s" }}>{cta}</div>
  </>;
}

/* Champ du fil (prénom, email) : sombre, grand, valide à « Entrée ». */
export function FeedInput({ value, onChange, onEnter, placeholder, type = "text", autoComplete }: { value: string; onChange: (v: string) => void; onEnter: () => void; placeholder: string; type?: string; autoComplete?: string }) {
  return (
    <input value={value} onChange={e => onChange(e.target.value)} onKeyDown={e => { if (e.key === "Enter") onEnter(); }} placeholder={placeholder} type={type} autoComplete={autoComplete} autoFocus maxLength={80}
      inputMode={type === "email" ? "email" : undefined} autoCapitalize={type === "email" ? "none" : "words"} enterKeyHint="go"
      style={{ width: "100%", height: 54, borderRadius: RADIUS.block, border: "1.5px solid rgba(255,255,255,.16)", background: "rgba(255,255,255,.07)", color: "#fff", fontSize: FS["2xl"], fontWeight: FW.bold, fontFamily: "inherit", padding: "0 16px", outline: "none", boxSizing: "border-box" }} />
  );
}

/* La frise de sa semaine (jours posés = dure / légère), partagée par l'écran des jours et le fil. */
export function DaysBand({ days, onToggle }: { days: number[]; onToggle?: (k: number) => void }) {
  const plan = dayPlan(days);
  const monday = useMemo(() => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }, []);
  const band = planCurveDays(Array.from({ length: 7 }, (_, i) => ({ plan: plan[i] === "dure" ? 7 : plan[i] === "legere" ? 4 : null })))
    .map((d, i) => ({ ...d, date: addDaysIso(monday, i), real: !d.rest, when: "past" as const }));
  return <PlanningCurveTap days={band} variant="band" onTap={date => { const k = band.findIndex(d => d.date === date); if (k >= 0) onToggle?.(k); }} />;
}
export function DayPills({ days, onToggle }: { days: number[]; onToggle: (k: number) => void }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(7,minmax(0,1fr))", gap: 6 }}>
      {DAY_SHORT.map((d, k) => {
        const on = days.includes(k);
        return <button key={d} type="button" aria-pressed={on} onClick={() => onToggle(k)} className="vc-press"
          style={{ height: 48, borderRadius: RADIUS.block, border: on ? `2px solid ${CLR.accentPale}` : "1.5px solid rgba(255,255,255,.14)", background: on ? alpha(CLR.accentStrong, 0.28) : "rgba(255,255,255,.06)", color: "#fff", fontSize: FS.md, fontWeight: FW.heavy, cursor: "pointer", padding: 0 }}>{d}</button>;
      })}
    </div>
  );
}

/* Tes jours (08/12, Gildas : « le style des jauges de planning ») : la frise de sa semaine (PlanningCurveTap « band »,
   barres pleines), redessinée dure / légère à chaque jour posé, et les pastilles des jours dessous. */
const DAY_SHORT = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
export function DaysTourScreen({ days, onToggle, onNext, onBack, progress }: { days: number[]; onToggle: (k: number) => void; onNext: () => void; onBack?: () => void; progress: Progress }) {
  const plan = dayPlan(days);
  /* Les dates de sa semaine (lundi → dimanche) : la frise affiche les mêmes repères que son Planning. */
  const monday = useMemo(() => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }, []);
  /* real + past : barres pleines, en couleur (09/12, Gildas : « les couleurs, pas que les pointillés »). */
  const band = planCurveDays(Array.from({ length: 7 }, (_, i) => ({ plan: plan[i] === "dure" ? 7 : plan[i] === "legere" ? 4 : null })))
    .map((d, i) => ({ ...d, date: addDaysIso(monday, i), real: !d.rest, when: "past" as const }));
  return (
    <TourQuestion kicker="Ta semaine" title="Tes jours d'entraînement" sub="Touche tes jours, ta semaine se dessine." say={days.length ? daysReaction(days) : null}
      canNext={days.length > 0} onNext={onNext} onBack={onBack} progress={progress}
      illus={<div style={{ width: "100%" }}><PlanningCurveTap days={band} variant="band" onTap={date => { const k = band.findIndex(d => d.date === date); if (k >= 0) onToggle(k); }} /></div>}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7,minmax(0,1fr))", gap: 6 }}>
        {DAY_SHORT.map((d, k) => {
          const on = days.includes(k);
          return <button key={d} type="button" aria-pressed={on} onClick={() => onToggle(k)} className="vc-press"
            style={{ height: 48, borderRadius: RADIUS.block, border: on ? `2px solid ${CLR.accentPale}` : "1.5px solid rgba(255,255,255,.14)", background: on ? alpha(CLR.accentStrong, 0.28) : "rgba(255,255,255,.06)", color: "#fff", fontSize: FS.md, fontWeight: FW.heavy, cursor: "pointer", padding: 0 }}>{d}</button>;
        })}
      </div>
    </TourQuestion>
  );
}

/* ── Demain, à quelle heure : l'heure du point forme de J1 (lue par le rappel et les notifications). ── */
/* « Demain, on se retrouve à quelle heure ? » (POC) : 3 moments, le choix fait avancer. */
const TOUR_WHEN: [number, string, string][] = [[7, "Avant le travail", "🌅"], [12, "À midi", "☀️"], [18, "En fin de journée", "🌆"]];
/* 11/12 soir (Gildas, POC « Version actuelle ») : après le bilan, la fête et l'heure de demain fusionnent. Sa carte de
   membre (objectif et date) se scelle, « Ta 1re séance est prête. » s'écrit, puis il choisit l'heure : le choix ouvre
   la demande d'autorisation (dans le geste) et avance. Pas d'heure présélectionnée. */
export function HourTourScreen({ hour, notif = false, onHour, onSkip, onBack, progress, sport }: { hour: number | null; notif?: boolean; onHour: (h: number) => void; onSkip?: () => void; onBack?: () => void; progress: Progress; sport?: string | null }) {
  const [h, setH] = useState<number | null>(hour);
  const photo = sportIllustration(sport);
  /* Parcours vécu hors visite : les 3 choix qui avancent au tap (11/12). */
  if (!notif) return (
    <VecuFrame onBack={onBack} progress={progress} glow>
      <div style={{ flex: 1 }} />
      <h2 className="vc-rise" style={{ fontFamily: DISPLAY, fontSize: FS["6xl"], fontWeight: FW.heavy, letterSpacing: LS.tighter, lineHeight: 1.1, margin: 0 }}>Demain, on se retrouve à quelle heure ?</h2>
      <p className="vc-rise" style={{ fontSize: FS.xl, lineHeight: 1.45, color: "rgba(255,255,255,.72)", margin: "10px 0 20px", animationDelay: ".3s" }}>On te prévient quand ta séance est prête.</p>
      <div style={{ display: "grid", gap: 10, paddingBottom: "calc(8px + env(safe-area-inset-bottom, 0px))" }}>
        {TOUR_WHEN.map(([x, label, icon], k) => (
          <div key={x} className="vc-rise" style={{ animationDelay: `${0.45 + k * 0.07}s` }}>
            <DarkOption icon={icon} hint={`${x} h`} on={hour === x} onClick={() => onHour(x)}>{label}</DarkOption>
          </div>
        ))}
      </div>
    </VecuFrame>
  );
  /* 12/12 (Gildas : « reprendre le modèle de l'écran des notifs de prod ») : la grammaire de l'écran du rappel d'essai
     (TrialScreen) : titre, l'écran verrouillé (LockPhone) avec la photo de son sport en fond d'écran, la feuille du bas
     avec les 3 heures et « Me prévenir ». Rien de présélectionné : la notification arrive sur l'écran au choix de l'heure. */
  return (
    <VecuFrame glow onBack={onBack} progress={progress}
      sheet={
        <Sheet>
          <div role="radiogroup" aria-label="Heure de demain" style={{ display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 8 }}>
            {TOUR_WHEN.map(([x, label]) => {
              const on = h === x;
              return (
                <button key={x} type="button" role="radio" aria-checked={on} onClick={() => setH(x)} className="vc-press"
                  style={{ padding: "12px 6px", borderRadius: RADIUS.block, cursor: "pointer", textAlign: "center", fontFamily: "inherit", color: "#fff",
                    border: on ? `2px solid ${CLR.accentPale}` : "1.5px solid rgba(255,255,255,.12)", background: on ? alpha(CLR.accentStrong, 0.22) : "rgba(255,255,255,.06)" }}>
                  <b style={{ display: "block", fontSize: FS.xl }}>{on ? "✓ " : ""}{x} h</b><small style={{ display: "block", marginTop: 2, fontSize: FS.sm, color: "rgba(255,255,255,.6)" }}>{label}</small>
                </button>
              );
            })}
          </div>
          <div style={{ marginTop: 14 }}><Pill disabled={h == null} onClick={() => { if (h != null) onHour(h); }}>Me prévenir</Pill></div>
          {/* Voie de sortie (12/12, Gildas) : sans rappel, sans demande de notifications. */}
          {onSkip && <button type="button" onClick={onSkip} style={{ display: "block", margin: "12px auto 0", background: "none", border: 0, padding: 6, cursor: "pointer", fontFamily: "inherit", fontSize: FS.base, fontWeight: FW.bold, color: CLR.muted, textDecoration: "underline" }}>Plus tard</button>}
        </Sheet>
      }>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", paddingTop: 8, flex: 1, minHeight: 0 }}>
        <h2 className="vc-rise" style={{ fontFamily: DISPLAY, fontSize: FS["6xl"], fontWeight: FW.heavy, letterSpacing: LS.tighter, lineHeight: 1.1, margin: 0, textWrap: "balance" } as React.CSSProperties}>
          Demain, on se retrouve<br /><em style={{ fontStyle: "normal", color: CLR.accentLight }}>à quelle heure ?</em>
        </h2>
        <p className="vc-rise" style={{ ...eliteSub, animationDelay: ".2s" }}>On te prévient quand ta séance est prête.</p>
        {/* 12/12 (Gildas) : centré entre le texte et la feuille du bas ; la notification sort du téléphone. */}
        <div className="vc-rise" style={{ marginTop: 14, flex: 1, width: "100%", display: "flex", justifyContent: "center", alignItems: "center", animationDelay: ".1s" }}>
          <LockPhone notifOut date="Demain" time={h != null ? `${h}:00` : "9:41"} photo={photo} notifKey={h ?? "none"}
            text={h != null ? "Ta séance est prête. Fais ton point forme : 10 secondes." : null} />
        </div>
      </div>
    </VecuFrame>
  );
}

/* ── Visite, temps Elite puis offre (11/12, POC « Version actuelle », Gildas : « paywall à la fin ») ── */
const eliteH2: React.CSSProperties = { fontFamily: DISPLAY, fontSize: FS["5xl"], fontWeight: FW.heavy, letterSpacing: LS.tighter, lineHeight: 1.12, margin: "12px 0 0", textWrap: "balance" } as React.CSSProperties;
const eliteSub: React.CSSProperties = { fontSize: FS.lg, lineHeight: 1.45, color: "rgba(255,255,255,.72)", margin: "10px 0 0" };

/** Séries (12/12, Gildas : « l'écran n'est pas bon ») : l'écran de la séance en direct de l'app (LiveSessionHost : photo
    de l'exercice, lignes de série, jauge de ressenti) dans un téléphone, sur sa 1re ligne ajustée. Les ressentis se
    rejouent avec le vrai calcul (liveSets.applyFeel) : la suite bouge comme en séance. Le téléphone tel quel, sans zoom. */
/* Série de 3 (12/12, Gildas) : facile, la suivante monte ; dure, la dernière redescend ; comme prévu, exercice fait. */
const LIVE_FEELS: Feel[] = ["facile", "dur", "prevu"];
/* Ligne type de son sport quand son programme n'a aucune ligne en séries (12/12, Gildas : « faut adapter par sport »). */
const SERIE_BY_SPORT: [RegExp, string][] = [
  [/v[ée]lo|cycl|vtt|bmx|triathl/, "Squat bulgare — 3×8 à 20 kg"],
  [/natation|nage|swim|water/, "Tractions — 3×8"],
  [/escalade|grimp|bloc/, "Tractions lestées — 3×5 à 10 kg"],
  [/halt[ée]ro|weightlift/, "Épaulé-jeté — 3×2 à 80 %"],
  [/crossfit|hyrox|cross training/, "Thruster — 3×10 à 40 kg"],
  [/sprint|athl[ée]tisme|saut|lancer/, "Hip thrust — 3×6 à 100 kg"],
  [/course|running|trail|marathon|semi|10 ?km|fond|ultra/, "Fractionné — 3×1000 m à 4'30/km"],
  [/boxe|judo|mma|lutte|jiu|karat|taekw|combat|muay/, "Soulevé de terre — 3×5 à 100 kg"],
  [/rugby|foot|basket|hand|volley|hockey|tennis|padel|badminton/, "Squat sauté — 3×5 à 40 kg"],
];
/* Hauteur naturelle des 3 lignes (série en cours comprise), à l'échelle 1. */
const LOUPE_H = 3 * 48 + 30;
const threeSets = (l: string) => l.replace(/(\d+)\s*[×x]\s*(?=\d)/, (m, n) => (Number(n) > 3 ? "3×" : m));
const PH_W = 222, PH_IN = PH_W - 12, PH_K = PH_IN / 375;
export function TourSerieScreen({ fam, sport, lines, more, onBack, onNext, progress }: { fam: VecuFamily; sport?: string | null; lines?: string[] | null; more?: string[] | null; onBack?: () => void; onNext: () => void; progress: Progress }) {
  const reduced = useReducedMotion();
  /* La 1re ligne qui se joue en séries, dans sa séance du jour puis dans le reste de son programme (l'échauffement ou un
     footing ne se notent pas série par série), ramenée à 3 séries ; sinon une ligne type de son sport. */
  const base = useMemo(() => {
    const pick = [...(lines ?? []), ...(more ?? [])].map(l => logFor(threeSets(l), undefined)).find(l => !!l && l.kind !== "count" && activeCount(l) >= 3);
    if (pick) return pick;
    const sp = (sport ?? "").toLowerCase();
    return logFor(SERIE_BY_SPORT.find(([re]) => re.test(sp))?.[1] ?? (fam === "endurance" ? "Fractionné — 3×1000 m à 4'30/km" : "Back squat — 3×5 à 100 kg"), undefined);
  /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [(lines ?? []).join("\n"), (more ?? []).join("\n"), sport, fam]);
  const [log, setLog] = useState<LineLog | null>(base);
  const [last, setLast] = useState<{ feel: Feel; tail: string } | null>(null);
  const [loop, setLoop] = useState(0);
  useEffect(() => {
    if (!base) return;
    setLog(base); setLast(null);
    const n = Math.min(LIVE_FEELS.length, activeCount(base));
    let cur = base;
    const ts: number[] = [];
    for (let k = 0; k < n; k++) ts.push(window.setTimeout(() => {
      const feel = LIVE_FEELS[k], out = applyFeel(cur, feel, 0), nl = out.log, nd = nl.done;
      const tail = feel !== "prevu" && nd < activeCount(nl) && nl.vals[nd] !== cur.vals[nd] ? ` · suite à ${valueTxt(nl, nl.vals[nd])}` : "";
      cur = nl; setLog(nl); setLast({ feel, tail }); if (!loop) haptic(nd >= activeCount(nl) ? "success" : "light");
    }, reduced ? 0 : 1500 + k * 2200));
    if (!reduced) ts.push(window.setTimeout(() => setLoop(x => x + 1), 1500 + n * 2200 + 2600));
    return () => ts.forEach(clearTimeout);
  }, [base, reduced, loop]);
  const foot = <div className="vc-rise" style={{ animationDelay: "1s" }}><Pill onClick={onNext}>Voir mon bilan</Pill></div>;
  const title = <h2 className="vc-rise" style={{ ...eliteH2, textAlign: "center", margin: "6px 0 0" }}>Ta séance suit ta forme,<br /><em style={{ fontStyle: "normal", color: CLR.accentLight }}>jusqu&apos;à la dernière série.</em></h2>;
  if (!log) return null;
  const n = activeCount(log), fin = log.done >= n;
  const left = (i: number) => { const r = log.reps[i] ?? null; return (log.kind === "load" || log.kind === "pct") && r ? { v: r, u: r.includes("+") ? "" : "reps" } : (log.kind === "pace" || log.kind === "reps") && log.work ? { v: log.work, u: "" } : { v: "", u: "" }; };
  const main = (v: number) => log.kind === "load" ? { v: fmtNum(v), u: "kg" } : log.kind === "pct" ? { v: fmtNum(v), u: "%" } : log.kind === "reps" ? { v: String(v), u: v > 1 ? "reps" : "rep" } : log.kind === "pace" ? { v: paceTxt(v), u: "/km" } : { v: log.work ?? "Série", u: "" };
  const sel = last ? FEEL_ORDER.indexOf(last.feel) : -1;
  const rowsEl = (<>
    {log.vals.slice(0, n).map((v, i) => {
      const done = i < log.done, cur = i === log.done, o = log.orig[i], changed = o != null && v !== o;
      const big = cur ? 30 : 20, dim = cur ? CLR.muted : "rgba(255,255,255,.5)", valColor = done ? "rgba(255,255,255,.55)" : undefined;
      const l = left(i), m = main(v), f = log.feels[i] ?? null, fk = f ? FEEL_ORDER.indexOf(f) : -1;
      return (
        <div key={i} data-tour-set={i} style={{ display: "grid", gridTemplateColumns: "30px minmax(0,1fr) minmax(0,1fr) auto", gap: 8, alignItems: "center", padding: cur ? "14px 12px" : "10px 12px", borderRadius: RADIUS.block,
          background: cur ? "#fff" : "transparent", color: cur ? CLR.ink : "#fff", boxShadow: cur ? "0 14px 30px rgba(0,0,0,.35)" : "none", opacity: !done && !cur ? 0.5 : 1, transition: "background .2s ease, padding .2s ease, opacity .2s ease" }}>
          <span style={{ fontFamily: MONO, fontSize: FS.base, fontWeight: FW.bold, color: cur ? CLR.accent : "rgba(255,255,255,.45)" }}>{i + 1}</span>
          <b style={{ fontFamily: MONO, fontSize: big, fontWeight: FW.bold, letterSpacing: LS.tight, whiteSpace: "nowrap", color: valColor }}>{l.v}{l.u && <small style={{ fontSize: FS.sm, fontWeight: FW.bold, color: dim, marginLeft: 4, letterSpacing: 0 }}>{l.u}</small>}</b>
          <b style={{ fontFamily: MONO, fontSize: big, fontWeight: FW.bold, letterSpacing: LS.tight, whiteSpace: "nowrap", color: valColor }}>
            {changed && !done && <s style={{ fontSize: FS.base, fontWeight: FW.semibold, color: cur ? CLR.subtle : "rgba(255,255,255,.4)", marginRight: 6 }}>{main(o!).v}</s>}
            {m.v}{m.u && <small style={{ fontSize: FS.sm, fontWeight: FW.bold, color: dim, marginLeft: 4, letterSpacing: 0 }}>{m.u}</small>}
          </b>
          <span style={{ display: "inline-flex", alignItems: "flex-end", gap: 2, height: 18 }}>
            {done && FEEL_ORDER.map((x, j) => <i key={x} style={{ width: 5, height: 6 + j * 3, borderRadius: RADIUS.chip, background: j === fk ? "#fff" : "rgba(255,255,255,.2)", display: "block" }} />)}
          </span>
        </div>
      );
    })}
  </>);
  return (
    <VecuFrame onBack={onBack} progress={progress} glow noScroll foot={foot}>
      {title}
      <div style={{ flex: 1, minHeight: 0, display: "flex", alignItems: "center", justifyContent: "center", padding: "14px 0 6px" }}>
        {/* Loupe (12/12, Gildas) : les séries agrandies dans un encadré plus large que le téléphone, sous le titre de l'exercice. */}
        <div style={{ position: "relative" }}>
        <div aria-hidden className="vc-pop" style={{ position: "absolute", zIndex: 2, left: -34, right: -34, top: Math.round(228 * PH_K), padding: "8px 6px", borderRadius: 22, background: CLR.night, boxShadow: "0 24px 60px rgba(0,0,0,.6), 0 0 0 1px rgba(255,255,255,.14)", overflow: "hidden", animationDelay: ".6s", pointerEvents: "none" }}>
          <div style={{ width: 347, transform: `scale(${(PH_W + 68 - 12) / 347})`, transformOrigin: "0 0", height: Math.round(LOUPE_H * (PH_W + 68 - 12) / 347), display: "flex", flexDirection: "column", gap: 2, color: "#fff" }}>{rowsEl}</div>
        </div>
        <div aria-hidden className="vc-zoom" style={{ position: "relative", width: PH_W, height: Math.round(780 * PH_K) + 12, flexShrink: 0, borderRadius: 38, border: "6px solid #1c2126", background: CLR.night, overflow: "hidden", boxShadow: "0 30px 70px rgba(0,0,0,.55), 0 0 0 1px rgba(255,255,255,.08)", animationDelay: ".1s", pointerEvents: "none" }}>
          <div style={{ position: "absolute", left: 0, top: 0, width: 375, height: 780, transform: `scale(${PH_K})`, transformOrigin: "0 0", background: CLR.night, color: "#fff", display: "flex", flexDirection: "column" }}>
            <DemoHero text={log.key} height={214}>
              <div style={{ fontSize: FS.base, fontWeight: FW.bold, color: "rgba(255,255,255,.75)" }}>Exercice 1</div>
              <h2 style={{ margin: "3px 0 0", fontSize: FS["7xl"], fontWeight: FW.black, letterSpacing: LS.tighter, lineHeight: 1.02, color: "#fff" }}>{parseLine(log.key).name || "Exercice"}</h2>
            </DemoHero>
            <div style={{ margin: "14px 14px 0", display: "flex", flexDirection: "column", gap: 2, flex: 1 }}>
              {rowsEl}
            </div>
            <div style={{ flexShrink: 0, padding: "16px 16px 26px" }}>
              <div style={{ minHeight: 44, marginBottom: 16 }}>
                {last && (
                  <div key={log.done} className="vc-pop" style={{ display: "flex", alignItems: "center", padding: "10px 16px", borderRadius: RADIUS.pill, background: "#fff", color: CLR.ink, boxShadow: "0 12px 30px rgba(0,0,0,.35)" }}>
                    <span style={{ fontSize: FS.md, fontWeight: FW.bold }}>Série {log.done} faite · {FEEL_LABEL[last.feel]}{last.tail}</span>
                  </div>
                )}
              </div>
              <div style={{ textAlign: "center", fontSize: FS.lg, fontWeight: FW.heavy, marginBottom: 10 }}>{fin ? "Exercice fait" : <>Série {log.done + 1} : comment c&apos;était ?</>}</div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(5,minmax(0,1fr))", gap: 6, alignItems: "end", height: 70 }}>
                {FEEL_ORDER.map((f, k) => {
                  const filled = sel >= 0 && k <= sel, col = chargeColor(0.15 + 0.85 * (k / 4)), hint = sel < 0 && f === "prevu";
                  return <span key={f} style={{ height: 30 + k * 9, borderRadius: RADIUS.control, boxSizing: "border-box", border: hint ? "1.5px dashed rgba(255,255,255,.75)" : `1px solid ${filled ? col : "rgba(255,255,255,.16)"}`,
                    background: filled ? col : "rgba(255,255,255,.09)", boxShadow: k === sel ? "0 0 0 2px #fff" : "none", transition: "background .12s ease, box-shadow .12s ease" }} />;
                })}
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr auto 1fr", marginTop: 8, fontFamily: MONO, fontSize: FS["2xs"], fontWeight: FW.bold, letterSpacing: LS.wide, textTransform: "uppercase", color: "rgba(255,255,255,.55)" }}>
                <span>+ facile</span><span style={{ color: "rgba(255,255,255,.85)" }}>Comme prévu</span><span style={{ textAlign: "right" }}>+ dur</span>
              </div>
            </div>
          </div>
        </div>
        </div>
      </div>
    </VecuFrame>
  );
}

/* Bilan de la visite (12/12, Gildas : « simplifier les screens du bilan, en carrousel dans la page ») : 3 cartes
   simplifiées (grand chiffre, une phrase, la visu de prod) tirées d'un bilan d'exemple passé dans le vrai moteur et
   nourri de son point forme (lib/bilanExample tourBilan) : charge, forme (fitness et fatigue), ce qui le fatigue.
   Sous chaque carte, le modèle scientifique en badge (data proof). */
const SOURCE: Partial<Record<BilanSlide["kind"], string>> = { charge: "ACWR · Gabbett, 2016", fitness: "Fitness-fatigue · Banister, 1975", fatigue: "Point forme · Hooper, 1995", leviers: "Point forme · Hooper, 1995", regularite: "Charge séance · Foster, 2001" };
function TourBilanCard({ s }: { s: BilanSlide }) {
  const fr2 = (v: number) => v.toFixed(1).replace(".", ",");
  const body = ((): { big: string | number; unit?: string; cap: string; color: string; viz: React.ReactNode } | null => {
    switch (s.kind) {
      case "charge": {
        const total = s.daysCounted, above = s.daysAbove ?? s.daysHigh, low = s.daysLow ?? 0, inZone = Math.max(0, total - above - low);
        /* 12/12 (Gildas : « avec le wording de prod ») : le grand chiffre et la phrase de BilanCarousel. */
        const tooFast = above / total >= 0.15;
        const [big, unit, cap, color] = tooFast
          ? [above, `jour${above > 1 ? "s" : ""}`, "où ta charge est montée trop vite.", CLR.accentPale]
          : [inZone, `sur ${total}`, "jours dans ta zone de charge : tu t'entraînes dur, sans t'enterrer.", PHOTO_ACCENT.charge];
        return { big, unit, cap, color,
          viz: s.points && <ZoneLine noDates points={s.points} lo={0.5} hi={1.6} band={[0.8, 1.3]} colors={{ below: CLR.infoLight, in: "#fff", above: CLR.accentBright }} fmt={fr2}
            label={`Charge jour par jour : ${inZone} jours entre 0,8 et 1,3, ${low} en dessous, ${above} au-dessus`} /> };
      }
      case "fitness": {
        const total = s.points.length, top = Math.max(s.balanced, s.tired, s.fresh);
        const [big, cap] = top === s.balanced ? [s.balanced, "jours équilibrés : ta fatigue suit ta charge, sans déborder."] : top === s.tired ? [s.tired, "jours en fatigue accumulée : ta charge récente dépasse ton habitude."] : [s.fresh, "jours frais : tu as de la marge pour charger."];
        return { big, unit: `sur ${total}`, cap, color: top === s.tired && top !== s.balanced ? CLR.accentPale : PHOTO_ACCENT.fitness,
          viz: <ZoneLine noDates points={s.points} lo={-30} hi={20} band={[-8, 8]} colors={{ below: CLR.accentBright, in: "#fff", above: CLR.infoLight }} fmt={v => String(v)}
            zones={[{ at: 14, text: "Frais", color: CLR.infoLight }, { at: 0, text: "Équilibré", color: "#fff" }, { at: -19, text: "Fatigué", color: CLR.accentBright }]}
            label={`Forme jour par jour : ${s.balanced} jours équilibrés, ${s.tired} fatigués, ${s.fresh} frais`} /> };
      }
      case "fatigue":
        return { big: `−${Math.round(s.normScore - s.nextScore)}`, cap: "de forme le lendemain d'une soirée.", color: PHOTO_ACCENT.soiree,
          viz: <DayCurve norm={s.normScore} next={s.nextScore} after={s.afterScore} color={CLR.violet} normLabel="ta forme habituelle" /> };
      case "regularite":
        return { big: s.sessions, unit: `séance${s.sessions > 1 ? "s" : ""}`, cap: `et ${s.checkins} points forme sur ${s.days} jours.`, color: PHOTO_ACCENT.regularite,
          viz: <Bars bars={s.bars} height={96} /> };
      case "leviers": {
        /* L'écran « Tes leviers » de prod (12/12, Gildas) : le grand chiffre de la 1re ligne, puis ses lignes avec la jauge. */
        const nb = (d: string) => Number(d.replace("−", "-").replace(/[^\d.+-]/g, "")) || 0;
        const top = s.rows[0], num = nb(top.delta), maxAbs = Math.max(5, ...s.rows.map(r => Math.abs(nb(r.delta))));
        const when = (top.key && LEVER_WHEN[top.key]) || `Avec ${top.label.toLowerCase()}`;
        return { big: `${top.positive ? "+" : "−"}${Math.abs(num)}`, unit: "pts", cap: `de forme ${when.charAt(0).toLowerCase()}${when.slice(1)}.`, color: PHOTO_ACCENT[photoFor(s)] ?? "#fff",
          viz: <div style={{ display: "flex", flexDirection: "column" }}>
            {s.rows.map((r, i) => (
              <div key={r.label} style={{ display: "flex", gap: 10, padding: "9px 0", borderTop: i ? "1px solid rgba(255,255,255,.08)" : 0 }}>
                <div style={{ width: 28, height: 28, borderRadius: RADIUS.chip, background: "rgba(255,255,255,.08)", display: "grid", placeItems: "center", fontSize: FS.lg, flexShrink: 0 }}>{(r.key && BEHAVIOR_META[r.key]?.emoji) || "•"}</div>
                <div style={{ minWidth: 0, flex: 1, display: "flex", flexDirection: "column", gap: 5 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}><b style={{ fontSize: FS.base, fontWeight: FW.heavy }}>{r.label}</b>{impactPill(nb(r.delta), r.delta)}</div>
                  <ImpactBar impact={nb(r.delta)} maxAbs={maxAbs} />
                </div>
              </div>
            ))}
          </div> };
      }
      default: return null;
    }
  })();
  if (!body) return null;
  return (<>
    <div className="tb-k" style={{ fontFamily: MONO, fontSize: FS["2xs"], fontWeight: FW.bold, letterSpacing: LS.capsWide, color: "rgba(255,255,255,.75)" }}>{KICKER[s.kind]}</div>
    <div style={{ display: "flex", alignItems: "baseline", gap: 6, marginTop: 6 }}>
      <span className="tb-big" style={{ fontFamily: DISPLAY, fontSize: FS.d2, fontWeight: FW.heavy, lineHeight: 1, color: body.color, fontVariantNumeric: "tabular-nums" }}>{body.big}</span>
      {body.unit && <span style={{ fontSize: FS.xl, fontWeight: FW.bold, color: body.color, opacity: 0.85 }}>{body.unit}</span>}
    </div>
    <div style={{ fontSize: FS.md, fontWeight: FW.bold, lineHeight: 1.35, marginTop: 4 }}>{body.cap}</div>
    <div className="tb-gap" style={{ height: 16 }} />
    <div className="tb-viz">{body.viz}</div>
    {SOURCE[s.kind] && <div style={{ marginTop: 12, alignSelf: "flex-start", display: "inline-flex", gap: 5, alignItems: "center", padding: "5px 9px", borderRadius: RADIUS.pill, background: "rgba(255,255,255,.07)", boxShadow: "inset 0 0 0 1px rgba(255,255,255,.12)", fontSize: FS.xs, fontWeight: FW.bold, color: "rgba(255,255,255,.7)" }}><span aria-hidden>🔬</span>{SOURCE[s.kind]}</div>}
  </>);
}
export function TourBilanScreen({ today, days, sport, fam, behaviors, program, onBack, onNext, progress }: {
  today: string; days: number[]; sport: string | null; fam?: VecuFamily; behaviors: string[]; program: { notes: string; target: number }[];
  onBack?: () => void; onNext: () => void; progress: Progress;
}) {
  const key = `${days.join()}|${behaviors.join()}|${program.map(p => p.notes).join("|")}`;
  const slides = useMemo(() => tourBilan(today, days, behaviors, program, fam).slides, [today, key, fam]); // eslint-disable-line react-hooks/exhaustive-deps
  const car = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  return (
    <VecuFrame onBack={onBack} progress={progress} glow noScroll foot={<>
        {/* 12/12 (Gildas) : points du carrousel et légende collés au bouton. */}
        <div aria-hidden style={{ display: "flex", justifyContent: "center", gap: 6, marginTop: 0 }}>
          {slides.map((s, k) => <i key={s.kind} style={{ width: k === at ? 18 : 6, height: 6, borderRadius: RADIUS.pill, background: k === at ? "#fff" : "rgba(255,255,255,.3)", transition: `width .3s ${EASE}` }} />)}
        </div>
        <div className="vc-rise" style={{ textAlign: "center", fontFamily: MONO, fontSize: FS["2xs"], fontWeight: FW.bold, letterSpacing: LS.capsWide, textTransform: "uppercase", color: "rgba(255,255,255,.45)", margin: "8px 0 12px", animationDelay: ".8s" }}>Exemple de bilan · le tien arrive lundi</div>
        <div className="vc-rise" style={{ animationDelay: "1s" }}><Pill onClick={onNext}>C&apos;est parti</Pill></div>
      </>}>
      <h2 className="vc-rise" style={{ ...eliteH2, margin: "6px 0 0" }}>Chaque lundi, ton bilan.</h2>
      <p className="vc-rise" style={{ ...eliteSub, animationDelay: ".4s" }}>Tiré de ton point forme et de tes séances.</p>
      {/* 12/12 (Gildas : badge coupé en bas) : la carte prend la place libre (430 px au plus), son texte est calé en
          bas ; sur un petit écran, la photo rétrécit, jamais le badge. */}
      <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", justifyContent: "center", padding: "14px 0 10px" }}>
        <div style={{ flex: "0 1 430px", minHeight: 0, display: "flex", flexDirection: "column" }}>
        {/* Carte courte (petit écran) : chiffre plus petit, courbe plus basse, sans rubrique. */}
        <style>{`.tb-card{container-type:size}@container (max-height:370px){.tb-k{display:none}.tb-big{font-size:40px!important}.tb-gap{height:8px!important}.tb-viz svg{max-height:92px}.tb-viz{display:flex;flex-direction:column}}`}</style>
        <div ref={car} className="vc-rise" role="list" aria-label="Exemple de bilan"
          onScroll={e => { const el = e.currentTarget, w = (el.firstElementChild as HTMLElement | null)?.offsetWidth ?? 1; setAt(Math.round(el.scrollLeft / (w + 12))); }}
          style={{ display: "flex", gap: 12, overflowX: "auto", scrollSnapType: "x mandatory", margin: "-28px -20px -64px", padding: "28px 40px 64px", height: "calc(100% + 92px)", boxSizing: "border-box", scrollPaddingLeft: 40, scrollbarWidth: "none", animationDelay: ".6s" }}>
          {slides.map(s => (
            <div key={s.kind} role="listitem" className="tb-card" style={{ position: "relative", flex: "0 0 82%", height: "100%", borderRadius: RADIUS.card, overflow: "hidden", scrollSnapAlign: "center", background: CLR.night, boxShadow: `0 20px 50px ${GLOW[s.kind]}` }}>
              <div style={{ position: "absolute", inset: "0 0 auto 0", height: "46%" }}><PhotoBanner photo={photoFor(s)} height="100%" sportPhoto={sportPhotoFor(s, sport)} /></div>
              <div style={{ position: "absolute", left: 16, right: 16, bottom: 14, display: "flex", flexDirection: "column" }}><TourBilanCard s={s} /></div>
            </div>
          ))}
        </div>
        </div>
      </div>
    </VecuFrame>
  );
}

/** Comparatif Gratuit / Elite (POC « Version actuelle », 11/12) : les entrées gratuites, les sorties Elite. */
const COMPARE: [string, boolean][] = [
  ["Ton programme personnalisé", true], ["Ta séance ajustée à ta forme", false], ["Tes séries ajustées en direct", false], ["Ton rapport de récupération", false], ["Ton rapport de charge", false],
];
/* 12/12 (Gildas : « c'est pas personnalisé ») : son objectif et la date de son test dans le titre (POC). */
function compareTitle(goal: string | null | undefined, date: string | null | undefined): string {
  if (!goal || !date) return "Ton programme est gratuit. Ses ajustements sont Elite.";
  const d = new Date(`${date}T12:00:00`), n = d.getDate();
  return `Ton programme est gratuit. Ton ${goal.charAt(0).toLowerCase()}${goal.slice(1)} au ${n === 1 ? "1er" : n} ${d.toLocaleDateString("fr-FR", { month: "long" })}, c'est Elite.`;
}
export function TourCompareScreen({ goal, date, onBack, onNext, onView, progress }: { goal?: string | null; date?: string | null; onBack?: () => void; onNext: () => void; onView?: () => void; progress: Progress }) {
  useEffect(() => { onView?.(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const mark = (on: boolean, elite = false) => (
    <span aria-label={on ? "Inclus" : "Non inclus"} style={{ width: 30, height: 30, borderRadius: "50%", display: "inline-grid", placeItems: "center", fontSize: FS.md, fontWeight: FW.black,
      background: elite ? CLR.accentStrong : on ? "rgba(255,255,255,.12)" : "rgba(255,255,255,.06)", color: elite || on ? "#fff" : CLR.dangerLight,
      boxShadow: elite ? `0 4px 12px ${alpha(CLR.accentStrong, 0.5)}` : "none" }}>{on ? "✓" : "✕"}</span>
  );
  return (
    <VecuFrame onBack={onBack} progress={progress} glow noScroll foot={<div className="vc-rise" style={{ animationDelay: "1.3s" }}><Pill onClick={onNext}>Continuer</Pill></div>}>
      <h2 className="vc-rise" style={{ ...eliteH2, textAlign: "center", margin: "6px 0 0" }}>{compareTitle(goal, date)}</h2>
      {/* 12/12 (Gildas) : le tableau centré entre le titre et le bouton (la place de l'onglet Elite comptée au-dessus). */}
      <div style={{ flex: 1, minHeight: 44 }} />
      <div className="vc-rise" role="table" aria-label="Gratuit ou Elite" style={{ position: "relative", width: "100%", paddingTop: 8, animationDelay: ".5s" }}>
        <div aria-hidden style={{ position: "absolute", right: 0, top: -34, bottom: -10, width: 86, borderRadius: 24, padding: 3, background: `linear-gradient(180deg,${CLR.warnLight},${CLR.accentStrong} 55%,${CLR.violet})`, boxShadow: `0 20px 50px ${alpha(CLR.accentStrong, 0.35)}` }}>
          <div style={{ textAlign: "center", fontFamily: DISPLAY, fontSize: FS.md, fontWeight: FW.black, color: CLR.night, padding: "11px 0 0", height: 41, boxSizing: "border-box" }}>✦ Elite</div>
          <div style={{ position: "absolute", left: 5, right: 5, top: 44, bottom: 5, borderRadius: 19, background: CLR.night }} />
        </div>
        <div role="row" style={{ position: "relative", zIndex: 1, display: "grid", gridTemplateColumns: "1fr 72px 86px", alignItems: "center", minHeight: 44, borderBottom: "1px solid rgba(255,255,255,.08)" }}>
          <b role="columnheader" style={{ fontSize: FS.xl, fontWeight: FW.black }}>Avantages</b>
          <span role="columnheader" style={{ textAlign: "center", fontSize: FS.sm, fontWeight: FW.heavy, color: "rgba(255,255,255,.6)" }}>Gratuit</span>
          <span role="columnheader" aria-label="Elite" />
        </div>
        {COMPARE.map(([label, free], i) => (
          <div key={label} role="row" className="vc-rise" style={{ position: "relative", zIndex: 1, display: "grid", gridTemplateColumns: "1fr 72px 86px", alignItems: "center", minHeight: 56, borderBottom: i < COMPARE.length - 1 ? "1px solid rgba(255,255,255,.08)" : 0, animationDelay: `${0.7 + i * 0.09}s` }}>
            <b role="cell" style={{ fontSize: FS.lg, fontWeight: FW.bold, lineHeight: 1.25, paddingRight: 8 }}>{label}</b>
            <span role="cell" style={{ display: "grid", placeItems: "center" }}>{mark(free)}</span>
            <span role="cell" className="vc-pop" style={{ display: "grid", placeItems: "center", animationDelay: `${1 + i * 0.09}s` }}>{mark(true, true)}</span>
          </div>
        ))}
      </div>
      <div style={{ flex: 1 }} />
    </VecuFrame>
  );
}
