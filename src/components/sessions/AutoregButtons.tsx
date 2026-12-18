"use client";

import { haptic } from "@/lib/native";
import { useEffect, useRef, useState } from "react";
import posthog from "@/lib/ph";
import { adjustNotes } from "@/lib/sessionLevers";
import { markFirstAdjustment } from "@/lib/onboardingProgress";
import { createPortal } from "react-dom";
import {
  type AutoregDir, type AutoregOriginal, autoregCtaLabel, zoneRange,
  pointsToPct, pctToPoints,
  getAutoregDecision, setAutoregDecision, clearAutoregDecision,
  qualitativeDifficulty,
} from "@/lib/autoregulation";
import DecisionGauge from "@/components/sessions/DecisionGauge";
import { saveDecisionRecord, decisionSummary, type AutoregDecisionRecord, type DecisionViewer } from "@/lib/autoregDecisionRecord";
import type { RingBreath } from "@/lib/ringAmbience";
import DecisionRing, { type RingLegend } from "@/components/sessions/DecisionRing";
import { seanceZone } from "@/lib/recupRing";
import { CLR, FS, FW, LS, RADIUS, alpha, FONT } from "@/lib/theme";

// pct <-> difficulté (1-10) — vue/entrée de la jauge, jamais un nouvel axe de calcul : `selectedPct`
// reste la seule source de vérité (voir plus bas), ces 2 fonctions ne font que le traduire pour
// l'affichage/l'interaction (2026-09, remplace les chips ±% par une jauge draggable). Delta en
// points de RPE <-> % via la table FIXE pointsToPct()/pctToPoints() (2026-09-26, remplace l'ancien
// calcul proportionnel à `plannedDifficulty` — voir leur doc dans autoregulation.ts, "trop brutal"
// sur une séance déjà légère).
function diffFromPct(plannedDifficulty: number, pct: number): number {
  return plannedDifficulty + pctToPoints(pct);
}
function pctFromDiff(plannedDifficulty: number, diff: number): number {
  return pointsToPct(Math.round(diff - plannedDifficulty));
}

/* Bloc décision partagé — Coach Control (CoachAthleteCard.tsx), Aujourd'hui (TodayClient.tsx) et
   Planning (/week, /coach/planning, via WeekSessionCard/DayColumn.tsx). Gère son propre état
   d'interaction (active → traité, persistée en localStorage via sessionId) ; délègue l'écriture
   réelle (DB) au parent via `onApply`, qui reste seul responsable du mécanisme de sauvegarde propre
   à sa surface (Supabase direct côté sportif, callSessionAPI admin côté coach).

   2e itération (2026-09, retour de Gildas sur le POC) : "la jauge de décision EST la jauge de
   difficulté de la séance, pas 2 jauges" — ce composant est désormais monté DIRECTEMENT dans la
   carte séance (remplace le DiffGauge statique), plus dans un encart insight séparé (AlertBox
   redevient informatif seul, sans actions, sur les 4 surfaces). Plus d'étape "cliquer pour ouvrir" :
   dès qu'une suggestion existe, la jauge (DecisionGauge) est visible et déjà positionnée sur la reco,
   avec Maintenir/Appliquer juste en dessous — `selectedPct` reste la seule source de vérité, la
   jauge n'en est qu'une vue/entrée traduite en difficulté 1-10 (voir diffFromPct/pctFromDiff
   plus haut). Remplace l'ancien mode "Planning ouvre AdjustSessionModal via onOpenModal" (retiré,
   plus aucun appelant) — cette modale reste utilisée SEULEMENT par le mode chaîné "Traiter les
   décisions" de Coach Control (CoachClient.tsx), indépendamment de ce composant. La prévisualisation
   se fait directement dans les lignes d'exercice de la carte séance, via `onPreviewChange`, que le
   parent redescend au composant qui affiche ces lignes — déclenchée dès le montage (reco
   pré-positionnée), pas seulement après un clic. */

