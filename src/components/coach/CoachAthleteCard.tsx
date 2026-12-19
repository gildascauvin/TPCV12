"use client";

import { pressable } from "@/lib/pressable";
import { proposalOfDay } from "@/lib/sessionInsight";
import { useState } from "react";
import { proposalPersonal } from "@/lib/autoregPersonal";
import TodaySessionCard from "@/components/sessions/TodaySessionCard";
import EmptyDayCard from "@/components/sessions/EmptyDayCard";
import DiffGauge from "@/components/calendar/DiffGauge";
import AutoregButtons from "@/components/sessions/AutoregButtons";
import type { RingLegend } from "@/components/sessions/DecisionRing";
import { RestDecisionRing, DoneDecisionRing, restZoneFromFeel, restTitle } from "@/components/sessions/DecisionRing";
import { breathForDir } from "@/lib/ringAmbience";
import { validDecision } from "@/lib/autoregDecisionRecord";
import LockedBlur from "@/components/paywall/LockedBlur";
import LockedRendezvous, { missedLine } from "@/components/paywall/LockedRendezvous";
import AlertBox from "@/components/calendar/AlertBox";
import ShareButton from "@/components/sessions/ShareButton";
import UnseenDot, { hasUnseenAttachment } from "@/components/sessions/UnseenDot";
import { zoneLabel, wellnessColor } from "@/lib/wellness";
import { BEHAVIOR_META } from "@/lib/behaviors";
import { ExerciseLineView, SessionSynthesis, exerciseViews } from "@/components/sessions/ExerciseLineView";
import { cransText, pctToPoints, qualitativeDifficulty, type AutoregOriginal } from "@/lib/autoregulation";
import { typicalRecovery } from "@/lib/typicalRecovery";
import { computeDecisionCard, decisionCardColor, withTitle, type DecisionDay } from "@/lib/decisionCard";
import PhaseLine from "@/components/calendar/PhaseLine";
import FlipBlock from "@/components/today/FlipBlock";
import SheetModal from "@/components/ui/SheetModal";
import EveningBlock from "@/components/today/EveningBlock";
import { computeForecast } from "@/lib/forecast";
import { wellnessSignal } from "@/lib/wellnessBaseline";
import { pronosticZone, pronosticText, pronosticTitle } from "@/lib/pronosticZone";
import { RECUP_NORM, atNorm, eveningKicker, pronosticRecupLevel, seanceRel, seanceZoneFor, statusFromValue } from "@/lib/recupRing";
import { formAt } from "@/lib/checkinInsight";
import DecisionRing from "@/components/sessions/DecisionRing";
import { useBehaviorLogs, localDate } from "@/lib/behaviorLogs";
import { PhaseCollecting, type CollectProgress } from "@/components/conseils/AnalyticsCollecting";
import {
  Z_SWC, Z_MODERATE, relativeZoneLabel,
  type WellnessBaselineResult, type Perspective as BaselinePerspective,
} from "@/lib/wellnessBaseline";
import type { TrendCode, TrendInput } from "@/lib/trainingLoad";
import type { CoachAthlete, CoachViewSession, Session, WellnessDaily } from "@/types";
import DoneBurst, { useJustDone } from "@/components/sessions/DoneBurst";
import { CLR, FS, FW, LS, RADIUS, GRAD, SHADOW, alpha, FONT, TYPE } from "@/lib/theme";
import { buttonStyle } from "@/components/ui/Button";

/* Séance future : la jauge ne touche que la difficulté prévue, l'aperçu ne modifie pas les charges. */
const isFutureDate = (date: string) => date > new Date().toLocaleDateString("sv-SE");

/* Carte sportif de Coach Control — extraite de CoachClient.tsx pour être réutilisable ailleurs
   (ex. aperçu onboarding coach) sans dupliquer la logique décision/risque. */

// Dégradé séquentiel bleu (wellnessColor) — voir SparkLineClient.tsx pour la doc complète du
// choix. null garde son propre gris translucide (ring vide, pas une valeur basse).
export function scoreColor(s: number | null) { return s === null ? "rgba(255,255,255,0.18)" : wellnessColor(s); }

export function WellnessRing({ score, size = 72, label }: {
  score: number | null; size?: number;
  /* Texte sous le score, DANS le ring (2026-09-24, delta layout POC — `.ring .state`, coloré comme
     le score, remplace le libellé générique "well."). `undefined` = comportement inchangé ("well.",
     gris neutre) pour les appelants qui n'ont pas de zone à afficher ici (ex. ring "Récupération
     équipe" de CoachClient.tsx, une moyenne d'équipe n'a pas de zone individuelle). */
  label?: string;
}) {
  const r = Math.round(size * 0.423);
  const circ = +(2 * Math.PI * r).toFixed(1);
  const pct = score !== null ? Math.max(0, Math.min(100, score)) : 0;
  const offset = +(circ * (1 - pct / 100)).toFixed(1);
  const sw = Math.round(size * 0.077);
  const color = scoreColor(score);
  return (
    <div style={{ position: "relative", flexShrink: 0, width: size, height: size, borderRadius: "50%", background: `linear-gradient(145deg,${CLR.ink},${CLR.slate})`, filter: "drop-shadow(0 6px 16px rgba(0,0,0,.18))" }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ transform: "rotate(-90deg)", display: "block" }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth={sw} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={sw}
          strokeDasharray={circ} strokeDashoffset={offset} strokeLinecap="round"
          style={{ transition: "stroke-dashoffset 0.5s ease" }} />
      </svg>
      <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "0 4px" }}>
        <span style={{ fontFamily: FONT.mono, fontSize: Math.round(size * 0.307), fontWeight: FW.bold, lineHeight: 1, letterSpacing: LS.tight, color }}>{score !== null ? score : "—"}</span>
        <span style={{ fontSize: label ? Math.round(size * 0.1) : Math.round(size * 0.11), fontWeight: FW.black, letterSpacing: LS.caps, color: label ? color : "rgba(255,255,255,0.56)", marginTop: 2, fontFamily: FONT.mono, textTransform: "uppercase", textAlign: "center", lineHeight: 1.1 }}>{label ?? "well."}</span>
      </div>
    </div>
  );
}

export function maxDiffToday(athleteId: string, sessions: CoachViewSession[]) {
  const s = sessions.filter(x => x.athlete_id === athleteId);
  return s.length ? Math.max(...s.map(x => x.target_difficulty ?? 6)) : 0;
}

/* trend?: résultat de classifyTrend() (trainingLoad.ts) sur les 7j courants vs 7j précédents du
   sportif — optionnel partout, absent pour tous les appelants qui n'ont pas cet historique
   (alerts.ts, aperçu onboarding WeekPreviewStep) : comportement strictement inchangé pour eux. */
const TREND_ALERT: ReadonlySet<TrendCode> = new Set<TrendCode>(["accumulation", "fatigue_persistante"]);

/* `baseline` (optionnel, partout) : dès que l'historique du sportif est suffisant, ces 3 fonctions
   comparent au Z-score personnel (src/lib/wellnessBaseline.ts) plutôt qu'au score absolu — absent/
   `hasEnoughHistory=false` = repli exact sur `a.wellness_score` en absolu, comportement 100%
   inchangé pour tout appelant qui ne fournit pas encore ce paramètre (ex. aperçu onboarding). Le
   garde-fou absolu (`baseline.guardRailTriggered`, score composite brut < 40) escalade toujours au
   palier le plus sévère même si le Z lit "dans sa norme" — jamais masqué par une norme perso basse. */
