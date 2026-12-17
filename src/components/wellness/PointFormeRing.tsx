"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { hapticTick } from "@/lib/native";
import { gaugeLock, gaugeTick } from "@/lib/gaugeSound";
import { mixLab, recupColor, chargeColor } from "@/lib/ringColors";
import { flyToken } from "@/lib/flyToken";
import { CLR, FS, FW, LS, RADIUS, alpha, FONT, TYPE } from "@/lib/theme";
export { mixLab };

/* Point forme, version B (2026-11-06, POC https://claude.ai/artifact/736H2ey2Cr6YHaRcnpeSjZ, section 0 ter) :
   un seul anneau sur fond sombre, deux pistes. La piste épaisse est la réponse (même arc de 240°, mêmes
   crans et même curseur que l'anneau de décision) ; la piste fine, à l'extérieur, est le score récup qui
   se construit en direct. L'essaim autour se remplit et s'anime quand la récup monte (densité, vivacité,
   éclat), sans couleur de température. À la fin, la piste de réponse s'efface et la piste du score
   devient l'anneau récup. Ordre de prod gardé : bas à gauche, haut à droite, stress compris. */

const MIN = 1, MAX = 10, A0 = -120, A1 = 120;
const SIZE = 300, R = 108, SW = 17;
const RO = R + SW * 0.95, CX = SIZE / 2, CY = Math.round(RO + SW / 2 + 3), H = Math.round(CY + RO * 0.5 + SW / 2 + 3);
const TR = R + SW * 1.25, TW = 4;
const TAU = 2 * Math.PI, ARC_FROM = ((A0 - 90) * Math.PI) / 180, ARC_TO = ((A1 - 90) * Math.PI) / 180;

function polar(r: number, deg: number): [number, number] {
  const a = ((deg - 90) * Math.PI) / 180;
  return [CX + r * Math.cos(a), CY + r * Math.sin(a)];
}
const pt = (p: [number, number]) => `${p[0].toFixed(2)} ${p[1].toFixed(2)}`;
function arc(r: number, from: number, to: number) {
  return `M ${pt(polar(r, from))} A ${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${pt(polar(r, to))}`;
}

/* Récup en bleu (point forme), charge en orange (fin de séance), comme les onglets. */
export type RingPalette = "recup" | "charge";
const PAL = {
  recup: { c0: "#2a3c44", c1: "#8cc3d4", score: (f: number) => mixLab(CLR.line, "#2f6d8f", f), tint: "235,243,255", glow: alpha(CLR.infoLight, 0.85) },
  charge: { c0: "#3a2418", c1: CLR.accentBright, score: (f: number) => mixLab("#f7d9c6", CLR.accent, f), tint: "250,175,130", glow: "rgba(255,160,110,.85)" },
};