interface Props {
  /* Action déclenchée de l'extérieur (2026-10-05, revue en swipe du Coach Control) : glisser une
     carte à droite = "apply", à gauche = "maintain". Exécute EXACTEMENT les mêmes fonctions que les
     boutons (apply()/maintenir()), à chaque nouveau `nonce`. Ignoré en gratuit et une fois décidé. */
  actionRequest?: { kind: "apply" | "maintain"; nonce: number } | null;
  /** Notes de la séance : uniquement pour le suivi PostHog (lignes modifiées / non ajustées). */
  notes?: string | null;
  sessionId: string;
  /* `dir`/`reco` optionnels (2026-09-25, retour de Gildas — "même quand ya pas de reco, je veux
     pouvoir bouger la jauge et avoir le range") : absents = pas de suggestion système ("Plan
     cohérent"), la jauge reste montée en mode LIBRE — zone conseillée = la difficulté déjà prévue
     elle-même (reco=0), le sportif/coach peut quand même la faire glisser pour un ajustement
     volontaire, le CTA apparaissant dès qu'il sort de cette zone (verbe dérivé de la position réelle
     du curseur, cursorDir — jamais de `dir` figé à appliquer). Un vrai `dir`/`reco` (suggestion
     système) garde son comportement 100% inchangé : jauge pré-positionnée sur la reco, clic hors
     zone qui y saute. */
  dir?: AutoregDir;
  reco?: number;
  advice: string;
  /* Difficulté prévue AVANT ajustement (1-10) — nécessaire pour positionner la jauge (2026-09,
     remplace les chips ±%). Défaut 6 (jamais réellement atteint : AutoregButtons n'est rendu que
     lorsqu'une suggestion existe, ce qui garantit déjà `plannedDifficulty` non-null côté appelant —
     filet de sécurité pur pour les rares appelants qui ne le passent pas, ex. FrisePreviews en mode
     non-cliquable). */
  plannedDifficulty?: number;
  /* Ex. "Sprint technique" — utilisé dans la ligne "traité" ("−15% appliqué · Sprint technique") */
  sessionLabel: string;
  onPreviewChange?: (pct: number | null) => void;
  /* Anneau (shape="ring") hors gratuit : son texte n'est plus affiché dessous mais remonté ici, pour
     servir de titre à la carte décision (2026-10-12). */
  onHint?: (hint: string) => void;
  /* Retourne le snapshot AVANT écriture (notes/target_difficulty d'origine) — capturé par le
     parent, seul à connaître la valeur pré-modification au moment précis de l'appel. Stocké
     avec la décision pour permettre un "Annuler" fidèle (voir autoregulation.ts). */
  onApply?: (pct: number) => Promise<AutoregOriginal | void>;
  onMaintenir?: () => void;
  /* Reçoit le snapshot d'origine stocké au moment de la décision (absent pour un "Maintenir",
     qui n'a rien écrit) — au parent de réécrire ces valeurs telles quelles en base. */
  onUndo?: (original?: AutoregOriginal) => void | Promise<void>;
  /* Bug réel trouvé en testant la sandbox (2026-08-19) : `onApply` renvoie systématiquement
     `undefined` à la fois quand il gate (compte non actif, redirection paywall/signup) ET parfois
     quand il réussit (certains appelants ne renvoient rien d'explicite) — `apply()` ne pouvait donc
     jamais distinguer "gaté, rien d'écrit" de "réussi" et marquait toujours la décision "traitée"
     en localStorage, y compris quand rien n'avait été sauvegardé (un compte free/expired qui
     clique "Appliquer" voyait "✓ appliqué" alors que la DB n'avait pas bougé). Prop optionnelle,
     absente = comportement historique inchangé (ancien code sans gating) ; tous les appelants
     réels doivent désormais la passer. */
  isActive?: boolean;
  /** 14/12 (Accueil gratuit) : compte sans accès à l'ajustement. Glisser le curseur ou toucher Alléger/Pousser
   *  appelle gate() (le paywall) à la place : ni déplacement, ni aperçu, ni décision. Maintenir reste libre. */
  gate?: () => void;
  /* Variante claire, pour rester lisible quand le parent (AlertBox, CoachAthleteCard) passe en
     fond pastel plutôt que sombre. Toutes les couleurs codées en dur ici supposaient un parent
     sombre (texte blanc, boutons translucides blancs) — défaut "dark" pour les appelants pas
     concernés (AdjustSessionModal, FrisePreviews). */
  variant?: "dark" | "light";
  /* "ring" = jauge ronde R2 (DecisionRing.tsx), montée seulement en tête de /today (2026-09-30).
     Défaut "bar" : Coach Control et Planning gardent la barre horizontale dans leur carte. */
  shape?: "bar" | "ring" | "none"; /* "none" (Planning, 08/11) : pas de jauge, l'anneau du jour est dans la carte du jour ; seuls les boutons (actionsSlot) restent. */
  /* Couleur du CTA principal ("⬇ Alléger →"), dérivée de la vraie sévérité (suggestionSeverityColor,
     autoregulation.ts) par l'appelant qui connaît la suggestion complète — le cas 🚨 critique a un
     CTA rouge, cohérent avec le bandeau et le halo déjà rouges dans ce cas, pas seulement l'orange
     générique du cas ⚠️ modéré. Absente = repli historique (orange fixe pour "low", vert fixe pour
     "high") — utilisé par les appelants pas concernés par ce raffinement. */
  severityColor?: string;
  /* CTA dans la carte décision (2026-09-30, Gildas : "on mets les CTA dans la decision card
     partout") — la jauge reste où l'appelant monte ce composant, mais Maintenir/Appliquer (et le
     bandeau "décidé") sont rendus par portail dans ce nœud DOM, que l'appelant place dans les
     `actions` de son AlertBox, juste sous le texte de la reco. Un portail plutôt qu'un état remonté
     chez chaque appelant : l'état (curseur, décision) reste ici, et les événements continuent de
     remonter l'arbre React jusqu'au parent de la jauge (déjà protégé par ses stopPropagation).
     `undefined` = rendu classique sous la jauge ; `null` = nœud pas encore monté, rien à rendre. */
  actionsSlot?: HTMLElement | null;
  /* Taille de l'anneau (shape="ring"), défaut 188 sur fond sombre / 150 sur fond clair. */
  ringSize?: number;
  /* Anneau en grand, titre au centre (2026-10-28, voir DecisionRing `fluid`) + couleur du halo. */
  ringFluid?: boolean;
  ringGlow?: string;
  /* Ambiance de l'anneau (2026-11-04) : souffle selon la reco et halo renforcé sur la photo de sport. */
  ringBreath?: RingBreath;
  ringAmbient?: boolean;
  ringLegend?: RingLegend;
  /* Fond vivant derrière l'anneau (15/11), /today seulement. */
  ringField?: boolean;
  ringHideLegend?: boolean;
  /* Anneau récup × séance (16/12/2026) : la jauge = la récup du jour, la zone = la séance ; plus de curseur à glisser,
     Maintenir / Alléger / Pousser décident. `false` = récup inconnue (avant le point forme) : la séance seule. */
  /* `value` (18/12, Gildas) : la récup du jour, la même que la carte Récup de Progression. Fournie, la jauge la montre
     telle quelle et seule la zone de la séance bouge ; absente, ancien rendu (bout de la jauge = cible du moteur). */
  ringRecup?: { known: boolean; value?: number | null; zoneFor?: (d: number) => { low: number; high: number }; onTap?: () => void } | null;
  /* Gratuit (2026-10-02) : réglage MANUEL de la difficulté, une entrée — jauge sans zone ni
     recommandation, bouton Appliquer seulement après un déplacement. Ce n'est pas une décision :
     pas de « 1re décision » ni de priming déclenchés. */
  free?: boolean;
  /* Gratuit : enregistre la seule difficulté prévue (aucun exercice modifié). */
  onSetDifficulty?: (newDifficulty: number) => Promise<void>;
  /* Décision persistée sur la séance (migration 030, `validDecision(session)`) : rend l'état décidé
     sur un autre appareil ou côté coach, là où le localStorage du jour est vide. */
  storedDecision?: AutoregDecisionRecord | null;
  /* Qui regarde, pour le texte "Surcharge proposée, tu as maintenu / Léa a maintenu". */
  viewer?: DecisionViewer;
  /* Démo (onboarding, 2026-10-27) : décision sur un sportif de démo. Ni suivi autoreg_adjust, ni
     « 1re décision » (qui ouvrirait le priming), ni enregistrement : seul l'affichage change. */
  demo?: boolean;
}

