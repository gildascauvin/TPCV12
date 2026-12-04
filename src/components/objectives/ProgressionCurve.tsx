"use client";

import { useId } from "react";
import FlipBlock from "@/components/today/FlipBlock";
import AlertBox from "@/components/calendar/AlertBox";
import { braiseColor } from "@/lib/ringColors";
import { type Progression } from "@/lib/progressionCurve";

/* L'en-tête de l'onglet Objectifs (02/12/2026, POC « Se projeter ») : le verdict, la courbe générale
   (pointillés = progression prévue, plein = la tienne), les causes posées là où elle a fléchi, les tests
   datés posés sur la prévue, puis ce qui te freine ou t'aide. Calcul : lib/progressionCurve.ts. */

export type CurveTrophy = { id: string; label: string; date: string; metric: string | null };

const MONO = "var(--font-mono), monospace";
const FR_M = ["JANV.", "FÉVR.", "MARS", "AVR.", "MAI", "JUIN", "JUIL.", "AOÛT", "SEPT.", "OCT.", "NOV.", "DÉC."];
const dLabel = (s: string) => { const d = new Date(`${s}T12:00:00`); return `${d.getDate()} ${FR_M[d.getMonth()]}`; };
const weeksBetween = (a: string, b: string) => (Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / (7 * 86400000);

export default function ProgressionCurve({ prog, track, trophies, onOpenMetric, onOpenBilan, he = false, wide = false, since }: {
  prog: Progression;
  /** Jour d'inscription (04/12, Gildas) : avant, une ligne plate (la stagnation d'avant l'app, comme l'onboarding) ;
   *  la zone et ta ligne partent de ce jour. */
  since?: string;
  /** La courbe entière jusqu'à aujourd'hui (même départ que prog). prog = l'état au jour regardé (verdict, listes),
   *  qui n'est qu'un curseur : la courbe après lui reste ce qui s'est vraiment passé (02/12, Gildas). */
  track?: Progression;
  trophies: CurveTrophy[];
  /** Ouvre le bilan de la semaine (lundi) : le vrai BilanCarousel. */
  onOpenBilan?: (monday: string) => void; onOpenMetric?: (metric: string) => void; he?: boolean;
  /** Desktop : la courbe dessinée plus large (pas agrandie), ce qui te freine ou t'aide dessous. */
  wide?: boolean;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const past = prog.today < new Date().toISOString().slice(0, 10);
  const T = track ?? prog;
  const tro = trophies.filter(t => t.date >= T.today).sort((a, b) => a.date.localeCompare(b.date));
  const next = tro[0] ?? null;

  /* Fenêtre (02/12) : échelle de temps LINÉAIRE (les distances disent la vérité), de 4 semaines avant le jour
     regardé (les mêmes 4 semaines que « Ce qui te freine ») jusqu'au prochain test, au moins 4 semaines devant,
     au plus 14 ; un test plus loin est annoncé au bord droit. */
  /* Proportions du POC (04/12, Gildas) : moins haute, une seule rangée d'emojis, pente et décrochage plus doux. */
  /* 04/12 bis (Gildas : « effet plus net, zoomé ») : les proportions de trajSvg2 du POC, H 176 sur mobile, la prévue
     de 70 % à 28 % de la hauteur. */
  const W = wide ? 1000 : 358, H = wide ? 266 : 196, x0 = 14, x1 = W - 26;
  /* 44 px réservés sous le ruban pour les raisons des décrochages. */
  /* 04/12 ter : plus de place sous la prévue pour un décrochage plus ample (base à 60 %, montée gardée en px). */
  const LANE = -10, base = Math.round(H * (wide ? 0.6 : 0.6)), rise = wide ? 99 : 74;
  const wToday = weeksBetween(T.start, T.today), wView = weeksBetween(T.start, prog.today);
  /* Passé par défaut (03/12, Gildas) : la dernière semaine sur mobile, 2 sur desktop ; on navigue pour voir plus loin. */
  /* En retard, la fenêtre recule jusqu'à la dernière sortie de route (4 semaines au plus) : sa cause reste visible. */
  /* 04/12 quater (Gildas : « zoomer encore ») : à gauche, la dernière semaine seulement, mobile comme desktop ;
     glisser pour remonter. À droite, la fenêtre s'arrête juste après le prochain test ; les tests suivants sont
     regroupés serrés au bord droit, sans échelle de temps (leur date est dans la feuille). */
  const wS0 = Math.max(0, wView - 2);  // 04/12 : finalement 2 semaines passées (Gildas)
  /* Inscrit dans la fenêtre : on garde 2 semaines à gauche pour montrer l'« avant » (la stagnation), même sans données. */
  const wSince = since ? weeksBetween(T.start, since) : null;
  const before = wSince !== null && wSince > wView - 2 - 0.01;
  const wS = before ? Math.min(wS0, wView - 2) : wS0;
  const nextW = next ? weeksBetween(T.start, next.date) : null;
  const farPast = past && wToday > wView + 10;
  const later = farPast || !next ? [] : tro.slice(1, 4);
  const STEP = wide ? 30 : 24, xEnd = x1 - (later.length ? later.length * STEP + 6 : 0);
  const SPLIT = x0 + (x1 - x0) * (wide ? 0.45 : 0.55);
  /* Le prochain test tombe à PAD px avant le bord (ou avant le groupe des suivants), quelle que soit sa date. */
  const PAD = later.length ? (wide ? 34 : 28) : (wide ? 24 : 18), F = xEnd - SPLIT;
  const wE = farPast ? wView + 6 : nextW !== null && nextW > wView + 0.1 ? Math.max(wToday + 0.5, wView + (nextW - wView) * F / Math.max(1, F - PAD)) : wToday + 4;
  const wLive = Math.min(wToday, wE);
  /* Échelle plus large pour le passé que pour le futur (03/12, Gildas) : le passé, jusqu'au jour regardé, prend
     55 % de la largeur sur mobile (45 % sur desktop) ; le futur jusqu'au test se tasse dans le reste. Le prévu
     reste une droite à l'écran (il suit la position, pas le temps) : la courbe est illustrative. */
  const wSplit = Math.min(wE - 0.1, Math.max(wS + 0.1, wView));
  const X = (w: number) => w <= wSplit ? x0 + ((w - wS) / (wSplit - wS)) * (SPLIT - x0) : SPLIT + ((w - wSplit) / (wE - wSplit)) * (xEnd - SPLIT);
  /* La prévue reste une droite sur toute la largeur (elle suit la position, pas le temps). */
  const Gx = (x: number) => base - rise * ((x - x0) / (x1 - x0));
  const G = (w: number) => Gx(X(w));
  /* Retard au jour près (T.days, un point par jour) : un décrochage d'un jour se voit. */
  const lagAt = (w: number) => {
    const d = Math.max(0, Math.min(w, wToday)) * 7, i = Math.floor(d), D = T.days; // retard en jours
    if (!D.length) return 0;
    const a = D[Math.min(i, D.length - 1)].lag, b = D[Math.min(i + 1, D.length - 1)].lag;
    return a + (b - a) * (d - i);
  };
  /* Écart sous le prévu (02/12) : racine du retard en jours, pour qu'un tiers de journée se voie déjà (~10 px)
     sans qu'un gros retard sorte du cadre (plafond à 4 jours). */
  /* Écart plus visible (02/12, Gildas, sans changer le calcul) : ruban plus fin, amplitude plus grande, et l'écart
     entre le prévu et toi rempli en ambre. */
  /* Sortie de zone plus visible (04/12, Gildas) : jusqu'à 50 px sous la prévue sur mobile (70 en desktop), atteints à 4 jours. */
  const HB = wide ? 11 : 8, MAX_OFF = wide ? 70 : 50, OFF_DAYS = 4;
  const off = (w: number) => MAX_OFF * Math.min(1, Math.sqrt(lagAt(w) / OFF_DAYS));
  const offNow = off(wToday);
  const Yt = (w: number) => G(w) + off(Math.min(w, wToday));
  /* Comme le POC « Se projeter » : TON ruban s'arrête à aujourd'hui ; devant, l'ombre de la trajectoire prévue. */
  const band = (a: number, b: number, f: (w: number) => number) => {
    if (b - a < 0.02) return "";
    const n = Math.max(20, Math.ceil((b - a) * 14)), A: string[] = [], B: string[] = [];
    for (let i = 0; i <= n; i++) { const w = a + (b - a) * i / n, x = X(w).toFixed(1), y = f(w); A.push(`${x} ${(y - HB).toFixed(1)}`); B.push(`${x} ${(y + HB).toFixed(1)}`); }
    return `M${A.join(" L")} L${B.reverse().join(" L")}Z`;
  };
  /* Style « primitive » (04/12, Gildas : l'anneau de prod est la référence) : la trajectoire prévue est la zone
     de l'anneau, bords blancs en pointillés sur le petit fond vert du POC (comme l'anneau et les barres) ; toi, un trait jusqu'à aujourd'hui. */
  /* Couleur du trait = celle du POC « Se projeter » (Gildas) : la couleur de l'anneau selon le retard, vert sur
     ta trajectoire, ambre puis braise quand tu décroches. */
  const sc = (w: number) => braiseColor(6 + 3 * Math.min(1, Math.sqrt(lagAt(Math.min(w, wToday)) / OFF_DAYS)), 5.6, 6.4);
  const wY = before ? Math.max(wS, wSince!) : wS;
  const youSegs = (() => { if (wLive - wY < 0.02) return [] as { d: string; c: string }[]; const n = Math.max(24, Math.ceil((wLive - wY) * 14)), out: { d: string; c: string }[] = [];
    for (let i = 0; i < n; i++) { const a = wY + (wLive - wY) * i / n, b = wY + (wLive - wY) * (i + 1) / n; out.push({ d: `M${X(a).toFixed(1)} ${Yt(a).toFixed(1)} L${X(b).toFixed(1)} ${Yt(b).toFixed(1)}`, c: sc((a + b) / 2) }); }
    return out; })();
  /* Fantôme du retour (04/12, POC « La piste ») : depuis toi, en pointillé, le chemin si tes prochaines séances
     tombent dans ta zone ; chaque séance pleine efface une journée de retard, à ton rythme de la semaine. */
  const ghost = (() => {
    if (prog.today < new Date().toISOString().slice(0, 10) || !(prog.status === "late" || prog.status === "slight") || prog.catchN < 1) return "";
    const dur = prog.catchN / Math.max(1, prog.perWeek), lag0 = lagAt(wToday), n = 30;
    let d = "", xe = 0;
    for (let i = 0; i <= n; i++) {
      const w = wToday + dur * i / n;
      if (X(w) > x1) break;  // au-delà du prochain test, l'échelle continue jusqu'au bord
      const lagW = lag0 * (1 - i / n), y = G(w) + MAX_OFF * Math.min(1, Math.sqrt(lagW / OFF_DAYS));
      d += `${i ? " L" : "M"}${X(w).toFixed(1)} ${y.toFixed(1)}`; xe = X(w);
    }
    return d ? { d, xe } : null;
  })();
  /* La zone commence à l'inscription quand elle est dans la fenêtre. */
  const xz = before ? X(wY) : x0;
  const nextWk = next ? weeksBetween(T.start, next.date) : null;
  const gold = nextWk !== null && nextWk <= wE && wToday >= nextWk - 2 ? band(Math.max(wLive, nextWk - 1), nextWk, G) : "";


  const late = prog.status === "late";
  const xs = X(wToday), ys = Yt(wToday), showNow = wToday <= wE + 0.01, xv = X(wView), yv = Yt(wView);
  /* Le verdict suit le ruban (02/12, Gildas : « tu mets dans les temps quand la courbe décroche ») : un quart de
     jour de retard suffit pour ne plus être « dans les temps ». */
  const slight = prog.status === "slight";
  const ta = he ? "sa" : "ta";
  const startToday = since === prog.today;
  const big = prog.status === "start" ? (he ? (startToday ? "Sa trajectoire commence aujourd'hui." : "Sa trajectoire commence à sa première séance.") : (startToday ? "Ta trajectoire commence aujourd'hui." : "Ta trajectoire commence à ta première séance.")) : late || slight ? `En retard sur ${ta} progression.` : "Dans les temps.";
  const color = prog.status === "start" ? "#fff" : late ? "#ffc861" : slight ? "#ffd98a" : "#7ee2a0";
  /* Sous le verdict, la synthèse de ce qu'on voit sur la courbe (02/12, Gildas), tout nommé. */
  /* En retard (04/12, Gildas : la cause faisait doublon avec l'encadré) : le sous-titre dit ce qu'il faut pour
     revenir, comme le fantôme ; la cause reste dans l'encadré. */
  /* Plus de sous-titre (04/12, Gildas) : la courbe, le fantôme et l'encadré disent tout, départ compris. */
  /* Un test près d'aujourd'hui (03/12) : son trophée monte au-dessus du prévu sur une tige, pour ne pas se poser sur
     toi ni sur le rond « PRÉVU » ; les emojis verts de cette colonne passent sous le ruban. */
  const nearX = (x: number) => showNow && Math.abs(x - xs) < (wide ? 60 : 44);
  const shown = farPast ? tro.filter(t => weeksBetween(T.start, t.date) <= wE) : next ? [next] : [];

  return (
    <div style={{ color: "#fff", display: "flex", flexDirection: "column", gap: wide ? 18 : 10 }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 0 }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 6, padding: "2px 4px 0", marginBottom: wide ? 34 : 26, textAlign: "center", alignItems: "center" }}>  {/* 04/12 : plus d'air sous le titre (Gildas). */}
        {/* 04/12 : plus de surtitre « Ta progression · au … » : la date est déjà dans le calendrier du haut. */}
        <h2 style={{ margin: 0, fontSize: 29, fontWeight: 900, letterSpacing: "-.025em", lineHeight: 1.1, color }}>{big}</h2>
      </div>

      {/* 04/12 : plus de glissement ni de remontage à chaque semaine (Gildas : « naviguer sans rafraîchir ») : le
          calendrier du haut change la semaine, la courbe se redessine en place ; l'animation d'arrivée ne joue qu'une fois. */}
      <div>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ display: "block", width: "100%", height: "auto", overflow: "visible" }} role="img"
        aria-label={`${big} Ruban : ${he ? "sa" : "ta"} progression, qui plonge quand ${he ? "il prend" : "tu prends"} du retard. Pointillé fin : la progression prévue, avec les tests datés.`}>
        <style>{`.tpc-pc-pulse{animation:tpcPcPulse 2.4s ease-out infinite;transform-box:fill-box;transform-origin:center}@keyframes tpcPcPulse{0%{transform:scale(1);opacity:.7}100%{transform:scale(2.2);opacity:0}}.tpc-pc-reveal{animation:tpcPcReveal 1.8s cubic-bezier(.4,0,.2,1) both;transform-box:fill-box;transform-origin:left center}@keyframes tpcPcReveal{from{transform:scaleX(0)}to{transform:scaleX(1)}}.tpc-pc-pop{animation:tpcPcPop .4s cubic-bezier(.3,1.4,.5,1) both;transform-box:fill-box;transform-origin:center}@keyframes tpcPcPop{from{opacity:0;transform:translateY(-8px) scale(.6)}to{opacity:1;transform:none}}.tpc-pc-in{animation:tpcPcIn .45s ease both}@keyframes tpcPcIn{from{opacity:0}to{opacity:1}}.tpc-pc-glow{animation:tpcPcGlow 1.1s ease-out 1.9s both;transform-box:fill-box;transform-origin:center}@keyframes tpcPcGlow{0%{transform:scale(.4);opacity:0}35%{opacity:1}100%{transform:scale(1.9);opacity:0}}@media (prefers-reduced-motion:reduce){.tpc-pc-glow{animation:none;opacity:0}.tpc-pc-pulse{animation:none;opacity:0}.tpc-pc-reveal,.tpc-pc-pop,.tpc-pc-in{animation:none}}`}</style>
        {/* À l'arrivée (03/12, Gildas : « l'animation quand on arrive sur la courbe ») : ton ruban se dessine jusqu'à
            aujourd'hui, les emojis tombent dans l'ordre des jours, puis le rond « PRÉVU » et toi. */}
        <clipPath id={`${uid}r`}><rect className="tpc-pc-reveal" x={0} y={-40} width={xs + 30} height={H + 80} /></clipPath>
        <defs>
          <radialGradient id={`${uid}h`}><stop offset="0" stopColor="rgba(255,200,97,.45)" /><stop offset="1" stopColor="rgba(255,200,97,0)" /></radialGradient>
        </defs>


        {/* La trajectoire prévue (POC, Gildas 04/12) : le petit fond vert de la zone et une ligne pointillée discrète
            au centre, plutôt qu'un cadre pointillé. */}
        {/* La marge continue sous l'« avant » (04/12, Gildas : continuité visuelle) : plate jusqu'à l'inscription, puis elle monte. */}
        <path d={`M${x0} ${(Gx(xz) - HB).toFixed(1)} L${xz} ${(Gx(xz) - HB).toFixed(1)} L${x1} ${(Gx(x1) - HB).toFixed(1)} L${x1} ${(Gx(x1) + HB).toFixed(1)} L${xz} ${(Gx(xz) + HB).toFixed(1)} L${x0} ${(Gx(xz) + HB).toFixed(1)}Z`} fill="rgba(95,174,126,.13)" />
        <path d={`M${xz} ${Gx(xz).toFixed(1)} L${x1} ${Gx(x1).toFixed(1)}`} fill="none" stroke="rgba(255,255,255,.4)" strokeWidth={1.2} strokeDasharray="4 5" />
        {/* Avant l'inscription (04/12, Gildas ; même récit que l'onboarding) : la stagnation, une ligne plate et terne
            qui casse vers le haut le jour où il entre dans l'app. Stylisée : on ne connaît pas son passé. */}
        {before && <>
          {/* Dégradé comme ta ligne (04/12, Gildas) : la couleur « trop léger » de l'anneau (pas assez de stimulus, la
              stagnation), qui rejoint le vert de ta zone à l'inscription. */}
          <defs><linearGradient id={`${uid}av`} gradientUnits="userSpaceOnUse" x1={x0} x2={xz} y1={0} y2={0}>
            <stop offset="0" stopColor={braiseColor(3, 5.6, 6.4)} stopOpacity={0.55} /><stop offset=".7" stopColor={braiseColor(4.6, 5.6, 6.4)} stopOpacity={0.8} /><stop offset="1" stopColor={braiseColor(6, 5.6, 6.4)} />
          </linearGradient></defs>
          <path d={`M${x0} ${Gx(xz).toFixed(1)} L${xz} ${Gx(xz).toFixed(1)}`} fill="none" stroke={`url(#${uid}av)`} strokeWidth={wide ? 4.5 : 3.6} strokeLinecap="round" />
          <text x={x0 + 2} y={Gx(xz) - 10} fontFamily={MONO} fontSize={10} fontWeight={700} letterSpacing=".12em" fill="rgba(255,255,255,.4)">AVANT</text>
        </>}
        {(() => { const wa = before ? wY : wS, ang = Math.atan2(G(wE) - G(wa), X(wE) - X(wa)) * 180 / Math.PI, lx = X(wa) + (before ? 10 : 4), ly = G(wa) + ((lx - X(wa)) / (X(wE) - X(wa))) * (G(wE) - G(wa)) - HB - 5;
          return <text x={lx} y={ly} transform={`rotate(${ang.toFixed(2)} ${lx} ${ly})`} fontFamily={MONO} fontSize={10} fontWeight={700} letterSpacing=".12em" fill="rgba(126,226,160,.8)">OPTIMAL</text>; })()}
        {gold && <path d={gold} fill="rgba(255,200,97,.32)" />}
        {/* Pas en blanc (04/12, Gildas) : le fantôme part de ta couleur d'aujourd'hui et finit au vert de la zone. */}
        {ghost && <>
          <defs><linearGradient id={`${uid}g`} gradientUnits="userSpaceOnUse" x1={xs} x2={ghost.xe} y1={0} y2={0}><stop offset="0" stopColor={sc(wToday)} /><stop offset="1" stopColor={braiseColor(6, 5.6, 6.4)} /></linearGradient></defs>
          <path className="tpc-pc-in" style={{ animationDelay: "1.8s" }} d={ghost.d} fill="none" stroke={`url(#${uid}g)`} strokeWidth={2.2} strokeDasharray="4 4" strokeLinecap="round" />
        </>}
        <g clipPath={`url(#${uid}r)`}>{youSegs.map((g, k) => <path key={k} d={g.d} fill="none" stroke={g.c} strokeWidth={wide ? 4.5 : 3.6} strokeLinecap="round" />)}</g>
        {showNow && <line x1={xs} x2={xs} y1={LANE + 14} y2={H - 16} stroke="rgba(255,255,255,.45)" strokeWidth={1.5} />}
        {past && <line x1={xv} x2={xv} y1={LANE + 14} y2={H - 16} stroke="rgba(255,255,255,.55)" strokeWidth={1.5} />}
        {/* 04/12 (Gildas) : plus d'emojis sur la courbe. Elle reste macro (suis-je sur ma trajectoire ?) ; le pourquoi est
            dans l'encadré, au jour près dans la frise du Programme et dans le bilan (glisser = la semaine d'avant). */}

        {shown.map((t, k) => {
          const w = weeksBetween(T.start, t.date), x = X(w), b = k === 0 ? 30 : 18, lift = nearX(x) ? b / 2 + 26 : 0, y = G(w) - lift;
          const open = t.metric && onOpenMetric ? () => onOpenMetric(t.metric!) : undefined;
          const anc = x > W - 80 ? "end" : "middle", lx = anc === "end" ? x + b / 2 : x;
          const name = t.label.length > 22 ? `${t.label.slice(0, 21)}…` : t.label;
          return (
            <g key={t.id} onClick={open} style={{ cursor: open ? "pointer" : undefined }} role={open ? "button" : undefined} aria-label={`${t.label}, test le ${dLabel(t.date).toLowerCase()}`}>
              {lift > 0 ? <line x1={x} x2={x} y1={y + b / 2} y2={G(w) - 3} stroke="rgba(255,200,97,.7)" strokeWidth={1.6} />
                : <line x1={x} x2={x} y1={y + b / 2 + 2} y2={H - 16} stroke="rgba(255,255,255,.22)" strokeWidth={1.5} strokeDasharray="2 4" />}
              {lift > 0 && <circle cx={x} cy={G(w)} r={3} fill="#ffc861" />}
              {k === 0 && <circle cx={x} cy={y} r={b * 1.6} fill={`url(#${uid}h)`} />}
              <rect x={x - b / 2} y={y - b / 2} width={b} height={b} rx={b * 0.28} fill="#e8470c" />
              <text x={x} y={y + b * 0.17} textAnchor="middle" fontSize={b * 0.48}>🏆</text>
              {/* Seul le prochain test porte son nom et sa date (04/12, comme le POC) : les suivants se chevauchaient. */}
              {k === 0 && <text x={lx} y={y - b / 2 - 21} textAnchor={anc} fontSize={12.5} fontWeight={800} fill="#fff">{name}</text>}
              {k === 0 && <text x={lx} y={y - b / 2 - 8} textAnchor={anc} fontFamily={MONO} fontSize={10} fontWeight={700} fill="#ffc861">{dLabel(t.date)}</text>}
            </g>
          );
        })}
        {/* Les tests suivants, regroupés au bord droit : petits trophées serrés sur la prévue, sans texte. */}
        {later.map((t, k) => {
          const x = xEnd + 6 + STEP * (k + 0.5), y = Gx(x), b = wide ? 22 : 18;
          const open = t.metric && onOpenMetric ? () => onOpenMetric(t.metric!) : undefined;
          return (
            <g key={t.id} onClick={open} style={{ cursor: open ? "pointer" : undefined }} role={open ? "button" : undefined} aria-label={`${t.label}, test le ${dLabel(t.date).toLowerCase()}`}>
              <rect x={x - b / 2} y={y - b / 2} width={b} height={b} rx={b * 0.28} fill="rgba(232,71,12,.6)" />
              <text x={x} y={y + b * 0.17} textAnchor="middle" fontSize={b * 0.48}>🏆</text>
            </g>
          );
        })}

        {showNow && (!past || Math.abs(xs - xv) > 50) && <text x={xs} y={H - 4} textAnchor={xs > W - 30 ? "end" : xs < 30 ? "start" : "middle"} fontFamily={MONO} fontSize={10.5} fontWeight={700} fill="#fff">AUJ.</text>}
        {past && <text x={xv} y={H - 4} textAnchor={xv < 30 ? "start" : "middle"} fontFamily={MONO} fontSize={10.5} fontWeight={700} fill="#fff">{dLabel(prog.today)}</text>}
        {/* Toi, aujourd'hui (POC) : point blanc et son halo. */}
        {showNow && <>
          <g className="tpc-pc-in" style={{ animationDelay: "1.6s" }}>
          <circle cx={xs} cy={ys} r={wide ? 16 : 13} fill={sc(wToday)} opacity={.25} />
          {/* Dans les temps (03/12) : un éclat vert, une fois, puis un liseré qui reste : la réussite se voit. */}
          {prog.status === "ok" && <>
            <circle className="tpc-pc-glow" cx={xs} cy={ys} r={wide ? 22 : 18} fill="rgba(126,226,160,.35)" />
            <circle cx={xs} cy={ys} r={wide ? 12 : 10} fill="none" stroke="#7ee2a0" strokeWidth={2} />
          </>}
          <circle className="tpc-pc-pulse" cx={xs} cy={ys} r={wide ? 8 : 6.5} fill="none" stroke={prog.status === "ok" ? "#7ee2a0" : "#fff"} strokeWidth={1.4} />
          <circle cx={xs} cy={ys} r={wide ? 8 : 6.5} fill="#fff" stroke={sc(wToday)} strokeWidth={3} />
          </g>
        </>}
        {/* Essai (04/12, Gildas) : récup basse au point forme, la pente du jour s'annonce en pointillé ; la séance
            dans ta zone l'effacera presque, hors zone elle la confirmera. */}
        {showNow && !past && prog.dip > 0 && (() => {
          /* 04/12 (Gildas) : le pointillé plonge puis remonte dans la zone : « en allégeant, tu y restes ». Le point, lui, ne
             bouge pas : un point forme honnête ne coûte rien. */
          const xd = xs + (wide ? 70 : 44), xr = xs + (wide ? 150 : 96), yr = Gx(xr), lagD = lagAt(wToday) + prog.dip, yd = Gx(xd) + MAX_OFF * Math.min(1, Math.sqrt(lagD / OFF_DAYS));
          const cD = braiseColor(6 + 3 * Math.min(1, Math.sqrt(lagD / OFF_DAYS)), 5.6, 6.4);
          return <g className="tpc-pc-in" style={{ animationDelay: "1.9s" }}>
            <defs><linearGradient id={`${uid}d`} gradientUnits="userSpaceOnUse" x1={xs} x2={xr} y1={0} y2={0}><stop offset="0" stopColor={sc(wToday)} /><stop offset=".45" stopColor={cD} /><stop offset="1" stopColor={braiseColor(6, 5.6, 6.4)} /></linearGradient></defs>
            <path d={`M${xs} ${ys} C${xs + (xd - xs) * 0.5} ${ys} ${xd - (xd - xs) * 0.4} ${yd} ${xd} ${yd} S${xr - (xr - xd) * 0.5} ${yr} ${xr} ${yr}`} fill="none" stroke={`url(#${uid}d)`} strokeWidth={2.6} strokeDasharray="3 4" strokeLinecap="round" />
          </g>;
        })()}
        {/* Jour regardé : un simple curseur sur la courbe réelle. */}
        {past && <circle cx={xv} cy={yv} r={6} fill="#fff" stroke="#0b1013" strokeWidth={2.5} />}
      </svg>
      </div>
      </div>

      {/* L'encadré du conseil (04/12, Gildas) : le même gabarit que le « Conseil du jour » de /today (FlipBlock sans
          dos + AlertBox nue), centré. Aussi en remontant le calendrier : le conseil et le bilan de ce jour-là. */}
      {prog.next && (
        <div style={{ width: "100%", maxWidth: 560, margin: "4px auto 0" }}>
          <FlipBlock
            /* Coach (04/12) : le même encadré, c'est le conseil que son sportif lit. */
            frontLabel={he ? "Le conseil qu'il reçoit" : prog.status === "start" && !prog.dip ? "Ton rendez-vous" : late || slight ? "Pour revenir sur ta trajectoire" : "Pour rester sur ta trajectoire"}
            front={<AlertBox variant="bare" alert={{ border: "transparent", glow: "transparent", text: `\n${prog.next.text}\n${prog.next.sub}` }} />}
            actions={onOpenBilan && prog.status !== "start" ? (
              <div style={{ display: "flex", justifyContent: "center", marginBottom: 2 }}>
                <button type="button" onClick={() => onOpenBilan(prog.next!.week)} style={{ padding: "9px 16px", borderRadius: 12, border: "none", background: "rgba(255,255,255,.08)", color: "#fff", fontFamily: "inherit", fontSize: 13, fontWeight: 800, cursor: "pointer" }}>Bilan détaillé ›</button>
              </div>
            ) : undefined}
          />
        </div>
      )}
    </div>
  );
}