/* `final` 0..1 : la piste de réponse s'efface, la piste du score s'épaissit et vient sur l'arc. */
function ringSvg(f: number | null, score: number | null, final: number, dim: boolean, palette: RingPalette = "recup", ticks = 10, norm?: number, normLabel = "TA NORME") {
  const P = PAL[palette], ANS = P, recupCol = P.score;
  const op = (dim ? 0.3 : 1) * (1 - final);
  const GW = SW;
  let s = `<g opacity="${op.toFixed(2)}"><path d="${arc(R, A0, A1)}" fill="none" stroke="${CLR.ink}" stroke-width="${GW}" stroke-linecap="round"/>`;
  for (let t = 0; t < ticks; t++) {
    const u = t / (ticks - 1), a = A0 + (A1 - A0) * u, [ax, ay] = polar(R - SW * 0.5 - 5, a), [bx, by] = polar(R - SW * 0.5 - 10, a);
    s += `<line x1="${ax.toFixed(1)}" y1="${ay.toFixed(1)}" x2="${bx.toFixed(1)}" y2="${by.toFixed(1)}" stroke="${f != null && u <= f + 0.001 ? "rgba(255,255,255,.6)" : "rgba(255,255,255,.18)"}" stroke-width="2" stroke-linecap="round"/>`;
  }
  if (f != null) {
    const end = A0 + (A1 - A0) * f;
    if (f > 0.003) for (let i = 0; i < 28; i++) s += `<path d="${arc(R, A0 + ((end - A0) * i) / 28, A0 + ((end - A0) * (i + 1.02)) / 28)}" fill="none" stroke="${mixLab(ANS.c0, ANS.c1, ((i + 0.5) / 28) * f)}" stroke-width="${GW}"/>`;
    const [sx, sy] = polar(R, A0), [mx, my] = polar(R, end), k = SW / 16;
    s += `<circle cx="${sx}" cy="${sy}" r="${GW / 2}" fill="${ANS.c0}"/><g transform="translate(${mx.toFixed(2)} ${my.toFixed(2)}) scale(${k.toFixed(2)})"><circle r="12.5" fill="rgba(255,255,255,.14)"/><circle r="9.5" fill="${CLR.ink}" stroke="rgba(255,255,255,.9)" stroke-width="1.5"/>${[-3, 0, 3].map(d => `<line x1="-3.5" x2="3.5" y1="${d}" y2="${d}" stroke="#fff" stroke-width="2" stroke-linecap="round"/>`).join("")}</g>`;
  }
  const tR = TR + (R - TR) * final, tW = TW + (GW - TW) * final;
  s += `</g><path d="${arc(tR, A0, A1)}" fill="none" stroke="rgba(255,255,255,${(0.09 + 0.05 * final).toFixed(2)})" stroke-width="${tW.toFixed(1)}" stroke-linecap="round"/>`;
  if (score != null && score > 0) {
    const e = A0 + ((A1 - A0) * Math.max(0, Math.min(100, score))) / 100;
    for (let i = 0; i < 28; i++) s += `<path d="${arc(tR, A0 + ((e - A0) * i) / 28, A0 + ((e - A0) * (i + 1.03)) / 28)}" fill="none" stroke="${recupCol(0.25 + (((i + 0.5) / 28) * (e - A0)) / (A1 - A0) * 0.75)}" stroke-width="${tW.toFixed(1)}"/>`;
    const [sx, sy] = polar(tR, A0), [ex, ey] = polar(tR, e);
    s += `<circle cx="${sx}" cy="${sy}" r="${(tW / 2).toFixed(1)}" fill="${recupCol(0.25)}"/><circle cx="${ex}" cy="${ey}" r="${(tW / 2 + 1.6 * (1 - final)).toFixed(1)}" fill="${recupCol(0.25 + 0.75 * (e - A0) / (A1 - A0))}" stroke="${CLR.night}" stroke-width="${(1.5 * (1 - final)).toFixed(1)}"/>`;
  }
  /* Trait « TA NORME » sur l'arc (récup), comme le POC : la norme se lit sans couleur. */
  if (norm != null) {
    const a = A0 + ((A1 - A0) * norm) / 100, [ax, ay] = polar(RO + 3, a), [bx, by] = polar(RO + 10, a), [lx, ly] = polar(RO + 21, a + 4);
    s += `<line x1="${ax.toFixed(1)}" y1="${ay.toFixed(1)}" x2="${bx.toFixed(1)}" y2="${by.toFixed(1)}" stroke="rgba(255,255,255,.65)" stroke-width="2" stroke-linecap="round"/><text x="${lx.toFixed(1)}" y="${(ly + 3).toFixed(1)}" font-family="ui-monospace,monospace" font-size="8.5" font-weight="700" letter-spacing=".5" fill="rgba(255,255,255,.55)">${normLabel}</text>`;
  }
  return `<svg viewBox="0 0 ${SIZE} ${H}" aria-hidden="true" style="display:block;width:100%;height:auto;overflow:visible">${s}</svg>`;
}

  /* Essaim : le score règle la densité, la vivacité et l'éclat ; il respire à 6 cycles par minute. */