export default function AutoregButtons({ notes, sessionId, sessionLabel, dir, reco = 0, advice, plannedDifficulty = 6, onPreviewChange, onApply, onMaintenir, onUndo, isActive, variant = "dark", severityColor, shape = "bar", actionsSlot, ringSize, ringFluid = false, ringRecup = null, ringGlow, ringBreath, ringAmbient = false, ringLegend, ringField = false, ringHideLegend = false, free = false, gate, onHint, onSetDifficulty, storedDecision, viewer = { role: "athlete" }, actionRequest, demo = false }: Props) {
  const light = variant === "light";
  const hasSuggestion = dir !== undefined;
  // Neutre (ni rouge "Alléger" ni vert "Surcharger") en mode libre — il n'y a pas de recommandation
  // à teinter, seul le curseur (cursorDir, plus bas) dira une direction une fois dragué.
  const tint = dir === "low" ? CLR.accentDeep : dir === "high" ? "#166534" : (light ? alpha(CLR.ink, 0.5) : "rgba(255,255,255,.5)"); // même palette que AlertBox
  const [mode, setMode] = useState<"active" | "decided">("active");
  // 3e itération (2026-09) — le curseur démarre à la difficulté PRÉVUE d'origine (pct=0), donc EN
  // DEHORS de la zone conseillée par construction (c'est justement ce décalage qui a déclenché la
  // suggestion). Retour de Gildas, fidèle au POC : "le curseur du RPE prévu est normalement en
  // dehors de la plage conseillée... le clic sur le CTA mets le curseur dans le range conseillé".
  const [selectedPct, setSelectedPct] = useState(0);
  const [decidedPct, setDecidedPct] = useState<number | null>(null);
  /* Difficulté PRÉVUE d'origine, relue de la décision stockée — sert de repère "prévu" sur la jauge
     en mode décidé. Nécessaire parce que `plannedDifficulty` (prop) vaut alors la NOUVELLE difficulté
     (le parent a déjà rafraîchi la séance depuis la base), donc le plan d'origine n'est plus lisible
     nulle part ailleurs. */
  const [decidedPlannedDiff, setDecidedPlannedDiff] = useState<number | null>(null);
  const [applying, setApplying] = useState(false);
  const [record, setRecord] = useState<AutoregDecisionRecord | null>(null);
  const [undoing, setUndoing] = useState(false);
  /* Dernière valeur dessinée par l'anneau, quel que soit le mode (2026-10-29) : en passant de la
     décision à « appliqué » (ou retour), l'anneau remonté repart de là au lieu du bas de l'échelle.
     Vide au 1er montage : l'arrivée normale depuis le bas reste. */
  const lastRingValue = useRef<number | null>(null);
  // Valeur affichée au moment du clic « Alléger / Surcharger » : départ de l'anneau « appliqué ».
  const applyFromRef = useRef<number | null>(null);

  useEffect(() => {
    /* Démo (onboarding) : jamais de décision relue ni écrite dans le navigateur (2026-10-29) — l'id de
       séance y est fixe, une décision d'un passage précédent revenait « appliquée », zone décalée. */
    const decision = free || demo ? null : getAutoregDecision(sessionId);
    if (decision) {
      setMode("decided");
      setDecidedPct(decision.pct);
      setDecidedPlannedDiff(decision.original?.target_difficulty ?? null);
      /* JAMAIS de preview en mode décidé (2026-09-27, retour de Gildas — "le barré c'est avant de
         valider") : l'écriture a déjà eu lieu, le parent affiche donc les valeurs persistées. Avant,
         `onPreviewChange(decision.pct)` réappliquait l'ajustement PAR-DESSUS des notes déjà
         ajustées — l'ajustement était donc appliqué deux fois à l'affichage (@150kg -> DB @120kg ->
         affiché "@120kg barré -> @96kg"), et ça survivait au rechargement puisque cet effet relit la
         décision au montage. */
      onPreviewChange?.(null);
      if (storedDecision) setRecord(storedDecision);
      return;
    }
    if (!free && storedDecision) {
      const o = storedDecision.original_difficulty, a = storedDecision.applied_difficulty;
      setMode("decided");
      setDecidedPct(Math.round(a) === Math.round(o) ? null : pointsToPct(Math.round(a - o)));
      setDecidedPlannedDiff(Math.round(a) === Math.round(o) ? null : o);
      setRecord(storedDecision);
      onPreviewChange?.(null);
      return;
    }
    // Rien à prévisualiser au montage — le curseur est sur la difficulté d'origine (0%), donc
    // aucun ajustement n'est encore proposé tant que l'utilisateur n'a pas dragué ou cliqué le CTA.
    onPreviewChange?.(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  const currentDiff = diffFromPct(plannedDifficulty, selectedPct);
  // Cible CONSERVATRICE — toujours un entier, arrondi ici au cas où `plannedDifficulty` lui-même
  // serait fractionnaire (ex. 4.4, une séance déjà ajustée par le passé). C'est TOUJOURS la valeur
  // à appliquer (voir apply() plus bas), quelle que soit la direction — voir zoneRange()/
  // autoregulation.ts pour le pourquoi ("6-7" surcharge / "5-6" allège, jamais un point isolé).
  const targetInt = Math.round(diffFromPct(plannedDifficulty, reco));
  // Zone = 2 ENTIERS (2026-09-25, retour de Gildas avec capture : "des fois le range conseillé se
  // retrouve entre 2 entier de RPE, ce qui fait que c'est impossible de déplacer le curseur dedans"
  // — le curseur ne se pose QUE sur des entiers, voir DecisionGauge.tsx). En mode libre (pas de
  // suggestion, `dir` absent), la zone reste réduite au plan lui-même (rien à élargir sans
  // direction réelle).
  // Mode libre : 2 entiers aussi (2026-09-29, "toujours 2 points"), le plan plus le point juste en
  // dessous (Gildas) — "1-2" pour une séance à 1.
  const { zoneLow, zoneHigh } = hasSuggestion
    ? zoneRange(targetInt, dir!)
    : zoneRange(Math.round(plannedDifficulty), "low");
  const roundedCurrent = Math.round(currentDiff);
  const inZone = roundedCurrent >= zoneLow && roundedCurrent <= zoneHigh;
  // Le verbe du CTA suit la position RÉELLE du curseur, pas le `dir` figé de la suggestion — si
  // l'utilisateur drague au-delà de la zone côté opposé à `dir` (ex. suggestion "Alléger" mais
  // curseur tiré plus bas que la zone), il faut alors remonter, donc "Surcharger", pas "Alléger".
  // Retour de Gildas : "selon si le curseur est à gauche ou à droite du range, le CTA doit
  // s'ajuster". À l'état par défaut (curseur non dragué), ça coïncide toujours avec `dir` (c'est ce
  // décalage qui a déclenché la suggestion), donc aucun changement visible tant qu'on ne drague pas.
  const cursorDir: AutoregDir = currentDiff < targetInt ? "high" : "low";
  // Cas réel (pas juste théorique) : `reco` est parfois assez faible (mismatch tout juste au-dessus
  // du seuil de 35) pour que la difficulté PRÉVUE d'origine (pct=0) tombe déjà dans la zone cible
  // sans qu'aucun drag n'ait eu lieu — rien à ajuster. Retour de Gildas (2026-09-25, généralisé) :
  // "quand le RPE prévu est déjà dans le range recommandé, pas besoin du CTA 'Maintenir'" — ni lui
  // ni "Alléger/Surcharger" ne s'affichent dans ce cas (avant : seul Maintenir restait) : s'il n'y a
  // rien à ajuster, il n'y a rien à décider non plus, la jauge seule (déjà en zone) suffit. Dès que
  // l'utilisateur drague (selectedPct!==0), les CTA réapparaissent normalement, in-zone ou non.
  const nothingToDecide = free || (selectedPct === 0 && inZone);

  /* Gratuit (2026-10-02, Gildas : « pas de Appliquer, ça doit se mettre à jour en direct ») : le
     réglage s'enregistre tout seul, 500 ms après le dernier déplacement, et ne change QUE le RPE
     prévu de la séance (jamais les exercices). Le curseur repart ensuite de la valeur enregistrée.
     Pas de décision, pas de retour arrière. */
  useEffect(() => {
    if (!free || selectedPct === 0 || !onSetDifficulty) return;
    const t = setTimeout(async () => {
      setApplying(true);
      try { await onSetDifficulty(Math.round(diffFromPct(plannedDifficulty, selectedPct))); } catch { /* rien d'écrit */ }
      setApplying(false);
      setSelectedPct(0);
    }, 500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [free, selectedPct]);

  function selectChip(v: number) {
    if (gate) { gate(); return; }
    setSelectedPct(v);
    // Gratuit : seul le RPE prévu change, jamais les exercices — donc pas d'aperçu barré.
    if (!free) onPreviewChange?.(v);
  }

  function recordFor(applied: number, original?: AutoregOriginal | null): AutoregDecisionRecord {
    return {
      proposed: hasSuggestion ? dir! : null,
      zoneLow: hasSuggestion ? zoneLow : null,
      zoneHigh: hasSuggestion ? zoneHigh : null,
      original_difficulty: plannedDifficulty,
      applied_difficulty: applied,
      original: original ?? null,
      by: viewer.role,
    };
  }

  /* Suivi (2026-10-07) : aperçu (1er glisser), appliquer, annuler, maintenir, avec le nombre de
     lignes modifiées et non ajustées par le moteur unique (sessionLevers). */
  function track(action: "preview" | "apply" | "undo" | "maintain", pct: number | null) {
    if (demo) return;
    const a = pct ? adjustNotes(notes ?? "", pct) : null;
    posthog.capture("autoreg_adjust", {
      action, pct, viewer: viewer.role, suggested: dir ?? null, reco: reco || null,
      lines_changed: a?.changed ?? 0, lines_skipped: a?.skipped ?? 0,
    });
  }
  const previewTracked = useRef(false);
  useEffect(() => {
    if (free || mode !== "active" || !selectedPct || previewTracked.current) return;
    previewTracked.current = true;
    track("preview", selectedPct);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedPct, mode, free]);

  async function maintenir() {
    applyFromRef.current = diffFromPct(plannedDifficulty, selectedPct);
    track("maintain", null);
    haptic("light");
    // `cursorDir` plutôt que `dir` (absent en mode libre, voir plus haut) — sans effet visible pour
    // "Maintenir" (pct=null, aucun texte/couleur n'en dépend en mode "decided"), mais reste correct
    // dans les deux cas plutôt que de forcer une valeur arbitraire.
    if (!demo) setAutoregDecision(sessionId, cursorDir, null);
    const rec = recordFor(plannedDifficulty);
    setRecord(rec);
    if (!demo) saveDecisionRecord(sessionId, rec);
    setMode("decided");
    setDecidedPct(null);
    setDecidedPlannedDiff(null);
    // Rien n'a été écrit, mais l'utilisateur a peut-être dragué avant de cliquer : le barré doit
    // disparaître quand même (il n'a plus rien à représenter).
    onPreviewChange?.(null);
    onMaintenir?.();
    if (!demo) markFirstAdjustment();
  }

  async function apply() {
    haptic("medium");
    if (gate) { gate(); return; }
    if (!onApply) return;
    // Hors zone, AVEC une vraie suggestion système : un clic sur le CTA-verbe fait à la fois sauter
    // le curseur ET applique — fidèle au POC, pas une étape de confirmation séparée. Cible le RPE le
    // plus CONSERVATEUR (targetInt, jamais l'autre extrémité de la zone) — 2026-09-25, retour de
    // Gildas : "appliquer l'ajustement vise le RPE le plus conservateur (dans l'exemple 6-7 : 6)" —
    // jamais la reco% brute (qui pouvait tomber sur une valeur fractionnaire inatteignable en
    // draguant). Hors zone, EN MODE LIBRE (pas de suggestion) : applique directement où l'utilisateur
    // a dragué, ne JAMAIS sauter ailleurs (le geste EST la décision). Dans la zone (les deux cas) :
    // applique la valeur déjà réglée.
    const conservativePct = pctFromDiff(plannedDifficulty, targetInt);
    const pctToApply = inZone || !hasSuggestion ? selectedPct : conservativePct;
    /* L'anneau ne saute plus à la cible pendant l'enregistrement (2026-10-29, Gildas) : il reste où il
       est, puis l'anneau « appliqué » glisse de là jusqu'à la valeur appliquée. */
    applyFromRef.current = diffFromPct(plannedDifficulty, selectedPct);
    if (!inZone && hasSuggestion) {
      onPreviewChange?.(conservativePct);
      /* Anneau récup (16/12) : la zone glisse tout de suite jusque dans la récup, sans attendre l'enregistrement. */
      if (ringRecup && !free) setSelectedPct(conservativePct);
    }
    setApplying(true);
    /* Décision écrite en localStorage AVANT l'await (2026-09-27) — prérequis du passage en "Plan
       cohérent" côté coach : `onApply` déclenche, en son sein, un state du parent qui peut faire
       CHANGER LA CARTE DE SECTION (carrousel "À décider" -> grille "Plan cohérent"), donc remonter
       ce composant. La nouvelle instance lit la décision au montage ; si elle n'était écrite qu'au
       retour de l'await (ancien code), elle lisait un localStorage encore vide et repartait en mode
       actif, comme si rien n'avait été fait. `original` est patché juste après : `undo()` relit
       toujours la décision au moment du clic, il n'en a pas besoin plus tôt. */
    if (!demo) setAutoregDecision(sessionId, cursorDir, pctToApply);
    let original: AutoregOriginal | void;
    try {
      original = await onApply(pctToApply);
    } catch {
      // Écriture réellement échouée : ne jamais laisser une décision "traitée" derrière soi.
      clearAutoregDecision(sessionId);
      setApplying(false);
      return;
    }
    setApplying(false);
    // isActive === false : le compte n'est pas actif, onApply n'a fait que déclencher le
    // paywall/signup (rien d'écrit) — ne jamais marquer "traité" dans ce cas (voir commentaire du
    // prop isActive plus haut). La jauge reste ouverte, prête à réessayer après connexion.
    if (isActive === false) { clearAutoregDecision(sessionId); return; }
    if (!demo) setAutoregDecision(sessionId, cursorDir, pctToApply, original ?? undefined);
    const rec = recordFor(Math.round(diffFromPct(plannedDifficulty, pctToApply)), original || null);
    setRecord(rec);
    if (!demo) saveDecisionRecord(sessionId, rec);
    setMode("decided");
    setDecidedPct(pctToApply);
    setDecidedPlannedDiff(original?.target_difficulty ?? null);
    track("apply", pctToApply);
    // Plus de barré une fois validé — voir le commentaire de l'effet de montage ci-dessus.
    onPreviewChange?.(null);
    if (!free && !demo) markFirstAdjustment();
  }

  useEffect(() => {
    if (!actionRequest || free || mode !== "active") return;
    if (actionRequest.kind === "apply") apply(); else maintenir();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actionRequest?.nonce]);

  async function undo() {
    applyFromRef.current = null;
    const decision = getAutoregDecision(sessionId);
    track("undo", decision?.pct ?? null);
    setUndoing(true);
    try {
      await onUndo?.(decision?.original ?? record?.original ?? undefined);
    } catch {
      // Retour arrière non enregistré (31/10) : la décision reste affichée telle quelle, l'appelant prévient.
      setUndoing(false);
      return;
    }
    saveDecisionRecord(sessionId, null);
    setRecord(null);
    setUndoing(false);
    clearAutoregDecision(sessionId);
    setMode("active");
    setSelectedPct(0);
    setDecidedPlannedDiff(null);
    onPreviewChange?.(null);
  }

  /* Bandeau de confirmation + retour arrière — rendu SOUS la jauge en mode décidé. Libellé
     "↩ Séance prévue" plutôt que "Annuler" (2026-09-27) : "annuler" était ambigu maintenant que la
     jauge reste affichée (annuler quoi — la décision, la saisie ?), alors que l'action est très
     précisément un retour à la séance telle qu'elle était planifiée. */
  const decidedStrip = (
    <div style={{ display: "flex", alignItems: "center", gap: 8, background: light ? "rgba(0,0,0,.04)" : "rgba(255,255,255,.08)", border: `1px solid ${light ? "rgba(0,0,0,.08)" : "rgba(255,255,255,.12)"}`, borderRadius: RADIUS.control, padding: "8px 11px" }}>
      <div style={{ width: 18, height: 18, borderRadius: "50%", background: CLR.successDeep, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: FS["2xs"], fontWeight: FW.black, flexShrink: 0 }}>✓</div>
      <div style={{ flex: 1, fontSize: FS.sm, fontWeight: FW.bold, color: light ? "rgba(0,0,0,.75)" : "rgba(255,255,255,.9)", minWidth: 0 }}>
        {(record && decisionSummary(record, viewer)) || (decidedPct !== null ? "Ajustement appliqué." : "Séance prévue maintenue.")}
      </div>
      <button onClick={undo} disabled={undoing} style={{ background: "none", border: "none", color: light ? "rgba(0,0,0,.45)" : "rgba(255,255,255,.5)", fontSize: FS.xs, fontWeight: FW.bold, cursor: undoing ? "default" : "pointer", opacity: undoing ? 0.6 : 1, flexShrink: 0, whiteSpace: "nowrap" }}>
        {undoing ? "..." : "↩ Séance prévue"}
      </button>
    </div>
  );

  const place = (node: React.ReactNode) =>
    actionsSlot === undefined ? node : actionsSlot ? createPortal(node, actionsSlot) : null;

  return (
    <div>
      {advice && (() => {
        /* Même split titre/détail qu'AlertBox (AlertText) : "\n" sépare un titre court en gras
           d'un détail en dessous. Un `advice` sans "\n" reste affiché tel quel, une seule ligne. */
        const nl = advice.indexOf("\n");
        const headline = nl === -1 ? advice : advice.slice(0, nl);
        const detail = nl === -1 ? null : advice.slice(nl + 1);
        return (
          <div style={{ marginBottom: 9 }}>
            <div style={{ fontFamily: FONT.mono, fontSize: FS.sm, fontWeight: FW.bold, letterSpacing: LS.tight, lineHeight: 1.2, color: light ? tint : "#fff", marginBottom: detail ? 5 : 0 }}>
              {headline}
            </div>
            {detail && (
              <div style={{ fontSize: FS.xs, fontWeight: FW.semibold, lineHeight: 1.45, color: light ? tint : "#fff", opacity: light ? 1 : 0.85 }}>
                {detail}
              </div>
            )}
          </div>
        );
      })()}

      {mode === "active" && (
        <div>
          <div style={{ marginBottom: nothingToDecide || actionsSlot !== undefined ? 0 : 12 }}>
            {shape === "none" ? null : shape === "ring" ? (
              <DecisionRing
                recoDir={dir}
                light={light}
                size={ringSize ?? (light ? 150 : 188)}
                fluid={ringFluid} glow={ringGlow} breath={ringBreath} ambient={ringAmbient} titleLocked={free} neutralAt={free ? plannedDifficulty : undefined} legend={ringLegend} field={ringField} hideLegend={ringHideLegend}
                hideZone={free}
                /* Gratuit (2026-10-12) : le chiffre + son mot (légère / modérée / dure) au centre, plus
                   rien dessous — le RPE seul ne parle pas à tout le monde. */
                centerLabel={free ? { arrow: String(roundedCurrent), verb: qualitativeDifficulty(roundedCurrent) } : undefined}
                hideHint
                onHint={free ? undefined : onHint}
                plannedMarker={plannedDifficulty}
                zoneLow={zoneLow}
                zoneHigh={zoneHigh}
                introFrom={lastRingValue.current ?? undefined}
                value={(lastRingValue.current = diffFromPct(plannedDifficulty, selectedPct), lastRingValue.current)}
                onChange={newDiff => selectChip(pctFromDiff(plannedDifficulty, newDiff))}
                readOnly={!!ringRecup && !free}
                recup={ringRecup && !free ? { value: ringRecup.known ? (ringRecup.value !== undefined ? ringRecup.value : hasSuggestion ? targetInt : Math.round(plannedDifficulty)) : null, seance: (ringRecup.zoneFor ?? seanceZone)(Math.round(currentDiff)), he: viewer.role === "coach", onTap: ringRecup.onTap } : undefined}
              />
            ) : (
              <DecisionGauge
                dir={dir ?? cursorDir}
                light={light}
                zoneLow={zoneLow}
                zoneHigh={zoneHigh}
                value={diffFromPct(plannedDifficulty, selectedPct)}
                onChange={newDiff => selectChip(pctFromDiff(plannedDifficulty, newDiff))}
              />
            )}
          </div>
          {/* Aucun bouton si rien à décider (2026-09-25, voir nothingToDecide plus haut) — la jauge
             seule, déjà en zone, suffit ; pas de "Maintenir" pour confirmer un non-événement. */}
          {!nothingToDecide && place(
            /* En anneau (/today), boutons à leur largeur naturelle et centrés sous la jauge
               (2026-09-30, Gildas) ; la barre garde ses boutons pleine largeur (flex 1/2). */
            <div style={{ display: "flex", gap: 7, justifyContent: "center" }}>
              {!free && <button
                onClick={maintenir}
                style={light
                  ? { flex: shape === "ring" ? "none" : 1, border: "1px solid rgba(0,0,0,.14)", background: "rgba(255,255,255,.6)", color: tint, borderRadius: RADIUS.control, padding: shape === "ring" ? "9px 16px" : 9, fontSize: FS.sm, fontWeight: FW.black, cursor: "pointer" }
                  : { flex: shape === "ring" ? "none" : 1, border: "1px solid rgba(255,255,255,.15)", background: "rgba(255,255,255,.12)", color: "#fff", borderRadius: RADIUS.control, padding: shape === "ring" ? "9px 16px" : 9, fontSize: FS.sm, fontWeight: FW.black, cursor: "pointer" }}
              >
                → Maintenir
              </button>}
              <button onClick={apply} disabled={applying} style={{ flex: shape === "ring" ? "none" : 2, background: severityColor ?? "#E8571A", color: "#fff", border: "none", borderRadius: RADIUS.control, padding: shape === "ring" ? "9px 18px" : 9, fontSize: FS.sm, fontWeight: FW.black, cursor: applying ? "default" : "pointer", opacity: applying ? 0.7 : 1 }}>
                {applying ? "..." : inZone || free ? "Appliquer →" : autoregCtaLabel(cursorDir)}
              </button>
            </div>
          )}
        </div>
      )}

      {mode === "decided" && (() => {
        /* La jauge reste affichée (2026-09-27, retour de Gildas — "quand on a appliqué une reco, je
           dois voir la jauge du nouveau RPE et les nouvelles charges") : `plannedDifficulty` vaut ici
           la NOUVELLE difficulté (le parent a rafraîchi la séance depuis la base), donc le curseur
           est déjà au bon endroit. Zone réduite à cette valeur pour qu'elle se lise comme atteinte
           (curseur vert), repère "prévu" sur le plan d'origine, et non draguable — la décision est
           prise, on la relit ; pour la refaire il y a le retour arrière juste en dessous. */
        const appliedDiff = Math.round(plannedDifficulty);
        // Sens de la décision prise, pas de la reco (2026-10-12, Gildas).
        const decidedHint = decidedPct ? (decidedPct < 0 ? "Allègement appliqué" : "Surcharge appliquée") : "Difficulté maintenue";
        // 2 entiers contenant la valeur appliquée (2026-09-29, "toujours 2 points").
        const appliedZone = zoneRange(appliedDiff, dir ?? "low");
        return (
          <div>
            <div style={{ marginBottom: actionsSlot !== undefined ? 0 : 10 }}>
              {shape === "none" ? null : shape === "ring" ? (
                <DecisionRing
                  recoDir={decidedPct ? dir : undefined}
                  light={light}
                  size={ringSize ?? (light ? 150 : 188)}
                  fluid={ringFluid} glow={ringGlow} breath={ringBreath} ambient={ringAmbient} titleLocked={free} neutralAt={free ? plannedDifficulty : undefined} legend={ringLegend} field={ringField} hideLegend={ringHideLegend}
                  zoneLow={appliedZone.zoneLow}
                  zoneHigh={appliedZone.zoneHigh}
                  hideZone={free}
                  centerLabel={free ? { arrow: String(appliedDiff), verb: "Ajustée" } : undefined}
                  hideHint
                  onHint={free ? undefined : onHint}
                  introFrom={applyFromRef.current ?? lastRingValue.current ?? undefined}
                  value={(lastRingValue.current = plannedDifficulty, plannedDifficulty)}
                  recup={ringRecup && !free ? { value: ringRecup.known ? (ringRecup.value !== undefined ? ringRecup.value : decidedPct || !hasSuggestion ? appliedDiff : targetInt) : null, seance: (ringRecup.zoneFor ?? seanceZone)(appliedDiff), he: viewer.role === "coach", onTap: ringRecup.onTap,
                    from: applyFromRef.current != null ? { value: ringRecup.known ? (ringRecup.value !== undefined ? ringRecup.value : hasSuggestion ? targetInt : Math.round(plannedDifficulty)) : null, seance: (ringRecup.zoneFor ?? seanceZone)(Math.round(plannedDifficulty)) } : null } : undefined}
                  plannedMarker={decidedPct !== null ? decidedPlannedDiff : null}
                  readOnly
                  locked={!free}
                  celebrate={!free && applyFromRef.current != null}
                  kicker={free ? undefined : decidedPct ? (ringRecup ? "✓ Séance ajustée" : "✓ Dans la zone") : "✓ Comme prévu"}
                  hint={decidedHint}
                  onChange={() => {}}
                />
              ) : (
                <DecisionGauge
                  dir={dir ?? "low"}
                  light={light}
                  zoneLow={appliedZone.zoneLow}
                  zoneHigh={appliedZone.zoneHigh}
                  value={plannedDifficulty}
                  plannedMarker={decidedPct !== null ? decidedPlannedDiff : null}
                  readOnly
                  hint={decidedHint}
                  onChange={() => {}}
                />
              )}
            </div>
            {place(decidedStrip)}
          </div>
        );
      })()}
    </div>
  );
}