function isLowZ(baseline?: WellnessBaselineResult | null): boolean {
  if (!baseline?.hasEnoughHistory || baseline.composite.z === null) return false;
  return baseline.composite.z < -Z_MODERATE || baseline.guardRailTriggered;
}
function isMildLowZ(baseline?: WellnessBaselineResult | null): boolean {
  if (!baseline?.hasEnoughHistory || baseline.composite.z === null) return false;
  return baseline.composite.z < -Z_SWC || baseline.guardRailTriggered;
}

/* `monotonyVal`/`strainVal` (optionnel, 2026-09) — mêmes seuils "watch" que monotonySuggestion()/
   strainSuggestion() (decisionCard.ts, monotony()/strain() de trainingLoad.ts, Foster 1998) : un
   athlete signalé UNIQUEMENT par sa monotonie/contrainte doit atterrir dans "À décider maintenant",
   pas "Plan cohérent" — sinon sa carte peut afficher une vraie alerte dans une section qui dit le
   contraire. `undefined`/absent = comportement 100% inchangé (repli sur jour+tendance seuls, ex.
   alerts.ts qui n'a pas cette donnée). */
export function attention(a: CoachAthlete, maxDiff: number, trend?: TrendCode | null, baseline?: WellnessBaselineResult | null, monotonyVal?: number | null, strainVal?: number | null) {
  if (trend && TREND_ALERT.has(trend)) return true; // charge en accumulation ou fatigue persistante : alerte même si le snapshot du jour semble OK
  if ((monotonyVal ?? 0) >= 2 || (strainVal ?? 0) >= 6000) return true;
  if (a.wellnessFilledToday === false) return maxDiff >= 8; // pas de wellness du jour : seule une séance dure prévue justifie une alerte
  /* Une séance dure ne suffit PLUS à elle seule (2026-09-27, retour de Gildas — "pourquoi un sportif
     57 Équilibré, RPE prévu 9 est dans 'à décider' sans action à faire ?"). L'ancien `|| maxDiff >= 8`
     inconditionnel était cohérent avec l'ancien modèle de reco (qui comparait la forme à la difficulté
     prévue, donc une séance dure produisait presque toujours un Alléger) ; depuis que la reco se
     calcule sur l'écart à la norme personnelle, un sportif à sa norme n'a AUCUNE action à faire sur
     une séance dure — la séance est dure parce que le bloc le veut. Le classer "à décider" laissait
     donc une carte sans geste possible. Les seuils retenus ici sont exactement ceux qui produisent une
     suggestion dans computeAutoregSuggestion (Z_SWC côté relatif, bande neutre 60-80 côté absolu),
     pour que les deux ne puissent plus diverger. Le côté SURCHARGE est couvert séparément par
     hasCardSuggestion() dans CoachClient.tsx. */
  if (baseline?.hasEnoughHistory) return isMildLowZ(baseline);
  return a.wellness_score < 60;
}

export function riskScore(a: CoachAthlete, maxDiff: number, trend?: TrendCode | null, baseline?: WellnessBaselineResult | null, monotonyVal?: number | null, strainVal?: number | null): number {
  let score = 0;
  if (a.wellnessFilledToday !== false) {
    if (baseline?.hasEnoughHistory) {
      if (isLowZ(baseline)) score += 4;
      else if (isMildLowZ(baseline)) score += 2;
    } else {
      if (a.wellness_score < 55) score += 4;
      else if (a.wellness_score < 65) score += 2;
    }
  }
  if (maxDiff >= 8) score += 3;
  else if (maxDiff >= 6) score += 1;
  if (trend && TREND_ALERT.has(trend)) score += 2;
  // Même poids que maxDiff (8→+3 critique, 6-7→+1 watch) — cohérent avec monotonySuggestion()/
  // strainSuggestion() de decisionCard.ts (2.5/10000 = 🚨, 2/6000 = ⚠️).
  if ((monotonyVal ?? 0) >= 2.5 || (strainVal ?? 0) >= 10000) score += 3;
  else if ((monotonyVal ?? 0) >= 2 || (strainVal ?? 0) >= 6000) score += 1;
  return score;
}

/* `selfView` (2026-08-17, réutilisation de CoachCard pour la carte "toi" du sportif dans
   l'onboarding — voir DecisionStep.tsx) : 2 des branches ci-dessous parlent de l'athlète à la 3e
   personne ("vérifier avec lui", "qu'il n'enchaîne pas dur"), correct quand c'est un coach qui
   regarde un vrai sportif, faux quand la carte représente l'utilisateur lui-même. `undefined`/
   `false` par défaut : comportement 100% inchangé pour /coach et /coach/planning. */
export function decisionText(a: CoachAthlete, maxDiff: number, trend?: TrendCode | null, selfView?: boolean, baseline?: WellnessBaselineResult | null) {
  if (trend === "accumulation") return "Charge en hausse cette semaine + récupération qui se dégrade : accumulation à surveiller.";
  if (trend === "fatigue_persistante") return "Charge en baisse mais récupération toujours dégradée : fatigue pas encore résorbée.";
  if (a.wellnessFilledToday === false) {
    if (maxDiff >= 8) return selfView
      ? "Récupération non renseignée aujourd'hui + séance très dure prévue : vérifie avant de te lancer."
      : "Récupération non renseignée aujourd'hui + séance très dure prévue : vérifier avec lui avant.";
    return "Récupération non renseignée aujourd'hui.";
  }
  const useZ = baseline?.hasEnoughHistory ?? false;
  const mildLowZ = useZ ? isMildLowZ(baseline) : a.wellness_score < 65;
  const mildLabel = useZ ? "Un peu fatigué" : "Récupération légèrement basse";
  // Le cas "Fatigué + séance dure" est désormais entièrement couvert par computeAutoregSuggestion()
  // (chips Alléger, seuils Z_SWC/diff≥8 — voir autoregulation.ts) : decisionText() n'est appelé
  // qu'en repli quand computeAutoregSuggestion() a déjà renvoyé null (tous les appelants), donc plus
  // jamais atteint pour ce cas précis — branche retirée plutôt que laissée en texte incohérent
  // ("alléger maintenant" sans bouton pour le faire).
  if (maxDiff >= 8) return selfView
    ? "Séance très dure prévue : assure-toi de ne pas enchaîner trop dur."
    : "Séance très dure prévue : vérifier qu'il n'enchaîne pas dur.";
  if (mildLowZ && maxDiff <= 4) return `${mildLabel}, séance ${qualitativeDifficulty(maxDiff)} : rien à changer, surveiller demain.`;
  if (mildLowZ) return "Récupération à surveiller : réduire le volume ou vérifier la difficulté réelle.";
  return "Plan cohérent : suivre la difficulté réelle.";
}

/* Zone relative si `baseline` est fourni et son historique suffisant, sinon repli exact sur
   l'ancien zoneLabel() absolu (comportement inchangé pour tout appelant qui ne câble pas encore
   `baseline`, ex. aperçu onboarding). */