type Live = { score: number | null; kick: number; palette?: RingPalette };
function useSwarm(cvRef: React.RefObject<HTMLCanvasElement>, live: React.MutableRefObject<Live>) {
  useEffect(() => {
    const cv = cvRef.current; if (!cv) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const N = 72, Rorb = R + SW * 1.15;
    const P = Array.from({ length: N }, (_, i) => { const phi = ((i * 0.6180339) % 1) * 2 * Math.PI; return { phi, ang: phi + (Math.random() - 0.5), r: Rorb + 60 + Math.random() * 80, sd: Math.random(), al: 0 }; });
    let s = 0, T = 0, last = performance.now(), raf = 0, visible = true;
    /* Performance (06/11) : rien n'est dessiné hors écran ni onglet caché. */
    const io = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver(([e]) => { visible = e.isIntersecting; });
    io?.observe(cv);
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      if (!visible || document.hidden) { raf = requestAnimationFrame(frame); return; }
      const t = reduce ? 0 : now / 1000, L = live.current, dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = cv.clientWidth, h = cv.clientHeight;
      if (w) {
        if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
        const g = cv.getContext("2d");
        if (g) {
          const k = w / (SIZE * 1.24), br = Math.sin((t * 2 * Math.PI) / 10);
          g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height);
          g.setTransform(dpr * k, 0, 0, dpr * k, dpr * k * SIZE * 0.12, dpr * k * H * 0.12);
          s += (Math.max(0, Math.min(1, (L.score ?? 0) / 100)) - s) * Math.min(1, dt * 2);
          const vis = L.score == null ? 0 : Math.round(N * (0.18 + 0.82 * s));
          T += dt * (0.02 + 0.16 * s); L.kick *= Math.exp(-dt * 3.2);
          /* Essaim coupé comme la jauge (06/11, Gildas) : seulement sur l'arc de 240°. */
          if (s > 0.05) { g.beginPath(); g.arc(CX, CY, Rorb + br * 2 * s, ARC_FROM, ARC_TO); g.strokeStyle = `rgba(255,255,255,${((0.04 + 0.08 * s) * (0.7 + (0.3 * (br + 1)) / 2)).toFixed(3)})`; g.lineWidth = 1; g.stroke(); }
          P.forEach((q, i) => {
            q.al += ((i < vis ? 1 : 0) - q.al) * Math.min(1, dt * 2.5); if (q.al < 0.02) return;
            const home = q.phi + T, dA = Math.atan2(Math.sin(home - q.ang), Math.cos(home - q.ang)); q.ang += dA * Math.min(1, dt * 1.5);
            const tr = Rorb + s * 5 * Math.sin(t * (1 + 2 * q.sd) + 10 * q.sd) + br * 2 * s + (1 - s) * 6 * q.sd + L.kick * 18 * (0.4 + q.sd);
            q.r += (tr - q.r) * Math.min(1, dt * 2.5);
            const u = (((q.ang % TAU) + TAU) % TAU) / TAU, da = ARC_FROM + u * (ARC_TO - ARC_FROM), edge = Math.min(1, u / 0.06, (1 - u) / 0.06);
            const sag = (1 - s) * (6 + 16 * q.sd), x = CX + q.r * Math.cos(da), y = CY + q.r * Math.sin(da) + sag;
            if (edge < 0.02) return;
            const pal = PAL[L.palette ?? "recup"], rad = (1.1 + 0.9 * s + 0.6 * q.sd * s) * 1.3; /* points +30 % (08/11) */
            /* Éclat quand le score est haut : disque doux dessous au lieu de shadowBlur (coûteux sur mobile). */
            if (s > 0.7) { g.beginPath(); g.arc(x, y, rad * 2.6, 0, 2 * Math.PI); g.fillStyle = pal.glow.replace(/[\d.]+\)$/, `${(0.22 * (s - 0.7) / 0.3).toFixed(3)})`); g.fill(); }
            g.beginPath(); g.arc(x, y, rad, 0, 2 * Math.PI);
            g.fillStyle = `rgba(${pal.tint},${((0.22 + 0.6 * s) * q.al * edge * (0.8 + (0.2 * s * (br + 1)) / 2)).toFixed(2)})`; g.fill();
          });
        }
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); io?.disconnect(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
}

/* Même taille partout (2026-11-06, Gildas) : anneau de décision, point forme, fin de séance, mini bilans,
   onboarding. Toute la largeur jusqu'à 340 px, et pas plus de 38 % de la hauteur d'écran (sur l'Accueil,
   conseil et bouton doivent rester visibles au-dessus de la feuille de séance). */
export function ringWidth() {
  if (typeof window === "undefined") return 320;
  return Math.max(220, Math.min(340, window.innerWidth - 40, Math.round(window.innerHeight * 0.38)));
}

type Props = {
  /* Réponse (1..10 par défaut, ou min..max) ; null = pas encore répondu. */
  value: number | null;
  min?: number;
  max?: number;
  /* Crans dessinés sur l'arc. */
  ticks?: number;
  /* Mot au centre pour une valeur (par défaut labels[v]). */
  wordOf?: (v: number) => string;
  /* Textes des deux bouts (par défaut labels[min] et labels[max]). */
  ends?: [string, string];
  /* Un clic sonore tous les `tickEvery` (durée : toutes les 5 min). */
  tickEvery?: number;
  palette?: RingPalette;
  /* Libellés par note ; absent = anneau au repos (question sans échelle, ex. comportements). */
  labels?: Record<number, string>;
  kicker: string;
  /* Texte au centre quand rien n'est choisi (ou sans échelle). */
  placeholder: string;
  /* Score récup 0..100 qui se construit (piste fine) ; null avant la première réponse. */
  score: number | null;
  /* Hauteur du son par note (1 = moins bien, 10 = mieux) : stress inversé. */
  better?: (n: number) => number;
  onChange?: (n: number) => void;
  onRelease?: (n: number) => void;
  /* Fin du point forme : l'anneau devient l'anneau récup, score au centre. */
  final?: boolean;
  /* Incrémenté à chaque réponse validée : petite impulsion de l'essaim. */
  pulse?: number;
  width?: number;
  /* Noter sur une feuille blanche en bas de l'écran (06/11, Gildas : le doigt cachait l'anneau) : l'anneau
     devient un aperçu qu'on ne touche plus ; « seg » = dix crans à toucher ou balayer, « slider » = réglette. */
  sheet?: "seg" | "slider";
  /* Contenu sous la commande, dans la feuille (ex. « Valider 52 min »). */
  sheetFooter?: React.ReactNode;
  /* 12/12 : remplace le contenu de la feuille (titre + jauge) par une autre question, l'anneau garde sa valeur. */
  sheetAlt?: React.ReactNode;
  /* En tête de la feuille, comme le POC : la question et son sous-titre. */
  sheetTitle?: string;
  sheetSub?: string;
  /* Point forme (06/11, Gildas) : le centre montre le score de forme qui se construit, pas la réponse
     déjà écrite dans la feuille. */
  centerScore?: { label: string; value: number | null };
};

export default function PointFormeRing({ value, min = MIN, max = MAX, ticks = 10, wordOf, ends, tickEvery = 1, palette = "recup", labels, kicker, placeholder, score, better = n => n, onChange, onRelease, final = false, pulse = 0, width = ringWidth(), sheet, sheetFooter, sheetAlt, sheetTitle, sheetSub, centerScore }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const [fin, setFin] = useState(0);
  const cur = useRef(value);
  cur.current = value;
  const live = useRef<Live>({ score, kick: 0, palette });
  /* Jeton du tap (06/11, POC) : à chaque réponse, l'écart part du cran et rejoint le centre de l'anneau. */
  const centerRef = useRef<HTMLDivElement>(null);
  const startScore = useRef(centerScore?.value ?? null);
  const scoreNow = useRef(centerScore?.value ?? null);
  scoreNow.current = centerScore?.value ?? null;

  // Impulsion de l'essaim quand une réponse est validée.
  useEffect(() => { live.current.kick = pulse ? 1 : 0; }, [pulse]);
  useEffect(() => { live.current.score = score; }, [score]);

  useEffect(() => {
    if (!final) { setFin(0); return; }
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce) { setFin(1); return; }
    let raf = 0; const t0 = performance.now();
    const step = (now: number) => { const p = Math.min(1, (now - t0) / 700); setFin(1 - Math.pow(1 - p, 3)); if (p < 1) raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [final]);

  useSwarm(cvRef, live);

  const canAnswer = (!!labels || !!wordOf) && !final && !!onChange;
  const interactive = canAnswer && !sheet;
  const shown = drag ?? (value != null ? value : null);
  const f = shown == null ? null : (shown - min) / (max - min);
  const snapped = shown == null ? null : Math.round(shown);

  function valueAt(e: React.PointerEvent) {
    const host = hostRef.current; if (!host) return null;
    const rc = host.getBoundingClientRect(), sc = SIZE / rc.width, x = (e.clientX - rc.left) * sc - CX, y = (e.clientY - rc.top) * sc - CY;
    const a = Math.max(A0, Math.min(A1, (Math.atan2(x, -y) * 180) / Math.PI));
    return min + ((a - A0) / (A1 - A0)) * (max - min);
  }
  function set(v: number) {
    setDrag(v);
    const n = Math.round(v);
    if (n !== cur.current) {
      const prev = cur.current;
      if (prev == null || Math.floor(n / tickEvery) !== Math.floor(prev / tickEvery)) { hapticTick(prev ?? 0, n); gaugeTick(better(n)); }
      cur.current = n;
      onChange?.(n);
    }
  }
  function release() {
    if (drag == null) return;
    setDrag(null);
    if (cur.current == null) return;
    gaugeLock();
    if (sheet && centerRef.current) {
      const from = document.querySelector("[data-answer-sel]");
      if (from) {
        if (centerScore) {
          /* Score lu un instant après : le parent l'a recalculé avec la réponse. */
          window.setTimeout(() => {
            const s0 = startScore.current, s1 = scoreNow.current;
            const txt = s1 == null ? "" : s0 == null ? `${Math.round(s1)}` : Math.round(s1 - s0) === 0 ? "=" : `${s1 > s0 ? "+" : "−"}${Math.abs(Math.round(s1 - s0))}`;
            if (txt && centerRef.current) flyToken(from, centerRef.current, txt, palette === "charge" ? CLR.accent : "#3f7f9a", "center");
          }, 30);
        } else {
          const txt = wordOf ? wordOf(cur.current) : labels?.[cur.current];
          if (txt) flyToken(from, centerRef.current, txt, palette === "charge" ? CLR.accent : "#3f7f9a", "center");
        }
      }
    }
    onRelease?.(cur.current);
  }
  function onKey(e: React.KeyboardEvent) {
    if (!interactive) return;
    const base = value ?? 5;
    const n = e.key === "ArrowRight" || e.key === "ArrowUp" ? Math.min(max, base + tickEvery) : e.key === "ArrowLeft" || e.key === "ArrowDown" ? Math.max(min, base - tickEvery) : null;
    if (n != null) { e.preventDefault(); if (n !== value) { gaugeTick(better(n)); onChange?.(n); } return; }
    if ((e.key === "Enter" || e.key === " ") && value != null) { e.preventDefault(); gaugeLock(); onRelease?.(value); }
  }

  const centerY = (CY / H) * 100;
  const sheetOn = !!sheet && canAnswer;
  const word = final ? null : snapped == null ? null : wordOf ? wordOf(snapped) : labels ? labels[snapped] : null;
  const endTexts: [string, string] | null = ends ?? (labels ? [labels[min], labels[max]] : null);

  return (
    <div style={{ width, maxWidth: "100%", margin: "0 auto" }}>
      <div
        ref={hostRef}
        role={interactive ? "slider" : undefined}
        aria-label={interactive ? kicker : undefined}
        aria-valuemin={interactive ? min : undefined}
        aria-valuemax={interactive ? max : undefined}
        aria-valuenow={interactive && value != null ? value : undefined}
        aria-valuetext={interactive && value != null ? (wordOf ? wordOf(value) : labels?.[value]) : undefined}
        tabIndex={interactive ? 0 : undefined}
        onKeyDown={onKey}
        onPointerDown={e => { if (!interactive) return; try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ } const v = valueAt(e); if (v != null) set(v); }}
        onPointerMove={e => { if (!interactive || drag == null) return; const v = valueAt(e); if (v != null) set(v); }}
        onPointerUp={release}
        onPointerCancel={release}
        style={{ position: "relative", touchAction: interactive ? "none" : undefined, cursor: interactive ? (drag != null ? "grabbing" : "grab") : undefined, userSelect: "none", WebkitUserSelect: "none", outline: "none" }}
      >
        <canvas ref={cvRef} aria-hidden style={{ position: "absolute", left: "-12%", top: "-12%", width: "124%", height: "124%", pointerEvents: "none", zIndex: 2 }} />
        <div style={{ position: "relative", zIndex: 1 }} dangerouslySetInnerHTML={{ __html: ringSvg(f, score, fin, !labels && !wordOf && !final, palette, ticks) }} />
        <div ref={centerRef} style={{ position: "absolute", left: 0, right: 0, top: `${centerY}%`, transform: "translateY(-50%)", zIndex: 3, display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", pointerEvents: "none" }}>
          <span style={{ ...TYPE.eyebrowSm, color: "rgba(255,255,255,.55)", marginBottom: 4, maxWidth: "60%" }}>{centerScore ? centerScore.label : kicker}</span>
          {/* Le score reste au centre en fin de questions (17/11, Gildas : « Ce qui revient dans ta semaine »). */}
          {centerScore ? (
            <strong style={{ fontFamily: FONT.mono, fontSize: FS.d1, fontWeight: FW.bold, letterSpacing: LS.tight, lineHeight: 1, color: "#fff" }}>{centerScore.value == null ? "–" : Math.round(centerScore.value)}</strong>
          ) : final ? (
            <strong style={{ fontSize: FS["5xl"], fontWeight: FW.black, letterSpacing: LS.tight, lineHeight: 1.05 }}>{placeholder}</strong>
          ) : word ? (
            <strong style={{ fontSize: FS["5xl"], fontWeight: FW.black, letterSpacing: LS.tight, lineHeight: 1.05, maxWidth: "64%", textWrap: "balance" } as React.CSSProperties}>{word}</strong>
          ) : (
            <span style={{ fontSize: FS.md, fontWeight: FW.semibold, color: "rgba(255,255,255,.55)", maxWidth: "60%" }}>{sheetOn ? "–" : placeholder}</span>
          )}
        </div>
      </div>
      {endTexts && !final && !sheetOn && (
        <div style={{ ...TYPE.eyebrowSm, display: "flex", justifyContent: "space-between", margin: "2px 10px 0", color: "rgba(255,255,255,.5)" }}>
          <span>{endTexts[0]}</span><span>{endTexts[1]}</span>
        </div>
      )}
      {sheetOn && (
        <AnswerSheet kind={sheet!} value={shown} min={min} max={max} palette={palette} ends={endTexts} label={kicker}
          valueText={value != null ? (wordOf ? wordOf(value) : labels?.[value]) : undefined}
          word={word} title={sheetTitle} sub={sheetSub}
          onMove={set} onEnd={release} footer={sheetFooter} alt={sheetAlt} />
      )}
    </div>
  );
}

/* Feuille blanche de notation (06/11, POC section 0 ter) : juste la hauteur de la commande, l'anneau reste
   visible au-dessus. Le geste passe par les mêmes set / release que l'anneau (sons, vibrations, onChange). */
function AnswerSheet({ kind, value, min, max, palette, ends, label, valueText, word, title, sub, onMove, onEnd, footer, alt }: {
  kind: "seg" | "slider"; value: number | null; min: number; max: number; palette: RingPalette;
  ends: [string, string] | null; label: string; valueText?: string; word: string | null;
  title?: string; sub?: string;
  onMove: (v: number) => void; onEnd: () => void; footer?: React.ReactNode; alt?: React.ReactNode;
}) {
  const ctlRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [, setH] = useState(150);
  const down = useRef(false);
  useEffect(() => {
    const el = boxRef.current; if (!el) return;
    /* Hauteur publiée en variable CSS : l'écran qui accueille la feuille réserve cette place en bas. */
    const root = document.documentElement;
    const put = () => { setH(el.offsetHeight); root.style.setProperty("--answer-sheet-h", `${el.offsetHeight}px`); };
    const ro = new ResizeObserver(put);
    ro.observe(el); put();
    return () => { ro.disconnect(); root.style.removeProperty("--answer-sheet-h"); };
  }, []);
  const col = (f: number) => (palette === "charge" ? chargeColor(0.15 + 0.85 * f) : recupColor(0.15 + 0.85 * f));
  const n = max - min + 1;
  const at = (e: React.PointerEvent) => {
    const r = ctlRef.current!.getBoundingClientRect(), u = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    return kind === "seg" ? min + Math.min(n - 1, Math.floor(u * n)) : min + u * (max - min);
  };
  const f = value == null ? null : (value - min) / (max - min);
  const handlers = {
    onPointerDown: (e: React.PointerEvent) => { down.current = true; try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ } onMove(at(e)); },
    onPointerMove: (e: React.PointerEvent) => { if (down.current) onMove(at(e)); },
    onPointerUp: () => { if (!down.current) return; down.current = false; onEnd(); },
    onPointerCancel: () => { if (!down.current) return; down.current = false; onEnd(); },
  };
  const sel = value == null ? null : Math.round(value);
  return (
    <>
      {/* Portail : une animation (transform) d'un parent décalerait une feuille en position fixe. */}
      {typeof document !== "undefined" && createPortal(
      <div ref={boxRef} style={{ position: "fixed", left: 0, right: 0, bottom: 0, zIndex: 2147483101, display: "flex", justifyContent: "center", pointerEvents: "none" }}>
        <div style={{ width: "100%", maxWidth: 440, background: "#fff", color: CLR.ink, borderRadius: "22px 22px 0 0", padding: "12px 20px max(16px, env(safe-area-inset-bottom))", boxShadow: "0 -10px 30px rgba(0,0,0,.35)", pointerEvents: "auto", boxSizing: "border-box" }}>
          <div style={{ width: 36, height: 4, borderRadius: RADIUS.control, background: "rgba(0,0,0,.14)", margin: "0 auto 10px" }} />
          {alt ? <div key="alt" style={{ animation: "modalIn 0.25s cubic-bezier(0.2,0,0,1)" }}>{alt}</div> : <>
          {title && <div style={{ fontSize: FS["5xl"], fontWeight: FW.black, lineHeight: 1.12, letterSpacing: LS.tight, textWrap: "balance" } as React.CSSProperties}>{title}</div>}
          {sub && <div style={{ fontSize: FS.lg, lineHeight: 1.4, color: CLR.text2, marginTop: 4 }}>{sub}</div>}
          {/* Le mot de la réponse, qui change pendant le geste. */}
          <div style={{ textAlign: "center", marginTop: 16 }}>
            <div style={{ ...TYPE.eyebrow, color: CLR.muted }}>{label}</div>
            {word
              ? <div style={{ fontSize: FS["7xl"], fontWeight: FW.black, letterSpacing: LS.tight, lineHeight: 1.1, minHeight: 38 }}>{word}</div>
              : <div style={{ fontSize: FS["2xl"], fontWeight: FW.semibold, color: CLR.muted, minHeight: 38, paddingTop: 10, boxSizing: "border-box" }}>Touche ou glisse</div>}
          </div>
          <div ref={ctlRef} role="slider" aria-label={label} aria-valuemin={min} aria-valuemax={max} aria-valuenow={sel ?? undefined} aria-valuetext={valueText}
            {...handlers}
            style={{ touchAction: "none", cursor: "pointer", userSelect: "none", WebkitUserSelect: "none", padding: kind === "slider" ? "14px 0" : "4px 0", marginTop: 10 }}>
            {kind === "seg" ? (
              <div style={{ display: "flex", gap: 5, height: 48 }}>
                {Array.from({ length: n }, (_, i) => {
                  const v = min + i, on = sel != null && v <= sel;
                  return <span key={v} data-answer-sel={v === sel ? "" : undefined} style={{ flex: 1, borderRadius: RADIUS.chip, background: on ? col(i / (n - 1)) : CLR.line, boxShadow: v === sel ? `0 0 0 2px ${CLR.ink}` : undefined, transform: v === sel ? "scaleY(1.08)" : undefined, transition: "background .15s, transform .15s" }} />;
                })}
              </div>
            ) : (
              <div style={{ position: "relative", height: 12, borderRadius: RADIUS.chip, background: CLR.line }}>
                <span style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${(f ?? 0) * 100}%`, borderRadius: RADIUS.chip, background: `linear-gradient(90deg, ${col(0)}, ${col(1)})`, backgroundSize: `${100 / Math.max(f ?? 0, 0.02)}% 100%`, backgroundRepeat: "no-repeat" }} />
                {f != null && <span style={{ position: "absolute", top: "50%", left: `${f * 100}%`, width: 26, height: 26, margin: "-13px 0 0 -13px", borderRadius: "50%", background: CLR.ink, boxShadow: "0 0 0 2px #fff, 0 2px 8px rgba(0,0,0,.25)" }} />}
              </div>
            )}
          </div>
          {ends && (
            <div style={{ display: "flex", justifyContent: "space-between", marginTop: 10, fontFamily: FONT.mono, fontSize: FS.sm, fontWeight: FW.bold, letterSpacing: LS.wide, textTransform: "uppercase", color: CLR.muted }}>
              <span>{ends[0]}</span><span>{ends[1]}</span>
            </div>
          )}
          {footer && <div style={{ marginTop: 12 }}>{footer}</div>}
          </>}
        </div>
      </div>, document.body)}
    </>
  );
}

/* Anneau de la 1re slide d'un mini bilan (2026-11-06) : la fin du formulaire à l'anneau. Même arc, même
   piste et même essaim ; la valeur se pose à l'arrivée, son chiffre au centre. `fill` 0..100 = part de l'arc. */
export function ScoreRing({ fill, big, unit, cap, cap2, palette = "recup", width = ringWidth(), color, zone, norm, normLabel, compact = false }: {
  /* Petite jauge (tuiles de Progression, 16/12) : chiffre et mot à l'échelle de la tuile. */
  compact?: boolean;
  /* « SA NORME » côté coach (06/11). */
  normLabel?: string; fill: number; big: number | string; unit?: string; cap?: string; cap2?: string; palette?: RingPalette; width?: number;
  /* Couleur du chiffre et du mot de zone (celle de la bande, comme l'ancienne jauge). */
  color?: string;
  /* Mot de la zone (« Équilibré »), en capitales mono comme les cartes Forme / Fitness / Fatigue. */
  zone?: string;
  /* Position 0..100 du trait « ta norme ». */
  norm?: number }) {
  const cvRef = useRef<HTMLCanvasElement>(null);
  const [p, setP] = useState(0);
  const live = useRef<Live>({ score: 0, kick: 0, palette });
  useSwarm(cvRef, live);
  useEffect(() => {
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce) { setP(1); live.current.score = fill; return; }
    let raf = 0; const t0 = performance.now();
    const step = (now: number) => { const q = Math.min(1, (now - t0) / 900), e = 1 - Math.pow(1 - q, 3); setP(e); live.current.score = fill * e; if (q < 1) raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [fill]);
  return (
    <div style={{ width, maxWidth: "100%", margin: "0 auto 10px", position: "relative" }}>
      <canvas ref={cvRef} aria-hidden style={{ position: "absolute", left: "-12%", top: "-12%", width: "124%", height: "124%", pointerEvents: "none", zIndex: 2 }} />
      <div style={{ position: "relative", zIndex: 1 }} dangerouslySetInnerHTML={{ __html: ringSvg(null, fill * p, 1, false, palette, 10, norm, normLabel) }} />
      <div style={{ position: "absolute", left: 0, right: 0, top: `${(CY / H) * 100}%`, transform: "translateY(-50%)", zIndex: 3, display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", pointerEvents: "none" }}>
        {typeof big === "number" ? (
          <span style={{ fontFamily: FONT.display, fontSize: compact ? FS["4xl"] : FS.d3, fontWeight: FW.heavy, letterSpacing: LS.tighter, lineHeight: 1, fontVariantNumeric: "tabular-nums", color: color ?? "#fff" }}>
            {Math.round(big * p)}{unit && <span style={{ fontSize: compact ? FS.sm : FS["2xl"], opacity: 0.6, marginLeft: 2 }}>{unit}</span>}
          </span>
        ) : (
          <span style={{ fontFamily: FONT.display, fontSize: FS["7xl"], fontWeight: FW.heavy, letterSpacing: LS.tighter, lineHeight: 1.05, maxWidth: "62%", color: color ?? "#fff" }}>{big}</span>
        )}
        {zone && <span style={{ ...(compact ? TYPE.eyebrowSm : TYPE.eyebrow), color: color ?? "#fff", marginTop: compact ? 4 : 8 }}>{zone}</span>}
        {cap && <span style={{ fontSize: FS.base, lineHeight: 1.35, color: "rgba(255,255,255,.65)", marginTop: 6, maxWidth: "58%" }}>{cap}</span>}
        {cap2 && <span style={{ fontSize: FS.base, fontWeight: FW.bold, lineHeight: 1.35, color: CLR.accentPale, marginTop: 4, maxWidth: "58%" }}>{cap2}</span>}
      </div>
    </div>
  );
}
export function RecupRing({ score, cap, width, norm }: { score: number; cap?: string; width?: number; norm?: number }) {
  return <ScoreRing fill={score} big={score} unit="/100" cap={cap} width={width} norm={norm} />;
}


/* Difficulté prévue dans l'éditeur de séance (06/11, Gildas : « remettre le curseur au même endroit
   qu'avant ») : les mêmes dix crans que la feuille de notation, en ligne, sons et vibrations compris. */
export function DifficultyCrans({ value, onChange, labels, compact = false }: { value: number; onChange: (n: number) => void; labels: Record<number, string>; compact?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const down = useRef(false);
  const cur = useRef(value);
  cur.current = value;
  const at = (e: React.PointerEvent) => { const r = ref.current!.getBoundingClientRect(); return 1 + Math.min(9, Math.floor(Math.max(0, Math.min(0.9999, (e.clientX - r.left) / r.width)) * 10)); };
  const move = (e: React.PointerEvent) => { const n = at(e); if (n !== cur.current) { hapticTick(cur.current, n); gaugeTick(n); cur.current = n; onChange(n); } };
  return (
    <div style={{ marginBottom: compact ? 0 : 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 8 }}>
        <span style={{ ...TYPE.eyebrow, color: CLR.muted }}>Difficulté prévue</span>
        <span style={{ fontSize: FS.lg, fontWeight: FW.black, color: CLR.ink }}>{labels[value]}</span>
      </div>
      <div ref={ref} role="slider" aria-label="Difficulté prévue" aria-valuemin={1} aria-valuemax={10} aria-valuenow={value} aria-valuetext={labels[value]} tabIndex={0}
        onKeyDown={e => { const n = e.key === "ArrowRight" ? Math.min(10, value + 1) : e.key === "ArrowLeft" ? Math.max(1, value - 1) : null; if (n != null) { e.preventDefault(); gaugeTick(n); onChange(n); } }}
        onPointerDown={e => { down.current = true; try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ } move(e); }}
        onPointerMove={e => { if (down.current) move(e); }}
        onPointerUp={() => { if (down.current) { down.current = false; gaugeLock(); } }}
        onPointerCancel={() => { down.current = false; }}
        style={{ display: "flex", gap: compact ? 4 : 5, height: compact ? 26 : 40, touchAction: "none", cursor: "pointer", userSelect: "none", WebkitUserSelect: "none", outline: "none" }}>
        {Array.from({ length: 10 }, (_, i) => {
          const v = i + 1, on = v <= value;
          return <span key={v} style={{ flex: 1, borderRadius: compact ? RADIUS.chip : RADIUS.chip, background: on ? chargeColor(0.15 + 0.85 * (i / 9)) : CLR.line, boxShadow: v === value ? `0 0 0 2px ${CLR.ink}` : undefined, transition: "background .15s" }} />;
        })}
      </div>
      {!compact && (
        <div style={{ ...TYPE.eyebrowSm, display: "flex", justifyContent: "space-between", marginTop: 6, color: CLR.muted }}>
          <span>{labels[1]}</span><span>{labels[10]}</span>
        </div>
      )}
    </div>
  );
}