function zoneLabelFor(score: number | null, baseline: WellnessBaselineResult | null | undefined, perspective: BaselinePerspective): string {
  if (score === null) return "Non renseigné";
  if (baseline?.hasEnoughHistory) return relativeZoneLabel(baseline, perspective);
  return zoneLabel(score);
}

export function CoachCard({ athlete, sessions, isPriority, isReviewed, onDecide, onApplyAdjust, onUndoAdjust, onAutoregDecided, onAutoregUndone, tourId, trend, trendInput, recentSessions = [], coachName, selfView, isActive, baseline, externalPreviewPct, showPhase = false, onAddSession, onProgram, programPill, locked = false, onUnlock, lockedBare = false, collect = null, onSetDifficulty, page = false, onEditSession, actionRequest = null, onCheckin, onCompleteSession, ringLegend, forecastHistory, isToday = false, isTomorrow = false }: {
  /** Vue de demain : l'anneau montre la zone pronostiquée d'après sa soirée (16/12). */
  isTomorrow?: boolean;
  /** Pronostic (15/12, parité coach) : historique point forme du sportif (celui des analyses coach) et vue du jour. */
  forecastHistory?: WellnessDaily[];
  isToday?: boolean;
  /* Lot 4 côté coach (06/11) : légende Récup / Charge sous l'anneau, ouvre le détail du sportif. */
  ringLegend?: RingLegend;
  athlete: CoachAthlete;
  sessions: CoachViewSession[];
  isPriority: boolean;
  isReviewed: boolean;
  onDecide: () => void;
  /* Écriture réelle de la décharge/surcharge — déléguée au parent (callSessionAPI côté coach,
     RLS bloque l'écriture cross-user directe). Jamais appelé pour "Maintenir" (aucune donnée
     à modifier dans ce cas). */
  onApplyAdjust: (session: CoachViewSession, pct: number) => Promise<void>;
  /* "Annuler" une décision déjà appliquée — réécrit notes/target_difficulty d'origine tels quels
     (snapshot capturé au moment de l'application, voir autoregulation.ts), jamais une inversion
     calculée de parseAndApply()/adjustDifficulty(). */
  onUndoAdjust: (session: CoachViewSession, original: AutoregOriginal) => Promise<void>;
  /* Marque l'athlète "traité" (Maintenir OU décharge/surcharge appliquée) — garde le compteur
     "Décisions restantes" du bandeau du haut synchronisé avec ce chemin de décision rapide. */
  onAutoregDecided: () => void;
  /* Symétrique : "Annuler" repasse l'athlète en attente de décision. */
  onAutoregUndone: () => void;
  /* "+ Ajouter une séance" en bas de la carte (2026-09-30, Gildas : "comme sur la partie sportif") —
     même bouton que /today et le Planning. Absent = pas de bouton (aperçus onboarding/paywall). */
  onAddSession?: () => void;
  /* Lien "Ou démarrer un programme" sous "+ Ajouter une séance" quand pas de séance (2026-10-05). */
  onProgram?: () => void;
  /* Bandeau programme (ProgramBanner) posé juste au-dessus de la carte séance. */
  programPill?: React.ReactNode;
  /* Revue en swipe (CoachDecisionDeck) : transmis tel quel à la jauge de décision. */
  actionRequest?: { kind: "apply" | "maintain"; nonce: number } | null;
  tourId?: string;
  trend?: TrendCode | null;
  /* Input brut de la tendance (charge %/delta wellness/delta RPE) — nécessaire pour describeTrend()
     dans la carte décision unifiée (decisionCard.ts, 2026-09), `trend` (le seul code) ne suffit plus
     à produire le texte affiché. `undefined`/absent = la tendance ne peut jamais gagner la
     combinaison de signaux, repli sur le signal du jour seul (comportement 100% inchangé pour tout
     appelant qui ne le fournit pas encore — aperçu onboarding, sandbox). */
  trendInput?: TrendInput | null;
  /* Historique récent (≥7j, séances) du sportif — pour la monotonie/contrainte (Foster 1998) de la
     carte décision. `undefined`/absent = signal monotonie/contrainte indisponible (repli gracieux),
     comportement 100% inchangé pour tout appelant qui ne le fournit pas encore. */
  recentSessions?: Session[];
  /* Ligne Phase (2026-09-29, Coach Control uniquement) : insight croisé charge × récup à la
     3e personne. Absent = carte inchangée (aperçu onboarding). */
  showPhase?: boolean;
  coachName?: string;
  /* Carte représentant l'utilisateur lui-même (pas un vrai sportif suivi par un coach) — bascule
     decisionText()/autoregAdvice() en 2e personne. Voir décisionText() ci-dessus. `undefined` par
     défaut, zéro impact sur /coach et /coach/planning. */
  selfView?: boolean;
  /* Passé tel quel à AutoregButtons — évite de marquer "traité" localement quand onApplyAdjust
     n'a en réalité rien écrit (compte non actif, requireSubscription a juste déclenché le
     paywall/signup). `undefined`/absent = toujours considéré actif (usages onboarding/aperçus,
     jamais réellement gatés — voir AutoregButtons.tsx). */
  /* Freemium (2026-10-02) : une seule pancarte par écran — les cartes floutées suivantes n'ont pas de bouton. */
  lockedBare?: boolean;
  /* Pleine page (2026-10-04) : sportif sélectionné sur l'Accueil coach — même vue que l'Accueil du
     sportif (pas de cadre, grand anneau, toutes les séances du jour en cartes blanches). */
  page?: boolean;
  /* Pleine page : ouvrir une séance précise (sinon onDecide, qui ouvre la séance principale). */
  onEditSession?: (s: CoachViewSession) => void;
  /* Pleine page, sportif inscrit (2026-10-26) : le coach fait le point forme du sportif et note sa
     séance (RPE + durée), mêmes boutons que l'Accueil du sportif. Absent = pas de bouton. */
  onCheckin?: () => void;
  onCompleteSession?: (s: CoachViewSession) => void;
  /* Collecte (2026-10-02) : sportif sans assez d'historique, carte lisible → progression à la place de la phase. */
  collect?: CollectProgress | null;
  /* Gratuit : change le seul RPE prévu de la séance (jauge sans zone). */
  onSetDifficulty?: (session: CoachViewSession, difficulty: number) => Promise<void>;
  isActive?: boolean;
  /* Baseline personnelle (Z-score, src/lib/wellnessBaseline.ts) du sportif — calculée par le parent
     (historique multi-jours réel pour un vrai sportif, historique synthétique déterministe via
     syntheticBaselineFor()/src/lib/sandboxFixtures.ts pour un sportif démo/aperçu onboarding — même
     calcul dans les deux cas, jamais deux formules séparées). `undefined`/absent = repli automatique
     sur les seuils absolus actuels, comportement 100% inchangé. */
  baseline?: WellnessBaselineResult | null;
  /* Aperçu live imposé par le parent (2026-09-04, aperçu onboarding — DecisionStep.tsx, jauge de
     forme démo) — prioritaire sur `previewPct` interne (piloté par les chips d'AutoregButtons via
     `onPreviewChange`). `undefined` par défaut = comportement 100% inchangé (previewPct interne
     pilote seul, ex. /coach, /coach/planning). `null` explicite = force l'absence de preview même si
     l'état interne en a un (jamais utilisé aujourd'hui, gardé pour symétrie). */
  externalPreviewPct?: number | null;
  /* Freemium : décision floutée (compte coach gratuit, hors 1re décision). */
  locked?: boolean;
  onUnlock?: () => void;
}) {
  const todaySessions = sessions.filter(s => s.athlete_id === athlete.id);
  const ringSz = page ? 188 : 150;
  const topSession = [...todaySessions].sort((a, b) => (b.target_difficulty ?? 0) - (a.target_difficulty ?? 0))[0] ?? null;
  const extraSessions = todaySessions.length - (topSession ? 1 : 0);
  const perspective: BaselinePerspective = selfView ? "athlete" : "coach";
  const showBadge = isPriority && !isReviewed;
  const showReviewed = isPriority && isReviewed;
  const behaviors = athlete.behaviors ?? [];
  const firstName = athlete.name.split(" ")[0];
  /* Score ABSOLU brut — celui qu'`athlete.wellness_score` porte déjà, jamais transformé. Sert de
     garde-fou (`computeAutoregSuggestion`, WELLNESS_ABSOLUTE_GUARD_SCORE) et de repli tant que la
     baseline n'a pas assez d'historique — toujours ce nombre-là, jamais le score relatif. */
  const absoluteScore = athlete.wellnessFilledToday === false ? null : athlete.wellness_score;
  /* `displayScore` = le chiffre affiché sur cette carte (ring, headline) — score relatif dès que la
     baseline est fournie et son historique suffisant, repli exact sur le score absolu sinon (même
     nom déjà établi dans ce fichier avant ce chantier, conserve son sens local : "le score affiché
     par CETTE carte", distinct du `displayScore` de TodayClient.tsx — post-impact fatigue même jour,
     concept différent, jamais confondu). */
  const displayScore = baseline?.hasEnoughHistory ? baseline.relativeScore : absoluteScore;
  /* Calculé une seule fois, réutilisé au petit badge (toujours) et au gros libellé (selfView
     uniquement, voir plus bas — remplace "Toi"/prénom vide par le vrai vocabulaire de zone déjà
     utilisé en prod, "Frais"/"Équilibré"/"Fatigué"/"Zone optimale"..., demande explicite de Gildas
     2026-09-04 : la carte "toi" de l'onboarding n'a pas de vrai prénom à afficher, le signup arrive
     après l'AHA depuis le repositionnement du même jour). */
  const zoneText = zoneLabelFor(displayScore, baseline, perspective);

  /* Carte décision unifiée (2026-09, decisionCard.ts) — remplace decisionText()/computeAutoregSuggestion()
     appelées séparément ici par un seul calcul combinant 3 signaux (jour, tendance 7j/7j, monotonie/
     contrainte). `topSession` non ajustable (déjà terminée ou absente) : `plannedDifficulty` devient
     null, computeAutoregSuggestion()'s branche du jour ne se déclenche pas, mais tendance/monotonie
     restent disponibles — indépendant de isPriority, comme avant. `absoluteScore` (jamais
     `displayScore`) : le garde-fou interne a besoin du score ABSOLU, même quand une baseline pilote
     déjà le déclenchement via le Z. */
  /* État de la journée pour la ligne Phase — même lecture que /today. `recentSessions` n'a pas de
     borne haute (fetch gte sinceHistory), donc contient aussi la séance de demain si elle existe. */
  let phaseDay: DecisionDay | undefined;
  if (showPhase) {
    const dayStr = todaySessions[0]?.date ?? new Date().toISOString().slice(0, 10);
    const t = new Date(dayStr + "T12:00:00"); t.setDate(t.getDate() + 1);
    const tomorrowStr = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
    const tomorrowList = recentSessions.filter(s => s.date === tomorrowStr);
    const tomorrowDifficulty = tomorrowList.length ? Math.max(...tomorrowList.map(s => s.target_difficulty ?? 0)) : null;
    const doneTop = [...todaySessions].filter(s => s.done).sort((a, b) => (b.target_difficulty ?? 0) - (a.target_difficulty ?? 0))[0] ?? null;
    phaseDay = todaySessions.length === 0 ? { kind: "rest", tomorrowDifficulty }
      : todaySessions.some(s => !s.done) ? { kind: "planned", tomorrowDifficulty }
      : { kind: "done", rpe: doneTop?.rpe ?? null, planned: doneTop?.target_difficulty ?? null, tomorrowDifficulty, decision: validDecision(doneTop), proposal: proposalOfDay(doneTop) };
  }
  /* Pronostic, comme l'Accueil du sportif (15/12) : point forme fait, séances du jour faites ou aucune, vue du jour. */
  const forecastReady = isToday && !!athlete.user_id && !!forecastHistory && athlete.wellnessFilledToday !== false
    && todaySessions.every(s => s.done) && !locked;
  /* Vue de demain (16/12) : le pronostic de ce soir, recalculé sur sa ligne et ses séances d'aujourd'hui. */
  const todayRowC = forecastHistory?.find(w => w.date === localDate(0) && w.bedtime != null) ?? null;
  const todaySessC = recentSessions.filter(s => s.date === localDate(0));
  const tonightBaseC = isTomorrow && !!athlete.user_id && !!todayRowC && todaySessC.every(s => s.done) && !locked;
  const tomorrowLogs = useBehaviorLogs(athlete.user_id, localDate(1), forecastReady || tonightBaseC);
  const forecast = forecastReady
    ? computeForecast({ todayScore: absoluteScore, history: forecastHistory!.filter(w => w.date < localDate(0)), sessions: todaySessions as never, logs: tomorrowLogs, personal: isActive !== false })
    : null;
  const tonightC = tonightBaseC && todayRowC
    ? computeForecast({ todayScore: wellnessSignal(todayRowC), history: forecastHistory!.filter(w => w.date < localDate(0)), sessions: todaySessC as never, logs: tomorrowLogs, personal: isActive !== false })
    : null;
  /* 18/12 : Forme du jour (part charge de la récupération) et zone acceptée par le moteur, comme côté sportif. */
  const formC = formAt(recentSessions as never, localDate(0));
  /* Jour type (typicalRecovery) : une seule valeur pour la décision, la zone de l'anneau et le pronostic. */
  const personalC = { ...(proposalPersonal(topSession) ?? { shift: 0, penalty: 0, dim: null, family: null }), typical: typicalRecovery(forecastHistory, recentSessions as never, localDate(0)) };
  const pronostic = tonightC && athlete.wellnessFilledToday === false && topSession && !topSession.done
    ? pronosticZone(tonightC, topSession.target_difficulty ?? 6, forecastHistory!, localDate(1), personalC, formC)
    : null;
  const decision = computeDecisionCard({
    forecastShown: !!forecast,
    day: phaseDay,
    wellnessScore: absoluteScore,
    plannedDifficulty: topSession && !topSession.done ? topSession.target_difficulty : null,
    personal: personalC,
    baseline,
    wellnessFilledToday: athlete.wellnessFilledToday !== false,
    trendCode: trend,
    trendInput,
    sessions: recentSessions,
    perspective,
    subject: selfView ? undefined : firstName,
    behaviors,
  });
  /* Zone d'une séance : la plage de récup que le moteur accepte, sur la courbe du sportif (personalC). */
  const zoneForC = (d: number) => seanceZoneFor(d, personalC);
  /* Pas assez d'historique (2026-10-02) : gratuit → phase d'exemple derrière le flou, sans mention ;
     lisible → collecte. Jamais d'exemple en clair. */
  const phaseInsideCard = decision.phase?.insufficient
    ? (collect ? <PhaseCollecting p={collect} perspective={selfView ? "athlete" : "coach"} /> : null)
    : decision.phase ? <PhaseLine inCard phase={decision.phase} /> : null;
  const [previewPct, setPreviewPct] = useState<number | null>(null);
  const [sessionsOpen, setSessionsOpen] = useState(false);
  /* Nœud des CTA d'ajustement dans la carte décision (portail d'AutoregButtons, 2026-09-30). */
  const [actionsSlot, setActionsSlot] = useState<HTMLDivElement | null>(null);
  /* Texte vivant de l'anneau, titre de la carte décision — comme /today (2026-10-12). */
  const [ringHint, setRingHint] = useState<string | null>(null);
  const adjustable = !!topSession && !topSession.done;
  const topDoneBurst = useJustDone(topSession?.done);
  const effectivePreviewPct = externalPreviewPct !== undefined ? externalPreviewPct : previewPct;

  /* Contour statique, pas de point/halo sur cette carte (2026-09, retour de Gildas — retiré, la
     carte Coach Control reste calme ; l'AlertBox interne (decision.text) et la section "À décider
     maintenant" suffisent déjà à signaler l'attention requise, pas besoin d'un 2e repère visuel). */
  const badgeColor = decisionCardColor(decision.icon);
  /* Ambiance (2026-11-05) : halo renforcé et souffle selon la reco, même anneau que l'Accueil du sportif. */
  const ringAmbient = true;
  const ringBreath = breathForDir(decision.suggestion?.dir);
  const doneGap = topSession && topSession.rpe != null && topSession.target_difficulty != null ? topSession.rpe - topSession.target_difficulty : 0;
  /* Anneau récup × séance (16/12) : le soir, pronostic de demain face à sa norme ; séance faite, sa récup face au ressenti. */
  const tonightLevelC = forecast ? pronosticRecupLevel(forecast.predicted, forecastHistory!, localDate(1), formC) : null;
  const doneRecupC = (() => {
    if (!topSession?.done) return null;
    const d = Math.round(topSession.rpe ?? topSession.target_difficulty ?? 5);
    return { value: athlete.wellnessFilledToday !== false ? decision.recup?.value ?? null : null, seance: { ...zoneForC(d), done: true } };
  })();
  const recupRingProps = { size: ringSz, zoneLow: 1, zoneHigh: 2, value: 1, readOnly: true, onChange: () => {}, hideHint: true, fluid: true, field: true, glow: badgeColor, ambient: ringAmbient } as const;

  /* Surface translucide "élevée" plutôt que DARK_CARD_BG (2026-09-26) : la page coach porte
     désormais elle-même DARK_CARD_BG (CoachPageBg.tsx, demande de Gildas "le même BG que le
     sportif avec le cyan") — répéter le même dégradé sur la carte la ferait disparaître dans le
     fond, avec en prime un décalage de dégradé visible (chaque boîte recalcule son propre radial à
     sa taille). Un voile blanc translucide la fait au contraire lire comme un panneau posé
     au-dessus, quel que soit le fond sombre derrière (dashboard coach ET aperçus onboarding). */
  /* Séances toutes faites + pronostic (15/12, parité /today) : la liste sort de la carte, la pilule « ✓ X · faite › »
     l'ouvre en feuille modale ajustée au contenu. */
  const tucked = !!forecast && todaySessions.length > 0 && todaySessions.every(x => x.done);
  const sessionList = (
        <>
          {[...todaySessions].sort((a, b) => (a.id === topSession?.id ? -1 : b.id === topSession?.id ? 1 : 0)).map(s => (
            <TodaySessionCard
              key={s.id}
              session={s as unknown as Session}
              viewer="coach"
              onEdit={() => { setSessionsOpen(false); if (onEditSession) onEditSession(s); else onDecide(); }}
              /* Bloc durée / difficulté d'une séance faite : comme côté sportif, il rouvre l'écran
                 de résultat (2026-10-24 ; avant, le tap ne faisait rien côté coach). */
              onComplete={s.done ? () => { setSessionsOpen(false); if (onEditSession) onEditSession(s); else onDecide(); } : onCompleteSession ? () => onCompleteSession(s) : undefined}
              previewPct={s.id === topSession?.id && !isFutureDate(s.date) ? effectivePreviewPct : null}
              authorName={coachName ?? "Coach"}
              hideGauge={s.id === topSession?.id && adjustable}
            />
          ))}
          {todaySessions.length > 0 && onAddSession && (
            <div
              onClick={e => { e.stopPropagation(); setSessionsOpen(false); onAddSession(); }}
              style={{
                border: `0.5px dashed ${alpha(CLR.accent, 0.32)}`, color: CLR.accent, background: "#fff",
                borderRadius: RADIUS.control, padding: "9px 8px", textAlign: "center", fontSize: FS.xs,
                cursor: "pointer", fontWeight: FW.bold, marginTop: 6,
              }}
            >
              + Ajouter une séance
            </div>
          )}
        </>
  );

  return (
    <div data-tour={tourId} style={page ? { position: "relative", minWidth: 0, color: "#fff" } : {
      position: "relative", overflow: "hidden", minWidth: 0,
      background: "rgba(255,255,255,.055)",
      border: showReviewed ? `1.5px solid ${alpha(CLR.success, 0.30)}` : "1px solid rgba(255,255,255,.10)",
      borderRadius: RADIUS.card, padding: 18,
      boxShadow: "0 14px 36px rgba(0,0,0,.28)",
      transition: "border 0.3s ease, box-shadow 0.3s ease",
      color: "#fff",
    }}>
      {!page && <div style={{ position: "absolute", top: 12, right: 14, zIndex: 2 }} onClick={e => e.stopPropagation()}>
        <ShareButton
          resourceType="coach_athlete"
          variant="dark"
          buildSnapshot={() => ({
            athleteName: selfView ? zoneText : athlete.name,
            score: displayScore,
            zoneLabel: zoneText,
            decision: decision.text.split("\n").join(". "),
            isPriority,
            behaviors: behaviors.map(b => BEHAVIOR_META[b]
              ? { emoji: BEHAVIOR_META[b].emoji, label: BEHAVIOR_META[b].label, positive: BEHAVIOR_META[b].positive }
              : { emoji: "", label: b, positive: true }),
            topSession: topSession ? {
              name: topSession.name, done: topSession.done,
              difficulty: topSession.done ? topSession.rpe : topSession.target_difficulty,
              exercises: topSession.notes ? topSession.notes.split("\n").filter(Boolean) : [],
            } : undefined,
            authorName: coachName ?? "Coach",
          })}
          title={selfView ? zoneText : `${firstName} — ${zoneText}`}
          text={decision.text.split("\n")[1] ?? decision.text.split("\n")[0]}
        />
      </div>}

      {/* Nom + ring + badges + comportements — empilé et CENTRÉ (2026-09-24, delta layout POC
         `cardTop()` : `.dc-name` centré au-dessus du `.ring-wrap` centré, pas de colonne texte à
         côté du ring). La zone ("Fatigué"/"Équilibré"/"Frais") vit désormais DANS le ring (prop
         `label` de WellnessRing, coloré comme le score — POC `.ring .state`), remplace l'ancienne
         eyebrow orange séparée. */}
      {!page && <div style={{ textAlign: "center" }}>
        <div style={{ fontSize: FS.base, fontWeight: FW.bold, color: "rgba(255,255,255,.55)", marginBottom: 10 }}>
          {selfView ? "Ta forme" : firstName}
        </div>
      </div>}
      {/* Freemium (2026-09-30) : jauge, badges et carte décision floutés ensemble — même la zone,
         côté coach (un coach sait s'ajuster dès qu'il voit "au-dessus de la zone"). Le prénom et
         la séance du jour restent lisibles. */}
      {/* Freemium (2026-10-02) : mesures gratuites, décision payante. L'anneau reste net (difficulté
         prévue seule, sans zone ni sens ; repos et séance faite tels quels), le reste est flouté. */}
      {/* Sans abonnement (08/11, Gildas) : l'anneau de décision est flouté aussi (l'action reste sur la carte). */}
      {locked && (
        <LockedBlur locked bare surface="coach_card_ring" onUnlock={() => onUnlock?.()} radius={24}>
        <div style={{ display: "flex", justifyContent: "center", marginBottom: 10 }}>
          {adjustable ? (
            /* Réglage manuel (entrée) : jauge sans zone ni reco, Appliquer après un déplacement. */
            <div onClick={e => e.stopPropagation()} style={{ width: "100%" }}>
              <AutoregButtons
                free
                sessionId={topSession!.id}
                advice=""
                plannedDifficulty={topSession!.target_difficulty ?? 6}
                sessionLabel={topSession!.name}
                variant="dark"
                shape="ring"
                ringSize={ringSz}
                ringFluid
                ringField
                ringGlow={badgeColor}
                ringBreath={ringBreath}
                ringAmbient={ringAmbient}
                ringLegend={ringLegend}
                onSetDifficulty={async d => { await onSetDifficulty?.(topSession!, d); }}
                isActive
              />
            </div>
          )
            : todaySessions.length === 0 || !topSession ? <RestDecisionRing size={ringSz} hideHint fluid field glow={badgeColor} ambient={ringAmbient} legend={ringLegend} breath="flat" centerTitle={decision.title ?? decision.text.split("\n")[0]} titleLocked />
            : <DoneDecisionRing size={ringSz} rpe={topSession.rpe ?? null} planned={topSession.target_difficulty ?? null} hideZone hideHint fluid field glow={badgeColor} ambient={ringAmbient} legend={ringLegend} breath={doneGap >= 2 ? "low" : "flat"} centerTitle={decision.title ?? decision.text.split("\n")[0]} titleLocked />}
        </div>
        </LockedBlur>
      )}
      {/* Gratuit dès le jour 0 (08/11) : compte à rebours vers son prochain point forme + ce qu'il rate, comme /today. */}
      <LockedBlur locked={!!locked} bare={lockedBare} surface="coach_card" onUnlock={() => onUnlock?.()} title="Décision prête" sub="Vois quoi faire de cette séance." cta="Ajuster ses séances chaque jour" radius={24}
        content={<LockedRendezvous coach missed={missedLine([...recentSessions, ...sessions], new Date().toLocaleDateString("sv-SE"), athlete.created_at ? athlete.created_at.slice(0, 10) : null, true)} />}>
      <div style={{ textAlign: "center", marginBottom: 12 }}>
        {!locked && <div style={{ display: "flex", justifyContent: "center", marginBottom: 10 }}>
          {/* Jauge d'ajustement À LA PLACE du ring de récupération (2026-09-30, Gildas) : la carte
             décision juste en dessous explique déjà la forme ; le ring ne reste que sans séance
             ajustable (repos, séance déjà faite). Demain : la zone pronostiquée (16/12). */}
          {/* Anneau récup × séance (16/12, POC « récup × charge ») : mêmes états que l'Accueil du sportif. */}
          {tonightLevelC ? (
            <DecisionRing {...recupRingProps} breath={!atNorm(tonightLevelC.value) ? "low" : "flat"} centerTitle={tonightLevelC.status}
              recup={{ value: tonightLevelC.value, projected: true, mark: decision.recup?.value ?? null,
                kicker: eveningKicker(decision.recup?.value, tonightLevelC.value), momentKey: "evening", he: true }} />
          ) : pronostic ? (
            <DecisionRing {...recupRingProps} breath={pronostic.over ? "low" : "flat"} centerTitle={pronosticTitle(pronostic, true)}
              recup={{ value: tonightC ? pronosticRecupLevel(tonightC.predicted, forecastHistory!, localDate(1), formC)?.value ?? null : null, projected: true, seance: zoneForC(pronostic.planned), kicker: "Pronostic", he: true }} />
          ) : adjustable ? (
            <div onClick={e => e.stopPropagation()} style={{ width: "100%" }}>
              <AutoregButtons
                actionRequest={actionRequest}
                sessionId={topSession!.id}
                notes={topSession!.notes}
                storedDecision={validDecision(topSession)}
                viewer={selfView ? { role: "athlete" } : { role: "coach", subjectName: athlete.name }}
                dir={decision.suggestion?.dir}
                reco={decision.suggestion?.reco}
                advice=""
                plannedDifficulty={topSession!.target_difficulty ?? 6}
                sessionLabel={topSession!.name}
                variant="dark"
                shape="ring"
                ringSize={ringSz}
                ringFluid
                ringField
                ringGlow={badgeColor}
                ringBreath={ringBreath}
                ringAmbient={ringAmbient}
                onHint={setRingHint}
                ringRecup={{ known: athlete.wellnessFilledToday !== false && !!decision.recup, value: decision.recup?.value ?? null, zoneFor: zoneForC }}
                actionsSlot={actionsSlot}
                severityColor={decision.suggestion ? badgeColor : undefined}
                onPreviewChange={setPreviewPct}
                onApply={async (pct) => {
                  const original: AutoregOriginal = { notes: topSession!.notes, target_difficulty: topSession!.target_difficulty };
                  await onApplyAdjust(topSession!, pct);
                  // isActive===false : onApplyAdjust n'a fait que déclencher le paywall (requireSubscription),
                  // rien n'a été écrit — ne pas marquer l'athlète "traité" (voir prop isActive plus haut).
                  if (isActive !== false) onAutoregDecided();
                  return original;
                }}
                onMaintenir={onAutoregDecided}
                onUndo={async (original) => {
                  if (original) await onUndoAdjust(topSession!, original);
                  onAutoregUndone();
                }}
                isActive={isActive}
              />
            </div>
          ) : todaySessions.length === 0 || !topSession ? (
            /* Jour de repos (08/11) : « Repos » face à sa forme, comme /today. */
            <DecisionRing {...recupRingProps} breath={decision.recup && !atNorm(decision.recup.value) ? "low" : "flat"}
              centerTitle={decision.title ?? restTitle(restZoneFromFeel(decision.restFeel)) ?? decision.text.split("\n")[0]} recup={{ value: decision.recup?.value ?? null, kicker: "Jour de repos", he: true }} />
          ) : doneRecupC ? (
            <DecisionRing {...recupRingProps} breath={doneGap >= 2 ? "low" : "flat"} recup={{ ...doneRecupC, he: true }} />
          ) : (
            <DoneDecisionRing size={ringSz} rpe={topSession.rpe ?? null} planned={topSession.target_difficulty ?? null} zone={decision.doneZone} hideHint fluid field glow={badgeColor} ambient={ringAmbient} legend={ringLegend} breath={doneGap >= 2 ? "low" : "flat"}
              zoneLabel={decision.doneZone ? "Optimal" : undefined} introFrom={decision.doneZone ? (decision.doneZone.low + decision.doneZone.high) / 2 : undefined}
              centerTitle={decision.title ?? decision.text.split("\n")[0]} />
          )}
        </div>}
        {(!!athlete.invite_email || showBadge || showReviewed) && (
          <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            {!!athlete.invite_email && (
              <div style={{ ...TYPE.eyebrowSm, background: "rgba(255,255,255,.1)", color: CLR.faint, border: "1px solid rgba(255,255,255,.14)", borderRadius: RADIUS.pill, padding: "3px 8px" }}>
                ⏳ En attente
              </div>
            )}
            {showBadge && (
              <div style={{ ...TYPE.eyebrowSm, background: CLR.accent, color: "#fff", borderRadius: RADIUS.pill, padding: "3px 8px" }}>
                Attention requise
              </div>
            )}
            {showReviewed && (
              <div style={{ ...TYPE.eyebrowSm, background: alpha(CLR.success, 0.18), color: CLR.successPale, border: `1px solid ${alpha(CLR.success, 0.35)}`, borderRadius: RADIUS.pill, padding: "3px 8px" }}>
                Traité ✓
              </div>
            )}
          </div>
        )}
        {/* Plus de badges de comportements sur la carte (2026-09-30, Gildas). */}
      </div>

      {/* Encart décision — toujours affiché (2026-09, decisionCard.ts), jamais vide : insight seul
         (2e itération — la jauge/CTA d'ajustement vivent désormais DANS la carte séance ci-dessous,
         "la jauge de décision EST la jauge de la séance, pas 2 jauges", retour de Gildas) — le bouton
         "Décider/Revoir/Voir" (ouvre l'éditeur libre) reste ici, seul cas où l'encart garde une
         action, quand aucune séance du jour n'est ajustable. */}
      <div style={{ marginBottom: todaySessions.length > 0 ? 12 : 0 }}>
        {/* Plus d'encart (2026-10-28, anneau en grand) : le titre est au centre de l'anneau. */}
        {/* Brief 16/12 (parité /today) : le soir et au repos, conseil + carte « Ce soir » ; avant la séance, une phrase sans
            titre puis les boutons. Le reste (verrouillé, pronostic de demain) garde la carte d'avant. */}
        {!locked && forecast && tonightLevelC ? (
          <EveningBlock he forecast={forecast} status={tonightLevelC.status} rest={!todaySessions.some(x => x.done)}
            today={decision.recup?.value != null ? statusFromValue(decision.recup.value) : null}
            feel={topSession?.done && topSession.rpe != null && topSession.target_difficulty != null ? (topSession.rpe - topSession.target_difficulty >= 1 ? "harder" : topSession.rpe - topSession.target_difficulty <= -1 ? "easier" : "asplanned") : topSession?.done ? "asplanned" : null} />
        ) : !locked && adjustable && !pronostic && athlete.wellnessFilledToday !== false && decision.recup ? (
          <div style={{ textAlign: "left" }}>
            <div style={{ fontSize: FS.lg, fontWeight: FW.semibold, lineHeight: 1.45, color: "rgba(255,255,255,.88)", textAlign: "center", textWrap: "balance" }}>{(() => {
              const rec = validDecision(topSession), d = rec ? rec.applied_difficulty - rec.original_difficulty : 0;
              const tgt = topSession?.target_difficulty, zT = tgt ? zoneForC(tgt) : null;
              const relA = zT && decision.recup ? seanceRel(decision.recup.value, zT.low, zT.high) : "in";
              if (rec && d < 0) return relA === "in" ? `Séance allégée ${cransText(d)} : elle tombe dans sa récup du jour.`
                : relA === "over" ? `Séance allégée ${cransText(d)}, encore au-dessus de sa récup du jour : aux sensations.`
                : `Séance allégée ${cransText(d)}, sous ce que sa récup permet.`;
              if (rec && d > 0) return relA === "in" ? `Séance poussée ${cransText(d)} : elle tombe dans sa récup du jour.`
                : relA === "under" ? `Séance poussée ${cransText(d)}, le maximum : sa récup permettait encore plus.`
                : `Séance poussée ${cransText(d)}, au-dessus de sa récup du jour : à l'écoute des sensations.`;
              if (rec && rec.proposed) return "Séance maintenue.";
              const dir = decision.suggestion?.dir, n = cransText(pctToPoints(decision.suggestion?.reco ?? 0));
              return dir === "low" ? `Sa séance prévue est au-dessus de ce que sa récup permet. Allège ${n}, ou maintiens.`
                : dir === "high" ? `Sa récup permet plus que sa séance prévue. Pousse ${n}, ou maintiens.`
                : "Sa récup tombe dans la zone de sa séance : comme prévu.";
            })()}</div>
            <div ref={setActionsSlot} className="autoreg-slot" style={{ marginTop: 10 }} />
          </div>
        ) : !locked && !forecast ? (
          /* Autres jours (16/12, parité /today) : la phrase centrée, sans encadré. */
          <div>
            <div style={{ fontSize: FS.lg, fontWeight: FW.semibold, lineHeight: 1.45, color: "rgba(255,255,255,.88)", textAlign: "center", textWrap: "balance", whiteSpace: "pre-line" }}>
              {pronostic ? pronosticText(pronostic, true) : decision.text.split("\n").filter((l, i, all) => !(i === 0 && all.length > 1)).join("\n")}
            </div>
            {adjustable && !pronostic && <div ref={setActionsSlot} className="autoreg-slot" style={{ marginTop: 10 }} />}
          </div>
        ) : (
        <FlipBlock
          frontLabel={tucked && topSession ? `${topSession.name || "Séance"} · faite` : pronostic ? `🔮 Pronostic · ${topSession?.name || "séance prévue"}` : todaySessions.length === 0 ? "Jour de repos" : adjustable ? "Conseil du jour" : "Séance du jour"}
          onLabelClick={tucked ? () => setSessionsOpen(true) : undefined}
          backLabel={!forecast && decision.phase && !decision.phase.insufficient ? decision.phase.title : null}
          front={<>
            {!forecast && <AlertBox
              variant="bare"
              align={forecast ? "left" : undefined}
              alert={{ border: `${badgeColor}66`, glow: badgeColor, text: locked ? decision.text : pronostic ? pronosticText(pronostic, true) : withTitle(decision.text, adjustable ? ringHint : decision.title, adjustable ? undefined : decision.titleDetail) }}
            />}
            {forecast && tonightLevelC && <EveningBlock he forecast={forecast} status={tonightLevelC.status} rest={!todaySessions.some(x => x.done)}
              feel={topSession?.done && topSession.rpe != null && topSession.target_difficulty != null ? (topSession.rpe - topSession.target_difficulty >= 1 ? "harder" : topSession.rpe - topSession.target_difficulty <= -1 ? "easier" : "asplanned") : topSession?.done ? "asplanned" : null} />}
          </>}
          align={forecast ? "left" : undefined}
          actions={adjustable && !pronostic ? <div ref={setActionsSlot} className="autoreg-slot" style={{ marginTop: 4 }} /> : undefined}
          back={forecast ? undefined : phaseInsideCard ?? undefined}
        />
        )}
      </div>

      </LockedBlur>

      {page && onCheckin && (
        athlete.wellnessFilledToday === false ? (
          <button type="button" onClick={onCheckin}
            style={{ ...buttonStyle("primary", "md", { full: true }), marginTop: 12 }}>
            Faire le point forme de {firstName}
          </button>
        ) : (
          <div style={{ textAlign: "center", marginTop: 10 }}>
            <button type="button" onClick={onCheckin} style={{ border: "none", background: "none", color: "rgba(255,255,255,.6)", fontSize: FS.base, fontWeight: FW.bold, cursor: "pointer", textDecoration: "underline" }}>
              Modifier son point forme
            </button>
          </div>
        )
      )}

      {/* Carte séance imbriquée — mise à jour en live (surbrillance orange) quand une décharge/
         surcharge est en cours de sélection ou déjà appliquée (effectivePreviewPct : previewPct
         interne, ou externalPreviewPct si le parent le pilote — voir sa doc plus haut). */}
      {page && (
        <div style={{ marginTop: 16, borderTop: "1px solid rgba(255,255,255,0.12)", paddingTop: 16 }}>
          {programPill && <div style={{ marginBottom: 12 }}>{programPill}</div>}
          {todaySessions.length === 0 && onAddSession && <EmptyDayCard discreet perspective="coach" onAddFree={onAddSession} onProgram={onProgram} />}
          {!tucked && sessionList}
        </div>
      )}
      {!page && programPill && <div style={{ marginTop: 12 }}>{programPill}</div>}
      {tucked && sessionsOpen && (
        <SheetModal fit label={`Séances du jour de ${firstName}`} onClose={() => setSessionsOpen(false)}>{sessionList}</SheetModal>
      )}
      {!page && topSession && !tucked && (
        <div {...pressable(() => (topSession.done && onEditSession ? onEditSession(topSession) : onDecide()))} className="tpc-press" onClick={() => (topSession.done && onEditSession ? onEditSession(topSession) : onDecide())} style={{ position: "relative", background: "#fff", borderRadius: RADIUS.block, padding: "11px 13px", boxShadow: "0 2px 10px rgba(0,0,0,0.1)", cursor: "pointer" }}>
          {topDoneBurst && <DoneBurst radius={16} size={40} />}
          <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 5, marginBottom: 8 }}>
            <div style={{ fontSize: FS.base, fontWeight: FW.heavy, lineHeight: 1.25, color: CLR.ink, letterSpacing: LS.tighter, wordBreak: "break-word" }}>
              {topSession.name}
            </div>
            <span style={{ fontFamily: FONT.mono, fontSize: FS["3xs"], fontWeight: FW.bold, padding: "3px 7px", borderRadius: RADIUS.pill, whiteSpace: "nowrap", flexShrink: 0, background: topSession.done ? alpha(CLR.success, 0.12) : alpha(CLR.accent, 0.10), color: topSession.done ? CLR.success : CLR.accent }}>
              {topSession.done ? "Terminé" : "Prévu"}
            </span>
          </div>
          {/* Synthèse sous le titre : aperçu en cours, ou décision déjà appliquée vs le plan. */}
          <SessionSynthesis notes={topSession.notes} adjustPct={effectivePreviewPct} originalNotes={validDecision(topSession)?.original?.notes ?? null} compact style={{ marginTop: 6 }} />
          {/* Plus de barre (06/11) : l'anneau de la carte porte déjà la séance. */}
          {topSession.notes && (
            <div style={{ marginTop: 7, borderRadius: RADIUS.control, overflow: "hidden", background: CLR.surfaceAlt, border: "1px solid rgba(0,0,0,.07)" }}>
              {exerciseViews(topSession.notes.split("\n").filter(Boolean), effectivePreviewPct).map((v, i) => {
                const unseen = hasUnseenAttachment(topSession.exercise_media?.[String(i)], "coach", topSession.viewed_by_coach_at);
                return (
                  <div key={i} style={{ position: "relative", padding: "6px 9px", borderTop: i > 0 ? "1px solid rgba(0,0,0,.07)" : "none", background: "#fff" }}>
                    <ExerciseLineView text={v.text} original={v.original} ctx={v.ctx} compact adjusting={v.adjusting} />
                    {unseen && <span style={{ position: "absolute", top: 4, right: 6 }}><UnseenDot /></span>}
                  </div>
                );
              })}
            </div>
          )}
          {/* Résultats (durée + RPE réel) — seulement une fois la séance terminée, même info que
             le grid "MIN/DIFF." de TodaySessionCard, pour que le coach voie aussi le résultat réel
             et pas seulement la difficulté prévue. */}
          {topSession.done && (topSession.duration || topSession.rpe) && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, marginTop: 7 }}>
              {topSession.duration != null && (
                <div style={{ background: CLR.surfaceAlt, borderRadius: RADIUS.control, padding: "6px 6px", textAlign: "center" }}>
                  <div style={{ fontFamily: FONT.mono, fontSize: FS.lg, fontWeight: FW.bold, color: CLR.accent, letterSpacing: LS.tight, lineHeight: 1 }}>{topSession.duration}</div>
                  <div style={{ ...TYPE.eyebrowSm, color: CLR.muted, marginTop: 2 }}>MIN</div>
                </div>
              )}
              {topSession.rpe != null && (
                <div style={{ background: CLR.surfaceAlt, borderRadius: RADIUS.control, padding: "6px 6px", textAlign: "center" }}>
                  <div style={{ fontFamily: FONT.mono, fontSize: FS.lg, fontWeight: FW.bold, color: CLR.accent, letterSpacing: LS.tight, lineHeight: 1 }}>{topSession.rpe}</div>
                  <div style={{ ...TYPE.eyebrowSm, color: CLR.muted, marginTop: 2 }}>DIFF.</div>
                </div>
              )}
            </div>
          )}
          {extraSessions > 0 && (
            <div style={{ fontSize: FS["2xs"], color: CLR.muted, marginTop: 7 }}>+{extraSessions} autre{extraSessions > 1 ? "s" : ""} séance{extraSessions > 1 ? "s" : ""}</div>
          )}
        </div>
      )}
      {!page && !topSession && onAddSession && (
        <div style={{ marginTop: programPill ? 0 : 12 }}>
          <EmptyDayCard discreet perspective="coach" onAddFree={onAddSession} onProgram={onProgram} />
        </div>
      )}
      {!page && onAddSession && topSession && (
        <div
          onClick={e => { e.stopPropagation(); onAddSession(); }}
          style={{
            border: `0.5px dashed ${alpha(CLR.accent, 0.32)}`, color: CLR.accent, background: "#fff",
            borderRadius: RADIUS.control, padding: "9px 8px", textAlign: "center", fontSize: FS.xs,
            cursor: "pointer", fontWeight: FW.bold, marginTop: topSession ? 8 : 12,
          }}
        >
          + Ajouter une séance
        </div>
      )}
    </div>
  );
}
