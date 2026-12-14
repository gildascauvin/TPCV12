"use client";

import { createPortal } from "react-dom";
import { metricLabel, weaknessMetric, goalMetric, metricOfName, fmtValue } from "@/lib/objectives";
import { METRIC_DISPLAY, type MetricKey } from "@/lib/testNorms";
import { programCover, sportCover, DEFAULT_ONBOARDING_COVER } from "@/lib/programCovers";
import { catalogEntry, findCatalogEntry, weaknessKeyFor } from "@/lib/sportCatalog";
import { WEAKNESSES_BY_SPORT } from "@/lib/sportCategories";
import {
  QuestionShell, OptionCard, ChoiceChip, SportStepBody, ImportStepBody, DeadlineField,
  goalOptionsFor, WEEK_DAY_LABELS, type ObHas, type ObGoal,
} from "@/components/onboarding/PostSignupSteps";
import { InviteForm, type InviteRow } from "@/components/coach/InviteModal";
import { sessionsComplement } from "@/lib/sportCategories";
import { isNativeApp, nativeGoogleSignIn, nativeAppleSignIn } from "@/lib/nativeGoogleAuth";
import { useState, useEffect, useRef } from "react";
import posthog from "@/lib/ph";
import { plannedSession, PLANNED_RPE, type PlannedIntensity } from "@/lib/plannedIntensity";
import { createClient } from "@/lib/supabase/client";
import { getSessionTemplates } from "@/lib/sessionTemplates";
import { buildCoachDemoSessions } from "@/lib/coachDemoSessions";
import { stashPendingOTest, savePendingOTest, pendingOTestValues } from "@/lib/oTestPending";
import type { ProgramTemplate, ProgramFocus, SessionTemplate } from "@/types";
import Link from "next/link";
import Image from "next/image";
import OnboardingBackground from "@/components/onboarding/OnboardingBackground";
import DecisionStep from "@/components/onboarding/DecisionStep";
import { AhaMorningCard, type DemoSession } from "@/components/onboarding/AhaPreviews";
import { PAYWALL_AVATARS } from "@/components/paywall/paywallAvatars";
import Actions from "@/components/onboarding/Actions";
import { useBreakpoint } from "@/hooks/useBreakpoint";
import { buildOnboardingPath, isInvitedAthlete, readEliteFlag, readVecuFlag, readTourFlag, ELITE_STEPS, PROGRAM_QUESTION_STEPS, type Role, type StepId } from "@/lib/onboardingPath";
import { COUNT_OPTIONS, HealthStepBody, WeekStepBody, PlannedWeekBody, NOTIF_HOURS, type ObCount, type WeekSession } from "@/components/onboarding/EliteSteps";
import { requestStoreReview } from "@/lib/storeReview";
import type { HealthRow } from "@/lib/deviceWellness";
import { onboardingSlides } from "@/components/physio/miniSlides";
import MiniBilan from "@/components/physio/MiniBilan";
import { sportIllustration } from "@/lib/sportPhoto";
import { ObjectivesTourScreen, ProgramTourScreen, HourTourScreen, TrajectoryVisual, TourSerieScreen, TourBilanScreen, TourCompareScreen, DaysTourScreen, TourQuestion, TourGenerating, TourFeed, FeedInput, DaysBand, DayPills, type FeedPast } from "@/components/onboarding/TourSteps";
import { fetchReplay, demoReplay, replayUsable, replayDownCount, replayUpCount, type Replay } from "@/lib/healthReplay";
import { InsightStepBody, ReplayStepBody, payHeadline, payHeadlineCoach, decideOptions, decideLead, decideOptionsCoach, decideLeadCoach, contrastTitle, contrastTitleCoach, weekCostLine, pickWords, pickWordsCoach, lowestAnswer, lowWords, sportFamily, testFor, type Answers, type Pick, type PickCoach } from "@/components/onboarding/InsightSteps";
import { SessionTemplateCard } from "@/components/programs/SessionTemplateCard";
import AnalysisReveal, { type AnalysisStep } from "@/components/onboarding/AnalysisReveal";
import { computeAutoregSuggestion } from "@/lib/autoregulation";
import { syntheticBaselineFor } from "@/lib/sandboxFixtures";
import { APP_STORE_URL, PLAY_STORE_URL } from "@/lib/storeLinks";
import { notificationSupport, enableNotifications } from "@/lib/notifications";
import { withDeviceScore } from "@/lib/deviceWellnessDb";
import dynamic from "next/dynamic";
// Chargés seulement sur leurs écrans (parcours Elite) : Stripe et le point forme n'alourdissent pas /register.
const WellnessModal = dynamic(() => import("@/components/wellness/WellnessModal"));
const PrimingJourneyModal = dynamic(() => import("@/components/paywall/PrimingJourneyModal"));
const PaywallModal = dynamic(() => import("@/components/paywall/PaywallModal"));
import { signupPlatform, isAndroidApp, healthAppName } from "@/lib/native";
import { WEAKNESS_LINES } from "@/lib/weaknessLines";
import {
  VecuPresignup, VecuAccount, QuestionScreen, FactScreen, SessScreen, NoteScreen, AvapScreen, PathScreen, TrialScreen, PayScreen,
  HealthScreen, AppSheet, EffortScreen, IllusReaction, GoalIllus, DaysIllus, goodDays, type VecuSession,
  RoutineScreen, coachMessage, CoachBlindScreen, CoachHabitsScreen, CoachFactScreen, CoachPathScreen, CoachPayScreen, VecuFrame, Sheet, Pill,
  DarkOption, PlateauIllus,
} from "@/components/onboarding/VecuSteps";
import ExitFeedback, { exitFeedbackDue, markExitFeedbackSeen } from "@/components/paywall/ExitFeedback";
import { NativePurchasePanel } from "@/components/paywall/NativeCheckout";
import {
  FREQ_OPTIONS, STAG_OPTIONS, FREQ_REACTIONS, STAG_REACTIONS, stagPeriod, sportReaction, goalReaction, coachGoalReaction, goalPhrase as vecuGoalPhrase, habitsScore, effortHours, demoLoads, demoAdjustLines, trameSessionFrom, daysReaction,
  type VecuHabits,
} from "@/lib/vecuModel";
import { CLR, FS, FW, LS, RADIUS, GRAD, SHADOW, alpha, FONT, TYPE } from "@/lib/theme";
import { buttonStyle } from "@/components/ui/Button";

type Level = "beginner" | "intermediate" | "elite";

type ObCustom =
  | { status: "matched"; sportLabel: string }
  | { status: "generated"; sportLabel: string; exercises: Record<string, string[]>; weaknessOptions: { key: string; label: string }[]; weaknessMeta: Record<string, { extraLine: string; typeHints: string[] }>; sessionLabels?: Record<string, string> }
  | { status: "failed"; text: string };

/* Semaine 1 d'un modèle de programme, datée sur les 7 prochains jours (écran programme du coach, dont
   les séances ne sont pas encore assignées ; mode test sans compte). */
function templateWeekRows(tpl: ProgramTemplate): WeekSession[] {
  const DOW = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
  const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return DOW.flatMap((d, k) => ((tpl.weeks[0]?.[d] ?? []) as SessionTemplate[]).map((x, j) => {
    const day = new Date(); day.setDate(day.getDate() + ((k - (day.getDay() + 6) % 7 + 7) % 7));
    return { id: `tpl-${k}-${j}`, date: iso(day), name: x.name, notes: x.notes ?? null, target_difficulty: x.target_difficulty };
  })).sort((a, b) => a.date.localeCompare(b.date));
}

/* Nom court du test /o/ pour la ligne de la Trame (« Ton résultat … est gardé »). */
const O_TEST_KICKER: Record<string, string> = {
  detente: "de détente", rsi: "de drop jump", "1rm": "de 1RM", sprint: "de sprint", vo2max: "de VO2max", fcmax: "de FC max",
  zones: "de zones cardiaques", zone2: "de zone 2", vfc: "de VFC", bronco: "au Bronco test", eur: "CMJ / Squat Jump",
};
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/* Messages Supabase de l'inscription, en français (31/10 : ils s'affichaient en anglais). */
function signupErrorFr(msg: string): string {
  const m = msg.toLowerCase();
  if (m.includes("already registered") || m.includes("already been registered") || m.includes("user already exists")) return "Un compte existe déjà avec cet email.";
  if (m.includes("rate limit") || m.includes("too many")) return "Trop de tentatives en peu de temps. Réessaie dans quelques minutes.";
  if ((m.includes("invalid") && m.includes("email")) || m.includes("unable to validate email")) return "Cette adresse email n'est pas valide. Vérifie-la.";
  if (m.includes("network") || m.includes("fetch")) return "Connexion impossible. Vérifie ton réseau et réessaie.";
  return "L'inscription n'a pas abouti. Réessaie dans un instant.";
}

/* fetch avec délai maximum (31/10) : une génération ou un enregistrement bloqué laissait
   l'écran « Ton programme est prêt » vide, avec un bouton « Un instant… » sans fin. */
function fetchWithTimeout(input: RequestInfo, init: RequestInit = {}, ms = 20000): Promise<Response> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  return fetch(input, { ...init, signal: ctrl.signal }).finally(() => clearTimeout(t));
}

function localTodayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/* Durée du programme déduite de la date d'échéance (départ = lundi qui suit, S0 avant) : la plus
   longue durée que le générateur accepte sans dépasser l'échéance. 8 semaines sans échéance. */
function durationFromDeadline(deadline: string): 4 | 6 | 8 | 12 | 16 {
  if (!deadline) return 8;
  const today = new Date(`${localTodayStr()}T12:00:00`);
  const dow = (today.getDay() + 6) % 7;
  const start = new Date(today.getTime() + (dow === 0 ? 0 : 7 - dow) * 86400000);
  const weeks = Math.floor((new Date(`${deadline}T12:00:00`).getTime() - start.getTime()) / (7 * 86400000));
  const allowed = [16, 12, 8, 6, 4] as const;
  return allowed.find(w => w <= weeks) ?? 4;
}

type PendingData = {
  role: Role; sport: string; sportPrecision: string; level: Level; weaknesses: string[];
  goal: string; frustration: string; trainingDays: number[];
  coachingContext: string; athleteCount: string; coachingChallenge: string; currentTool: string; trainingStyle: string;
  name: string;
};
interface Props { userId?: string; pendingData?: PendingData | null; initialRole?: Role; resumeRole?: Role }

/* Retour à l'architecture POC (2026-09-02, voir plan /Users/Gildas/.claude/plans/
   optimized-drifting-sutton.md) — remplace le flow "zéro problem awareness" (2026-08-17→08-31,
   qui collectait déjà sport+faiblesses+jours+aperçu réel AVANT le signup) par le flow original du
   POC `theperfclub_poc_onboarding_builder_first_v1.html`, Option A, à la lettre (décision explicite
   de Gildas, y compris pour le trafic "programme claimé" — voir doc de PROGRAM_ATHLETE_PATH plus
   bas) :
     value_intro → sport_2a (léger, sport seul) → role → decision_2a/2b (AHA illustratif, sur
     getSessionTemplates(sport) — plus de génération réelle avant signup) → account (signup="
     Connecter") → [WIZARD post-signup, actions 100% libres] wizard_picker → wizard_criteria →
     wizard_builder (S2+ flouté visuellement, ajouté le 2026-09-03 — voir sa doc plus bas) →
     wizard_activate → wizard_assign → paywall_priming → paywall_form → app gated (S1 visible/S2+
     flouté, déjà construit sur /week et /coach/planning).

   Expérimentation "value+rôle fusionnés → AHA générique → signup" (2026-09-04, décidée sans A/B —
   même absence de test que les repositionnements précédents, voir doc du path plus bas) : `sport_2a`
   ET `role` sortent à leur tour des paths actifs. `value_intro` porte désormais lui-même le choix de
   rôle (ses 2 cartes deviennent son propre CTA — repli sur un CTA unique si le rôle est déjà connu à
   l'arrivée, `?role=`/programme claimé/reprise Google) ; `sport_2a` disparaît purement et simplement,
   le sport ne se demande plus qu'au wizard (`wizard_criteria`), comme faiblesses/jours déjà avant
   lui. Flow réel : value_intro (rôle inclus) → decision_2a/2b (AHA, désormais générique — `sport`
   reste "" tout du long, `getSessionTemplates("")` retombe sur sa banque par défaut, mouvements
   universels squats/pompes/gainage, wording explicite "marche pour tous les sports") → account →
   wizard. Faiblesses/jours/aperçu se collectent désormais DANS le wizard (vrais
   `ProgramCriteriaModal`/`ProgramBuilderModal`), l'activation via les vrais composants in-app montés
   directement dans le wizard (`WellnessModal`, `InviteModal`/`ProgramAssignModal`).
   `DecisionStep.tsx`/`ProgramCreatePicker.tsx`/`ProgramCriteriaModal.tsx`/`ProgramBuilderModal.tsx`/
   `InviteModal.tsx`/`WellnessModal.tsx`/`ProgramAssignModal.tsx` sont réutilisés tels quels (aucune
   duplication maison — règle enfreinte une fois par erreur pendant la conception de ce chantier,
   corrigée avant exécution, voir mémoire feedback-reuse-real-components-not-onboarding-duplicates).
   paywall_priming/paywall_form arrivent après le wizard. `onboarding_done` **n'est plus posé à
   l'activation** (2026-09-14, fix suite à un vrai compte gratuit constaté en prod —
   gobert.benjamin@gmail.com, entré dans l'app gated sans CB le jour même du passage à l'essai 14j) :
   `finishWizard()` ne le pose plus du tout, seul `handlePaymentSuccess()` (paiement/essai confirmé
   réellement, `trial_started`) le fait désormais. Root cause du bug : `middleware.ts` ne vérifie QUE
   `onboarding_done` pour laisser entrer dans l'app — poser ce flag avant l'écran de paywall (même
   non-dismissible dans l'UI React) suffisait à laisser filer quiconque fermait l'onglet/l'app à cet
   instant précis (bouton "×"/clic-fond retirés, mais fermer/naviguer ailleurs restait toujours
   possible). Modèle produit-gated du 2026-08-19/20 abandonné sur ce point précis : l'accès à l'app
   dépend à nouveau réellement du paiement, pas seulement de la fin du wizard. `paywall_priming` n'est
   plus dismissible depuis le retour de l'essai 14j avec CB (2026-09-14, `skipPaywall()` supprimée) —
   voir sa doc à l'endroit où il est rendu, plus bas dans ce fichier.
   Nettoyage 2026-09-05 : `role`, `sport_2a` et tous les autres steps dépréciés par les chantiers
   ci-dessus (`level_2a`, `goal_2a`, `frustration_2a`, `days_2a`, les pain points 2a/2b, `concept_
   autoreg`, `autoreg_score(_coach)`, `profile_recap`, `week_preview_2a/2b`, `wellness_check_2a/2b`,
   `wellness_q`, `wellness_reveal`, `celebration`, `invite_team`, et `context_2b`/`sport_2b`/
   `count_2b`/`challenge_2b`/`tool_2b` — jusque-là gardés en dead code par prudence — ont été
   supprimés du type `StepId`, de leur JSX et de tout le code qui ne servait qu'à eux (fonctions,
   state, tables de données), à la demande explicite de Gildas. Les 12 StepId encore actifs sont
   `value_intro`, `decision_2a`/`decision_2b`, `account`, les 6 `wizard_*`, `paywall_priming`/
   `paywall_form`. */
/* Aller-retour complet sur decision/account le 2026-09-04, 4 itérations successives de Gildas la
   même journée — retracé ici pour qu'un futur lecteur ne rejoue pas le même chemin :
     1. Fusion en un seul écran, toggle séquentiel démo→formulaire ("account" retiré de ces 4
        tableaux, DecisionStep rendait un carrousel puis cédait la place au formulaire).
     2. "c'est pas ça que je voulais... je veux que le form d'inscription soit à droite, et que le
        carousel soit à gauche" — split desktop, les deux visibles ensemble, "account" toujours
        retiré des tableaux (fondu dans decision_2a/2b).
     3. "je suis perdu... la démo avec le carrousel je suis pas convaincu... c'est trop chargé...
        en mobile ça passera jamais" — DecisionStep devient un bloc statique (3 points), toujours
        dans le même split fondu avec le formulaire.
     4. "finalement il vaut mieux avoir l'étape propre 'aha' avant le signup (Value, aha, signup)
        pour avoir de l'impact et de l'espace" — RETOUR à 3 steps séparés : "account" reprend sa
        place dans ces 4 tableaux (comme avant la fusion), `decision_2a`/`decision_2b` redevient un
        step à part entière (accordéon+illustration, voir DecisionStep.tsx), `renderAccountForm()`
        n'est plus jamais appelée qu'au step "account" standalone (son option `embedded` retirée,
        n'a plus d'appelant). Les 3 continuations (`inviteJoinFailed`/`googleInitDone`/
        `resumeRoleApplied`, plus bas) gardent leur repli `decisionStepIdFor(role)` en filet de
        sécurité (jamais atteint tant que "account" est dans le path résolu, mais inoffensif à
        laisser — évite de rouvrir ce fichier une 5e fois pour un simple retrait défensif). */
/* Onboarding dans l'app (2026-10-01) : le parcours s'arrête au compte — le produit fait
   l'onboarding (checklist dans le header, cartes "À faire"). Plus de wizard ni de paywall forcé :
   le priming s'ouvre après la 1re décision prise. Les steps wizard_* restent dans le type et le
   JSX (code mort assumé) le temps de valider le nouveau parcours. */
// (constante déplacée dans src/lib/onboardingPath.ts, 2026-10-17)
/* Onboarding dans l'app (2026-10-01) : le parcours s'arrête au compte — le produit fait
   l'onboarding (checklist dans le header, cartes "À faire"). Plus de wizard ni de paywall forcé :
   le priming s'ouvre après la 1re décision prise. Les steps wizard_* restent dans le type et le
   JSX (code mort assumé) le temps de valider le nouveau parcours. */
// (constante déplacée dans src/lib/onboardingPath.ts, 2026-10-17)

/* DARK_STEPS ne contient plus que value_intro — les autres steps sombres (autoreg_score,
   celebration, concept_autoreg, wellness_reveal) ont disparu avec le nettoyage du code mort du
   flow "zéro problem awareness" (2026-09-05). */
const DARK_STEPS: StepId[] = ["value_intro"];

/* Frise de progression pré-signup entièrement retirée (2026-09-05) — le mécanisme (ProgressFrise,
   PHASE_1..4_STEPS, HIDE_FRISE_STEPS, FRISE_INLINE_STEPS, showFrise) ne pouvait plus jamais
   s'afficher pour aucun step vivant : `decision_2a`/`decision_2b` sont exclus depuis le
   2026-09-03 (leur propre heroBlock ne la rend plus non plus), et les 10 autres steps vivants
   (value_intro, account, wizard_*, paywall_*) devaient tous être ajoutés à HIDE_FRISE_STEPS pour
   ne jamais montrer une frise bloquée à 0% (les seuls steps qu'elle savait encore situer dans une
   phase — sport_2a/role/autoreg_score — sont morts). Seul le wizard post-signup garde un
   indicateur de progression (dots 1/2/3, voir WizardHero juste en dessous). */


/* Carte du haut de value_intro : AhaMorningCard (AhaPreviews.tsx) depuis le 2026-10-28, à la place
   de « Signal du jour » (score 52) — plus de score de forme avant l'inscription. Même placement :
   position absolue sous le voile de la photo, hors du calcul de hauteur de l'écran. */
/* Programme claimé (2026-09-02, retour à l'architecture POC — "aucune exception", décision
   explicite de Gildas) : "sport_2a" est SAUTÉ (contrairement au 2026-08-29 → 2026-09-01, où il
   restait accessible pour changer de sport/importer avant signup) — value_intro montre déjà le nom
   du programme claimé, role suit directement. wizard_picker/wizard_criteria sont sautés eux aussi.
   wizard_builder l'était ENCORE jusqu'au 2026-09-18 (pré-rempli avec le template claimé, avec un
   `onBack` vers wizard_picker pour l'échappatoire "changer de programme") — retiré du path à cette
   date, voir doc juste en dessous. */
/* wizard_builder sauté pour ce trafic (2026-09-18, retour explicite de Gildas) — le
   programme claimé est sauvegardé automatiquement en arrière-plan (voir runClaimedProgramAutoSave
   plus bas) et l'utilisateur atterrit directement sur wizard_activate. Justification : il a déjà vu
   ce programme en entier sur /p/[id] (avec le simulateur d'autorégulation) avant même de créer son
   compte — le lui remontrer dans wizard_builder serait une confirmation redondante, pas une vraie
   découverte, et c'est le moment de plus forte intention du funnel (CTA "Personnaliser CE
   programme" cliqué). Un event onboarding_wizard_builder_viewed synthétique est émis quand même à
   ce moment-là (même principe déjà utilisé pour onboarding_role_viewed lors de la fusion
   role/value_intro du 2026-07-31) — il l'a techniquement vu, sur /p/[id], juste avant ce funnel. */
// (constante déplacée dans src/lib/onboardingPath.ts, 2026-10-17)
// (constante déplacée dans src/lib/onboardingPath.ts, 2026-10-17)

/* Sportif invité par un coach (coach_invite_code en localStorage, posé par /join/[code]) : le lien
   coach→sportif est confirmé au submit d'"account" via /api/invite/join (voir handleFinish()), donc
   ni diagnostic ni paywall n'ont de sens ici — l'accès est gratuit tant que le lien tient, même
   logique que hasCoach dans usePaywall.ts/(app)/layout.tsx. Priorité absolue sur hasClaimedProgram
   dans getPath() : une invitation coach est plus spécifique qu'un programme claimé. "celebration" retiré (2026-09-02, plus un step actif ailleurs — voir doc en
   tête de fichier) : ce trafic n'a jamais eu de wizard non plus (pas de programme à construire),
   next() après "account" redirige donc directement vers l'app réelle (/today ou /coach). */
// (constante déplacée dans src/lib/onboardingPath.ts, 2026-10-17)

/* Fusion decision/account (2026-09-04, voir doc des paths plus haut) — les 3 continuations qui
   recalculaient un stepIdx "juste après account" (Google OAuth, reprise magic-link, invite coach
   échoué) doivent désormais viser juste après decision_2a/2b sur les paths où "account" a disparu. */
function decisionStepIdFor(r: Role): StepId {
  return r === "coach" ? "decision_2b" : "decision_2a";
}


const LEVEL_TO_DB: Record<Level, string> = { beginner: "debutant", intermediate: "intermediaire", elite: "elite" };
const DB_TO_LEVEL: Record<string, Level> = { debutant: "beginner", intermediaire: "intermediate", avance: "elite", elite: "elite" };
/* Wizard post-signup (2026-09-02) — même valeur que ProgramLibraryPage.tsx/ProgramCriteriaModal.tsx
   (BLANK_PROGRAM_DAYS), pas partagée entre les fichiers (même choix déjà fait pour
   SPORTS/WEAKNESSES_BY_SPORT avant ce chantier). */


// 4 options réelles qui pilotent ProgramFocus (remplace les 4 anciennes options narratives qui
// n'alimentaient que profiles.objective, jamais la génération) — wording/icônes identiques à
// ProgramCriteriaModal.tsx/POC. `lower` sert aux phrases interpolées (goalLower) : la dérivation
// mécanique (.charAt(0).toLowerCase()+slice(1)) donnait des phrases bancales pour "mixte" ("pour
// un peu de tout, rester régulier" après un "pour" déjà présent dans la phrase).
const GOAL_META: { label: string; icon: string; focus: ProgramFocus; lower: string }[] = [
  { label: "Augmenter mon volume d'entraînement", icon: "📈", focus: "volume",      lower: "augmenter ton volume d'entraînement" },
  { label: "Progresser en intensité",             icon: "🔥", focus: "intensite",   lower: "progresser en intensité" },
  { label: "Préparer une échéance précise",       icon: "🎯", focus: "competition", lower: "préparer ton échéance" },
  { label: "Un peu de tout, rester régulier",     icon: "⚖️", focus: "mixte",       lower: "rester régulier" },
];
const GOAL_TO_FOCUS: Record<string, ProgramFocus> = Object.fromEntries(GOAL_META.map(g => [g.label, g.focus]));


function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" style={{ display: "block", flexShrink: 0 }}>
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.18 1.48-4.97 2.31-8.16 2.31-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
    </svg>
  );
}


function EmailSentScreen({ email }: { email: string }) {
  const domain = email.split("@")[1]?.toLowerCase() ?? "";
  const mailbox = /gmail|googlemail/.test(domain) ? { name: "Gmail", url: "https://mail.google.com" }
    : /outlook|hotmail|live\.|msn/.test(domain) ? { name: "Outlook", url: "https://outlook.live.com/mail/" }
    : /yahoo/.test(domain) ? { name: "Yahoo Mail", url: "https://mail.yahoo.com" }
    : /icloud|me\.com|mac\.com/.test(domain) ? { name: "iCloud Mail", url: "https://www.icloud.com/mail" }
    : /orange|wanadoo/.test(domain) ? { name: "Orange Mail", url: "https://messagerie.orange.fr" }
    : null;
  return (
    <div style={{ textAlign: "center" }}>
      <div style={{ fontSize: FS["7xl"], marginBottom: 10 }}>📬</div>
      <div style={{ fontFamily: FONT.display, fontSize: FS["3xl"], fontWeight: FW.bold, letterSpacing: LS.tight, marginBottom: 8 }}>Vérifie tes emails</div>
      <div style={{ fontSize: FS.base, color: CLR.text2, lineHeight: 1.6, marginBottom: 18 }}>
        On a envoyé un lien à <strong style={{ overflowWrap: "anywhere" }}>{email}</strong>.<br />
        Clique dessus pour activer ton compte et accéder à ton espace.
      </div>
      {/* Bouton selon la messagerie (31/10) : « Ouvrir Gmail » s'affichait aussi pour une adresse iCloud ou Outlook. */}
      {mailbox && (
        <a href={mailbox.url} target="_blank" rel="noopener noreferrer"
          style={buttonStyle("primary", "md")}>
          Ouvrir {mailbox.name} →
        </a>
      )}
    </div>
  );
}

/* ── main ── */
export default function OnboardingFlow({ userId, pendingData, initialRole, resumeRole }: Props) {
  // Bouton "Continuer avec Apple" : app iOS uniquement, résolu après montage (pas d'écart SSR).
  const [nativeShell, setNativeShell] = useState(false);
  useEffect(() => { setNativeShell(isNativeApp()); }, []);
  const supabase = createClient();
  /* Une continuation Google (pendingData) a déjà un userId (compte créé), mais c'est toujours
     une inscription en cours — pas un ancien compte incomplet qui revient plus tard. Sans ce
     cas, ces sessions basculaient en "mode auth" (CTA explicite) sur les étapes de sélection
     qui suivent, au lieu de l'auto-advance au tap attendu en inscription. */
  const isRegisterMode = !userId || !!pendingData;
  /* Ancre neutre (2026-08-07) : capture_pageview est désactivé (PostHogProvider.tsx), donc rien ne
     se déclenchait avant la toute première étape réellement rendue. Déclenché une seule fois au
     montage, indépendamment de path/currentStep. */
  useEffect(() => {
    if (!isRegisterMode) return;
    posthog.capture("onboarding_flow_started");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /* Largeur de colonne responsive (2026-07-27) — même formule que OnboardingBackground.tsx/
     Actions.tsx, pour que les 2 footers fixed rendus directement ici (wellness_q, paywall_form)
     restent alignés avec le contenu au lieu de rester figés à 560px pendant que la page
     s'élargit sur desktop/tablette. */
  const { isMd: colIsMd, isLg: colIsLg } = useBreakpoint();
  const colMaxWidth = colIsLg ? 720 : colIsMd ? 640 : 560;
  const [hasClaimedProgram, setHasClaimedProgram] = useState<boolean | null>(null);
  /* Sportif invité par un coach via /join/[code] (voir INVITE_ATHLETE_PATH). `coachInviteCode`
     reste la source de vérité pour l'appel à /api/invite/join dans handleFinish() ; `hasCoachInvite`
     peut être rétrogradé à false si /api/invite/validate juge le code invalide, ou si /api/invite/join
     échoue au moment de la soumission (voir inviteJoinFailed). */
  const [hasCoachInvite, setHasCoachInvite] = useState<boolean | null>(null);
  const [coachInviteCode, setCoachInviteCode] = useState<string | null>(null);
  const [coachInviteName, setCoachInviteName] = useState<string | null>(null);
  const [oTestKey, setOTestKey] = useState<string | null>(null);
  const [inviteJoinFailed, setInviteJoinFailed] = useState(false);

  /* Les A/B tests "short-onboarding-signup" et "skip-value-intro" (control/test de la position du
     signup, et du retrait de value_intro) sont clos côté PostHog — plumbing de résolution de
     variante retiré (2026-09-05, nettoyage du code mort). */

  /* value_intro est désormais toujours l'étape 0 dans tous les paths, pour tout le monde — "role"
     n'existe plus comme step séparé (fusionné dans le CTA de value_intro, voir plus bas). Un
     ?role= prefill n'a donc plus besoin de sauter d'index : value_intro s'affiche normalement
     (avec un wording déjà personnalisé), seul son CTA change (bouton unique au lieu du choix). */
  /* ?dbgstep=N (outil de dev/support, comme ?ab=test|control) : démarre directement à l'index N
     du path courant plutôt que de rejouer tout le flow — pratique pour cibler un écran précis en
     local. Index = position dans le tableau du path actif (variante A/B, claimed ou non). */
  const [stepIdx, setStepIdx] = useState(() => {
    if (typeof window !== "undefined") {
      const dbg = new URLSearchParams(window.location.search).get("dbgstep");
      if (dbg) return parseInt(dbg, 10);
    }
    return 0;
  });
  /* Sens de la transition (31/10), calculé seulement quand l'étape change : sinon un re-rendu changerait
     le nom de l'animation et la rejouerait. */
  const prevStepIdxRef = useRef(stepIdx);
  const stepDirRef = useRef<"stepIn" | "stepBack">("stepIn");
  if (prevStepIdxRef.current !== stepIdx) {
    stepDirRef.current = stepIdx < prevStepIdxRef.current ? "stepBack" : "stepIn";
    prevStepIdxRef.current = stepIdx;
  }
  const [role, setRole]       = useState<Role>(pendingData?.role || initialRole || "athlete");
  /* roleChosen ne dérive plus de initialRole (2026-08-06) : le rôle pré-rempli par un ?role= dans
     l'URL (iframes programme, landing pages) mesurait nettement moins bien que le demander sur un
     vrai écran de choix (34,6% vs 65,0%, même canal, même semaine) — voir la restauration du step
     "role" ci-dessous. Seule une continuation Google (pendingData.role) reste un vrai choix déjà
     fait dans CETTE session (avant le redirect OAuth), donc reste dispensée de le refaire. */
  const [roleChosen, setRoleChosen] = useState(!!pendingData?.role);
  const [newUserId, setNewUserId] = useState<string | null>(null);
  const [claimedProgramName, setClaimedProgramName] = useState<string | null>(null);
  // Couverture du programme claimé (page WP) pour le fond de value_intro ; null = image par défaut.
  const [claimedCover, setClaimedCover] = useState<string | null>(null);
  /* Sportif→coach (2026-09-14, voir CLAUDE.md — remplace une 1re version "comme un programme
     claimé" du 13/09, simplifiée le lendemain pour ne plus dépendre d'un programme existant).
     Posés directement depuis ?athleteId=/&athleteName= dans l'URL (lien /register partagé par le
     sportif). Pilotent le wording "Ton sportif {Prénom} t'attend" (value_intro/paywall_priming) et
     la création de coach_athletes dans completeProfile() à la création du compte coach. */
  const [claimedAthleteName, setClaimedAthleteName] = useState<string | null>(null);
  const [claimedAthleteUserId, setClaimedAthleteUserId] = useState<string | null>(null);
  /* Sur réseau mobile réel, le fetch /api/programs/[id] (qui pose claimedProgramName) peut prendre
     assez longtemps pour que value_intro affiche d'abord le wording générique puis se corrige sous
     les yeux de l'utilisateur — invisible sur un réseau rapide (dev, wifi), repéré par Gildas
     uniquement sur téléphone réel. Attend la résolution avant de peindre value_intro, borné par un
     timeout pour ne jamais bloquer indéfiniment si l'API échoue ou si le programme a été supprimé. */
  const [claimedNameResolved, setClaimedNameResolved] = useState(false);
  useEffect(() => {
    if (hasClaimedProgram === null) return; // pas encore résolu (localStorage) — attendre
    if (!hasClaimedProgram || claimedProgramName) { setClaimedNameResolved(true); return; }
    const t = setTimeout(() => setClaimedNameResolved(true), 2500);
    return () => clearTimeout(t);
  }, [hasClaimedProgram, claimedProgramName]);

  /* questionnaire */
  const [sport, setSport]                         = useState(pendingData?.sport || "");
  const [sportPrecision]                          = useState(pendingData?.sportPrecision || "");
  // "level_2a" ne fait plus choisir de niveau (remplacé par les faiblesses, voir plus bas) —
  // `level`/`setLevel` restent réels (pas une constante) car `setLevel` est encore utilisé pour le
  // chemin "programme claimé" (ligne ~979, infère le niveau du programme réellement claimé, sans
  // rapport avec ce chantier). Pour le chemin classique, reste à sa valeur par défaut neutre.
  const [level, setLevel]                         = useState<Level>(pendingData?.level || "intermediate");
  const [weaknesses]               = useState<string[]>(pendingData?.weaknesses ?? []);
  const [goal]                           = useState(pendingData?.goal || "");
  const [frustration]             = useState(pendingData?.frustration || "");
  const [trainingDays]           = useState<number[]>(pendingData?.trainingDays ?? [1, 3, 5]);
  const [coachingContext]     = useState(pendingData?.coachingContext || "");
  const [athleteCount]           = useState(pendingData?.athleteCount || "");
  const [coachingChallenge] = useState(pendingData?.coachingChallenge || "");
  const [currentTool]             = useState(pendingData?.currentTool || "");
  const [trainingStyle]         = useState(pendingData?.trainingStyle || "");

  /* Questions post-signup (2026-10-05). Indépendantes du questionnaire historique ci-dessus. */
  const [obSport, setObSport] = useState("");
  const [obCustom, setObCustom] = useState<ObCustom | null>(null);
  const [obAnalyzing, setObAnalyzing] = useState(false);
  const [obHas, setObHas] = useState<ObHas>(null);
  const [obImportText, setObImportText] = useState("");
  const [obImportFile, setObImportFile] = useState<File | null>(null);
  const [obImportBusy, setObImportBusy] = useState(false);
  const [obImportError, setObImportError] = useState<string | null>(null);
  const [obImportTemplate, setObImportTemplate] = useState<ProgramTemplate | null>(null);
  const [obGoal, setObGoal] = useState<ObGoal | null>(null);
  const [obDeadline, setObDeadline] = useState("");
  const [obWeak, setObWeak] = useState<string[]>([]);
  const [obDays, setObDays] = useState<number[]>([0, 2, 4]); // 0 = lundi
  const [obInvites, setObInvites] = useState<InviteRow[]>([{ name: "", email: "" }]);
  const [obInviteBusy, setObInviteBusy] = useState(false);
  const [obInvitesSent, setObInvitesSent] = useState(false);
  const [obInviteCode, setObInviteCode] = useState<string | null>(null);
  const [obFinishing, setObFinishing] = useState(false);
  const [obError, setObError] = useState<string | null>(null);
  const savedProgramIdRef = useRef<string | null>(null);
  // Décision prise sur Thomas (démo) à l'écran Coach Control : null = continué sans décider.

  /* Parcours Elite (2026-10-17, voir src/lib/onboardingPath.ts). */
  const [elite] = useState(readEliteFlag);
  const [coachPaying, setCoachPaying] = useState(false);
  // Résolus après montage (Capacitor / navigateur indisponibles côté serveur).
  const [healthAvailable, setHealthAvailable] = useState(false);
  /* Écran notifications : "native" (app iOS avec le plugin), "web" (notification du navigateur, Android
     seulement), "app" (iPhone dans Safari ou ordinateur : on pousse l'app iPhone), null (rien). */
  const [notifMode, setNotifMode] = useState<"native" | "web" | "app" | null>(null);
  const pushAvailable = notifMode !== null;
  useEffect(() => {
    // ?dbghealth=1 (dev, avec ?dbgstep) : l'écran Santé comme dans l'app iOS.
    setHealthAvailable(isNativeApp() || new URLSearchParams(window.location.search).get("dbghealth") === "1");
    const n = notificationSupport();
    const ua = navigator.userAgent;
    /* Android dans le navigateur (2026-10-28) : l'app Google Play dès sa publication, comme l'iPhone ;
       avant, notification du navigateur. */
    const android = /Android/.test(ua) && !isNativeApp();
    if (isNativeApp()) setNotifMode(n === "native" ? "native" : null);
    else if (android && PLAY_STORE_URL) setNotifMode("app");
    else if (android) setNotifMode(n === "web" ? "web" : null);
    /* Ordinateur (08/11, Gildas) : notifications du navigateur quand il les gère ; iPhone dans Safari : rien
       tant que le site n'est pas installé (plus d'écran « télécharge l'app » dans l'onboarding). */
    else setNotifMode(n === "web" ? "web" : null);
  }, []);
  /* Argumentaire avant paywall (2026-10-29) : réponses du check-in, puis sa décision (« Tu fais quoi ? »).
     Côté coach : le check-in imaginé d'un de ses sportifs. La décision est lue par completeProfile()
     (profiles.frustration), qui peut tourner en arrière-plan. */
  const [obAnswers, setObAnswers] = useState<Answers | null>(null);
  const [obPick, setObPick] = useState<Pick | PickCoach | null>(null);
  const obPickRef = useRef<string | null>(null);
  const [obAthleteName, setObAthleteName] = useState("");
  /* Point forme passé : on illustre un matin de nuit courte (« Imaginons… ») plutôt que de prétendre
     que tout va bien, et les écrans suivants restent ceux de tout le monde. */
  const [obExample, setObExample] = useState(false);
  /* Séance de la jauge, figée dès « Tu fais quoi ? » : la même jusqu'au paywall, même si le programme
     finit d'arriver entre-temps. Remise à zéro à chaque nouveau point forme. */
  const obRingRef = useRef<SessionTemplate | null>(null);
  // Écrans « on analyse » (2026-10-29, qualité perçue) : joués une fois, avant le programme et avant le bilan.
  const [obPlanRevealed, setObPlanRevealed] = useState(false);
  /* Carte visible du carrousel ob_insight (2026-11-03) : le titre « Ce matin, stress fort » ne vaut que
     pour la 1re carte (choisie par cette réponse) ; les suivantes parlent d'autres thèmes. */
  const [, setObInsightIdx] = useState(0);
  const [obCount, setObCount] = useState<ObCount | null>(null);
  const [obHealthBusy, setObHealthBusy] = useState(false);
  /* Rejeu des 30 jours de la montre (2026-11-02), rempli après la connexion Santé. null = pas (encore)
     de rejeu affichable : le point forme s'ouvre directement, comme avant. */
  const [obReplay, setObReplay] = useState<Replay | null>(null);
  const [obHealthError, setObHealthError] = useState<string | null>(null);
  const [obCheckinBusy, setObCheckinBusy] = useState(false);
  const [obCheckinOpen, setObCheckinOpen] = useState(false);
  // ?dbgcheckin=1 (dev, avec ?dbgstep) : simule un point forme déjà fait, pour voir l'écran notifications avec la série.
  const [obCheckinScore, setObCheckinScore] = useState<number | null>(() => {
    if (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("dbgcheckin")) return 60;
    return null;
  });
  // null = pas encore connu ; false = pas de programme créé (l'écran semaine saute).
  const [obProgramOk, setObProgramOk] = useState<boolean | null>(null);
  const [obWeekSessions, setObWeekSessions] = useState<WeekSession[]>([]);
  const [obNotifHour, setObNotifHour] = useState(8);
  const [obNotifBusy, setObNotifBusy] = useState(false);
  /* Rappels en feuille du bas, posée sur le bilan (08/11, Gildas : plus léger qu'un écran dédié). */
  const [obNotifSheet, setObNotifSheet] = useState(false);
  const [obPayStage, setObPayStage] = useState<"priming" | "paywall">("priming");
  /* Visite (11/12) : ob_pay en 2 temps, comparatif puis offre (12/12 : plus de « Passer à Elite » dans la démo). */
  const [tourPay, setTourPay] = useState<"compare" | "offer">("compare");
  /* 11/12 soir : les séries en 2e temps de la séance (ob_sess), comme « Voir la suite » en prod. */
  const [tourSerie, setTourSerie] = useState(false);
  /* Séries de la visite (12/12) : la séance de la décision, ajustée du même pourcentage. */
  const [declicPct, setDeclicPct] = useState(0);
  const [obBilling, setObBilling] = useState<"monthly" | "annual">("annual");
  const builtRef = useRef<{ name: string; sport: string; template: ProgramTemplate } | null>(null);

  /* Onboarding vécu (2026-11-15, src/components/onboarding/VecuSteps.tsx), derrière ?vecu=1. */
  const [vecu] = useState(readVecuFlag);
  /* Visite des 3 onglets (06/12/2026, LOCAL, ?tour=1) : TourSteps.tsx. */
  const [tour] = useState(readTourFlag);
  const [tourWeeks, setTourWeeks] = useState<number | null>(null);
  /* Visite : le programme est généré dès la date du test (écran de génération), puis repris tel quel par la préparation. */
  const [tourGen, setTourGen] = useState(false);
  const tourBuildRef = useRef<ReturnType<typeof obBuildProgram> | null>(null);
  const [tourHour, setTourHour] = useState<number | null>(null);
  /* 11/12 (POC « Version actuelle ») : objectif puis trajectoire sur le même écran (ob_goal), sans changer d'étape. */
  const [goalTraj, setGoalTraj] = useState(false);
  /* Fil de conversation de la visite (09/12) : « Tu t'entraînes pour quoi ? », l'accueil déjà dit, l'étape du compte
     par email (prénom puis email), et la pulsation de l'essaim à chaque réponse. */
  const [tourHello, setTourHello] = useState(false);
  const [feedAcct, setFeedAcct] = useState<"name" | "email">("name");
  const [feedPulse, setFeedPulse] = useState(0);
  const [tourObjective, setTourObjective] = useState<string | null>(null);
  const [obMotivation, setObMotivation] = useState<number | null>(null);
  const [vcPicked, setVcPicked] = useState(false);
  const [obFreq, setObFreq] = useState<number | null>(null);
  /* Jours d'entraînement (0 = lundi), à la place du nombre de séances (16/11, Gildas) : fréquence, récupération entre
     les séances, et training_days pour générer son programme plus tard. */
  const [vcDays, setVcDays] = useState<number[]>([]);
  const [obStag, setObStag] = useState<number | null>(null);
  const [obHabits, setObHabits] = useState<VecuHabits>({ sleep: null, stress: null, recovery: null });
  const [obBeh, setObBeh] = useState<string[]>([]);
  /* v55 : réponse à « Qu'as-tu prévu aujourd'hui ? » et score du point forme du jour (déclic). */
  const [obPlanned, setObPlanned] = useState<PlannedIntensity | null>(null);
  const [obTodayScore, setObTodayScore] = useState<number | null>(null);
  /* Réaction posée sur la photo après une réponse (~2,3 s), puis l'écran suivant. */
  const [vcReact, setVcReact] = useState<string | null>(null);
  /* Réaction affichée : elle reste jusqu'au tap (16/11, plus de minuteur). */
  const vcReactOn = useRef(false);
  /* Page de l'effort après « depuis quand » (16/11). */
  const [vcEffort, setVcEffort] = useState(false);
  const [vcReactNode, setVcReactNode] = useState<React.ReactNode>(null);
  const [vcAppSheet, setVcAppSheet] = useState(false);
  /* Programme généré pendant le parcours vécu (semaine 1 = séances de démo du déclic). */
  const [vcBuilt, setVcBuilt] = useState<ProgramTemplate | null>(null);
  const demoGenRef = useRef(false);
  /* Coach vécu : réponse à « Comment tu sais qu'un sportif est fatigué ? ». */
  const [vcKnow, setVcKnow] = useState<string | null>(null);
  const [vcSports, setVcSports] = useState<string[]>([]);
  const [vcExit, setVcExit] = useState(false);
  const [vcBusy, setVcBusy] = useState(false);

  /* Ancien fallback "coach → 4 jours par défaut, pas de sélecteur" (2026-08-14) supprimé le
     2026-08-19 : déjà mort en pratique depuis la 3e itération du 2026-08-17 (days_2a redemande de
     vrais jours aux deux rôles, voir sa doc plus bas — "ce choix réel le remplace"), mais inoffensif
     tant que "role" restait choisi AVANT "days_2a" (l'effet ne se redéclenchait plus après coup).
     Depuis le repositionnement de "role" après "days_2a" (voir doc des paths en tête de fichier),
     cet effet serait redevenu actif et aurait écrasé les vrais jours choisis par un coach dès que
     son rôle serait confirmé — supprimé plutôt que réordonné, puisqu'il ne sert plus à rien. */

  /* account */
  const [name, setName]         = useState(pendingData?.name || "");
  const [email, setEmail]       = useState("");
  const emailInputRef = useRef<HTMLInputElement>(null);
  /* Téléphone (pointeur tactile) : pendant la saisie, le bouton d'inscription passe sous le champ email
     au lieu du bas d'écran, que le clavier iOS recouvre (31/10, retour Gildas : le bouton fixe déplacé
     au-dessus du clavier se plaçait mal dans Safari). */
  const [touchDevice, setTouchDevice] = useState(false);
  useEffect(() => { setTouchDevice(!!window.matchMedia?.("(pointer: coarse)").matches); }, []);
  const [saving, setSaving]     = useState(false);
  const [accountFieldFocus, setAccountFieldFocus] = useState(false);
  const [error, setError]       = useState<string | null>(null);
  const [emailSent, setEmailSent]   = useState(false);


  /* initializing — true quand on arrive depuis Google OAuth avec pendingData */
  const [initializing, setInitializing] = useState(!!pendingData);
  const [googleInitDone, setGoogleInitDone] = useState(false);
  /* Reprise après clic sur un lien reçu par email (2026-09-03, bug réel trouvé par Gildas) — un
     compte créé sans session immédiate (confirmation email requise) OU un utilisateur qui clique
     le lien "crée ton mot de passe" (resetPasswordForEmail) avant d'avoir fini le wizard atterrit
     authentifié sur une page non-publique avec `onboarding_done` encore false — le middleware
     (`src/lib/supabase/middleware.ts`) le renvoie alors vers `/register` nu, sans aucun moyen de
     reprendre. Avant ce fix, `register/page.tsx` montait `OnboardingFlow` à froid dans ce cas
     (`userId` seul, sans `pendingData`) — value_intro/sport_2a/role/decision étaient rejoués en
     entier avant de retomber sur "account" (déjà fait, no-op). `resumeRole` (posé par
     `register/page.tsx` via `profiles.mode`, déjà écrit par `createAccount()` lors du vrai signup)
     saute directement dans le wizard — même mécanique à 2 effets que la continuation Google
     ci-dessous (mount → applique le rôle, effet séparé → path à jour → jump), volontairement PAS
     la même continuation que pendingData (éviterait de redéclencher account_created/brevo/
     posthog.identify une 2e fois, faussement tagués "method:google"). */
  const [resuming, setResuming] = useState(!!resumeRole);
  const [resumeRoleApplied, setResumeRoleApplied] = useState(false);

  /* iOS Safari n'expose PushManager que si le site est ajouté à l'écran d'accueil — calculé
     une fois au montage (window/navigator indisponibles côté SSR malgré "use client"). */

  /* auto-advance guard */
  const advancingRef = useRef(false);
  /* guard contre un double déclenchement de completeProfile() à l'entrée de profile_recap (voir effet dédié plus bas) */
  const profileCompleteGuardRef = useRef(false);

  /* Wizard post-signup (2026-09-02, retour à l'architecture POC — voir doc en tête de fichier) :
     construction réelle du programme (wizard_picker/criteria/builder), gratuite, aucune écriture
     tant que le CTA de wizard_builder n'est pas cliqué. wizardTemplate est seedé directement par
     l'effet de claim ci-dessus pour le trafic "programme claimé". */
  const [wizardTemplate, setWizardTemplate] = useState<ProgramTemplate | null>(null);
  const [wizardProgramName, setWizardProgramName] = useState("Mon programme");
  const [wizardProgramId, setWizardProgramId] = useState<string | null>(null);
  /* Résultat réel du point forme saisi à wizard_activate (2026-09-14, retour explicite de Gildas :
     "la wellness card de l'étape 3 doit reprendre exactement le score qu'il a fait en étape 2") —
     jamais reconstruit depuis wellness_daily (RLS + latence d'écriture), juste le retour direct de
     WellnessModal.onSave, threadé jusqu'à wizard_assign (WellnessCardPreview). */
  /* Aha réactif wizard_activate (2026-09-14) : les ~28 jours d'historique wellness_daily synthétique
     déjà seedés par completeProfile() (buildAthleteHistory, appelée juste après la création du
     compte, bien avant ce step) — permet à WellnessModal de calculer la VRAIE baseline relative
     (computeWellnessBaselineAt/relativeZoneLabel, wellnessBaseline.ts) pendant la saisie, au lieu du
     repli zoneLabel() absolu qui s'affichait faute d'historique connu du composant. */
  /* CTA "Débloquer →" de l'overlay S2+ de wizard_builder (2026-09-03) — ouvre le même paywall
     skippable que paywall_priming/paywall_form, en overlay par-dessus le wizard (stepIdx inchangé,
     pas de navigation : wizard_activate/wizard_assign restent intacts derrière). Un paiement réussi
     lève wizardUnlocked, qui passe isActive=true à ProgramBuilderModal (le flou S2+ disparaît
     réellement, pas juste cosmétique). */
  /* Sauvegarde auto du programme claimé en arrière-plan (2026-09-18, wizard_builder sauté pour ce
     trafic — voir doc PROGRAM_ATHLETE_PATH/PROGRAM_COACH_PATH). claimedProgramSaveError pilote
     l'écran de transition affiché sur wizard_activate tant que wizardProgramId n'est pas résolu
     (ProgramAssignModal a besoin d'un vrai id). Guard non-idempotent (même règle que
     profileCompleteGuardRef/finishGuardRef ailleurs dans ce fichier) : évite un double POST
     /api/programs si l'effet se redéclenchait pendant l'appel en vol.
     claimedProgramMinDelayDone (retour explicite de Gildas, 2026-09-18 : "ça rassure que le
     programme soit bien pris en compte") — un vrai POST répond souvent en <300ms, trop rapide pour
     être visible ; la transition reste affichée au moins 2s côté succès, jamais côté erreur (l'user
     doit voir l'erreur/pouvoir retenter tout de suite, pas patienter sur un spinner inutile). */

  /* Après « account » : les questions post-signup. Claimé = programme déjà choisi, aucune question
     (coach : invitation seule). « Passer » la question programme (obHas = "later") retire les
     questions du programme. */
  /* Parcours calculé par src/lib/onboardingPath.ts (fonction pure, testée par
     scripts/onboarding-path.test.ts). Parcours Elite derrière `elite` (?elite=1 ou
     NEXT_PUBLIC_ELITE_ONBOARDING=1) ; coupé, c'est exactement le parcours d'avant. */
  const getPath = (r: Role, has: ObHas = obHas, programOk: boolean | null = obProgramOk): StepId[] => buildOnboardingPath({
    role: r, has, claimed: !!hasClaimedProgram, invited: !!hasCoachInvite,
    elite, coachPaying, healthAvailable, pushAvailable, programReady: programOk === false ? false : undefined,
    vecu, tour,
  });
  const path         = getPath(role);
  // Tout parcours sauf celui du sportif invité (ni profil généré ni sportif démo).
  const isFullPath   = !isInvitedAthlete({ role, invited: !!hasCoachInvite });
  /* Filet de sécurité : si stepIdx dépasse jamais path.length (double-invocation d'un handler,
     changement de path non anticipé…), on ne rend jamais un currentStep undefined — écran
     blanc et irrécupérable sinon, confirmé en prod via des sessions PostHog qui s'arrêtaient
     net juste après account_created avec onboarding_undefined_viewed. */
  const safeStepIdx  = Math.min(stepIdx, path.length - 1);
  const currentStep  = path[safeStepIdx];
  /* Reprise à la bonne étape (08/11) : l'étape atteinte après l'inscription est gardée sur le compte, pour
     reprendre au même endroit si l'onboarding continue dans l'app (téléchargée juste après le bilan). */
  const savedObStepRef = useRef<string | null>(null);
  useEffect(() => {
    if (!(userId || newUserId) || !currentStep?.startsWith("ob_") || savedObStepRef.current === currentStep) return;
    savedObStepRef.current = currentStep;
    createClient().auth.updateUser({ data: { ob_step: currentStep } }).then(({ error }) => { if (error) console.error("[onboarding] ob_step", error.message); });
  }, [currentStep, userId, newUserId]);
  /* Vécu : profil (sport, objectif, rythme) et onboarding_done dès les habitudes, comme le parcours Elite ;
     ses réponses de forme gardées sur le compte au moment du problème. */
  /* Le sportif invité a aussi la Trame (20/11, Gildas), puis le compte, rien d'autre. */
  const vecuInvited = vecu && isInvitedAthlete({ role, invited: !!hasCoachInvite });
  const vecuPath = vecu && (path.includes("ob_habits") || vecuInvited);
  useEffect(() => {
    const uid = userId || newUserId;
    if (!vecuPath) return;
    /* Sans compte (?dbgstep, ou si la préparation n'a pas tourné) : le programme est généré pour la démo du déclic
       seulement, rien n'est enregistré. Le générateur ne demande pas de compte. */
    if (!uid) {
      if ((currentStep === "ob_prog" || currentStep === "ob_habits" || currentStep === "ob_fact" || currentStep === "ob_sess") && !vcBuilt && !demoGenRef.current) {
        demoGenRef.current = true;
        obBuildProgram().then(b => { if (b) setVcBuilt(b.template); else demoGenRef.current = false; }).catch(() => { demoGenRef.current = false; });
      }
      return;
    }
    if (currentStep === "ob_habits") runPrepare(uid).then(() => setVcBuilt(builtRef.current?.template ?? null)).catch(e => console.error("[vecu] prepare", e));
    if (currentStep === "ob_fact") {
      createClient().auth.updateUser({ data: { ob_vecu: { freq: vcDays.length || obFreq, days: vcDays, stag_months: obStag, habits: obHabits, behaviors: obBeh, weak: obWeak } } })
        .then(({ error }) => { if (error) console.error("[vecu] ob_vecu", error.message); });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentStep, vecuPath]);
  /* Sport hors catalogue analysé (20/11) : la réaction en direct arrive seule et allume le « Continuer » du bas
     (avant, un second « Continuer » dans le sélecteur). */
  useEffect(() => {
    if (!vecuPath || role !== "athlete" || currentStep !== "ob_sport" || obAnalyzing || !obCustom || obCustom.status === "failed") return;
    setVcReact(sportReaction(obSportLabel() || obCustom.sportLabel, sportFamily(obChosenSport() || obCustom.sportLabel)));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [obCustom, obAnalyzing, currentStep, vecuPath, role]);
  /* Étape d'insight (2026-11-04) : sa vraie nuit (Apple Santé / Health Connect) pour l'écran « ressenti
     vs mesures » en tête du carrousel. Lu une fois, seulement si la Santé a été connectée (obReplay). */
  const [obHealthRows, setObHealthRows] = useState<HealthRow[] | null>(null);
  const healthUid = userId || newUserId;
  useEffect(() => {
    if (!((currentStep === "ob_insight" && obReplay) || (currentStep === "ob_mini" && healthAvailable)) || !healthUid || obHealthRows) return;
    const since = new Date(); since.setDate(since.getDate() - 60);
    supabase.from("health_daily").select("date, resting_hr, sleep_minutes, hrv_ms").eq("user_id", healthUid).gte("date", since.toISOString().slice(0, 10))
      .then(({ data, error }) => { if (error) { console.error("[ob_insight] health_daily", error.message); return; } setObHealthRows((data ?? []) as HealthRow[]); });
  }, [currentStep, obReplay, healthUid, obHealthRows, healthAvailable]); // eslint-disable-line react-hooks/exhaustive-deps
  const isLast       = safeStepIdx === path.length - 1;

  useEffect(() => {
    if (stepIdx > path.length - 1) setStepIdx(path.length - 1);
  }, [path.length, stepIdx]);

  /* Parcours Elite : préparation du programme lancée dès le 1er écran Elite (après les questions de
     programme), en arrière-plan. Les fonctions appelées sont déclarées plus bas (hoisting). */
  useEffect(() => {
    if (!elite || !ELITE_STEPS.includes(currentStep)) return;
    const uid = userId || newUserId;
    if (!uid) return;
    ensureWeek(uid).catch(() => {});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentStep]);

  /* ?dbgstep sans compte (dev, 2026-10-29) : les écrans Elite testables en local sans rien écrire ni
     envoyer. Programme généré à la volée (?dbgsport=Trail, CrossFit par défaut), claimé si un
     programme a été choisi sur /p/, aucun avec ?dbgprog=none. Jamais déclenché avec un compte. */
  const dbgProgRef = useRef(false);
  useEffect(() => {
    const q = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
    if (!q?.get("dbgstep") || userId || newUserId || !elite || !ELITE_STEPS.includes(currentStep) || dbgProgRef.current) return;
    if (hasClaimedProgram === null || (hasClaimedProgram && !wizardTemplate)) return;
    dbgProgRef.current = true;
    // Code d'invitation factice : l'écran d'invitation coach montre son message WhatsApp, comme en prod.
    // (Même idée au paywall : id factice pour que « Inviter mon coach » s'affiche comme avec un compte.)
    if (role === "coach") setObInviteCode("tpc-demo");
    (async () => {
      let tpl: ProgramTemplate | null = null, progName = "", progSport = "";
      if (hasClaimedProgram && wizardTemplate) { tpl = wizardTemplate; progName = claimedProgramName ?? "Programme"; progSport = sport; }
      else if (q.get("dbgprog") !== "none") {
        // Réponses aux questions d'abord (31/10 : choisir Escalade donnait quand même un programme CrossFit).
        progSport = obChosenSport() || q.get("dbgsport") || "CrossFit"; progName = `Programme ${obSportLabel() || progSport}`;
        const days = [...obDays].sort((x, y) => x - y).map(d => WEEK_DAY_LABELS[d]);
        const focus: ProgramFocus = obGoal ?? "competition";
        const r = await fetch("/api/programs/generate", { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sport: progSport, level: "intermediaire", days: days.length ? days : ["Lun", "Mer", "Jeu", "Sam"],
            duration: durationFromDeadline(focus === "competition" ? obDeadline : ""), focus, weaknesses: obWeak }) }).catch(() => null);
        tpl = r?.ok ? ((await r.json()).template ?? null) : null;
      }
      if (!tpl) { setObProgramOk(false); return; }
      builtRef.current = { name: progName, sport: progSport, template: tpl };
      setObWeekSessions(templateWeekRows(tpl));
      setObProgramOk(true);
    })();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentStep, hasClaimedProgram, wizardTemplate]);

  // Étape d'invitation : le lien a besoin du code d'invitation du coach.
  useEffect(() => {
    const uid = userId || newUserId;
    if (currentStep === "ob_invite" && !obInviteCode && uid) ensureInviteCode(uid);
    // Le sportif qu'il vient d'imaginer : son prénom déjà rempli.
    if (currentStep === "ob_invite" && obAthleteName.trim()) setObInvites(prev => prev[0]?.name.trim() ? prev : [{ name: obAthleteName.trim(), email: prev[0]?.email ?? "" }, ...prev.slice(1)]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentStep]);



  useEffect(() => {
    const code = localStorage.getItem("coach_invite_code");
    setHasCoachInvite(!!code);
    if (code) {
      setCoachInviteCode(code);
      posthog.setPersonProperties({ onboarding_source: "coach_invite" });
      posthog.capture("coach_invite_onboarding_start", { invite_code: code });
      fetch(`/api/invite/validate?code=${encodeURIComponent(code)}`)
        .then(res => res.ok ? res.json() : null)
        .then(data => {
          if (!data?.valid) {
            /* Code invalide/supprimé entre l'ouverture du lien et le montage du flow — retombe
               sur le funnel standard plutôt que de bloquer sur un path qui promet un accès gratuit
               qui n'aura jamais lieu. */
            localStorage.removeItem("coach_invite_code");
            setHasCoachInvite(false);
          } else {
            setCoachInviteName(data.coachName ?? null);
            setCoachPaying(data.coachPaying === true);
          }
        })
        .catch(() => {});
    }

    const params = new URLSearchParams(window.location.search);

    /* Sportif→coach (2026-09-14, voir CLAUDE.md) — simplifié : plus de dépendance à un programme
       existant ("le plus simple serait de ne pas partager le programme"). Le lien de partage
       (PricingPriming.tsx) pointe directement vers /register avec l'id + le prénom du sportif en
       clair dans l'URL — aucun fetch nécessaire, disponible dès la création du compte plutôt que
       seulement après wizard_builder. La vraie vérification (le propriétaire est-il un sportif
       pas encore coaché ?) reste côté serveur dans claim-athlete-link/route.ts, jamais fait
       confiance à l'URL seule pour l'écriture réelle. */
    const inviteAthleteId = params.get("athleteId");
    const inviteAthleteName = params.get("athleteName");
    if (inviteAthleteId) setClaimedAthleteUserId(inviteAthleteId);
    if (inviteAthleteName) setClaimedAthleteName(inviteAthleteName);

    /* Résultat d'un outil public /o/ (« Enregistrer ce résultat ») : enregistré une fois le compte
       prêt (prepareOnboarding), chez le sportif ou sur Thomas (démo) côté coach. */
    const oTest = stashPendingOTest(params);
    if (oTest) setOTestKey(oTest);
    if (oTest) {
      posthog.setPersonProperties({ onboarding_test: oTest });
      posthog.capture("test_onboarding_start", { tool: oTest });
    }

    const claimParam = params.get("claim");
    if (claimParam && !localStorage.getItem("claim_program_id")) {
      localStorage.setItem("claim_program_id", claimParam);
    }
    const claimId = localStorage.getItem("claim_program_id");
    const claimed = !!claimId;
    setHasClaimedProgram(claimed);
    if (claimed) {
      setClaimedCover(programCover(claimId));
      posthog.setPersonProperties({ onboarding_source: "program", claimed_program_id: claimId });
      posthog.capture("program_onboarding_start", { program_id: claimId });
      fetch(`/api/programs/${claimId}`)
        .then(res => res.ok ? res.json() : null)
        .then(data => {
          if (!data) {
            /* Programme introuvable (supprimé, lien périmé/erroné, is_public passé à false depuis) —
               même traitement que le code d'invitation coach invalide juste au-dessus : retombe sur
               le funnel standard plutôt que de laisser wizardTemplate/wizardProgramId ne jamais se
               résoudre. Sans ce fallback, hasClaimedProgram restait bloqué à `true` (posé uniquement
               depuis localStorage, indépendamment du succès de CE fetch) — PROGRAM_ATHLETE_PATH/
               PROGRAM_COACH_PATH sautent wizard_builder pour ce trafic (2026-09-18), donc plus rien
               ne pouvait jamais déclencher runClaimedProgramAutoSave() : coincé indéfiniment sur
               "Préparation de Mon programme…" (le nom par défaut jamais écrasé, faute de template).
               Bug trouvé en conditions réelles par Gildas, confirmé en base : la ligne `programs`
               correspondante n'existe tout simplement pas. */
            localStorage.removeItem("claim_program_id");
            setClaimedCover(null);
            setHasClaimedProgram(false);
            return;
          }
          if (data.sport) setSport(data.sport);
          if (data.level && DB_TO_LEVEL[data.level]) setLevel(DB_TO_LEVEL[data.level]);
          if (data.name) setClaimedProgramName(data.name);
          /* Contenu réel du programme claimé (2026-09-02, retour à l'architecture POC) — pré-remplit
             wizard_builder directement (skip picker/criteria pour ce trafic, voir PROGRAM_ATHLETE_PATH/
             PROGRAM_COACH_PATH). Même fetch que ci-dessus (GET /api/programs/[id] renvoie déjà le
             template complet) — pas de 2e appel réseau nécessaire. */
          if (data.template) { setWizardTemplate(data.template); setWizardProgramName(data.name || "Mon programme"); }
        })
        .catch(() => {
          localStorage.removeItem("claim_program_id");
          setClaimedCover(null);
          setHasClaimedProgram(false);
        });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* Bug trouvé le 2026-08-14 : cet effet dépend seulement de `currentStep`, calculé à CHAQUE render
     — y compris les tout premiers, avant que `hasClaimedProgram`/`hasCoachInvite`/
     `claimedNameResolved` soient connus, pendant lesquels le JSX plus bas affiche encore l'écran de
     chargement (voir ce même garde de rendu, `if (!flowReady)` plus bas). Sur ce premier render non
     résolu, `path` retombe sur son défaut (value_intro inclus) donc `currentStep === "value_intro"`
     — l'event `onboarding_value_intro_viewed` partait alors AVANT toute résolution, y compris pour
     des visiteurs qui n'ont jamais vu cet écran à l'affichage réel (masqué par l'écran de
     chargement). `flowReady` reprend exactement la même condition que le garde de rendu — aucun
     event de vue d'étape ne doit partir tant que le JSX correspondant n'est pas réellement affiché. */
  const flowReady = hasClaimedProgram !== null && hasCoachInvite !== null && claimedNameResolved;


  useEffect(() => {
    if (!flowReady) return;
    const props = {
      step: currentStep,
      step_index: stepIdx,
      role: currentStep === "value_intro" && !roleChosen && !initialRole && !pendingData?.role ? "selecting" : (role || "unknown"),
      mode: isRegisterMode ? "register" : "auth",
    };
    posthog.capture("onboarding_step_viewed", props);
    posthog.capture(`onboarding_${currentStep}_viewed`, props);
    advancingRef.current = false;
  }, [currentStep, flowReady]);

  /* Ancien effet synthétique "?role= saute le step role" supprimé le 2026-08-06 : "role" redevient
     un vrai step rendu (voir plus bas) et roleChosen ne dérive plus de initialRole (voir plus haut)
     — plus personne ne saute ce step via un simple ?role= dans l'URL, donc plus besoin de rejouer
     un event synthétique pour préserver la continuité du funnel. Seule l'invitation coach (
     INVITE_ATHLETE_PATH, qui exclut "role" de son tableau) saute encore réellement ce step, mais ce
     trafic est déjà filtré hors des funnels historiques (onboarding_source is_not "coach_invite") —
     pas besoin d'un synthétique dédié pour lui. */

  useEffect(() => {
    if (pendingData?.role && !initialRole) {
      /* Continuation Google (pendingData) : ce montage démarre à stepIdx=0, donc value_intro se
         déclenche normalement (effet ci-dessus) — mais l'effet plus bas (deps [googleInitDone])
         saute directement après "account" sans jamais re-render ce step sur cette passe, puisque
         cette réponse est déjà connue (le clic "Continuer avec Google" a eu lieu SUR l'écran
         "account" réel, dans la session précédant le redirect OAuth). Résultat : le funnel ordonné
         ...→Formulaire compte→Compte créé ne peut jamais se chaîner pour ces sessions (repéré sur
         un coach payant réel, mezghadsport@gmail.com, 2026-07-28). On rejoue l'event manqué juste
         après value_intro, avant que account_created (async, ~800ms plus tard dans l'effet
         pendingData/userId) ne parte.
         Depuis le repositionnement de "role" après week_preview (2026-08-19, voir doc des paths en
         tête de fichier), "role" n'est PLUS un step sauté par ce mécanisme — il a été réellement
         vu et cliqué dans la session AVANT le redirect OAuth (contrairement à l'ancien ordre, où
         "role" et "account" étaient adjacents et tous deux sautés ensemble) : son event
         onboarding_role_viewed part déjà normalement via l'effet générique plus haut, pendant
         cette session-là. Rejouer un 2e "role_viewed" synthétique ici le compterait en double —
         seul "account" reste synthétique. */
      const accountProps = { step: "account", step_index: 0, role: pendingData.role, mode: isRegisterMode ? "register" : "auth" };
      posthog.capture("onboarding_step_viewed", accountProps);
      posthog.capture("onboarding_account_viewed", accountProps);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);


  /* Le Signup (step "account") arrive désormais APRÈS week_preview/role/decision (2026-08-19,
     voir doc des paths en tête de fichier) — sport/faiblesses/jours/rôle sont donc
     déjà connus au moment où le compte est créé, plus besoin d'attendre un step ultérieur pour
     déclencher la vraie complétion de profil (sessions, wellness baseline, démo coach, génération
     réelle du programme). completeProfile() est appelée directement, une seule fois, juste après
     createAccount() dans handleFinish() (les 2 branches : nouvelle inscription et reprise
     "auth mode") et dans l'effet d'init de la continuation Google — gardée par profileCompleteGuardRef
     à chacun de ces 3 points d'appel plutôt que par un effet séparé sur currentStep. Pour le rôle
     coach, la branche coach de completeProfile() gère déjà le cas "programme claimé" (sport/niveau
     déduits du claim, faiblesses/jours collectés via les écrans dédiés). Ne s'exécute jamais pour
     INVITE_ATHLETE_PATH (aucun diagnostic sur ce chemin) — gardé par un simple `path.includes(...)`
     aux 3 points d'appel, qui reproduit exactement le gate de l'ancien effet (`currentStep ===
     "week_preview_2a"/"week_preview_2b"`, jamais atteint sur ce path).
     Marqueur `isFullPath` (pas "wizard_builder", 2026-09-18) : depuis que
     wizard_builder est sauté pour le trafic claimé (voir PROGRAM_ATHLETE_PATH/PROGRAM_COACH_PATH),
     "wizard_builder" n'est plus un marqueur fiable de "n'importe quel path sauf INVITE_ATHLETE_PATH"
     — "wizard_activate", lui, reste présent dans les 4 autres paths (ATHLETE_PATH/COACH_PATH/
     PROGRAM_ATHLETE_PATH/PROGRAM_COACH_PATH) et absent d'INVITE_ATHLETE_PATH, même garantie. */

  /* Depuis le réordonnancement Paywall → Célébration → Activation, la dernière étape du path
     est désormais wellness_q/wellness_reveal (sportif) ou invite_team (coach) — plus celebration.
     Un appel à next() une fois sur cette dernière étape termine donc réellement l'onboarding. */
  function next() {
    if (!isLast) { setStepIdx(i => i + 1); return; }
    window.location.href = role === "coach" ? "/coach" : "/today";
  }

  /* Retour arrière (2026-08-17, 3e itération, retour explicite de Gildas) — réintroduit après avoir
     été supprimé partout le 2026-07-13 ("pour forcer l'avancement"). Volontairement minimal :
     navigation visuelle pure (décrémente stepIdx), ne défait aucun effet de bord déjà survenu
     (compte déjà créé, completeProfile() déjà exécuté à l'entrée de week_preview...) — même
     principe que l'ancien back() d'avant le 07-13, qui n'avait jamais annulé d'écriture non plus.
     Exclu sur les steps post-paiement (wellness_q/wellness_reveal/invite_team, activation réelle)
     et celebration (fin de flow) — reculer là n'a pas de sens. */
  function goBack() {
    if (stepIdx > 0) setStepIdx(i => i - 1);
  }
  const canGoBack = stepIdx > 0 && !["celebration", "wellness_q", "wellness_reveal", "invite_team"].includes(currentStep);

  /* paywall_priming n'est plus dismissible (2026-09-14, retour de l'essai 14j avec CB — voir doc
     du path plus haut) : allowDismiss=false sur le PrimingJourneyModal du step, ni "×" ni clic
     backdrop. `skipPaywall()` (qui sautait paywall_priming ET paywall_form d'un coup vers l'app
     sans paiement) est donc supprimée, plus aucun appelant. paywall_form garde son "×"/"← Retour"
     (onClose de PaywallModal, câblé sur goBack) — ramène vers priming, jamais un skip complet.
     Ça ne suffisait PAS à garantir l'accès payant à soi seul (voir doc du path plus haut, bug réel
     2026-09-14) : `onboarding_done` était posé avant ce step, donc fermer l'onglet/l'app ici laissait
     quand même entrer. Le vrai verrou est maintenant `onboarding_done` posé uniquement dans
     `handlePaymentSuccess()` (voir plus bas) — retirer l'UI de sortie de cet écran reste une bonne
     chose (moins de tentation), mais ce n'est plus ce qui protège l'accès. */

  /* Transition "reconduction" retirée (2026-09-04, retour explicite de Gildas — "on peut dégager
     la transition") : appelée par le clic sur une carte de rôle de value_intro, avance désormais
     directement. Nom/signature gardés (pas de raison de toucher les 3 call sites) au cas où une
     future transition cosmétique voudrait ce même point d'accroche. */
  function advanceMaybeReconduction() {
    next();
  }

  /* Compte créé au step "account" — désormais positionné avant la fin du diagnostic dans les
     2 variantes (juste après les pain points en A, juste après Rôle en B) : sport/niveau/objectif/
     jours ne sont pas encore connus à ce moment-là. N'upsert que ce qui est déjà collecté ;
     complete Profile() referme le reste une fois le diagnostic terminé (déclenché à l'entrée de
     profile_recap, voir l'effet dédié plus bas). */
  /* Garde-fou anti-écrasement (2026-09-05) — trouvé sur le compte réel de Gildas : une session
     authentifiée retombée dans OnboardingFlow (reprise "auth mode", edge case Google OAuth déjà
     documenté ailleurs dans ce fichier — ou un simple `onboarding_done` repassé à `false` à la main
     pour retester l'écran, comme Gildas l'a fait lui-même) a réexécuté completeProfile() sur un
     compte qui avait déjà terminé son onboarding, écrasant silencieusement 28 jours de wellness_daily
     réel (comportements, scores) + le profil (sport/jours d'entraînement/objectif) avec les valeurs
     générées/placeholder de ces deux fonctions. `profileCompleteGuardRef` protège déjà contre un
     double appel DANS la même session ; `onboarding_done` seul ne suffit pas (contournable en 1 UPDATE
     SQL, ce que Gildas a fait explicitement pour prévisualiser l'écran) — la vraie garantie est donc
     posée sur la présence de données réelles déjà existantes (`wellness_daily`/`sessions` non vides
     pour ce `uid`), jamais sur un flag qui peut mentir. Ne bloque jamais un premier passage légitime
     (compte tout juste créé, aucune des deux tables n'a encore de ligne pour lui). */
  async function alreadyHasRealHistory(uid: string): Promise<boolean> {
    const [{ data: w }, { data: s }, { data: p }, { data: ca }] = await Promise.all([
      supabase.from("wellness_daily").select("id").eq("user_id", uid).limit(1),
      supabase.from("sessions").select("id").eq("user_id", uid).limit(1),
      supabase.from("profiles").select("onboarding_done").eq("user_id", uid).maybeSingle(),
      // Coach : pas de wellness/sessions à lui, mais son sportif démo prouve un 1er passage.
      supabase.from("coach_athletes").select("id").eq("coach_id", uid).limit(1),
    ]);
    return (w?.length ?? 0) > 0 || (s?.length ?? 0) > 0 || (ca?.length ?? 0) > 0 || p?.onboarding_done === true;
  }

  async function createAccount(uid: string) {
    if (await alreadyHasRealHistory(uid)) {
      console.error("[createAccount] refusé : compte avec historique réel, écriture bloquée", uid);
      return;
    }
    await supabase.from("profiles").upsert({
      user_id: uid,
      ...(name.trim() ? { name: name.trim() } : {}),
      mode: role,
      frustration:        role === "athlete" ? (frustration || null) : null,
      coaching_challenge: role === "coach"   ? (coachingChallenge || null) : null,
    }, { onConflict: "user_id" });
  }

  async function completeProfile(uid: string, opts?: { skipDemoProgram?: boolean }): Promise<string | null> {
    if (await alreadyHasRealHistory(uid)) {
      console.error("[completeProfile] refusé : compte avec historique réel, écriture bloquée (profil + wellness + sessions)", uid);
      return null;
    }
    const obSportValue = obChosenSport();
    const sportValue = obSportValue || (!sport && sportPrecision.trim() ? `Autre - ${sportPrecision.trim()}` : sport || "Autre");
    const obTrainingDays = obHas === "generate" ? obDays.map(d => (d + 1) % 7).sort((a, b) => a - b) : null;
    await supabase.from("profiles").upsert({
      user_id: uid,
      sport: sportValue, mode: role,
      freq_target:        vecu && (vcDays.length || obFreq) ? (vcDays.length || obFreq) : (obTrainingDays ?? trainingDays).length || null,
      training_days:      vecu ? (vcDays.length ? vcDays.map(d => (d + 1) % 7).sort((a, b) => a - b) : null) : (obTrainingDays ?? trainingDays).length ? (obTrainingDays ?? trainingDays) : null,
      objective:          obGoal || goal || null,
      frustration:        role === "athlete" ? (obPickRef.current || frustration || null) : (obPickRef.current ? `coach_${obPickRef.current}` : null),
      coaching_challenge: role === "coach"   ? (coachingChallenge || null) : null,
    }, { onConflict: "user_id" });

    /* Sportif : plus aucun historique fictif à l'inscription (2026-10-01). Les 4 semaines de ressenti
       et de séances inventées entraient dans les vrais calculs (norme personnelle du score de forme,
       charge chronique, comportements, phase) et étaient affichées comme les données du sportif. Un
       compte neuf voit désormais l'exemple (bandeau "données d'exemple", demoAnalytics.ts) jusqu'à
       avoir ses propres données ; le score se lit sur l'échelle fixe tant que sa norme n'existe pas. */
    let demoAthleteId: string | null = null;
    if (role === "coach") {
      // Code d'invitation : déjà créé à l'étape d'invitation s'il y est passé.
      if (!obInviteCode) await ensureInviteCode(uid);

      // 1 seul profil démo (pas 3, 2026-09-03 — retour explicite de Gildas : "ça fait trop de bruit,
      // il doit les supprimer après"). Garde le cas Alléger (pas Maintenir/Surcharger) : un coach qui
      // découvre son Coach Control pour la 1re fois doit voir "quelqu'un a besoin de toi" — la vraie
      // proposition de valeur du produit — pas un cas "tout va bien". Même paire wellness/rpeBase que
      // le placeholder d'invitation (PLACEHOLDER_WELLNESS_SCORE/PLACEHOLDER_RPE_BASE,
      // invite/create/route.ts) : un seul mapping calibré, réutilisé partout où un sportif démo/
      // placeholder doit démontrer le geste réel dès aujourd'hui (voir buildCoachDemoSessions()).
      const DEMO_ATHLETES = [
        { name: "Thomas M. (démo)", wellness_score: 35, rpeBase: 9 },
      ];
      const demoAthleteIds: string[] = [];
      for (const demo of DEMO_ATHLETES) {
        const { data: athlete } = await supabase
          .from("coach_athletes")
          .insert({ coach_id: uid, name: demo.name, sport: sportValue, wellness_score: demo.wellness_score, user_id: null })
          .select("id").single();
        if (athlete?.id) {
          demoAthleteIds.push(athlete.id);
          demoAthleteId = athlete.id;
          /* Vrai programme assigné dès l'inscription (onboarding in-app, 2026-10-01) : Thomas a une
             séance aujourd'hui (1re séance alignée sur aujourd'hui) et la 1re décision est immédiate.
             Seul son historique passé reste synthétique (graphes Charge/Récupération). Repli sur les
             séances démo si la génération échoue. */
          await supabase.from("coach_sessions").insert(buildCoachDemoSessions(uid, athlete.id, sportValue, demo.rpeBase, true, "past"));
          // Le coach a configuré son programme : c'est lui que suit Thomas (assigné en fin d'onboarding).
          if (opts?.skipDemoProgram) continue;
          const assigned = await assignDemoProgram(athlete.id, sportValue);
          if (!assigned) await supabase.from("coach_sessions").insert(buildCoachDemoSessions(uid, athlete.id, sportValue, demo.rpeBase, true, "upcoming"));
        }
      }
      /* Plus d'auto-génération+assignation synchrone ici depuis le 2026-09-02 (retour à
         l'architecture POC) — le coach construit son vrai programme dans le wizard post-signup
         (wizard_builder) et l'assigne réellement (démo + invités réels) à wizard_assign. Le démo
         reste créé ici pour que Coach Control ne soit jamais vide entre-temps. */

      // Sportif→coach "comme un programme claimé" (2026-09-13, voir CLAUDE.md) — best-effort,
      // ne bloque jamais la création du compte coach si ça échoue.
      if (claimedAthleteUserId) {
        try {
          await fetch("/api/programs/claim-athlete-link", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ athleteUserId: claimedAthleteUserId }),
          });
        } catch { /* le coach garde quand même son compte + le programme pré-rempli du wizard */ }
      }
    }
    return demoAthleteId;
  }

  /* ───────── Questions post-signup : helpers ───────── */
  // Valeur envoyée au générateur : sport du catalogue, sinon sport libre analysé, sinon "".
  function obChosenSport(): string {
    if (obSport) return obSport;
    if (obCustom) return obCustom.status === "failed" ? obCustom.text : obCustom.sportLabel;
    return "";
  }
  // Séances par semaine du programme (constat coach) : jours choisis, ou ceux du programme claimé/importé.
  function obProgramDays(): number {
    const tpl = hasClaimedProgram ? wizardTemplate : obHas === "import" ? obImportTemplate : null;
    const fromTpl = tpl?.weeks?.[0] ? Object.values(tpl.weeks[0]).filter(v => (v as unknown[]).length > 0).length : 0;
    if (fromTpl) return fromTpl;
    return obHas === "generate" && obDays.length ? obDays.length : 4;
  }
  function obSportLabel(): string {
    const e = catalogEntry(obSport);
    if (e) return e.label;
    if (obCustom) return obCustom.status === "failed" ? obCustom.text : obCustom.sportLabel;
    return "";
  }

  async function ensureInviteCode(uid: string): Promise<string | null> {
    const { data: prof } = await supabase.from("profiles").select("invite_code").eq("user_id", uid).maybeSingle();
    if (prof?.invite_code) { setObInviteCode(prof.invite_code); return prof.invite_code; }
    const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
    const code = "tpc-" + Array.from({ length: 5 }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
    const { error } = await supabase.from("profiles").update({ invite_code: code }).eq("user_id", uid);
    if (error) { console.error("[ensureInviteCode] update error:", error); return null; }
    setObInviteCode(code);
    return code;
  }

  async function obAnalyzeSport(description: string) {
    setObSport(""); setObAnalyzing(true); setObWeak([]);
    let result: ObCustom = { status: "failed", text: description };
    try {
      const res = await fetch("/api/sports/custom", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ description }) });
      const data = res.ok ? await res.json() : null;
      if (data?.matched) result = { status: "matched", sportLabel: data.sportLabel };
      else if (data?.exercises) result = { status: "generated", sportLabel: data.sportLabel, exercises: data.exercises, weaknessOptions: data.weaknessOptions, weaknessMeta: data.weaknessMeta, sessionLabels: data.sessionLabels ?? undefined };
    } catch { /* repli générique */ } finally { setObAnalyzing(false); }
    setObCustom(result);
  }

  async function obRunImport() {
    if (obImportBusy) return;
    setObImportBusy(true); setObImportError(null);
    try {
      const body: { text?: string; imageBase64?: string; imageMediaType?: string } = {};
      if (obImportFile) {
        const dataUrl: string = await new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result as string); r.onerror = reject; r.readAsDataURL(obImportFile); });
        const m = dataUrl.match(/^data:([^;]+);base64,(.*)$/);
        if (!m) throw new Error("Fichier illisible");
        body.imageMediaType = m[1]; body.imageBase64 = m[2];
      } else body.text = obImportText.trim();
      const res = await fetch("/api/programs/import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json().catch(() => null);
      if (!data?.ok || !data?.template) { setObImportError(data?.error ?? "On n'a pas réussi à lire ce programme. Réessaie ou colle-le en texte."); return; }
      setObImportTemplate(data.template as ProgramTemplate);
      obAdvance();
    } catch {
      setObImportError("On n'a pas réussi à lire ce programme. Réessaie ou colle-le en texte.");
    } finally { setObImportBusy(false); }
  }

  /* Programme à créer en fin d'onboarding : claimé, importé ou généré. null = pas de programme
     (question passée, ou génération en échec : on n'empêche jamais d'entrer). */
  async function obBuildProgram(over?: { deadline?: string; focus?: ProgramFocus; weaknesses?: string[] }): Promise<{ template: ProgramTemplate; name: string; sport: string; focus: ProgramFocus; origin: "template" | "generated" | "imported" } | null> {
    /* Visite (11/12 soir, Gildas) : /p/ aussi passe par le générateur (version sur mesure) ; le programme claimé est
       enregistré à part dans sa bibliothèque (prepareOnboarding). */
    const tourClaim = tour && path.includes("ob_prog");
    if (hasClaimedProgram && wizardTemplate && !tourClaim) return { template: wizardTemplate, name: wizardProgramName, sport: sport || "Autre", focus: "mixte", origin: "template" };
    const label = obSportLabel();
    if (obHas === "import" && obImportTemplate) return { template: obImportTemplate, name: label ? `Mon programme ${label}` : "Mon programme", sport: obChosenSport() || "Programme importé", focus: "mixte", origin: "imported" };
    /* Vécu (18/11, Gildas) : le programme est toujours généré, sur ses réponses (sport, objectif, point faible, jours),
       enregistré puis assigné ; ses séances de semaine 1 servent de séances de démo au déclic. */
    const vecuGen = vecu && path.includes("ob_habits");
    if (obHas !== "generate" && !vecuGen) return null;
    const focus: ProgramFocus = over?.focus ?? obGoal ?? "mixte";
    try {
      const days = [...(vecuGen ? vcDays : obDays)].sort((a, b) => a - b).map(d => WEEK_DAY_LABELS[d]);
      const res = await fetchWithTimeout("/api/programs/generate", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sport: obChosenSport() || "Autre", level: "intermediaire", days: days.length ? days : ["Lun", "Mer", "Ven"],
          duration: durationFromDeadline(focus === "competition" ? (over?.deadline ?? obDeadline) : ""), focus, weaknesses: over?.weaknesses ?? obWeak,
          ...(obCustom?.status === "generated" ? { customExercises: obCustom.exercises, customWeaknessMeta: obCustom.weaknessMeta, customSessionLabels: obCustom.sessionLabels } : {}),
        }),
      });
      const data = res.ok ? await res.json() : null;
      if (!data?.template) return null;
      return { template: data.template as ProgramTemplate, name: label ? `Programme ${label}` : "Mon programme", sport: obChosenSport() || "Autre", focus, origin: "generated" };
    } catch { return null; }
  }

  /* Fin de l'onboarding : profil (et sportif démo côté coach), programme enregistré puis assigné
     en démarrant aujourd'hui avec sa semaine 0 d'acclimatation (au sportif lui-même, ou au sportif
     démo du coach), invitations, puis l'app. */
  /* Préparation (profil, programme créé puis assigné, invitations) séparée de l'entrée dans l'app
     (2026-10-17) : le parcours Elite la lance dès le 1er écran qui suit les questions de programme,
     en arrière-plan, pour que la semaine et le point forme trouvent le programme déjà assigné. Une
     seule exécution par session (promesse mémorisée), relancée seulement si elle a échoué.
     Renvoie l'id du programme créé (null : aucun). */
  const prepareRef = useRef<Promise<string | null> | null>(null);
  function runPrepare(uid: string): Promise<string | null> {
    if (!prepareRef.current) {
      prepareRef.current = prepareOnboarding(uid).catch(e => { prepareRef.current = null; throw e; });
    }
    return prepareRef.current;
  }
  async function prepareOnboarding(uid: string): Promise<string | null> {
    {
      const built = isFullPath ? ((tourBuildRef.current ? await tourBuildRef.current.catch(() => null) : null) ?? await obBuildProgram()) : null;
      if (built) builtRef.current = { name: built.name, sport: built.sport, template: built.template };
      const claimForBrevo = hasClaimedProgram ? localStorage.getItem("claim_program_id") : null;
      let demoAthleteId: string | null = null;
      if (!profileCompleteGuardRef.current && isFullPath) {
        profileCompleteGuardRef.current = true;
        demoAthleteId = await completeProfile(uid, { skipDemoProgram: role === "coach" && !!built });
      }
      await savePendingOTest(uid, role, demoAthleteId).catch(e => console.error("[prepareOnboarding] test /o/ :", e));
      /* Visite + /p/ : le programme claimé va dans sa bibliothèque (non assigné), la version sur mesure est assignée. */
      if (hasClaimedProgram && wizardTemplate && tour && path.includes("ob_prog") && built?.origin !== "template") {
        const w1 = wizardTemplate.weeks[0] ?? {};
        const r = await fetchWithTimeout("/api/programs", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: wizardProgramName, sport: sport || "Autre", level: "intermediaire", focus: "mixte", weeks_count: wizardTemplate.weeks.length,
            sessions_per_week: Object.values(w1).filter(x => (x as unknown[]).length > 0).length, template: wizardTemplate, origin: "template" }),
        }).catch(() => null);
        if (!r?.ok) console.error("[prepareOnboarding] programme claimé :", r ? await r.text().catch(() => "") : "réseau");
      }
      if (built) {
        const week1 = built.template.weeks[0] ?? {};
        const res = await fetchWithTimeout("/api/programs", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: built.name, sport: built.sport, level: "intermediaire", focus: built.focus,
            weeks_count: built.template.weeks.length,
            sessions_per_week: Object.values(week1).filter(x => (x as unknown[]).length > 0).length,
            template: built.template, origin: built.origin,
          }),
        });
        const programId: string | undefined = res.ok ? (await res.json()).program?.id : undefined;
        if (programId) {
          savedProgramIdRef.current = programId;
          if (hasClaimedProgram) localStorage.removeItem("claim_program_id");
          const target = role === "coach" ? (demoAthleteId ? { athlete_id: demoAthleteId } : null) : { user_id: uid };
          if (target) {
            const a = await fetchWithTimeout(`/api/programs/${programId}/assign`, {
              method: "POST", headers: { "Content-Type": "application/json" },
              /* Sportif démo du coach : pas d'acclimatation, 1re séance calée sur aujourd'hui (écarts
                 gardés) pour qu'il y ait toujours une décision à prendre le jour de l'inscription. */
              body: JSON.stringify(role === "coach"
                ? { ...target, start_date: localTodayStr(), align_first_session: true }
                : { ...target, start_date: localTodayStr(), acclimatation: true }),
            });
            if (!a.ok) console.error("[finishOnboarding] assign error:", await a.text().catch(() => ""));
            if (!a.ok && role === "coach" && demoAthleteId) {
              await supabase.from("coach_sessions").insert(buildCoachDemoSessions(uid, demoAthleteId, built.sport, 9, true, "upcoming"));
            }
          }
        } else {
          console.error("[finishOnboarding] program save error");
          if (role === "coach" && demoAthleteId) await assignDemoProgram(demoAthleteId, built.sport);
        }
      }
      // Parcours Elite : la préparation part avant ob_invite, les invitations partent en quittant cet écran.
      if (role === "coach" && !elite) await sendObInvites();
      // Sport connu maintenant (questions post-signup) : les emails suivants l'utilisent.
      fetch("/api/brevo/sport", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ claimProgramId: claimForBrevo }),
      }).catch(() => null);
      /* Parcours Elite : le compte est prêt (programme assigné) avant le point forme et le paywall.
         onboarding_done posé ici pour qu'un départ en cours de route (ou un retour après un
         paiement) ouvre l'app au lieu de rejouer l'onboarding. */
      if (elite) {
        const { error } = await supabase.from("profiles").upsert(
          { user_id: uid, mode: role, onboarding_done: true, ...(name.trim() ? { name: name.trim() } : {}) },
          { onConflict: "user_id" },
        );
        if (error) console.error("[prepareOnboarding] onboarding_done error:", error);
      }
      return savedProgramIdRef.current;
    }
  }

  /* Renvoie les adresses non envoyées (31/10 : le coach croyait ses invitations parties même en échec). */
  async function sendObInvites(): Promise<string[]> {
    const filled = obInvites.filter(r => r.email.trim());
    const bad = filled.filter(r => !EMAIL_RE.test(r.email.trim())).map(r => r.email.trim());
    const rows = filled.filter(r => EMAIL_RE.test(r.email.trim()));
    const res = await Promise.all(rows.map(r => fetch("/api/invite/create", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ athleteEmail: r.email.trim(), athleteName: r.name.trim() || undefined }),
    }).then(x => x.ok).catch(() => false)));
    return [...bad, ...rows.filter((_, i) => !res[i]).map(r => r.email.trim())];
  }

  /* Séances à venir du programme qu'on vient d'assigner (écran semaine). false = pas de programme
     exploitable : l'écran semaine saute. Mémorisé comme la préparation. */
  const weekRef = useRef<Promise<boolean> | null>(null);
  function ensureWeek(uid: string): Promise<boolean> {
    if (!weekRef.current) {
      weekRef.current = (async () => {
        let programId: string | null = null;
        // Échec : « pas de programme » tout de suite (séance type), sinon l'écran d'analyse attendrait sans fin.
        try { programId = await runPrepare(uid); } catch (e) { console.error("[ensureWeek] prepare", e); weekRef.current = null; setObProgramOk(false); return false; }
        if (!programId || role === "coach") { setObProgramOk(false); return false; }
        const { data, error } = await supabase.from("sessions")
          .select("id, date, name, notes, target_difficulty")
          .eq("user_id", uid).eq("done", false).gte("date", localTodayStr())
          .order("date").limit(6);
        if (error) console.error("[ensureWeek] sessions error:", error);
        const rows = (data ?? []) as WeekSession[];
        // Même filtre que l'affichage (EliteSteps) : un programme importé sans difficulté (null) compte, un jour à 0 non.
        const ok = !error && rows.some(r => r.target_difficulty !== 0);
        setObWeekSessions(rows);
        setObProgramOk(ok);
        return ok;
      })();
    }
    return weekRef.current;
  }

  const finishGuardRef2 = useRef(false);
  async function finishOnboarding(uid: string) {
    if (finishGuardRef2.current) return;
    finishGuardRef2.current = true;
    setObFinishing(true); setObError(null);
    try {
      await runPrepare(uid);
      await enterApp(uid);
    } catch (e) {
      console.error("[finishOnboarding]", e);
      finishGuardRef2.current = false;
      setObFinishing(false);
      setObError("Impossible de préparer ton espace. Réessaie.");
    }
  }

  // Après la création du compte : questions post-signup s'il en reste, sinon fin.
  async function afterAccount(uid: string) {
    const accountIdx = path.indexOf("account");
    if (accountIdx >= 0 && accountIdx < path.length - 1) { setSaving(false); setStepIdx(accountIdx + 1); return; }
    await finishOnboarding(uid);
  }

  /* Récap du programme qu'on va créer (2026-10-05) : reprend les réponses, se met à jour en direct
     sur l'écran Jours et reste affiché pendant la préparation. Une réponse passée est omise. */
  function obRecap(): React.ReactNode {
    const label = obSportLabel();
    const options = obCustom?.status === "generated" ? obCustom.weaknessOptions
      : WEAKNESSES_BY_SPORT[weaknessKeyFor(obSport || (obCustom?.status === "matched" ? findCatalogEntry(obCustom.sportLabel)?.value : ""))] ?? WEAKNESSES_BY_SPORT["Autre"] ?? [];
    const weak = obWeak.map(k => options.find(o => o.key === k)?.label).filter(Boolean).map(l => l!.toLowerCase());
    const n = obDays.length;
    const deadline = obGoal === "competition" && obDeadline ? obDeadline : "";
    const dur = durationFromDeadline(deadline);
    const monday = (new Date(`${localTodayStr()}T12:00:00`).getDay() + 6) % 7 === 0;
    const b = (t: string) => <b style={{ color: CLR.ink }}>{t}</b>;
    const dateLabel = deadline ? new Date(`${deadline}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "long" }) : "";
    return (
      <>
        On crée ton programme{label ? <> {b(label)}</> : null}
        {/* Objectif : échéance (avec sa date), volume, intensité ; « un peu de tout » = équilibré. */}
        {obGoal === "competition" ? (deadline ? <> pour préparer {b(`ton échéance du ${dateLabel}`)}</> : <> pour préparer {b("ton échéance")}</>)
          : obGoal === "volume" ? <> pour {b("gagner en volume")}</>
          : obGoal === "intensite" ? <> pour {b("monter en intensité")}</>
          : obGoal === "mixte" ? <> {b("équilibré")}</> : null}
        {weak.length ? <>, focus {b(weak[0])}{weak[1] ? <> et {b(weak[1])}</> : null}</> : null}
        {n ? <>, {b(`${n} jour${n > 1 ? "s" : ""} par semaine`)}</> : null}
        {deadline ? null : <>, sur {b(`${dur} semaines`)}, modifiable ensuite</>}.
        {/* Côté coach, le programme n'est assigné qu'au sportif démo : pas de date de départ à annoncer. */}
        {role === "coach" ? null : monday ? " Il démarre aujourd'hui." : " Il démarre aujourd'hui par une semaine d'acclimatation."}
      </>
    );
  }
  function obRecapCard(title: string) {
    return (
      <div style={{ marginTop: 20, padding: "14px 16px", borderRadius: RADIUS.block, background: alpha(CLR.accent, 0.06), border: `1px solid ${alpha(CLR.accent, 0.22)}`, fontSize: FS.md, lineHeight: 1.55, color: CLR.graphite, textAlign: "left" }}>
        <div style={{ ...TYPE.eyebrow, color: CLR.accent, marginBottom: 6 }}>{title}</div>
        {obRecap()}
      </div>
    );
  }

  // Écran suivant du parcours post-signup (le parcours peut changer avec la réponse donnée).
  function obAdvance(has?: ObHas, programOk?: boolean) {
    const p = getPath(role, has === undefined ? obHas : has, programOk === undefined ? obProgramOk : programOk);
    let i = p.indexOf(currentStep);
    if (i < 0) i = p.indexOf("ob_program");
    if (i + 1 < p.length) { setStepIdx(i + 1); return; }
    const uid = userId || newUserId;
    if (uid) finishOnboarding(uid);
  }

  /* Cœur de la sauvegarde réelle (POST /api/programs) — extrait de handleWizardSaveToLibrary
     (2026-09-18) pour être réutilisé aussi par runClaimedProgramAutoSave (déclenchée sans clic,
     wizard_builder sauté pour le trafic claimé — voir doc PROGRAM_ATHLETE_PATH). Ne navigue jamais
     elle-même (pas de next() ici) : chaque appelant décide de la suite. */
  async function saveWizardProgram(name: string, template: ProgramTemplate) {
    const week1 = template.weeks[0] ?? {};
    const sessionsPerWeek = Object.values(week1).filter(sessions => (sessions as unknown[]).length > 0).length;
    const res = await fetch("/api/programs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name, sport: sport || "Autre", level: LEVEL_TO_DB[level], focus: GOAL_TO_FOCUS[goal] ?? "mixte",
        weeks_count: template.weeks.length, sessions_per_week: sessionsPerWeek, template, origin: "template",
      }),
    });
    if (!res.ok) throw new Error("Erreur lors de l'enregistrement du programme.");
    const { program } = await res.json() as { program: { id: string } };
    setWizardProgramId(program.id);
    /* Rattrape profiles.sport (2026-09-04) — completeProfile() l'a déjà écrit à "Autre" au signup
       (sport plus jamais connu à ce stade depuis le retrait de sport_2a), le vrai sport n'existe
       qu'à partir d'ici. Best-effort, ne bloque jamais la suite du wizard si ça échoue. */
    const uid = userId || newUserId;
    if (uid && sport) {
      const { error } = await supabase.from("profiles").update({ sport }).eq("user_id", uid);
      if (error) console.error("[saveWizardProgram] profiles.sport update error:", error);
    }
    if (hasClaimedProgram) localStorage.removeItem("claim_program_id");
  }




  /* Programme démo du sportif démo du coach (onboarding in-app, 2026-10-01) — remplace aussi la
     séance démo sportif (ensureTodayDemoSession, retirée : plus de séance démo côté sportif, le jour
     vide affiche la carte Importer / Séance libre). Génère un programme 4 semaines du sport du coach,
     l'enregistre dans sa bibliothèque et l'assigne au sportif démo en démarrant aujourd'hui. */
  async function assignDemoProgram(athleteId: string, sportValue: string): Promise<boolean> {
    try {
      const days = ["Lun", "Mer", "Ven", "Sam"];
      const gen = await fetch("/api/programs/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sport: sportValue || "Autre", level: "intermediaire", days, duration: 4, focus: "mixte" }),
      });
      if (!gen.ok) return false;
      const { template } = await gen.json();
      const created = await fetch("/api/programs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Programme démo", sport: sportValue || null, level: "intermediaire", focus: "mixte", weeks_count: 4, sessions_per_week: days.length, template, origin: "generated" }),
      });
      if (!created.ok) return false;
      const programId = (await created.json()).program?.id;
      if (!programId) return false;
      const todayIso = new Date().toISOString().split("T")[0];
      const assign = await fetch(`/api/programs/${programId}/assign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ athlete_id: athleteId, start_date: todayIso, align_first_session: true }),
      });
      return assign.ok;
    } catch {
      return false;
    }
  }


  /* Fin du parcours (onboarding in-app, 2026-10-01) : compte créé → on entre dans l'app.
     Programme réclamé : enregistré dans la bibliothèque (section "Prêt à démarrer" de Programmes),
     jamais assigné d'office. `onboarding_done` posé ici, plus après paiement (freemium : l'app est
     utilisable sans payer, seules les sorties sont floutées). */
  const enterAppGuardRef = useRef(false);
  async function enterApp(uid: string) {
    if (enterAppGuardRef.current) return;
    enterAppGuardRef.current = true;
    if (hasClaimedProgram && wizardTemplate && !wizardProgramId && !savedProgramIdRef.current) {
      try { await saveWizardProgram(wizardProgramName, wizardTemplate); }
      catch (e) { console.error("[enterApp] claimed program save error:", e); }
    }
    /* Upsert, pas update : un compte peut n'avoir aucune ligne profiles (comptes orphelins dont
       createAccount() a été refusé par alreadyHasRealHistory) — un update ne toucherait rien et le
       middleware renverrait sur /register en boucle. */
    const { error } = await supabase.from("profiles").upsert(
      { user_id: uid, mode: role, onboarding_done: true, ...(name.trim() ? { name: name.trim() } : {}) },
      { onConflict: "user_id" },
    );
    if (error) {
      console.error("[enterApp] profiles upsert error:", error);
      enterAppGuardRef.current = false;
      setError("Impossible d'ouvrir ton espace. Réessaie.");
      setSaving(false);
      return;
    }
    posthog.capture("onboarding_entered_app", { role });
    window.location.href = role === "coach" ? "/coach" : "/today";
  }

  async function handleFinish() {
    setSaving(true);
    setError(null);
    try {
      if (isRegisterMode) {
        const emailRedirectTo = location.hostname === "localhost"
          ? undefined
          : `${location.origin}/auth/callback`;
        const randomPassword = crypto.randomUUID() + crypto.randomUUID();
        const { data, error: signUpErr } = await supabase.auth.signUp({
          email: email.trim(), password: randomPassword,
          ...(emailRedirectTo ? { options: { emailRedirectTo } } : {}),
        });
        if (signUpErr) { setError(signupErrorFr(signUpErr.message)); setSaving(false); return; }
        const uid = data.user?.id;
        if (!uid) { setError("Erreur lors de la création du compte."); setSaving(false); return; }
        setNewUserId(uid);
        await createAccount(uid);
        posthog.identify(uid, { email: email.trim(), role });
        posthog.capture("account_created", { role });
        fetch("/api/brevo/contact", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: email.trim(), name: name.trim(), role, status: "free", platform: signupPlatform(), ...(hasClaimedProgram ? { sport, claimProgramId: localStorage.getItem("claim_program_id") } : {}) }),
        });
        await fetch("/api/invite/link", { method: "POST" });
        if (role === "athlete" && hasCoachInvite) {
          const storedCode = coachInviteCode ?? (typeof window !== "undefined" ? localStorage.getItem("coach_invite_code") : null);
          let joinedCoach = false;
          if (storedCode) {
            try {
              const joinRes = await fetch("/api/invite/join", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ invite_code: storedCode }),
              });
              const joinJson = await joinRes.json().catch(() => ({}));
              joinedCoach = joinRes.ok && joinJson.ok === true;
            } catch { joinedCoach = false; }
            localStorage.removeItem("coach_invite_code");
          }
          if (joinedCoach) {
            await supabase.from("profiles").update({ onboarding_done: true }).eq("user_id", uid);
            posthog.capture("coach_invite_joined", { role });
          } else {
            /* Code invalidé entre l'ouverture du lien et la soumission du formulaire — ne pas
               marquer onboarding_done : on bascule sur le funnel payant standard plutôt que de
               laisser un compte gratuit non lié en accès permanent sans détection. Le compte
               "account" créé ci-dessus reste valide, seul le path change (voir effet dédié sur
               inviteJoinFailed). */
            posthog.capture("coach_invite_join_failed", { role });
            setHasCoachInvite(false);
            setInviteJoinFailed(true);
            setSaving(false);
            return;
          }
        }
        if (!data.session) {
          /* Pas de session active tant que l'email n'est pas confirmé — completeProfile() écrit
             via le client Supabase normal (RLS auth.uid()), une tentative ici échouerait en
             silence sans session (voir feedback_supabase_silent_write_errors). Comportement déjà
             identique avant ce chantier : l'ancien déclenchement à l'entrée de week_preview_2a/2b
             n'était de toute façon jamais atteint dans ce cas (retour anticipé au même endroit,
             juste après createAccount()) — pas une régression introduite ici. */
          setEmailSent(true);
          setSaving(false);
          return;
        }
        supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: `${location.origin}/auth/callback?type=recovery&first=1`,
        }).catch(() => {});
        await afterAccount(uid);
      } else {
        await createAccount(userId!);
        await afterAccount(userId!);
      }
    } catch {
      setError("Une erreur est survenue. Réessaie.");
      setSaving(false);
    }
  }

  /* Rattrapage après un échec de /api/invite/join en cours de handleFinish() : `path` est ici
     recalculé par le render qui suit setHasCoachInvite(false), pas la closure figée de
     handleFinish(). Ne jamais utiliser next() ici — "account" n'est pas au même index dans
     ATHLETE_PATH/SHORT_ATHLETE_PATH que dans INVITE_ATHLETE_PATH (juste après "value_intro") ;
     c'est la même classe de bug que "atterrissage systématique sur role" déjà rencontrée sur la
     continuation Google OAuth. Repli sur `decisionStepIdFor(role)` (2026-09-04, fusion decision/
     account) : ATHLETE_PATH/COACH_PATH n'ont plus "account" comme step séparé — l'utilisateur
     atterrit directement juste après decision_2a/2b, wizard_picker, exactement l'équivalent de
     l'ancien "juste après account". */
  useEffect(() => {
    if (!inviteJoinFailed) return;
    const accountIdx = path.indexOf("account");
    const uid = userId || newUserId;
    if (uid && accountIdx === path.length - 1) {
      // Compte déjà créé, "account" est la fin du parcours : profil complété puis app.
      (async () => {
        if (!profileCompleteGuardRef.current && isFullPath) {
          profileCompleteGuardRef.current = true;
          await completeProfile(uid);
        }
        await enterApp(uid);
      })();
      return;
    }
    const decisionIdx = path.indexOf(decisionStepIdFor(role));
    setStepIdx(accountIdx >= 0 ? accountIdx + 1 : decisionIdx >= 0 ? decisionIdx + 1 : 0);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inviteJoinFailed]);

  /* Paywall scindé en 2 écrans plein-page (2026-08-31 : rendus directement via PrimingJourneyModal/
     PaywallModal, les mêmes composants que le gating in-app — voir doc du path plus haut). Tracking
     paywall_priming_viewed/paywall_form_viewed et setup-intent Stripe sont désormais internes à ces
     2 composants, plus besoin de les dupliquer ici — seul `billing` reste levé dans ce fichier
     (partagé entre les deux écrans, même pattern que usePaywall.ts). */


  /* Se connecter avec Apple (app iOS uniquement, guideline 4.8) : même atterrissage que Google
     (register?d=... reprend l'onboarding avec les réponses déjà données). */
  async function handleAppleRegister() {
    const pending: PendingData = {
      role, sport, sportPrecision, level, weaknesses, goal, frustration, trainingDays,
      coachingContext, athleteCount, coachingChallenge, currentTool, trainingStyle, name,
    };
    const encoded = encodeURIComponent(btoa(unescape(encodeURIComponent(JSON.stringify(pending)))));
    const res = await nativeAppleSignIn(supabase);
    if (res?.ok) window.location.href = `/register?d=${encoded}`;
    else if (res) setError(res.error);
  }

  async function handleGoogleRegister() {
    const pending: PendingData = {
      role, sport, sportPrecision, level, weaknesses, goal, frustration, trainingDays,
      coachingContext, athleteCount, coachingChallenge, currentTool, trainingStyle, name,
    };
    const encoded = encodeURIComponent(btoa(unescape(encodeURIComponent(JSON.stringify(pending)))));
    // App iOS : SDK Google natif, puis même atterrissage que /auth/callback (register?d=...).
    if (isNativeApp()) {
      const res = await nativeGoogleSignIn(supabase);
      if (res?.ok) window.location.href = `/register?d=${encoded}`;
      else if (res) setError(res.error);
      return;
    }
    const { error: oauthErr } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${location.origin}/auth/callback?d=${encoded}` },
    });
    if (oauthErr) setError(oauthErr.message);
  }

  useEffect(() => {
    if (!pendingData || !userId) return;
    const init = async () => {
      try {
        /* Récupère le nom depuis les métadonnées Google si non renseigné */
        const { data: { user } } = await supabase.auth.getUser();
        const userEmail = user?.email || "";
        const googleName = (user?.user_metadata?.full_name as string || "").split(" ")[0] || "";
        const finalName = pendingData.name?.trim() || googleName;
        /* Injecte le nom dans le state pour que saveData le prenne */
        if (finalName) setName(finalName);

        await createAccount(userId);

        /* Si le nom venait de Google, on force une mise à jour du profil */
        if (!pendingData.name?.trim() && finalName) {
          await supabase.from("profiles").update({ name: finalName }).eq("user_id", userId);
        }

        posthog.identify(userId, { email: userEmail, role: pendingData.role });
        posthog.capture("account_created", { role: pendingData.role, method: "google" });
        fetch("/api/brevo/contact", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: userEmail, name: finalName, role: pendingData.role, status: "free", platform: signupPlatform(), ...(localStorage.getItem("claim_program_id") ? { claimProgramId: localStorage.getItem("claim_program_id") } : {}) }),
        });
        await fetch("/api/invite/link", { method: "POST" });

        /* Bug trouvé le 2026-09-14 (cas réel : va.cluzeau56@gmail.com invité par Jérémie Thiébaud
           via /join/[code], signup Google) : ce bloc vit dans un effet à deps:[] dont la closure
           `init()` est figée au tout premier render — `hasCoachInvite` y valait encore `null` (sa
           valeur initiale), même si l'effet séparé qui lit localStorage l'a mis à jour juste après
           dans le même render. Condition sur `hasCoachInvite` (state réactif) remplacée par une
           lecture directe de `storedCode` (localStorage, source de vérité stable) — même principe
           déjà appliqué ailleurs dans ce fichier pour ce type de bug (closure figée sur un state
           dérivé asynchrone). Un Google signup après un lien coach invalide/expiré ne posait donc
           jamais `onboarding_done`/`invited_by_coach_id` via /api/invite/join, et l'utilisateur
           traversait tout le wizard payant au lieu du raccourci gratuit INVITE_ATHLETE_PATH. */
        const storedCode = coachInviteCode ?? (typeof window !== "undefined" ? localStorage.getItem("coach_invite_code") : null);
        if (pendingData.role === "athlete" && storedCode) {
          let joinedCoach = false;
          try {
            const joinRes = await fetch("/api/invite/join", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ invite_code: storedCode }),
            });
            const joinJson = await joinRes.json().catch(() => ({}));
            joinedCoach = joinRes.ok && joinJson.ok === true;
          } catch { joinedCoach = false; }
          localStorage.removeItem("coach_invite_code");
          if (joinedCoach) {
            await supabase.from("profiles").update({ onboarding_done: true }).eq("user_id", userId);
            posthog.capture("coach_invite_joined", { role: pendingData.role, method: "google" });
          } else {
            /* Le useEffect [googleInitDone] plus bas recalcule path/accountIdx à partir de la
               valeur à jour de hasCoachInvite au moment où il s'exécute — pas besoin d'un effet
               dédié supplémentaire ici, contrairement au cas register mode (voir inviteJoinFailed). */
            posthog.capture("coach_invite_join_failed", { role: pendingData.role, method: "google" });
            setHasCoachInvite(false);
          }
        }

        setInitializing(false);
        setGoogleInitDone(true);
      } catch {
        setInitializing(false);
      }
    };
    init();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* `init()` ci-dessus est figé au premier render (deps []) — s'il appelait next() directement, il
     utiliserait un `isLast`/`path` calculé AVANT que hasClaimedProgram (qui se résout de façon
     asynchrone juste après le montage) n'ait sa valeur finale. Pour un compte Google venant d'un
     programme claimé, ça pouvait avancer sur le MAUVAIS path (plus long), donnant un stepIdx hors
     limites du VRAI path → écran blanc. Confirmé en prod via PostHog sur deux comptes Google réels.
     Ce useEffect séparé, retriggé par un state, capture toujours un `path` à jour au moment où il
     s'exécute. */
  useEffect(() => {
    if (!googleInitDone) return;
    /* completeProfile() ici plutôt que dans init() ci-dessus (deps []) — même raison que le saut
       de stepIdx juste en dessous : ce useEffect relit path/userId à jour au moment où il
       s'exécute, alors que la closure de init() est figée au tout premier render, avant que
       hasClaimedProgram ait pu résoudre. userId est garanti non-null ici (googleInitDone ne passe
       à true qu'après la fin de init(), qui a déjà créé le compte). */
    if (userId && path.indexOf("account") === path.length - 1) {
      // "account" est la fin du parcours : profil complété puis entrée directe dans l'app.
      finishOnboarding(userId);
      return;
    }
    // Sinon les questions post-signup suivent : profil complété à la fin (finishOnboarding).
    /* next() suppose un stepIdx figé à 0 et avance d'une seule position — ça atterrissait
       systématiquement sur "role" (juste après value_intro) depuis que "account" a été
       repositionné plus tôt dans le path (variantes A/B, voir refonte onboarding v2). On saute
       directement juste après "account" dans le path résolu, quelle que soit sa position réelle —
       ou, depuis la fusion decision/account (2026-09-04), juste après decision_2a/2b quand
       "account" n'existe plus comme step séparé (ATHLETE_PATH/COACH_PATH/PROGRAM_*_PATH). */
    const accountIdx = path.indexOf("account");
    const decisionIdx = path.indexOf(decisionStepIdFor(role));
    setStepIdx(accountIdx >= 0 ? accountIdx + 1 : decisionIdx >= 0 ? decisionIdx + 1 : path.length - 1);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [googleInitDone]);

  /* Reprise post-email (voir doc de `resumeRole` plus haut) — mount effect : applique le rôle déjà
     connu (profiles.mode), un effet séparé (ci-dessous) capture un `path` à jour pour le jump —
     même raison que pour Google (closure figée sinon). */
  useEffect(() => {
    if (!resumeRole || !userId) return;
    setRole(resumeRole);
    setRoleChosen(true);
    setResumeRoleApplied(true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!resumeRoleApplied || !userId) return;
    /* Reprise après le bilan (08/11) : sportif ou coach qui continue dans l'app. Programme, séances et point forme sont
       déjà en base (préparation lancée dès ob_plan) : on les relit et on saute à l'étape gardée. */
    const RESUMABLE = ["ob_decide", "ob_week", "ob_invite", "ob_pay"];
    {
      (async () => {
        const supabase = createClient();
        const { data: { user } } = await supabase.auth.getUser();
        const meta = (user?.user_metadata ?? {}) as { ob_step?: string; ob_imagined?: { sleep: number; stress: number; recovery: number; motivation: number; score: number } };
        const saved = meta.ob_step;
        const at = saved && RESUMABLE.includes(saved) ? path.indexOf(saved as StepId) : -1;
        if (at < 0) { resumeAfterAccount(); return; }
        const [{ data: w }, { data: prog }] = await Promise.all([
          supabase.from("wellness_daily").select("sleep, stress, recovery, motivation, behaviors, score").eq("user_id", userId).eq("date", new Date().toLocaleDateString("sv-SE")).maybeSingle(),
          supabase.from("programs").select("id, name, sport, template").eq("owner_id", userId).order("created_at", { ascending: false }).limit(1).maybeSingle(),
        ]);
        /* Coach : son point forme imaginé (gardé sur le compte) ; sportif : son vrai point forme du jour. */
        if (role === "coach" && meta.ob_imagined) {
          const m = meta.ob_imagined;
          setObAnswers({ sleep: m.sleep, stress: m.stress, recovery: m.recovery, motivation: m.motivation });
          setObCheckinScore(m.score);
        } else if (w) {
          setObAnswers({ sleep: w.sleep, stress: w.stress, recovery: w.recovery, motivation: w.motivation, behaviors: w.behaviors ?? [] });
          setObCheckinScore(w.score ?? null);
        }
        if (prog?.template) {
          builtRef.current = { name: prog.name, sport: prog.sport ?? "", template: prog.template as ProgramTemplate };
          setObWeekSessions(templateWeekRows(prog.template as ProgramTemplate));
          savedProgramIdRef.current = prog.id;
          prepareRef.current = Promise.resolve(prog.id);
          setObProgramOk(true);
        }
        profileCompleteGuardRef.current = true;
        posthog.capture("onboarding_resumed", { step: saved, platform: isNativeApp() ? "app" : "web" });
        setStepIdx(at);
        setResuming(false);
      })().catch(() => resumeAfterAccount());
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resumeRoleApplied]);

  function resumeAfterAccount() {
    if (!userId) return;
    if (path.indexOf("account") === path.length - 1) {
      // Compte déjà créé qui reprend sans question à poser : directement dans l'app.
      finishOnboarding(userId);
      return;
    }
    /* Même repli que googleInitDone ci-dessus (fusion decision/account, 2026-09-04) — juste après
       decision_2a/2b quand "account" n'est plus un step séparé du path résolu. */
    const accountIdx = path.indexOf("account");
    const decisionIdx = path.indexOf(decisionStepIdFor(role));
    setStepIdx(accountIdx >= 0 ? accountIdx + 1 : decisionIdx >= 0 ? decisionIdx + 1 : path.length - 1);
    setResuming(false);
  }

  const inputStyle: React.CSSProperties = {
    width: "100%", boxSizing: "border-box", background: CLR.surfaceAlt, border: "1px solid rgba(0,0,0,.10)",
    borderRadius: RADIUS.control, padding: "12px 14px", fontSize: FS.xl, fontFamily: "inherit", outline: "none", marginBottom: 12,
  };

  /* Formulaire de compte — reste une fonction (héritage du chantier fusion decision/account du
     2026-09-04, finalement abandonné le même jour — "finalement il vaut mieux avoir l'étape propre
     'aha' avant le signup... pour avoir de l'impact et de l'espace" — voir doc des paths en tête de
     fichier pour l'historique complet des 4 itérations) plutôt que redevenir un bloc JSX inline :
     ça ne change rien fonctionnellement (un seul appelant désormais, le step "account" standalone
     ci-dessous), mais réextraire manuellement n'aurait apporté aucun bénéfice. L'option `embedded`
     (footer confiné à une colonne de split) a été retirée avec elle — plus aucun appelant ne la
     demande. */
  function renderAccountForm(opts?: { onBack?: () => void; showBack?: boolean }) {
    const doBack = opts?.onBack ?? goBack;
    const showBack = opts?.showBack ?? canGoBack;
    /* Repositionné le 2026-08-19 (voir doc des paths en tête de fichier) : arrive désormais
       après decision_2a/2b (l'AHA vécu), plus juste après le rôle — le signup demande de
       sauvegarder ce qui vient d'être construit et décidé, pas de s'inscrire à froid pour
       débloquer un "bilan" pas encore construit (aucun A/B formel sur la position du signup —
       tranché sans test, voir la doc des paths).

       Refonte visuelle 2026-08-18 (POC signup v3, theperfclub-signup-v3.html) : plus
       d'eyebrow pill ni de frise au-dessus (retirée via HIDE_FRISE_STEPS). Champs regroupés
       dans un unique bloc blanc (form-card) comme le reste des cartes de l'onboarding,
       réassurance = la même bande de confiance que paywall_priming (PAYWALL_AVATARS,
       réutilisée telle quelle plutôt que dupliquée), placée sous le titre — avant la carte,
       comme le "social-proof" du POC. Retirée de value_intro le même jour (redondante avec
       celle-ci).

       Titre = ligne de positionnement identitaire ("Le programme de ceux qui...", benchmark
       Claude "l'IA de ceux qui résolvent des problèmes"), pas une promesse produit — reste
       pertinent maintenant que ce step arrive après l'AHA plutôt que juste après le rôle
       (plus de risque de diluer le hook de value_intro, les deux sont maintenant séparés par
       tout le reste du flow).

       Titre "Connecter" plutôt que "S'inscrire" (2026-09-02, retour à l'architecture POC,
       benchmark pages de connexion device-pairing) : l'inscription devient une formalité sur
       la next step, pas ce qu'on demande explicitement.

       Refonte 2026-09-05 (retour explicite de Gildas, POC signup v3 remis à plat) : le sous-titre
       de positionnement identitaire ("Le programme de ceux qui...") est remplacé par un titre
       générique unique ("Connecte tes séances à ThePerfClub", même libellé pour les 2 rôles).
       Une mini frise 1-2-3 (objectif : ressentir ce step comme un pairing d'appareil plutôt qu'un
       formulaire froid) a été essayée puis retirée le même jour — Gildas a jugé que `decision_2a/2b`
       juste avant montre déjà 3 temps forts (score de forme/ajuste tes séances/recommandations),
       une 2e frise juste après aurait fait doublon et surchargé un écran déjà dense (réassurance +
       Google + formulaire). Le titre reste seul, sans sous-titre ni frise.

       CTA à nouveau scindé en 2 contrôles distincts (retour sur le "CTA sticky unique adaptatif"
       du 2026-09-04) : bouton Google statique DANS la carte, au-dessus du séparateur "ou avec
       email" — toujours visible, jamais dépendant de la saisie (le POC place Google en clair,
       jugé plus lisible qu'un bouton qui change de forme selon ce qu'on tape). Le CTA sticky du
       bas ne sert plus qu'à l'email (`handleFinish`), désactivé tant que Prénom OU Email est
       vide — même garde qu'avant le 09-04. */
    // Format vérifié ici (31/10) : « gildas@ » partait chez Supabase, qui répondait en anglais.
    const emailValid = name.trim().length > 0 && EMAIL_RE.test(email.trim());
    const manualSignup = accountFieldFocus || name.trim().length > 0 || email.trim().length > 0;
    // Passage prénom → email : pas de « blur » visible entre les deux champs (le bouton clignoterait).
    const accountBlur = () => setTimeout(() => setAccountFieldFocus(!!(document.activeElement as HTMLElement | null)?.closest?.("#ob-account-form")), 60);
    const inlineCta = touchDevice && accountFieldFocus;

    /* Programme choisi sur /p/ (31/10) : la photo de son sport en bandeau et le nom du programme, pour garder
       le fil depuis la page programme (« c'est bien mon programme que j'active »). */
    const claimBanner = hasClaimedProgram && claimedCover ? (
      <>
        {/* Photo derrière un dégradé, en haut de l'écran comme sur les questions (31/10, Gildas : pas d'encadré). */}
        <div aria-hidden style={{ position: "absolute", top: 0, left: 0, right: 0, height: 250, zIndex: -1, pointerEvents: "none" }}>
          <Image src={claimedCover} alt="" fill priority sizes="100vw" style={{ objectFit: "cover", objectPosition: "center 35%" }} />
          <div style={{ position: "absolute", inset: 0, background: `linear-gradient(180deg, ${alpha(CLR.night, 0.45)} 0%, ${alpha(CLR.night, 0.5)} 40%, ${alpha(CLR.night, 0.85)} 75%, ${CLR.night} 100%)` }} />
        </div>
        <div style={{ position: "relative", zIndex: 1, height: 40 }} />
        {claimedProgramName && (
          <div style={{ ...TYPE.eyebrow, position: "relative", zIndex: 1, textAlign: "center", marginBottom: 10, color: "rgba(255,255,255,.75)" }}>
            {claimedProgramName.split(" — ")[0]}{wizardTemplate?.weeks.length ? ` · ${wizardTemplate.weeks.length} semaines` : ""}
          </div>
        )}
      </>
    ) : null;
    const content = (
      <>
        {claimBanner}
        <div style={{ position: "relative", zIndex: 1, fontFamily: FONT.display, fontSize: FS["5xl"], fontWeight: FW.bold, letterSpacing: LS.tight, marginBottom: 28, lineHeight: "normal", textAlign: "center", color: "#fff" }}>
          {(() => {
            // Programme claimé : le sport est connu (fetch du claim), on le nomme. Sinon titre générique.
            const comp = hasClaimedProgram ? sessionsComplement(sport) : null;
            const of = comp ? ` ${comp}` : "";
            return role === "coach" ? `Connecte les séances${of} de tes sportifs à ThePerfClub` : `Connecte tes séances${of} à ThePerfClub`;
          })()}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 20, padding: "14px 16px", background: "rgba(255,255,255,.06)", border: "1px solid rgba(255,255,255,.12)", borderRadius: RADIUS.block }}>
          <div style={{ display: "flex" }}>
            {PAYWALL_AVATARS.slice(0, 3).map((src, i) => (
              <div key={i} style={{ width: 36, height: 36, borderRadius: "50%", border: `2px solid ${CLR.ink}`, marginLeft: i > 0 ? -10 : 0, overflow: "hidden", flexShrink: 0, position: "relative", zIndex: 5 - i, boxShadow: "0 1px 3px rgba(0,0,0,.12)" }}>
                <img src={src} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
              </div>
            ))}
            <div style={{ width: 36, height: 36, borderRadius: "50%", border: `2px solid ${CLR.ink}`, marginLeft: -10, background: CLR.slate, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: FS.base, fontWeight: FW.heavy, flexShrink: 0, position: "relative", zIndex: 1 }}>+</div>
          </div>
          <div>
            <div style={{ fontSize: FS.base, fontWeight: FW.black, color: "#fff", lineHeight: 1.2 }}>+600 sportifs, coachs et clubs</div>
            <div style={{ fontSize: FS.xs, color: "rgba(255,255,255,.6)", marginTop: 2, display: "flex", alignItems: "center", gap: 5 }}>
              <span style={{ color: CLR.warn, letterSpacing: 1 }}>★★★★★</span>
              <span>font confiance à ThePerfClub</span>
            </div>
          </div>
        </div>

        {error && (
          <div style={{ fontSize: FS.base, color: CLR.dangerPale, background: alpha(CLR.danger, 0.18), border: `1px solid ${alpha(CLR.dangerLight, 0.3)}`, borderRadius: RADIUS.control, padding: "10px 14px", marginBottom: 12 }}>
            {error}{" "}
            {(error.toLowerCase().includes("déjà") || error.toLowerCase().includes("already") || error.toLowerCase().includes("registered")) && (
              <Link href="/login" style={{ color: CLR.accentLight, fontWeight: FW.bold, textDecoration: "none" }}>Me connecter</Link>
            )}
          </div>
        )}

        <div style={{ background: "#fff", borderRadius: RADIUS.card, padding: 24, boxShadow: "0 2px 16px rgba(0,0,0,.06)" }}>
          {/* Un champ actif ou rempli = l'utilisateur a choisi l'inscription par email : Apple/Google
              et le séparateur disparaissent (2026-10-28, demande de Gildas). */}
          {/* Repli animé (grille 1fr → 0fr, ~200 ms) plutôt qu'une disparition sèche : la carte remonte
              en douceur. `visibility` (basculée en fin de transition) sort les boutons cachés du clavier
              et des lecteurs d'écran ; pas `inert`, mal géré par React 18. */}
          <div style={{ display: "grid", gridTemplateRows: manualSignup ? "0fr" : "1fr", opacity: manualSignup ? 0 : 1, visibility: manualSignup ? "hidden" : "visible", transition: "grid-template-rows .2s ease, opacity .15s ease, visibility .2s" }}>
            <div style={{ overflow: "hidden", minHeight: 0 }}>
              {nativeShell && !isAndroidApp() && (
                <button
                  type="button"
                  onClick={() => { if (!saving) handleAppleRegister(); }}
                  disabled={saving}
                  style={{
                    width: "100%", height: 48, borderRadius: RADIUS.block, border: "none", background: "#000",
                    color: "#fff", fontSize: FS.md, fontWeight: FW.heavy, cursor: saving ? "default" : "pointer",
                    opacity: saving ? 0.7 : 1, display: "flex", alignItems: "center", justifyContent: "center",
                    gap: 10, marginBottom: 10,
                  }}
                >
                  <svg width="16" height="18" viewBox="0 0 814 1000" fill="currentColor" aria-hidden="true">
                    <path d="M788 341c-6 4-108 62-108 190 0 148 130 200 134 202-1 3-21 72-69 142-43 62-88 124-157 124s-87-40-166-40c-77 0-104 41-167 41s-107-57-157-127C42 790 0 677 0 569c0-173 112-265 223-265 59 0 108 39 145 39 35 0 90-41 157-41 25 0 117 2 177 89zM554 159c28-33 48-79 48-125 0-6-1-13-2-18-45 2-99 30-131 68-25 29-49 75-49 122 0 7 1 14 2 16 3 1 8 1 12 1 41 0 92-27 120-64z"/>
                  </svg>
                  Continuer avec Apple
                </button>
              )}

              <button
                type="button"
                onClick={() => { if (!saving) handleGoogleRegister(); }}
                disabled={saving}
                style={{
                  width: "100%", height: 48, borderRadius: RADIUS.block, border: "none", background: CLR.ink,
                  color: "#fff", fontSize: FS.md, fontWeight: FW.heavy, cursor: saving ? "default" : "pointer",
                  opacity: saving ? 0.7 : 1, display: "flex", alignItems: "center", justifyContent: "center",
                  gap: 10, marginBottom: 18,
                }}
              >
                <GoogleIcon />
                Continuer avec Google
              </button>

              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 18 }}>
                <div style={{ flex: 1, height: 1, background: "rgba(0,0,0,.08)" }} />
                <span style={{ fontSize: FS.xs, color: CLR.muted }}>ou avec email</span>
                <div style={{ flex: 1, height: 1, background: "rgba(0,0,0,.08)" }} />
              </div>
            </div>
          </div>

          <div style={{ fontSize: FS.xs, color: CLR.text2, fontWeight: FW.bold, marginBottom: 6 }}>Prénom</div>
          {/* Formulaire (31/10) : sur iPhone le clavier cache le bouton du bas, la touche Entrée doit donc valider. */}
          <form id="ob-account-form" noValidate onSubmit={e => { e.preventDefault(); if (!saving && emailValid) handleFinish(); }}>
          <input type="text" value={name} onChange={e => setName(e.target.value)} onFocus={() => setAccountFieldFocus(true)} onBlur={accountBlur} placeholder="ex : Alex" style={inputStyle}
            autoComplete="given-name" autoCapitalize="words" maxLength={40} enterKeyHint="next"
            onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); emailInputRef.current?.focus(); } }} />
          <div style={{ fontSize: FS.xs, color: CLR.text2, fontWeight: FW.bold, marginBottom: 6 }}>Email</div>
          <input ref={emailInputRef} type="email" inputMode="email" autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={254} enterKeyHint="go" value={email} onChange={e => setEmail(e.target.value)} onFocus={() => { setAccountFieldFocus(true); setTimeout(() => document.getElementById("ob-inline-cta")?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 350); }} onBlur={accountBlur} placeholder="toi@exemple.com" style={{ ...inputStyle, marginBottom: 0 }} />
          {inlineCta && (
            <button id="ob-inline-cta" type="submit" disabled={saving || !emailValid}
              // Garde le clavier ouvert : sans ça le champ perd le focus, le bouton se déplace avant le clic.
              onPointerDown={e => e.preventDefault()}
              style={{ ...buttonStyle("primary", "lg", { full: true }), minHeight: 52, marginTop: 14, opacity: (saving || !emailValid) ? 0.5 : 1 }}>
              {saving ? "Création…" : role === "coach" ? "Activer mon espace coach →" : "Activer mon espace →"}
            </button>
          )}
          </form>
        </div>
      </>
    );

    const ctaButtons = (
      <>
        {showBack && (
          <button
            onClick={doBack} aria-label="Retour"
            style={{ width: 52, height: 52, borderRadius: RADIUS.block, flexShrink: 0, cursor: "pointer", fontSize: FS["2xl"], border: "1.5px solid rgba(255,255,255,.18)", background: "rgba(255,255,255,.08)", color: "#fff" }}
          >←</button>
        )}
        <button
          type="submit" form="ob-account-form"
          disabled={saving || !emailValid}
          style={{ ...buttonStyle("primary", "lg"), flex: 1, minHeight: 52, opacity: (saving || !emailValid) ? 0.5 : 1, gap: 10 }}
        >
          {saving
            ? "Création…"
            : role === "coach"
            ? "Activer mon espace coach →"
            : "Activer mon espace →"}
        </button>
      </>
    );

    return (
      <div>
        {content}
        <div style={{ position: "fixed", left: 0, right: 0, bottom: 0, zIndex: 20, background: CLR.night,
          padding: "14px 20px calc(24px + env(safe-area-inset-bottom, 0px))", display: inlineCta ? "none" : undefined }}>
          <div style={{ maxWidth: colMaxWidth, margin: "0 auto", display: "flex", gap: 10 }}>{ctaButtons}</div>
        </div>
        <div style={{ textAlign: "center", fontSize: FS.xs, color: "rgba(255,255,255,.55)", marginTop: 14, lineHeight: 1.6 }}>
          Déjà un compte ?{" "}<Link href="/login" style={{ color: CLR.accentLight, fontWeight: FW.bold, textDecoration: "none" }}>Se connecter</Link>
        </div>
      </div>
    );
  }


  /* Source de l'AHA (2026-09-04, expérimentation "rôle fusionné dans value_intro, sport_2a retiré,
     AHA générique" — voir doc des paths en tête de fichier) : `sport` reste "" tout le long du
     pré-signup désormais (plus de sport_2a avant decision), donc getSessionTemplates("") retombe
     systématiquement sur sa banque générique par défaut (mouvements universels squats/pompes/
     gainage, wording de DecisionStep explicite sur le "marche pour tous les sports") — plus un
     calcul sport-aware comme avant le 2026-09-04, mais toujours le même calcul synchrone, aucun
     appel réseau, aucun état de chargement. Le vrai sport n'est demandé qu'au wizard post-signup
     (wizard_criteria), qui construit le vrai programme. */
  const sessionTuples = getSessionTemplates(sport);
  function tupleToTemplate([name, notes, diff]: [string, string, number]): SessionTemplate {
    return { name, notes, target_difficulty: diff, load: 2, type: "volume" };
  }
  /* Programme choisi sur /p/ (31/10, Gildas : personnaliser l'AHA) : une vraie séance chargée du programme
     (hors tests, difficulté 6 à 9, la plus riche en charges), le type de séance et le test de son sport. */
  const claimDemoAll: DemoSession | null = (() => {
    if (!hasClaimedProgram || !wizardTemplate) return null;
    const pool = wizardTemplate.weeks.slice(0, 2).flatMap(w => Object.values(w).flat() as SessionTemplate[])
      .filter(x => x.type !== "test" && x.target_difficulty >= 6 && x.target_difficulty <= 9 && (x.notes ?? "").includes(" — "));
    const loaded = (x: SessionTemplate) => (x.notes ?? "").split("\n").filter(l => /\d\s*(kg|%)/.test(l)).length;
    const best = pool.sort((a, b) => loaded(b) - loaded(a) || b.target_difficulty - a.target_difficulty)[0];
    if (!best) return null;
    return { name: best.name.split(" — ")[0], lines: (best.notes ?? "").split("\n").map(l => l.trim()).filter(l => l.includes(" — ")).slice(0, 4) };
  })();
  const claimFam = sportFamily(sport);
  const claimBilanSes = hasClaimedProgram && sport ? ({ force: "séances de force", endurance: "fractionnés", mixte: "séances les plus intenses", collectif: "séances les plus intenses" } as const)[claimFam] : undefined;
  const claimRecord = hasClaimedProgram && sport ? testFor(sport, claimFam).name.toLowerCase() : undefined;
  const demoHardest = tupleToTemplate(sessionTuples[0]);
  const demoLightest = tupleToTemplate(sessionTuples[1]);
  const demoMiddle = tupleToTemplate(sessionTuples[3]);

  if (!flowReady) {
    return <OnboardingBackground variant="dark"><div style={{ minHeight: 280 }} /></OnboardingBackground>;
  }

  if (initializing) {
    return (
      <OnboardingBackground variant="dark">
        <div style={{ textAlign: "center", color: "#fff" }}>
          <div style={{ fontSize: FS["7xl"], marginBottom: 12 }}>⚡</div>
          <div style={{ fontFamily: FONT.display, fontSize: FS["2xl"], fontWeight: FW.bold, marginBottom: 6 }}>Création de ton espace…</div>
          <div style={{ fontSize: FS.base, opacity: 0.7 }}>Ça prend quelques secondes</div>
        </div>
      </OnboardingBackground>
    );
  }

  if (resuming) {
    return (
      <OnboardingBackground variant="dark">
        <div style={{ textAlign: "center", color: "#fff" }}>
          <div style={{ fontSize: FS["7xl"], marginBottom: 12 }}>⚡</div>
          <div style={{ fontFamily: FONT.display, fontSize: FS["2xl"], fontWeight: FW.bold, marginBottom: 6 }}>Reprise de ton inscription…</div>
          <div style={{ fontSize: FS.base, opacity: 0.7 }}>Ça prend quelques secondes</div>
        </div>
      </OnboardingBackground>
    );
  }

  /* ───────── Questions post-signup (2026-10-05) ───────── */
  if (obFinishing) {
    return (
      <OnboardingBackground variant="light" center>
        <div style={{ textAlign: "center", color: CLR.ink }}>
          <div style={{ fontSize: FS["7xl"], marginBottom: 12 }}>⚡</div>
          <div style={{ fontFamily: FONT.display, fontSize: FS["2xl"], fontWeight: FW.bold, marginBottom: 6 }}>
            {(obHas === "later" && !hasClaimedProgram) || elite ? "Ouverture de ton espace…" : "Préparation de ton programme…"}
          </div>
          <div style={{ fontSize: FS.base, opacity: 0.7 }}>Ça prend quelques secondes</div>
          {obHas === "generate" && !hasClaimedProgram && !elite && <div style={{ maxWidth: 420, margin: "0 auto" }}>{obRecapCard("Ton programme")}</div>}
        </div>
      </OnboardingBackground>
    );
  }
  /* ───────── Onboarding vécu (sportif) ───────── */
  if (vecuPath && currentStep === "value_intro") {
    /* « Espace coach » / « Espace sportif » (18/11, Gildas) : bascule de voix sur place, l'URL prend ?role=, la Trame
       repart du début. Le rôle déjà connu (?role=) ne saute plus la Trame : elle est dite dans sa voix. */
    const pickRole = (r: Role) => {
      setRole(r); setRoleChosen(true); setVcPicked(false); posthog.setPersonProperties({ role: r });
      posthog.capture("onboarding_role_switched", { role: r, surface: "trame" });
      try { const u = new URL(window.location.href); u.searchParams.set("role", r); window.history.replaceState(null, "", u.toString()); } catch { /* ignore */ }
    };
    const claimedShort = hasClaimedProgram && claimedProgramName ? claimedProgramName.split(/\s[—–-]\s/)[0].trim() : "";
    const kicker = vecuInvited ? (coachInviteName ? `Invitation de ${coachInviteName}` : "Invitation de ton coach")
      : role === "coach" && claimedAthleteName ? `${claimedAthleteName} t'attend`
      : oTestKey && O_TEST_KICKER[oTestKey] ? `Ton résultat ${O_TEST_KICKER[oTestKey]} est gardé`
      : claimedShort ? `Ton programme : ${claimedShort}` : null;
    return (
      <VecuPresignup key={role} coach={role === "coach"} picked={vcPicked} onPick={pickRole} onRepick={() => setVcPicked(false)}
        kicker={kicker} lockRole={vecuInvited} session={hasClaimedProgram ? trameSessionFrom(wizardTemplate) : null} orb={tour && !vecuInvited && role !== "coach" && !hasClaimedProgram}
        onGoogle={() => { setRoleChosen(true); handleGoogleRegister(); }}
        onApple={nativeShell && !isAndroidApp() ? () => { setRoleChosen(true); handleAppleRegister(); } : undefined}
        onEmail={() => { setRoleChosen(true); posthog.setPersonProperties({ role }); next(); }}
        busy={saving} error={error} onStep={k => posthog.capture("onboarding_trame_step", { step: k })} />
    );
  }
  if (vecuPath && currentStep === "account" && !emailSent && tour && path.includes("ob_prog")) {
    /* Visite (09/12, Gildas) : par email, le prénom puis l'email dans le fil ; Google / Apple donnent le prénom. */
    const emailOk = EMAIL_RE.test(email.trim());
    const toEmail = () => { if (name.trim().length < 1) return; setFeedPulse(x => x + 1); setFeedAcct("email"); };
    const submit = () => { if (!emailOk || saving) return; setFeedPulse(x => x + 1); void handleFinish(); };
    const acctBack = feedAcct === "email" ? () => setFeedAcct("name") : canGoBack ? goBack : undefined;
    return feedAcct === "name" ? (
      <TourFeed past={[]} q="Ton prénom ?" say={null} onBack={acctBack} progress={[0.04, 0, 0]} pulse={feedPulse}
        cta={<Pill disabled={name.trim().length < 1} onClick={toEmail}>C&apos;est moi</Pill>}>
        <FeedInput value={name} onChange={setName} onEnter={toEmail} placeholder="Ton prénom" autoComplete="given-name" />
      </TourFeed>
    ) : (
      <TourFeed past={[{ q: "Ton prénom ?", a: name.trim() }]} q="Et ton email ?" say={null} onBack={acctBack} progress={[0.08, 0, 0]} pulse={feedPulse}
        cta={<Pill disabled={!emailOk || saving} onClick={submit}>{saving ? "Un instant…" : "Créer mon compte"}</Pill>}>
        <FeedInput value={email} onChange={setEmail} onEnter={submit} placeholder="ton@email.com" type="email" autoComplete="email" />
        {error && <div style={{ marginTop: 10, fontSize: FS.base, color: CLR.dangerPale, textAlign: "center" }}>{error}</div>}
      </TourFeed>
    );
  }
  if (vecuPath && currentStep === "account" && !emailSent) {
    return (
      <VecuAccount name={name} email={email} setName={setName} setEmail={setEmail} onSubmit={handleFinish} onBack={canGoBack ? goBack : undefined}
        saving={saving} error={error} valid={name.trim().length > 0 && EMAIL_RE.test(email.trim())}
        sub={vecuInvited && coachPaying ? `Ton accès est offert par ${coachInviteName ?? "ton coach"}.` : undefined} />
    );
  }
  /* 18/11 : le parcours vécu est le même dans les apps iOS / Android, paiement compris (achat intégré dans PayScreen). */
  if (vecuPath && currentStep.startsWith("ob_")) {
    const post = path.slice(path.indexOf("account") + 1);
    const k = post.indexOf(currentStep);
    const prev = k > 0 ? post[k - 1] : null;
    const back = prev ? () => { vcReactOn.current = false; setVcReact(null); setVcReactNode(null); setStepIdx(path.indexOf(prev)); } : undefined;
    const THEMES: StepId[][] = [["ob_sport", "ob_count", "ob_goal", "ob_weak", "ob_days", "ob_freq", "ob_stag", "ob_know", "ob_habits", "ob_health"], ["ob_fact", "ob_sess", "ob_note"], ["ob_avap", "ob_path", "ob_trial"]] /* ob_note / ob_avap hors parcours depuis le 17/11, gardés pour la frise si on les remet */;
    /* Visite des 3 onglets : la douleur, puis l'app (Objectifs, Programme, Aujourd'hui), puis l'offre. */
    const TOUR_THEMES: StepId[][] = [["ob_sport", "ob_days", "ob_weak", "ob_stag"], ["ob_goal", "ob_traj", "ob_prog", "ob_health", "ob_habits"], ["ob_sess", "ob_avap", "ob_insight", "ob_hour", "ob_pay"]];
    const themeSteps = (tour && path.includes("ob_prog") ? TOUR_THEMES : THEMES).map(t => post.filter(st => t.includes(st)));
    const cur = themeSteps.findIndex(t => t.includes(currentStep));
    const progress = themeSteps.map((t, j) => j < cur ? 1 : j > cur ? 0 : (t.indexOf(currentStep) + 1) / Math.max(1, t.length)) as [number, number, number];
    const sportValue = obChosenSport() || sport;
    const fam = sportFamily(sportValue);
    const photo = sportCover(obSport || (obCustom?.status === "matched" ? findCatalogEntry(obCustom.sportLabel)?.value : null)) ?? claimedCover ?? DEFAULT_ONBOARDING_COVER;
    /* Réaction : posée sur la photo jusqu'au tap « Touche pour continuer ». */
    const react = (text: string, node?: React.ReactNode) => {
      if (vcReactOn.current) return;
      vcReactOn.current = true;
      setVcReact(text); setVcReactNode(node ?? null);
    };
    const skipReact = () => {
      if (!vcReactOn.current) return;
      vcReactOn.current = false; setVcReact(null); setVcReactNode(null); obAdvance();
    };
    /* Réaction en direct (20/11) : chaque tap la remplace, « Continuer » passe à la suite. */
    const liveReact = (text: string | null, node?: React.ReactNode) => { setVcReact(text); setVcReactNode(text ? node ?? null : null); };
    const liveNext = () => { vcReactOn.current = false; setVcReact(null); setVcReactNode(null); obAdvance(); };
    const firstName = name.trim().split(/\s+/)[0] ?? "";
    const factInput = {
      freq: vcDays.length || obFreq || (wizardTemplate ? Math.max(2, Object.values(wizardTemplate.weeks[0] ?? {}).filter(x => (x as unknown[]).length > 0).length) : 3),
      stagMonths: obStag, habits: obHabits, behaviors: obBeh, fam, goal: vecuGoalPhrase(obGoal, fam),
    };
    /* ── Parcours vécu coach (18/11) : parallèle du sportif, primitive = le radar, douleur = l'impuissance. ── */
    if (role === "coach") {
      const nCount = COUNT_OPTIONS.find(c => c.value === obCount)?.n ?? 10;
      const uid = userId || newUserId;
      if (currentStep === "ob_sport") {
        /* Plusieurs sports (18/11, Gildas : préparateurs et clubs multi-disciplines). Le programme du sportif démo se
           génère sur le premier. */
        const toggleSport = (v: string) => setVcSports(prev => prev.includes(v) ? prev.filter(x => x !== v) : [...prev, v]);
        const sportNext = () => { setObSport(vcSports[0] ?? obSport); posthog.capture("onboarding_sports_answered", { count: vcSports.length }); liveNext(); };
        const sportBody = (
              <div style={{ marginTop: 14 }}>
                <SportStepBody dark value={vcSports[vcSports.length - 1] ?? ""} customLabel={obCustom && obCustom.status !== "failed" ? obCustom.sportLabel : null}
                  analyzing={obAnalyzing} analysisFailed={obCustom?.status === "failed"}
                  onSelect={v => {
                    setObCustom(null); setObWeak([]);
                    const next = vcSports.includes(v) ? vcSports.filter(x => x !== v) : [...vcSports, v];
                    toggleSport(v);
                    /* Réaction en direct (20/11) : comme le sportif. */
                    liveReact(next.length ? (next.length > 1 ? `${next.length} sports, autant de façons de fatiguer. Leurs séances, elles, sont écrites d'avance.` : "Leur forme varie d'un jour à l'autre. Tes séances, elles, sont écrites d'avance.") : null);
                  }}
                  onAnalyze={tx => { obAnalyzeSport(tx); }} />
                {vcSports.length > 0 && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 12 }}>
                    {vcSports.map(v => (
                      <button key={v} type="button" onClick={() => toggleSport(v)} style={{ border: `1.5px solid ${alpha(CLR.accentPale, 0.6)}`, background: alpha(CLR.accentStrong, 0.22), color: "#fff", borderRadius: RADIUS.pill, padding: "6px 10px", fontSize: FS.base, fontWeight: FW.heavy, cursor: "pointer", fontFamily: "inherit" }}>
                        {catalogEntry(v)?.label ?? v} ×
                      </button>
                    ))}
                  </div>
                )}
              </div>
        );
        /* Visite (09/12) : le gabarit commun des questions, la réaction s'écrit sous le titre. */
        if (tour && path.includes("ob_prog")) return (
          <TourQuestion kicker="Ton sport" title="Tu entraînes quel sport ?" sub="Plusieurs choix possibles." say={vcReact}
            canNext={vcSports.length > 0} onNext={sportNext} onBack={back} progress={progress}>{sportBody}</TourQuestion>
        );
        return (
          <QuestionScreen photo={photo} onBack={back} progress={progress} title="Tu entraînes quel sport ?" sub="Plusieurs choix possibles." reaction={vcReact}
            onContinue={sportNext} body={sportBody} />
        );
      }
      if (currentStep === "ob_count") {
        return (
          <QuestionScreen photo={photo} onBack={back} progress={progress} title="Combien de sportifs suis-tu ?" reaction={vcReact} onContinue={liveNext}
            options={COUNT_OPTIONS.map(c => ({ key: c.value, label: c.value === "30+" ? "Plus de 30 sportifs" : c.label, on: obCount === c.value,
              onPick: () => { setObCount(c.value); posthog.capture("onboarding_count_answered", { answer: c.value }); posthog.setPersonProperties({ team_size: c.value });
                liveReact(c.n <= 5 ? "Un petit groupe. Chaque sportif compte, chaque mauvais jour aussi." : c.n <= 15 ? "Une dizaine de sportifs. Impossible de deviner la forme de chacun à l'œil." : `${c.label} sportifs. Leur forme varie chaque jour, tes séances non.`); } }))} />
        );
      }
      if (currentStep === "ob_goal") {
        return (
          <QuestionScreen photo={photo} onBack={back} progress={progress} title="Leur prochain objectif" reaction={vcReact} onReactTap={skipReact}
            /* Voix coach (18/11) : « ma capacité » → « leur capacité », « sans te griller » → « sans les griller ». */
            options={goalOptionsFor(sportValue, fam).map(g => ({ key: g.value, icon: g.icon, on: obGoal === g.value,
              label: g.label.replace(/\bma\b/g, "leur").replace(/\bmes\b/g, "leurs").replace(/\bmon\b/g, "leur"),
              hint: g.hint?.replace(/\bte\b/g, "les").replace(/\bton\b/g, "leur").replace(/\btes\b/g, "leurs").replace(/\bta\b/g, "leur"),
              onPick: () => { setObGoal(g.value); react(coachGoalReaction(g.value, fam)); } }))} />
        );
      }
      if (currentStep === "ob_know") {
        if (vcKnow) return <CoachBlindScreen count={nCount} know={vcKnow} onBack={() => setVcKnow(null)} onNext={() => obAdvance()} progress={progress} />;
        return (
          <QuestionScreen photo={photo} onBack={back} progress={progress} title="Comment tu sais qu'un sportif est fatigué ?" reaction={null}
            options={[["says", "Il me le dit"], ["warmup", "Je le vois à l'échauffement"], ["after", "Je l'apprends après la séance"], ["unknown", "Je ne le sais pas"]].map(([k, l]) => ({ key: k, label: l, on: vcKnow === k,
              onPick: () => { setVcKnow(k); posthog.capture("onboarding_know_answered", { answer: k }); } }))} />
        );
      }
      if (currentStep === "ob_habits") {
        return <CoachHabitsScreen behaviors={obBeh} setBehaviors={setObBeh} onBack={() => back?.()} progress={progress}
          onDone={() => { posthog.capture("onboarding_habits_done", { behaviors: obBeh.length, role: "coach" }); obAdvance(); }} />;
      }
      if (currentStep === "ob_fact") return <CoachFactScreen count={nCount} behaviors={obBeh} onBack={() => back?.()} onNext={() => obAdvance()} progress={progress} cta="Améliorer mes séances" />;
      if (currentStep === "ob_sess") {
        /* La séance de Thomas : la plus chargée de la semaine 1 du programme généré, sinon la séance dure de la banque. */
        const pool: VecuSession[] = vcBuilt?.weeks[0]
          ? Object.values(vcBuilt.weeks[0] as Record<string, SessionTemplate[]>).flat().filter(x => x.type !== "test")
              .map(x => ({ name: x.name.split(" — ")[0], lines: (x.notes ?? "").split("\n").map(l => l.trim()).filter(Boolean).map(demoLoads), planned: x.target_difficulty ?? 6 }))
          : [];
        const sp = obChosenSport();
        const bank = sp ? plannedSession(sp, "hard") : null;
        const kg = (s: VecuSession) => s.lines.filter(l => /\bkg\b|@\s*\d+\s*%/.test(l)).length;
        const ses = pool.sort((a, b) => kg(b) - kg(a) || b.planned - a.planned)[0]
          ?? (bank && !/^Séance du jour/.test(bank.name) ? { name: bank.name, lines: bank.notes.split("\n").filter(Boolean).map(demoLoads), planned: PLANNED_RPE.hard } : null)
          ?? { name: "Force bas du corps", lines: ["Squat — 5×5 100 kg", "Soulevé de terre roumain — 4×8 90 kg", "Fentes bulgares — 3×10 2x20 kg"], planned: 7 };
        /* L'anneau sur Thomas (18/11, Gildas : le radar est déjà passé sur « Ce qui revient dans ton groupe ») : forme basse,
           nuit courte et courbatures, la décision allège sa séance ; même écran que le déclic sportif. */
        const thomasScore = 35, thomasHabits = { sleep: 3, stress: 7, recovery: 3 };
        const tPct = computeAutoregSuggestion(thomasScore, ses.planned, syntheticBaselineFor(thomasScore))?.reco ?? -10;
        return <SessScreen sessions={[ses]} score={thomasScore} habits={thomasHabits} behaviors={[]} coachFor="Thomas" fam={factInput.fam}
          message={coachMessage("Thomas", ses.lines, tPct)} progress={progress} onBack={() => back?.()} onNext={() => obAdvance()} />;
      }
      if (currentStep === "ob_path") return <CoachPathScreen first={firstName} count={nCount} onBack={() => back?.()} onNext={() => obAdvance()} progress={progress} />;
      if (currentStep === "ob_trial") {
        const save = (days: 2 | 3) => supabase.auth.updateUser({ data: { trial_reminder_days: days } }).then(({ error: e }) => { if (e) console.error("[vecu] rappel", e.message); });
        return <TrialScreen coach onBack={() => back?.()} progress={progress}
          onEnable={days => {
            void save(days);
            if (notificationSupport()) enableNotifications(obNotifHour).catch(() => false).then(ok => posthog.capture("notif_prompt_enabled", { role, ok, surface: "onboarding_trial", days }));
            obAdvance();
          }} />;
      }
      if (currentStep === "ob_pay") {
        const toInvite = () => obAdvance();
        if (obPayStage === "paywall") {
          return (
            <OnboardingBackground variant="dark">
              <PaywallModal mode="coach" allowDismiss initialBilling={obBilling} onClose={() => setObPayStage("priming")}
                onSuccess={() => { posthog.capture("onboarding_pay_purchased", { role: "coach" }); toInvite(); }} />
            </OnboardingBackground>
          );
        }
        return (
          <>
            <CoachPayScreen first={firstName} goal={factInput.goal} count={nCount} billing={obBilling} setBilling={setObBilling}
              onView={() => posthog.capture("paywall_priming_viewed", { plan: "coach", source: "onboarding_vecu", platform: isNativeApp() ? (isAndroidApp() ? "android" : "ios") : "web" })}
              native={isNativeApp() ? <NativePurchasePanel key={obBilling} mode="coach" billing={obBilling} ctaLabel="Démarrer mon essai gratuit"
                onSuccess={() => { posthog.capture("onboarding_pay_purchased", { role: "coach", method: "store" }); toInvite(); }} /> : undefined}
              onPay={() => setObPayStage("paywall")}
              onClose={() => {
                if (exitFeedbackDue()) { markExitFeedbackSeen(); posthog.capture("paywall_exit_feedback_viewed", { plan: "coach", source: "onboarding_vecu" }); setVcExit(true); return; }
                posthog.capture("onboarding_pay_free", { role: "coach" }); toInvite();
              }} />
            {vcExit && (
              <ExitFeedback mode="coach" name={name} source="onboarding_vecu"
                onResume={() => setVcExit(false)}
                onMonthly={() => { setObBilling("monthly"); setVcExit(false); if (!isNativeApp()) setObPayStage("paywall"); }}
                onLeave={() => { setVcExit(false); posthog.capture("onboarding_pay_free", { role: "coach" }); toInvite(); }} />
            )}
          </>
        );
      }
      if (currentStep === "ob_invite") {
        /* Après le paiement, payé ou non (18/11) : sans sportif, l'essai coach ne montre rien. */
        if (uid && !obInviteCode) void ensureInviteCode(uid);
        const finishCoach = () => { if (uid) finishOnboarding(uid); };
        const hasEmail = obInvites.some(r => r.email.trim());
        return (
          <VecuFrame glow center sheet={
            <Sheet title="Invite tes sportifs" sub="Gratuit pour eux. Le lien est prêt, à envoyer sur votre groupe.">
              <div style={{ marginTop: 12 }}><InviteForm inviteCode={obInviteCode} invites={obInvites} setInvites={setObInvites} error={obError} readyMessage /></div>
              <div style={{ marginTop: 14 }}>
                <Pill light disabled={obInviteBusy} onClick={async () => {
                  if (!hasEmail) { posthog.capture("onboarding_invite_skipped", { surface: "vecu" }); finishCoach(); return; }
                  setObInviteBusy(true); setObError(null);
                  const failed = await sendObInvites();
                  setObInviteBusy(false);
                  if (failed.length) { setObError(`Invitation non envoyée à ${failed.join(", ")}. Vérifie l'adresse et réessaie.`); return; }
                  setObInvitesSent(true); finishCoach();
                }}>{obInviteBusy ? "Envoi…" : hasEmail ? "Envoyer les invitations" : "Plus tard"}</Pill>
              </div>
            </Sheet>
          }>
            <div style={{ textAlign: "center" }}>
              <div style={{ ...TYPE.eyebrow, color: CLR.accentPale }}>Ton essai est actif</div>
              <h2 style={{ fontFamily: FONT.display, fontSize: FS["5xl"], fontWeight: FW.heavy, letterSpacing: LS.tighter, lineHeight: 1.12, margin: "8px 0 0" }}>Invite ton premier sportif.<br /><em style={{ fontStyle: "normal", color: CLR.accentLight }}>Son point forme arrive demain.</em></h2>
            </div>
          </VecuFrame>
        );
      }
    }
    /* ── Visite des 3 onglets (06/12/2026, TourSteps.tsx) ── */
    /* « Demain, on se retrouve à quelle heure ? » (11/12, Gildas) : remplace le rappel d'essai dans le parcours sportif.
       Le rappel n'avait qu'un bouton : 13 sportifs web sur 24 s'y arrêtaient sans cliquer (PostHog, 20/11 → 11/12).
       Ici, chaque réponse fait avancer et engage pour demain. */
    if (currentStep === "ob_hour") {
      return <HourTourScreen hour={tourHour} notif={tour && path.includes("ob_prog")} sport={obChosenSport() || sport} onBack={back} progress={progress}
        onSkip={tour && path.includes("ob_prog") ? () => { posthog.capture("onboarding_hour_skipped", { role }); obAdvance(); } : undefined}
        onHour={h => {
          setTourHour(h); setObNotifHour(h); posthog.capture("onboarding_hour_answered", { hour: h });
          /* 14/12 : l'heure est choisie et la permission demandée ici ; la bannière « Me prévenir » de l'Accueil ne la
             redemande pas (même clé que NotificationPrompt, 14 jours). */
          try { const uid = userId || newUserId; if (uid) localStorage.setItem(`tpc_notif_prompt_${uid}`, String(Date.now())); } catch { /* stockage bloqué */ }
          /* L'heure choisie déclenche la demande d'autorisation des notifications (06/12, Gildas), dans le geste. */
          /* Sans l'attendre (07/12 : la promesse ne se résout pas toujours, l'écran restait bloqué). */
          if (notificationSupport() === "native" || notificationSupport() === "web") {
            enableNotifications(h).catch(() => false).then(ok => posthog.capture("notif_prompt_enabled", { role, ok, surface: "onboarding_hour" }));
          }
          window.setTimeout(() => obAdvance(), 420);
        }} />;
    }
    if (tour && path.includes("ob_prog")) {
      const today = localTodayStr();
      const stagJ = STAG_OPTIONS.findIndex(o => o.months === obStag);
      /* Objectif posé = un vrai objectif de l'onglet Objectifs (table 049), échéance = date du test. */
      const saveObjective = async (id: string, deadline: string) => {
        const uid = userId || newUserId;
        if (!uid) return;
        const { error: delErr } = await supabase.from("objectives").delete().eq("user_id", uid).eq("objective_id", id);
        if (delErr) console.error("[tour] objectif (nettoyage)", delErr.message);
        const { error } = await supabase.from("objectives").insert({ user_id: uid, objective_id: id, start_date: today, deadline });
        if (error) console.error("[tour] objectif", error.message);
      };
      /* ── Fil de conversation (09/12, POC hf-chat ; 10/12 façon Opal) : accueil, sport, pour quoi, jours, depuis quand.
         Chaque échange = la question, sa réponse (en vert), la réaction. Questions et réponses = celles de la prod. ── */
      const fn = name.trim().split(/\s+/)[0] ?? "";
      /* /p/ (11/12 soir, Gildas) : honnête, le programme claimé est rangé, la version sur mesure se construit sur ses réponses. */
      const claimShort = hasClaimedProgram && claimedProgramName ? claimedProgramName.split(/\s[—–-]\s/)[0].trim() : "";
      const hello = claimShort
        ? `Reçu${fn ? `, ${fn}` : ""}. Ton ${claimShort.replace(/^Programme\b/, "programme")} est dans ta bibliothèque. Quatre questions, et on te construit une version sur mesure : ton sport, tes jours, ta forme.`
        : `Reçu${fn ? `, ${fn}` : ""}. Quatre questions, puis on construit ton entraînement.`;
      const aims = goalOptionsFor(sportValue, fam);
      const goalOpt = aims.find(g => g.value === obGoal);
      const deadlineWords = obDeadline ? new Date(`${obDeadline}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "long" }) : "";
      const nD = vcDays.length;
      const daysSay = nD ? `${nD} séance${nD > 1 ? "s" : ""} par semaine, c'est ${nD * 52} séances par an. ${daysReaction(vcDays) ?? ""}`.trim() : "";
      const sj0 = STAG_OPTIONS.findIndex(o => o.months === obStag);
      const FEED: { id: StepId; q: string; a: string; say: string }[] = [
        { id: "ob_sport", q: "Tu t'entraînes à quoi ?", a: obSportLabel() || (catalogEntry(sportValue)?.label ?? ""), say: sportValue ? sportReaction(obSportLabel() || sportValue, fam) : "" },
        { id: "ob_weak", q: "Tu t'entraînes pour quoi ?", a: goalOpt ? (obGoal === "competition" && deadlineWords ? `${goalOpt.label}, le ${deadlineWords}` : goalOpt.label) : "", say: obGoal ? goalReaction(obGoal, fam) : "" },
        { id: "ob_days", q: "Tes jours d'entraînement ?", a: vcDays.map(k => WEEK_DAY_LABELS[k]).join(", "), say: daysSay },
        { id: "ob_stag", q: "Tes perfs n'ont pas bougé depuis quand ?", a: sj0 >= 0 ? STAG_OPTIONS[sj0].label : "", say: sj0 >= 0 ? STAG_REACTIONS[sj0] : "" },
      ];
      const fk = FEED.findIndex(f => f.id === currentStep);
      if (fk >= 0 && !(currentStep === "ob_stag" && vcEffort)) {
        const past: FeedPast[] = [{ q: "", say: hello }, ...FEED.slice(0, fk)];
        const answer = (t: string) => { setFeedPulse(x => x + 1); setVcReact(t); };
        const feedNext = () => { setVcReact(null); vcReactOn.current = false; obAdvance(); };
        const cur = FEED[fk];
        const common = { progress, pulse: feedPulse, onBack: back, say: vcReact, a: vcReact != null ? cur.a : null };
        if (currentStep === "ob_sport" && !tourHello) {
          return <TourFeed {...common} a={null} past={[]} q="" say={hello} onSaid={() => setTourHello(true)} />;
        }
        if (currentStep === "ob_sport") {
          const custom = obCustom && obCustom.status !== "failed" ? obCustom : null;
          const pickTourSport = (v: string) => { setObSport(v); setObCustom(null); setObWeak([]); setObGoal(null); posthog.capture("onboarding_sport_answered", { sport: v, surface: "tour" }); answer(sportReaction(catalogEntry(v)?.label ?? v, sportFamily(v))); };
          return (
            <TourFeed {...common} past={[{ q: "", say: hello }]} q={cur.q} onSaid={feedNext}
              cta={custom ? <Pill onClick={() => answer(sportReaction(custom.sportLabel, fam))}>C&apos;est mon sport</Pill> : undefined}>
              {/* Le sélecteur de sports de la prod (celui du générateur), dans le fil. */}
              <div style={{ maxHeight: "46dvh", overflowY: "auto" }}>
                <SportStepBody dark value={obSport} customLabel={custom ? custom.sportLabel : null}
                  analyzing={obAnalyzing} analysisFailed={obCustom?.status === "failed"}
                  onSelect={v => pickTourSport(v)} onAnalyze={t => { obAnalyzeSport(t); }} />
              </div>
            </TourFeed>
          );
        }
        if (currentStep === "ob_weak") {
          /* Comme la prod : « Préparer une échéance » demande sa date (la durée du programme se cale dessus). */
          const comp = obGoal === "competition";
          const pickGoal = (g: ObGoal) => { setObGoal(g); posthog.capture("onboarding_goal_answered", { goal: g, surface: "tour_feed" }); if (g !== "competition") answer(goalReaction(g, fam)); };
          return (
            <TourFeed {...common} past={past} q={cur.q} onSaid={feedNext}
              cta={comp ? <Pill disabled={!obDeadline} onClick={() => answer(goalReaction("competition", fam))}>C&apos;est ma date</Pill> : undefined}>
              <div style={{ display: "grid", gap: 10 }}>
                {aims.map(g => <DarkOption key={g.value} icon={g.icon} hint={g.hint} on={obGoal === g.value} onClick={() => pickGoal(g.value)}>{g.label}</DarkOption>)}
                {comp && <DeadlineField value={obDeadline} onChange={setObDeadline} />}
              </div>
            </TourFeed>
          );
        }
        if (currentStep === "ob_days") {
          const toggle = (k: number) => setVcDays(d => d.includes(k) ? d.filter(x => x !== k) : [...d, k].sort((a, b) => a - b));
          return (
            <TourFeed {...common} past={past} q={cur.q} onSaid={feedNext} sayIllus={<DaysBand days={vcDays} />}
              cta={<Pill disabled={!nD} onClick={() => { posthog.capture("onboarding_days_answered", { count: nD }); answer(daysSay); }}>C&apos;est ma semaine</Pill>}>
              <DayPills days={vcDays} onToggle={toggle} />
            </TourFeed>
          );
        }
        return (
          <TourFeed {...common} past={past} q={cur.q} onSaid={() => { setVcReact(null); setVcEffort(true); }}>
            <div style={{ display: "grid", gap: 10 }}>
              {STAG_OPTIONS.map((o, k) => <DarkOption key={o.months} icon={["📈", "⏳", "📉", "🧱"][k]} on={obStag === o.months}
                onClick={() => { setObStag(o.months); posthog.capture("onboarding_stag_answered", { months: o.months, surface: "tour" }); answer(STAG_REACTIONS[k]); }}>{o.label}</DarkOption>)}
            </div>
          </TourFeed>
        );
      }
      const objStage = currentStep === "ob_stag" ? "effort" : currentStep === "ob_goal" ? (goalTraj ? "traj" : "goal") : currentStep === "ob_date" ? "date" : currentStep === "ob_traj" ? "traj" : null;
      if (currentStep === "ob_stag" && !vcEffort) {
        /* 09/12 : gabarit commun ; son choix dessine la courbe qui plafonne et la réaction s'écrit, puis « Continuer »
           mène au résultat (ses heures). */
        const sj = STAG_OPTIONS.findIndex(o => o.months === obStag);
        return (
          <TourQuestion cta="Voir où j'en suis" kicker="Ta progression" title="Tes perfs n'ont pas bougé depuis quand ?" sub="Un seul choix." say={sj >= 0 ? STAG_REACTIONS[sj] : null}
            illus={sj >= 0 ? <div key={sj} className="vc-rise" style={{ width: "100%" }}><PlateauIllus months={obStag || null} /></div> : null}
            canNext={sj >= 0} onNext={() => setVcEffort(true)} onBack={back} progress={progress}>
            <div style={{ display: "grid", gap: 10 }}>
              {STAG_OPTIONS.map((o, k) => <DarkOption key={o.months} icon={["📈", "⏳", "📉", "🧱"][k]} on={obStag === o.months} onClick={() => setObStag(o.months)}>{o.label}</DarkOption>)}
            </div>
          </TourQuestion>
        );
      }
      if (currentStep === "ob_traj" && tourGen) {
        /* Génération (08/12) : le vrai générateur tourne (sport, jours) pendant que ses étapes s'écrivent. */
        const n = vcDays.length || factInput.freq || 3;
        const spl = catalogEntry(sportValue)?.label ?? obSportLabel();
        return <TourGenerating progress={progress} wait={tourBuildRef.current}
          steps={[spl ? `Ton sport : ${spl.toLowerCase()}` : "Ton sport", `Répartition sur tes ${n} jours`, "Acclimatation dès cette semaine"]}
          onDone={() => { setTourGen(false); obAdvance(); }} />;
      }
      if (objStage) {
        /* 11/12 soir (Gildas) : /p/ = les objectifs du programme claimé d'abord (ses séances de test) ; /o/ = le test qu'il
           vient de faire, avec son résultat. Puis les tests de son sport. Rien de présélectionné. */
        const claimLines = hasClaimedProgram && wizardTemplate
          ? Array.from(new Set(wizardTemplate.weeks.flatMap(w => Object.values(w).flat() as SessionTemplate[]).filter(x => x.type === "test")
              .flatMap(x => (x.notes ?? "").split("\n")).map(l => l.split(" — ")[0].trim()).filter(Boolean)))
          : [];
        const claimMetrics: MetricKey[] = Array.from(new Set(claimLines.map(metricOfName).filter((m): m is MetricKey => !!m)));
        const oVals = oTestKey ? pendingOTestValues() : null;
        const oMetrics = oVals ? (Object.keys(oVals) as MetricKey[]) : [];
        const oText = (m: MetricKey) => oVals?.[m] != null ? fmtValue(oVals[m]!, METRIC_DISPLAY[m].unit).trim() : null;
        const baseP = goalMetric(obChosenSport() || sportValue, obGoal) ?? weaknessMetric(obChosenSport() || sportValue, obWeak[0]);
        const prioList = [...oMetrics, ...claimMetrics, ...(baseP ? [baseP] : [])];
        const pickedM = tourObjective ? tourObjective.replace(/^metric:/, "") as MetricKey : null;
        return <ObjectivesTourScreen stage={objStage} today={today} sportWord={(obSportLabel() || "sport").toLowerCase()}
          hours={effortHours(factInput.freq, obStag ?? 0, fam)} stagLabel={obStag ? stagPeriod(obStag) : null} reaction={STAG_REACTIONS[Math.max(0, stagJ)]}
          sport={sportValue || (typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("dbgsport") : null)} sexe={null} poidsKg={null} freq={factInput.freq} days={vcDays} goal={tourObjective} date={tourWeeks ? obDeadline || null : null} progress={progress}
          onBack={currentStep === "ob_stag" ? () => setVcEffort(false) : currentStep === "ob_goal" && goalTraj ? () => setGoalTraj(false) : back}
          priority={prioList.length ? prioList : null}
          priorityTag={goalMetric(obChosenSport() || sportValue, obGoal) ? "Ta priorité" : undefined}
          priorityTagFor={m => oText(m) ? `Ton résultat : ${oText(m)}` : claimMetrics.includes(m) ? "Ton programme" : undefined}
          priorityNames={claimLines.length ? { names: claimLines.filter(l => !metricOfName(l)), tag: "Ton programme" } : undefined}
          startValue={pickedM ? oText(pickedM) : null}
          onSkipGoal={() => { setTourObjective(null); posthog.capture("onboarding_goal_answered", { goal: "skip", surface: "tour" }); setGoalTraj(true); }}
          onGoal={id => {
            /* Objectif sans date (08/12, Gildas) : le test tombe à la fin du programme (8 semaines après le lundi qui
               suit l'acclimatation), date modifiable dans l'app. */
            const d0 = new Date(`${today}T12:00:00`), dow = (d0.getDay() + 6) % 7;
            d0.setDate(d0.getDate() + (dow === 0 ? 0 : 7 - dow) + 8 * 7 - 1);
            const end = `${d0.getFullYear()}-${String(d0.getMonth() + 1).padStart(2, "0")}-${String(d0.getDate()).padStart(2, "0")}`;
            /* Échéance donnée dans le fil (« Préparer une échéance ») : le test tombe ce jour-là. */
            const dl = obGoal === "competition" && obDeadline ? obDeadline : end;
            /* 09/12 : l'objectif du fil (volume / intensité / un peu de tout) reste celui du générateur ; le test tombe à la
               fin du programme, pas besoin d'en faire une échéance. */
            setTourObjective(id); setObDeadline(dl); void saveObjective(id, dl);
            posthog.capture("onboarding_goal_answered", { goal: id, surface: "tour" }); setGoalTraj(true);
          }}
          onDate={(d, w) => {
            setTourWeeks(w); setObDeadline(d); if (tourObjective) void saveObjective(tourObjective, d); posthog.capture("onboarding_test_date_answered", { weeks: w });
            tourBuildRef.current = obBuildProgram({ deadline: d, focus: "competition" });
            tourBuildRef.current.then(b => { if (b) setVcBuilt(b.template); }).catch(() => null);
            setTourGen(true);
          }}
          onNext={() => {
            if (currentStep === "ob_stag") { posthog.capture("onboarding_effort_cta"); setVcEffort(false); }
            /* Trajectoire → génération de son programme (sans question de faiblesse depuis le 08/12, Gildas). */
            if (currentStep === "ob_traj" || (currentStep === "ob_goal" && goalTraj)) {
              /* POC hf-chat (09/12) : la construction se voit sur l'écran du Programme. */
              tourBuildRef.current = obBuildProgram();
              tourBuildRef.current.then(b => { if (b) setVcBuilt(b.template); }).catch(() => null);
              obAdvance();
              return;
            }
            obAdvance();
          }} />;
      }
      if (currentStep === "ob_prog") {
        return <ProgramTourScreen from={hasClaimedProgram && claimedProgramName ? claimedProgramName.split(/\s[—–-]\s/)[0].trim() : null} today={today} days={vcDays} sport={catalogEntry(sportValue)?.label ?? (obSportLabel() || "Ton sport")} template={vcBuilt} progress={progress}
          emoji={catalogEntry(sportValue)?.icon ?? "🏋️"} goal={tourObjective ? metricLabel(tourObjective.replace(/^metric:/, "") as MetricKey) : null} testDate={tourObjective ? obDeadline || null : null}
          wait={tourBuildRef.current} accent={aims.find(g => g.value === obGoal)?.label ?? null}
          onNext={() => obAdvance()} onBack={back} />;
      }
      if (currentStep === "ob_mini") {
        /* Le mini bilan clôt le point forme, comme dans l'app (06/12, Gildas), avant l'anneau de décision. */
        const answers = { sleep: obHabits.sleep ?? 3, stress: obHabits.stress ?? 3, recovery: obHabits.recovery ?? 3, motivation: obMotivation ?? 3, behaviors: obBeh };
        const slides = onboardingSlides({ date: today, score: obTodayScore ?? habitsScore(obHabits) ?? 60, answers, health: obHealthRows }, sportValue);
        return (
          <div style={{ position: "fixed", inset: 0, zIndex: 10, background: CLR.night }}>
            <MiniBilan slides={slides} title="POINT FORME" alt={false} onClose={() => obAdvance()} lastLabel="Voir ma séance" onLast={() => obAdvance()} />
          </div>
        );
      }
    }
    if (currentStep === "ob_sport") {
      const sportPick = (
        <SportStepBody dark value={obSport} customLabel={obCustom && obCustom.status !== "failed" ? obCustom.sportLabel : null}
          analyzing={obAnalyzing} analysisFailed={obCustom?.status === "failed"}
          onSelect={v => { setObSport(v); setObCustom(null); setObWeak([]); liveReact(sportReaction(catalogEntry(v)?.label ?? v, sportFamily(v))); }}
          onAnalyze={t => { obAnalyzeSport(t); }} />
      );
      /* Visite (09/12) : le gabarit commun des questions, la réaction s'écrit sous le titre. */
      if (tour && path.includes("ob_prog")) return (
        <TourQuestion cta="C'est mon sport" kicker="Ton sport" title="Tu t'entraînes à quoi ?" sub="Ton sport principal." say={vcReact}
          canNext={!!vcReact} onNext={liveNext} onBack={back} progress={progress}>{sportPick}</TourQuestion>
      );
      return (
        <QuestionScreen photo={photo} onBack={back} progress={progress} title="Tu t'entraînes à quoi ?" reaction={vcReact} onContinue={liveNext}
          body={<div style={{ marginTop: 14 }}>{sportPick}</div>} />
      );
    }
    if (currentStep === "ob_goal") {
      return (
        <QuestionScreen photo={photo} onBack={back} progress={progress} title="Ton prochain objectif" reaction={vcReact} reactionNode={vcReactNode} onContinue={liveNext} chips
          options={goalOptionsFor(sportValue, fam).map(g => ({ key: g.value, label: g.label, icon: g.icon, hint: g.hint, on: obGoal === g.value,
            onPick: () => { setObGoal(g.value); const t = goalReaction(g.value, fam); liveReact(t, <IllusReaction text={t}><GoalIllus goal={g.value} /></IllusReaction>); } }))} />
      );
    }
    if (currentStep === "ob_weak") {
      /* Un tap (règle des écrans de choix vécu) ; la clé sert à la séance de démo du déclic et au générateur. */
      const opts = obCustom?.status === "generated" ? obCustom.weaknessOptions : WEAKNESSES_BY_SPORT[weaknessKeyFor(obChosenSport() || sportValue)] ?? WEAKNESSES_BY_SPORT["Autre"] ?? [];
      if (tour && path.includes("ob_prog")) {
        const wl = opts.find(w => w.key === obWeak[0])?.label;
        return (
          <TourQuestion cta="C'est ma priorité" kicker="Ta priorité" title="Ton point à travailler en priorité" sub="Il oriente tes objectifs et ton programme."
            say={wl ? `${wl}. On l'ajoute à tes séances, dès la première.` : null} canNext={!!wl} onNext={() => obAdvance()} onBack={back} progress={progress}>
            <div style={{ display: "grid", gap: 10 }}>
              {opts.map(w => <DarkOption key={w.key} on={obWeak[0] === w.key} onClick={() => { setObWeak([w.key]); posthog.capture("onboarding_weak_answered", { weak: w.key }); }}>{w.label}</DarkOption>)}
            </div>
          </TourQuestion>
        );
      }
      return (
        <QuestionScreen photo={photo} onBack={back} progress={progress} title="Ton point à travailler en priorité" reaction={vcReact} onReactTap={skipReact}
          options={opts.map(w => ({ key: w.key, label: w.label, on: obWeak[0] === w.key,
            onPick: () => { setObWeak([w.key]); posthog.capture("onboarding_weak_answered", { weak: w.key }); react(`${w.label}. On l'ajoute à tes séances, dès la première.`); } }))} />
      );
    }
    if (currentStep === "ob_freq") {
      return (
        <QuestionScreen photo={photo} onBack={back} progress={progress} title="Combien de séances par semaine ?" reaction={vcReact} onReactTap={skipReact}
          options={FREQ_OPTIONS.map((o, j) => ({ key: String(o.value), label: o.label, on: obFreq === o.value, onPick: () => { setObFreq(o.value); react(FREQ_REACTIONS[j]); } }))} />
      );
    }
    if (currentStep === "ob_days") {
      /* Miroir en direct (20/11, Gildas : comme le POC) : chaque jour touché recalcule la semaine dure / légère. */
      const toggle = (k: number) => {
        const next = vcDays.includes(k) ? vcDays.filter(x => x !== k) : [...vcDays, k].sort((a, b) => a - b);
        setVcDays(next);
        if (!next.length) { liveReact(null); return; }
        const t = daysReaction(next);
        liveReact(t, <IllusReaction text={t}><DaysIllus days={next} /></IllusReaction>);
      };
      if (tour && path.includes("ob_prog")) return <DaysTourScreen days={vcDays} progress={progress} onBack={back}
        onToggle={k => setVcDays(vcDays.includes(k) ? vcDays.filter(x => x !== k) : [...vcDays, k].sort((a, b) => a - b))}
        onNext={() => { posthog.capture("onboarding_days_answered", { count: vcDays.length }); obAdvance(); }} />;
      return (
        <QuestionScreen photo={photo} onBack={back} progress={progress} title="Tes jours d'entraînement" reaction={vcReact} reactionNode={vcReactNode}
          onContinue={() => { posthog.capture("onboarding_days_answered", { count: vcDays.length }); liveNext(); }}
          chips noCheck options={WEEK_DAY_LABELS.map((d, k) => ({ key: d, label: d, on: vcDays.includes(k), onPick: () => toggle(k) }))} />
      );
    }
    if (currentStep === "ob_stag") {
      const j = STAG_OPTIONS.findIndex(o => o.months === obStag);
      if (vcEffort && j >= 0) {
        return (
          <EffortScreen hours={effortHours(factInput.freq, obStag ?? 0, fam)} stagMonths={obStag || null}
            sport={obSportLabel() || "sport"} insight={STAG_REACTIONS[j]} progress={progress}
            onBack={() => setVcEffort(false)}
            onNext={() => { posthog.capture("onboarding_effort_cta"); setVcEffort(false); obAdvance(); }} />
        );
      }
      return (
        <QuestionScreen photo={photo} onBack={back} progress={progress} title="Tes perfs n'ont pas bougé depuis quand ?" reaction={null}
          options={STAG_OPTIONS.map(o => ({ key: String(o.months), label: o.label, on: obStag === o.months, onPick: () => { setObStag(o.months); setVcEffort(true); } }))} />
      );
    }
    if (currentStep === "ob_habits") {
      /* v55 (20/11, Gildas) : le VRAI point forme du jour, le composant de l'app. « Qu'as-tu prévu aujourd'hui ? » d'abord
         (sauf programme partagé : la séance vient de son programme), il choisit la séance du déclic. Enregistré comme sur
         /today : il arrive sur l'Accueil avec son premier point forme fait. Ses réponses nourrissent le chiffre, les cartes
         et l'anneau du déclic. */
      const uidPf = userId || newUserId;
      const todayStr = localTodayStr();
      const keep = (d: { sleep: number; stress: number; recovery: number; motivation?: number; behaviors: string[]; score: number; plannedIntensity?: PlannedIntensity | null }) => {
        setObHabits({ sleep: d.sleep, stress: d.stress, recovery: d.recovery }); setObBeh(d.behaviors); setObMotivation(d.motivation ?? null);
        setObPlanned(d.plannedIntensity ?? null); setObTodayScore(d.score);
      };
      return (
        /* Le point forme a sa propre navigation : pas de frise ni de retour du parcours derrière (20/11, double nav). */
        <div style={{ position: "fixed", inset: 0, background: CLR.night }}>
          <WellnessModal date={todayStr} offline={!uidPf} skipResult required onBack={() => back?.()}
            onClose={() => back?.()}
            onSave={async data => {
              if (!uidPf) { keep(data); posthog.capture("onboarding_checkin_saved", { ok: false, role, surface: "vecu", offline: true }); obAdvance(); return; }
              /* La préparation (completeProfile) refuse d'écrire si un ressenti existe déjà : elle doit être finie avant. */
              await runPrepare(uidPf).catch(() => null);
              const { plannedIntensity: _p, ...w } = data;
              void _p;
              const payload = await withDeviceScore(supabase, uidPf, todayStr, w);
              const { data: saved, error } = await supabase.from("wellness_daily")
                .upsert({ user_id: uidPf, date: todayStr, ...payload }, { onConflict: "user_id,date" }).select().single();
              if (error) { console.error("[vecu] point forme", error); return false; }
              posthog.capture("onboarding_checkin_saved", { ok: true, role, surface: "vecu", planned: data.plannedIntensity ?? null });
              keep({ ...data, score: (saved as { score?: number } | null)?.score ?? payload.score });
              obAdvance();
            }} />
        </div>
      );
    }
    if (currentStep === "ob_health") {
      const connect = async () => {
        const uid = userId || newUserId;
        if (!uid) { obAdvance(); return; }
        setObHealthBusy(true);
        try {
          const { syncHealthData } = await import("@/lib/healthSync");
          const days = await syncHealthData(supabase, uid);
          posthog.capture("onboarding_health_connected", { days });
        } catch (e) {
          console.error("[vecu] santé", e);
          posthog.capture("onboarding_health_failed");
        } finally { setObHealthBusy(false); }
        obAdvance();
      };
      return <HealthScreen appName={healthAppName()} onConnect={connect} busy={obHealthBusy} progress={progress} onBack={() => back?.()}
        onSkip={() => { posthog.capture("onboarding_health_skipped"); obAdvance(); }} />;
    }
    /* v55 : après le déclic (20/11, Gildas : le point forme enchaîne sur la séance ajustée, puis ce qu'il dit de lui). */
    if (currentStep === "ob_fact") return <FactScreen input={factInput} onBack={() => back?.()} onNext={() => obAdvance()} progress={progress} cta="Améliorer mes séances" />;
    /* Feuille « l'app » (web) : APRÈS le paywall, qu'il ait payé ou non (17/11, Gildas : avant, elle faisait quitter le
       parcours vers le store avant l'offre). Le lien de connexion part par email au même moment. */
    const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
    const phone: "iphone" | "android" | null = /iPhone|iPad|iPod/.test(ua) ? "iphone" : /Android/.test(ua) && PLAY_STORE_URL ? "android" : null;
    const store = phone === "iphone"
      ? { storeHref: APP_STORE_URL, badgeSrc: "https://levplovrwwsqvswmolik.supabase.co/storage/v1/object/public/email-assets/emails/app-appstore-badge.png", badgeAlt: "Télécharger dans l'App Store", badgeH: 52 }
      : phone === "android" ? { storeHref: PLAY_STORE_URL, badgeSrc: "https://play.google.com/intl/en_us/badges/static/images/badges/fr_badge_web_generic.png", badgeAlt: "Disponible sur Google Play", badgeH: 76 } : {};
    const openAppSheet = () => {
      setVcAppSheet(true);
      posthog.capture("onboarding_ob_notif_viewed", { role, surface: "sheet_app_vecu" });
      (async () => {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user?.email) return;
        const { error: otpErr } = await supabase.auth.signInWithOtp({ email: user.email, options: { shouldCreateUser: false, emailRedirectTo: `${location.origin}/auth/callback` } });
        if (otpErr) console.error("[vecu] lien app", otpErr.message);
        posthog.capture("onboarding_app_link_sent", { ok: !otpErr, surface: "vecu" });
      })();
    };
    if (currentStep === "ob_sess") {
      /* Visite + /p/ : la séance vient de sa version sur mesure (assignée), pas du programme claimé. */
      const claimDemo = tour && path.includes("ob_prog") ? null : claimDemoAll;
      const sessions: VecuSession[] = claimDemo
        ? [{ name: claimDemo.name, lines: claimDemo.lines, planned: 7 }]
        : (() => {
            /* Séances de son sport (17/11) : la banque par sport du point forme (foot, rugby, tennis, natation…), ses
               4 niveaux du plus dur au plus léger (plusieurs cas dans le carrousel) ; repli sur la banque par catégorie. */
            const sp = obChosenSport();
            const bank = sp ? (["vhard", "hard", "mod", "easy"] as const).map(i => ({ ...plannedSession(sp, i), planned: PLANNED_RPE[i] })) : [];
            return bank.length && !bank.some(b => /^Séance du jour/.test(b.name))
              ? bank.map(b => ({ name: b.name, lines: b.notes.split("\n").filter(Boolean).map(demoLoads), planned: b.planned }))
              : getSessionTemplates(sportValue).map(([n, notes, d]) => ({ name: n, lines: notes.split("\n").filter(Boolean).map(demoLoads), planned: d }));
          })();
      /* Ses vraies séances (18/11) : la semaine 1 du programme généré sur ses réponses et déjà enregistré, jour par
         jour (hors tests) ; la séance qui contient son point faible est étiquetée. Repli : la banque par sport. */
      const DAY_NAMES = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
      const wkLabelOf = (key: string | undefined) => key ? (obCustom?.status === "generated" ? obCustom.weaknessOptions : WEAKNESSES_BY_SPORT[weaknessKeyFor(obChosenSport() || sportValue)] ?? [])?.find(w => w.key === key)?.label ?? null : null;
      const wkFirst = (WEAKNESS_LINES[obWeak[0] ?? ""] ?? "").split("\n")[0]?.split(" — ")[0]?.trim();
      const progSessions: VecuSession[] = !claimDemo && vcBuilt?.weeks[0]
        ? WEEK_DAY_LABELS.flatMap((d, i) => ((vcBuilt.weeks[0] as Record<string, SessionTemplate[]>)[d] ?? []).filter(x => x.type !== "test").map(x => {
            const lines = (x.notes ?? "").split("\n").map(l => l.trim()).filter(Boolean);
            const hasWeak = !!wkFirst && lines.some(l => l.startsWith(wkFirst));
            return { name: `${DAY_NAMES[i]} · ${x.name.split(" — ")[0]}`, lines: lines.map(demoLoads), planned: x.target_difficulty ?? 6, ...(hasWeak ? { tag: `Ton point faible : ${(wkLabelOf(obWeak[0]) ?? "").toLowerCase()}` } : {}) };
          }))
        : [];
      if (progSessions.length) sessions.splice(0, sessions.length, ...progSessions);
      /* Repli (programme pas encore prêt) : la séance dure enrichie des lignes que le générateur ajoutera (WEAKNESS_LINES). */
      const wk = progSessions.length ? undefined : obWeak[0], wkLines = wk ? WEAKNESS_LINES[wk] : null;
      const wkLabel = wk ? (obCustom?.status === "generated" ? obCustom.weaknessOptions : WEAKNESSES_BY_SPORT[weaknessKeyFor(obChosenSport() || sportValue)] ?? [])?.find(w => w.key === wk)?.label : null;
      if (!claimDemo && wkLines && sessions[0]) sessions.unshift({ ...sessions[0], lines: [...sessions[0].lines, ...wkLines.split("\n").map(demoLoads)], tag: `Pour ton point faible : ${(wkLabel ?? "").toLowerCase()}` });
      /* v55 (20/11, Gildas) : une seule séance, et toujours un ajustement (l'illustration est plus forte). On prend, dans
         son programme, celle que sa forme du jour ajuste vraiment, au plus près de ce qu'il a prévu ; si aucune ne bouge,
         l'écran décale la zone (comme avant). Son point forme, lui, est vrai. */
      const dayScore = obTodayScore ?? habitsScore(obHabits) ?? 60;
      const target = obPlanned && obPlanned !== "rest" ? PLANNED_RPE[obPlanned] : 6;
      /* Le sens suit son point forme (20/11, Gildas) : forme basse, on allège ; en forme, on pousse. Seules comptent les
         séances que le moteur ajuste dans ce sens ; sinon l'ajustement est montré dans ce sens (SessScreen `dir`). */
      const dir: "up" | "down" = dayScore >= 65 ? "up" : "down";
      const moves = (x: VecuSession) => { const r = computeAutoregSuggestion(dayScore, x.planned, syntheticBaselineFor(dayScore))?.reco; return !!r && (dir === "up" ? r > 0 : r < 0); };
      const near = (a: VecuSession, b: VecuSession) => Math.abs(b.planned - target) < Math.abs(a.planned - target) ? b : a;
      const adjusting = sessions.filter(moves);
      const pickOne = claimDemo || !sessions.length ? sessions[0] : (adjusting.length ? adjusting : sessions).reduce(near);
      const honestOk = !!pickOne && moves(pickOne);
      const today1 = pickOne ? [{ ...pickOne, name: pickOne.name.replace(/^(Lundi|Mardi|Mercredi|Jeudi|Vendredi|Samedi|Dimanche) · /, "") }] : sessions;
      if (tour && path.includes("ob_prog") && tourSerie) return <TourSerieScreen fam={factInput.fam} sport={obChosenSport() || sportValue} lines={today1[0] ? demoAdjustLines(today1[0].lines, declicPct) : null} more={sessions.flatMap(x => x.lines)} onBack={() => setTourSerie(false)} onNext={() => { if (isNativeApp()) requestStoreReview().then(asked => { if (asked) posthog.capture("store_review_requested", { role, surface: "onboarding" }); }); obAdvance(); }} progress={progress} />;
      return (
        <>
        <SessScreen sessions={today1} score={dayScore} progress={progress} onBack={() => back?.()} fam={factInput.fam} habits={obHabits} behaviors={obBeh} honest={honestOk} dir={dir} staged={tour && path.includes("ob_prog")}
          elite={tour && path.includes("ob_prog") ? { next: "Lancer la séance" } : undefined}
          onShown={(inZone, pct) => { setDeclicPct(inZone ? 0 : pct); posthog.capture("onboarding_declic_shown", { in_zone: inZone, pct, planned: obPlanned, surface: "vecu" }); }}
          fromProgram={claimDemo && claimedProgramName ? claimedProgramName.split(/\s[—–-]\s/)[0].trim() : "Ta séance"}
          /* Fin du déclic : note du store dans l'app ; sur le web on avance (la feuille « l'app » vient après le paywall). */
          onNext={() => {
            if (tour && path.includes("ob_prog") && !tourSerie) { setTourSerie(true); return; }
            if (isNativeApp()) requestStoreReview().then(asked => { if (asked) posthog.capture("store_review_requested", { role, surface: "onboarding" }); });
            obAdvance();
          }}
          />
        </>
      );
    }
    if (currentStep === "ob_note") return <NoteScreen first={firstName} onBack={() => back?.()} onNext={() => obAdvance()} progress={progress} />;
    if (currentStep === "ob_insight" && tour && path.includes("ob_prog")) {
      /* Son programme, dans l'ordre de la semaine : la récup du bilan parle de ses séances. */
      const bilanProg = vcBuilt?.weeks[0] ? WEEK_DAY_LABELS.flatMap(d => ((vcBuilt.weeks[0] as Record<string, SessionTemplate[]>)[d] ?? []).filter(x => x.type !== "test" && x.notes).map(x => ({ notes: x.notes ?? "", target: x.target_difficulty ?? 6 }))) : [];
      return <TourBilanScreen today={localTodayStr()} days={vcDays} sport={obChosenSport() || sportValue || (typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("dbgsport") : null)} fam={factInput.fam} behaviors={obBeh} program={bilanProg} onBack={() => back?.()} onNext={() => obAdvance()} progress={progress} />;
    }
    if (currentStep === "ob_avap") return <AvapScreen photo={photo} fam={factInput.fam} onBack={() => back?.()} onNext={() => obAdvance()} progress={progress} />;
    if (currentStep === "ob_path") return <PathScreen first={firstName} input={factInput} onBack={() => back?.()} onNext={() => obAdvance()} progress={progress} />;
    if (currentStep === "ob_trial") {
      /* Rappel choisi : gardé sur le compte, lu par le webhook Stripe (trial_will_end) et le passage de 9 h. */
      const save = (days: 2 | 3) => supabase.auth.updateUser({ data: { trial_reminder_days: days } })
        .then(({ error: e }) => { if (e) console.error("[vecu] rappel", e.message); });
      return (
        <TrialScreen onBack={() => back?.()} progress={progress} busy={vcBusy} photo={sportIllustration(obChosenSport() || sportValue)}
          /* « Me prévenir avant » seul (18/11, Gildas : plus de « Plus tard ») : la demande du système s'ouvre et on passe à
             l'écran suivant tout de suite, partout (sur desktop, la petite demande du navigateur ne bloque plus). */
          onEnable={days => {
            void save(days);
            if (notificationSupport()) {
              enableNotifications(obNotifHour).catch(() => false)
                .then(ok => posthog.capture("notif_prompt_enabled", { role, ok, hour: obNotifHour, surface: "onboarding_trial", days }));
            } else posthog.capture("notif_prompt_enabled", { role, ok: false, hour: obNotifHour, surface: "onboarding_trial", days, unsupported: true });
            obAdvance();
          }} />
      );
    }
    if (currentStep === "ob_pay") {
      const uid = userId || newUserId;
      const finish = () => { if (uid) finishOnboarding(uid); };
      /* Payé ou non : sur le web, la feuille « l'app » d'abord ; elle termine l'onboarding en se fermant. */
      const leave = () => { if (isNativeApp()) finish(); else openAppSheet(); };
      /* Visite (11/12 soir, POC « Version actuelle ») : comparatif, puis le paiement de prod, puis l'app. */
      const tourOn = tour && path.includes("ob_prog");
      const done = () => leave();
      const appSheet = vcAppSheet && (
        <AppSheet phone={phone} qrSrc={PLAY_STORE_URL ? "/app-qr.svg" : "/app-store-qr.svg"} {...store}
          onStore={() => { posthog.capture("onboarding_app_push", { device: phone ?? "desktop", surface: "apres_paywall" }); if (store.storeHref) window.open(store.storeHref, "_blank"); setVcAppSheet(false); finish(); }}
          onSkip={() => { posthog.capture("onboarding_app_push_skipped"); setVcAppSheet(false); finish(); }} />
      );
      if (obPayStage === "paywall") {
        return (
          <OnboardingBackground variant="dark">
            <PaywallModal mode="athlete" allowDismiss initialBilling={obBilling}
              onClose={() => setObPayStage("priming")}
              onSuccess={() => { posthog.capture("onboarding_pay_purchased"); done(); }} />
            {appSheet}
          </OnboardingBackground>
        );
      }
      if (tourOn && tourPay === "compare") return <TourCompareScreen goal={tourObjective?.startsWith("metric:") ? metricLabel(tourObjective.slice(7) as MetricKey) : null} date={tourObjective ? obDeadline : null} onBack={() => back?.()} onNext={() => setTourPay("offer")} onView={() => posthog.capture("onboarding_compare_viewed", { platform: isNativeApp() ? (isAndroidApp() ? "android" : "ios") : "web" })} progress={progress} />;
      return (
        <>
          <PayScreen tourLook={tourOn}
            /* Visite des onglets : la trajectoire et son objectif à la place de l'anneau, 3 coches dont le bilan (06/12 soir). */
            {...(tour && !tourOn ? {
              visual: <TrajectoryVisual today={localTodayStr()} goal={tourObjective ? metricLabel(tourObjective.replace(/^metric:/, "") as MetricKey) : null} date={null} />,
            } : {})}
            first={firstName} stag={!!obStag} hours={obStag ? effortHours(factInput.freq, obStag, fam) : undefined} fit={goodDays(factInput).fit} billing={obBilling} setBilling={setObBilling}
            onView={() => posthog.capture("paywall_priming_viewed", { plan: "athlete", source: "onboarding_vecu", platform: isNativeApp() ? (isAndroidApp() ? "android" : "ios") : "web" })}
            /* Apps : l'achat du store directement dans la feuille (même écran que le web). */
            native={isNativeApp() ? <NativePurchasePanel key={obBilling} mode="athlete" billing={obBilling} ctaLabel="Démarrer mon essai gratuit"
              onSuccess={() => { posthog.capture("onboarding_pay_purchased", { method: "store" }); done(); }} /> : undefined}
            onPay={() => setObPayStage("paywall")}
            onClose={() => {
              if (exitFeedbackDue()) { markExitFeedbackSeen(); posthog.capture("paywall_exit_feedback_viewed", { plan: "athlete", source: "onboarding_vecu" }); setVcExit(true); return; }
              posthog.capture("onboarding_pay_free"); done();
            }} />
          {vcExit && (
            <ExitFeedback mode="athlete" name={name} source="onboarding_vecu"
              onResume={() => setVcExit(false)}
              onMonthly={() => { setObBilling("monthly"); setVcExit(false); if (!isNativeApp()) setObPayStage("paywall"); }}
              onLeave={() => { setVcExit(false); posthog.capture("onboarding_pay_free"); done(); }} />
          )}
          {appSheet}
        </>
      );
    }
  }

  if (currentStep.startsWith("ob_")) {
    const coach = role === "coach";
    // Le paywall n'a ni compteur ni frise : on ne le compte pas, la frise finit sur le dernier écran.
    const post: StepId[] = path.slice(path.indexOf("account") + 1).filter(st => st !== "ob_pay");
    const idx = Math.max(0, post.indexOf(currentStep));
    const matched = obCustom?.status === "matched" ? findCatalogEntry(obCustom.sportLabel) : null;
    /* Parcours Elite : jamais de retour d'un écran Elite vers les questions de programme (le
       programme est déjà en cours de création à partir du 1er écran Elite). */
    const prevStep = idx > 0 ? post[idx - 1] : null;
    const backBlocked = !!prevStep && ELITE_STEPS.includes(currentStep) && PROGRAM_QUESTION_STEPS.includes(prevStep);
    const back = prevStep && !backBlocked ? () => setStepIdx(path.indexOf(prevStep)) : undefined;
    // Bandeau photo : le sport choisi (ou reconnu), sinon le programme claimé, sinon l'image par défaut.
    const cover = sportCover(obSport || matched?.value) ?? claimedCover ?? DEFAULT_ONBOARDING_COVER;
    // Frise par thème : programme, point forme, puis sportifs et notifications. Barre courante remplie selon l'avancée.
    const THEMES: StepId[][] = [
      ["ob_sport", "ob_count", "ob_program", "ob_import", "ob_goal", "ob_weak", "ob_days", "ob_plan"],
      ["ob_health", "ob_insight", "ob_decide", "ob_week"],
      ["ob_invite", "ob_notif"],
    ];
    const themeSteps = THEMES.map(t => post.filter(st => t.includes(st))).filter(t => t.length);
    const curTheme = themeSteps.findIndex(t => t.includes(currentStep));
    const segments = themeSteps.map((t, k) => k < curTheme ? 1 : k > curTheme ? 0 : (t.indexOf(currentStep) + 1) / t.length);
    const common = { index: idx, total: post.length, segments: curTheme >= 0 ? segments : undefined, cover, onBack: back };
    const errorLine = obError ? <p style={{ fontSize: FS.base, color: "#fca5a5", marginTop: 12 }}>{obError}</p> : null;

    if (currentStep === "ob_sport") {
      const analyzed = obCustom && obCustom.status !== "failed";
      return (
        <QuestionShell {...common}
          title={coach ? "Quel sport pour ton programme ?" : "Quel est ton sport ?"}
          sub={coach ? "On personnalise ton programme selon le sport, les points forts et les faiblesses de tes sportifs." : "On personnalise tes séances selon ton sport, tes points forts et tes faiblesses."}
          onSkip={() => { setObSport(""); setObCustom(null); obAdvance(); }}
          cta={obCustom ? { label: "Continuer", onClick: () => obAdvance(), busy: obAnalyzing } : undefined}>
          <SportStepBody
            value={obSport}
            customLabel={analyzed ? obCustom.sportLabel : null}
            analyzing={obAnalyzing}
            analysisFailed={obCustom?.status === "failed"}
            onSelect={v => { setObSport(v); setObCustom(null); setObWeak([]); obAdvance(); }}
            onAnalyze={t => { obAnalyzeSport(t); }}
          />
        </QuestionShell>
      );
    }
    if (currentStep === "ob_program") {
      return (
        <QuestionShell {...common}
          title="Tu as déjà un programme ?"
          onSkip={() => { setObHas("later"); obAdvance("later"); }}>
          <OptionCard icon="📷" label="Oui, je l'importe" hint="Une photo ou le texte suffit"
            on={obHas === "import"} onClick={() => { setObHas("import"); obAdvance("import"); }} />
          <OptionCard icon="✨" label="Non, crée-le-moi" hint="Sur mesure, en 3 questions"
            on={obHas === "generate"} onClick={() => { setObHas("generate"); obAdvance("generate"); }} />
          {errorLine}
        </QuestionShell>
      );
    }
    if (currentStep === "ob_import") {
      return (
        <QuestionShell {...common}
          title="Importe ton programme"
          sub="Colle le texte, ou prends-le en photo."
          onSkip={() => { setObHas("later"); obAdvance("later"); }}
          cta={{ label: "Importer", onClick: obRunImport, disabled: !obImportText.trim() && !obImportFile, busy: obImportBusy }}>
          <ImportStepBody text={obImportText} onText={setObImportText} file={obImportFile} onFile={setObImportFile} error={obImportError} />
        </QuestionShell>
      );
    }
    if (currentStep === "ob_goal") {
      const comp = obGoal === "competition";
      return (
        <QuestionShell {...common}
          title={coach ? "L'objectif de ton programme ?" : "Ton objectif pour les prochaines semaines ?"}
          onSkip={() => { setObGoal(null); obAdvance(); }}
          cta={comp ? { label: "Continuer", onClick: () => obAdvance(), disabled: !obDeadline } : undefined}>
          {goalOptionsFor(obChosenSport(), sportFamily(obChosenSport())).map(g => (
            <div key={g.value}>
              <OptionCard icon={g.icon} label={g.label} hint={g.hint} on={obGoal === g.value}
                onClick={() => { setObGoal(g.value); if (g.value !== "competition") obAdvance(); }} />
              {g.value === "competition" && comp && <DeadlineField value={obDeadline} onChange={setObDeadline} />}
            </div>
          ))}
        </QuestionShell>
      );
    }
    if (currentStep === "ob_weak") {
      const options = obCustom?.status === "generated" ? obCustom.weaknessOptions
        : WEAKNESSES_BY_SPORT[weaknessKeyFor(obSport || matched?.value)] ?? WEAKNESSES_BY_SPORT["Autre"] ?? [];
      return (
        <QuestionShell {...common}
          title={coach ? "Les points à travailler en priorité dans ton programme ?" : "Tes points à travailler en priorité ?"}
          sub="2 maximum, on personnalise ton programme selon tes réponses."
          onSkip={() => { setObWeak([]); obAdvance(); }}
          cta={{ label: "Continuer", onClick: () => obAdvance() }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {options.map(w => {
              const on = obWeak.includes(w.key);
              return <ChoiceChip key={w.key} on={on} onClick={() => setObWeak(prev => on ? prev.filter(k => k !== w.key) : prev.length >= 2 ? prev : [...prev, w.key])}>{w.label}</ChoiceChip>;
            })}
          </div>
        </QuestionShell>
      );
    }
    if (currentStep === "ob_days") {
      return (
        <QuestionShell {...common}
          title={coach ? "Quels jours d'entraînement dans ton programme ?" : "Quels jours tu t'entraînes ?"}
          sub={"Plusieurs choix possibles." + (obGoal === "competition" && obDeadline ? " La durée se cale sur ton échéance." : "")}
          onSkip={() => obAdvance()}
          cta={{ label: "Créer mon programme", onClick: () => obAdvance(), disabled: !obDays.length }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {WEEK_DAY_LABELS.map((d, k) => {
              const on = obDays.includes(k);
              return <ChoiceChip key={d} on={on} onClick={() => setObDays(prev => on ? prev.filter(x => x !== k) : [...prev, k])}>{d}</ChoiceChip>;
            })}
          </div>
          {obDays.length > 0 && obRecapCard("Ton programme")}
          {errorLine}
        </QuestionShell>
      );
    }
    /* ───────── Parcours Elite (2026-10-17) ───────── */
    const eliteUid = userId || newUserId;
    const invitedAthlete = isInvitedAthlete({ role, invited: !!hasCoachInvite });
    const today = localTodayStr();
    /* Coach : pas de prénom demandé (2026-10-29, le champ était sous le pli) — « ton sportif » partout.
       capS remet une majuscule quand il ouvre une phrase. */
    const coachFirst = obAthleteName.trim() || "ton sportif";
    const capS = (t: string) => t.replace(/(^|[.!?]\s+)ton sportif/g, (_m, p: string) => `${p}Ton sportif`);
    // Check-in passé : on avance comme un matin sans signal (« tout est bon »).
    const answers: Answers = obAnswers ?? { sleep: 8, stress: 2, recovery: 8, motivation: 8 };
    const sportForCopy = obSportLabel() || builtRef.current?.sport || (hasClaimedProgram ? claimedProgramName ?? "" : "") || sport;
    /* La séance de la jauge n'a pas à être celle d'aujourd'hui : une vraie séance de son programme
       (hors tests, toutes semaines), sinon une séance type de son sport. Matin difficile : la plus dure
       (là où alléger compte) ; tout va bien : la plus facile (seule où pousser s'applique). */
    const ringSession = (): SessionTemplate => {
      if (obRingRef.current && currentStep !== "ob_plan") return obRingRef.current;
      const t = builtRef.current?.template;
      const fromProgram = (t?.weeks ?? []).flatMap(w => Object.values(w).flat() as SessionTemplate[]).filter(x => (x.target_difficulty ?? 0) > 0 && x.type !== "test");
      let pool = fromProgram.length ? fromProgram : sessionTuples.map(tupleToTemplate);
      const low = lowestAnswer(answers) !== null;
      // Jamais une séance à 10 (ni 9) : une séance au maximum de l'échelle n'est pas un exemple crédible.
      const capped = pool.filter(x => x.target_difficulty <= 8);
      if (capped.length) pool = capped;
      const picked = pool.reduce((a, b) => ((b.target_difficulty - a.target_difficulty) * (low ? 1 : -1) > 0 ? b : a));
      if (currentStep !== "ob_plan") obRingRef.current = picked;
      return picked;
    };
    const saveCheckin = async (data: { sleep: number; stress: number; recovery: number; motivation: number; behaviors: string[]; bedtime: string; base_score: number; score: number; plannedIntensity?: unknown }) => {
      if (!eliteUid) {
        // ?dbgstep sans compte : rien n'est enregistré, le parcours continue.
        setObAnswers({ sleep: data.sleep, stress: data.stress, recovery: data.recovery, motivation: data.motivation, behaviors: data.behaviors });
        setObExample(false); obRingRef.current = null;
        setObCheckinScore(data.score); setObCheckinOpen(false); obAdvance();
        return;
      }
      setObCheckinBusy(true);
      /* La préparation (completeProfile) refuse d'écrire si un ressenti existe déjà : elle doit
         être finie avant ce 1er check-in. Presque toujours déjà le cas à ce stade. */
      await runPrepare(eliteUid).catch(() => null);
      // Même écriture que /today (saveWellness) : montre intégrée au score si elle a la nuit.
      const { plannedIntensity: _ignored, ...w } = data;
      void _ignored;
      const payload = await withDeviceScore(supabase, eliteUid, today, w);
      const { data: saved, error } = await supabase.from("wellness_daily")
        .upsert({ user_id: eliteUid, date: today, ...payload }, { onConflict: "user_id,date" })
        .select().single();
      if (error) console.error("[ob_checkin] wellness upsert error:", error);
      posthog.capture("onboarding_checkin_saved", { ok: !error, role });
      setObAnswers({ sleep: data.sleep, stress: data.stress, recovery: data.recovery, motivation: data.motivation, behaviors: data.behaviors });
      setObExample(false); obRingRef.current = null;
      setObCheckinScore(error ? null : ((saved as { score?: number } | null)?.score ?? payload.score));
      setObCheckinBusy(false);
      setObCheckinOpen(false);
      obAdvance();
    };
    // Le check-in s'ouvre par-dessus son programme (ou son rejeu Santé) : pas d'écran d'intro.
    const checkinModal = obCheckinOpen && !obCheckinBusy ? (
      <WellnessModal date={today} onSave={saveCheckin} cancelLabel="Plus tard" skipResult
        onClose={() => {
          setObCheckinOpen(false); posthog.capture("onboarding_checkin_skipped", { role });
          // Pas de réponse : un matin de nuit courte en exemple, les écrans suivants le disent (« Imaginons »).
          setObExample(true); obRingRef.current = null;
          setObAnswers({ sleep: 3, stress: 4, recovery: 6, motivation: 6 }); setObCheckinScore(38);
          obAdvance();
        }} />
    ) : null;

    const letterIcon = (k: number) => <span style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 26, height: 26, borderRadius: RADIUS.chip, border: "1px solid rgba(0,0,0,.14)", fontFamily: FONT.mono, fontSize: FS.sm, fontWeight: FW.bold, color: CLR.text2 }}>{String.fromCharCode(65 + k)}</span>;
    if (currentStep === "ob_count") {
      const chooseCount = (v: ObCount) => {
        setObCount(v);
        posthog.capture("onboarding_count_answered", { answer: v });
        posthog.setPersonProperties({ team_size: v });
        obAdvance();
      };
      return (
        <QuestionShell {...common}
          title="Combien de sportifs suis-tu ?"
          sub="Leur accès est gratuit. Ton abonnement couvre tout le groupe."
          onSkip={() => obAdvance()}>
          {COUNT_OPTIONS.map(c => (
            <OptionCard key={c.value} icon="👥" label={c.label} on={obCount === c.value} onClick={() => chooseCount(c.value)} />
          ))}
        </QuestionShell>
      );
    }
    /* Son programme tel quel, avant le point forme (2026-10-29) : « tu l'as, mais il ne suffit pas ».
       Sans programme exploitable : une séance type de son sport. Sportif : avec Santé, « Continuer »
       mène à ob_health, qui ouvre le point forme ; sinon le point forme s'ouvre d'ici. Coach : son
       programme, puis le prénom d'un de ses sportifs et le point forme qu'il lui enverrait (imaginé,
       rien n'est enregistré). */
    if (currentStep === "ob_plan") {
      const ready = obProgramOk !== null;
      const next = path[path.indexOf("ob_plan") + 1];
      // Coach : séances pas encore assignées, on montre la semaine 1 de son modèle de programme.
      const plan = coach ? builtRef.current : obProgramOk && builtRef.current;
      const label = obSportLabel() || builtRef.current?.sport || sport;
      // « Triathlon — Préparation 12 Semaines » → « Triathlon » : le titre et le bandeau restent courts.
      const shortName = (n: string) => n.split(/\s[—–-]\s/)[0].trim();
      const claimedLabel = hasClaimedProgram && claimedProgramName ? `Ton programme « ${shortName(claimedProgramName)} » est prêt.` : "Ton programme est prêt.";
      const who = coach ? "tes sportifs se sentent" : "tu te sens";
      const weekRows = coach && plan ? templateWeekRows(plan.template) : obWeekSessions;
      if (!obPlanRevealed) {
        // Le vrai contenu quand il est prêt, sinon un détail générique : le détail s'affiche à la coche.
        const tpl = builtRef.current?.template;
        const exos = new Set((tpl?.weeks ?? []).flatMap(w => Object.values(w).flat() as SessionTemplate[]).flatMap(x => (x.notes ?? "").split("\n"))
          .map(l => l.split(/\s[—–-]\s|:/)[0].trim()).filter(l => l && !/^(wod|amrap|emom|for time|circuit|\d)/i.test(l)));
        const weeks = tpl?.weeks.length ?? 0;
        const wOpts = obCustom?.status === "generated" ? obCustom.weaknessOptions
          : WEAKNESSES_BY_SPORT[weaknessKeyFor(obSport || (obCustom?.status === "matched" ? findCatalogEntry(obCustom.sportLabel)?.value : ""))] ?? WEAKNESSES_BY_SPORT["Autre"] ?? [];
        const weak = obWeak.map(k => wOpts.find(o => o.key === k)?.label).filter(Boolean).map(l => l!.toLowerCase());
        const days = [...obDays].sort((a, b) => a - b).map(d => WEEK_DAY_LABELS[d]).join(", ");
        const claimedName = hasClaimedProgram && claimedProgramName ? shortName(claimedProgramName) : "";
        const steps: AnalysisStep[] = claimedName ? [
          { label: "Lecture de ton programme", detail: claimedName },
          { label: `Analyse du sport${label ? ` : ${label}` : ""}`, detail: "Qualités clés, gestes, charge type" },
          { label: "Préparation de ta semaine 1", detail: weekRows.length ? `${weekRows.length} séances calées sur tes jours` : "Séances calées sur tes jours" },
          { label: "Branchement de l'ajustement quotidien", detail: "Chaque séance s'ajustera à ta forme du jour" },
        ] : [
          { label: `Analyse du sport${label ? ` : ${label}` : ""}`, detail: "Qualités clés, gestes, charge type" },
          { label: coach ? "Prise en compte du niveau du groupe" : "Prise en compte de tes faiblesses", detail: weak.length ? weak.slice(0, 3).join(", ") : "Équilibre général" },
          { label: "Choix des exercices", detail: exos.size ? `${exos.size} exercices sélectionnés` : "Exercices de ton sport" },
          { label: "Périodisation", detail: weeks ? `${weeks} semaines : la charge monte, puis récupère` : "La charge monte, puis récupère" },
          { label: coach ? "Calage sur les jours d'entraînement" : "Calage sur tes jours", detail: days || undefined },
        ];
        return (
          <AnalysisReveal kicker={claimedName ? "Préparation" : "Construction du programme"}
            title={claimedName ? "On prépare ton programme." : coach ? "On construit le programme de ton groupe." : "On construit ton programme."}
            steps={steps} ready={ready} minMs={4800}
            onDone={() => { setObPlanRevealed(true); posthog.capture("onboarding_plan_reveal_done", { role }); }} />
        );
      }
      return (
        <>
          <QuestionShell {...common}
            title={plan
              ? <>{claimedLabel} Mais il ne sait pas <span style={{ color: CLR.accent }}>comment {who} aujourd'hui.</span></>
              : <>Voici une séance type{label ? ` de ${label}` : ""}. Elle ne sait pas <span style={{ color: CLR.accent }}>comment {who} aujourd'hui.</span></>}
            sub={coach
              ? `${plan ? "Tel quel, il fait faire la même séance à chacun, en forme ou pas." : "Telle quelle, elle se fait pareil, en forme ou pas."} Pense à l'un d'eux et à sa forme aujourd'hui.`
              : `${plan ? "Tel quel, il te fait faire la même séance, en forme ou pas." : "Telle quelle, elle se fait pareil, en forme ou pas."}${next === "ob_health" ? "" : " Un point forme de 10 secondes, et il s'ajuste."}`}
            cta={coach
              ? { label: "Remplir son point forme", onClick: () => setObCheckinOpen(true), busy: !ready }
              : next === "ob_health"
              ? { label: "Continuer", onClick: () => obAdvance(), busy: !ready }
              : { label: "Continuer avec ce programme", onClick: () => setObCheckinOpen(true), busy: !ready || obCheckinBusy }}>
            {!ready ? <div style={{ minHeight: 320 }} />
              : plan ? <PlannedWeekBody sessions={weekRows} program={{ ...plan, name: shortName(plan.name) }} today={today} />
              : <SessionTemplateCard session={ringSession()} cardStyle={{ cursor: "default" }} />}
          </QuestionShell>
          {!coach && checkinModal}
          {coach && obCheckinOpen && (
            <WellnessModal date={today} skipResult offline subject={{ athleteId: "onboarding", userId: "onboarding", name: coachFirst, label: !obAthleteName.trim(), heading: "Imagine le point forme d'un de tes sportifs" }}
              onClose={() => setObCheckinOpen(false)}
              onSave={async d => {
                setObAnswers({ sleep: d.sleep, stress: d.stress, recovery: d.recovery, motivation: d.motivation });
                setObExample(false); obRingRef.current = null;
                setObCheckinScore(d.score); setObCheckinOpen(false);
                /* Gardé sur le compte pour reprendre dans l'app après le bilan (08/11). */
                createClient().auth.updateUser({ data: { ob_imagined: { sleep: d.sleep, stress: d.stress, recovery: d.recovery, motivation: d.motivation, score: d.score } } })
                  .then(({ error }) => { if (error) console.error("[onboarding] ob_imagined", error.message); });
                posthog.capture("onboarding_coach_checkin_imagined", { role });
                obAdvance();
              }} />
          )}
        </>
      );
    }
    if (currentStep === "ob_health") {
      const connect = async () => {
        if (obHealthBusy) return;
        if (!eliteUid) { // ?dbgstep sans compte ; &dbgreplay=1 montre le rejeu sur une montre inventée
          if (new URLSearchParams(window.location.search).get("dbgreplay") === "1") setObReplay(demoReplay());
          else setObCheckinOpen(true);
          return;
        }
        setObHealthBusy(true);
        let replay: Replay | null = null;
        try {
          // Import à la demande : le plugin Santé n'existe que dans les apps.
          const { syncHealthData } = await import("@/lib/healthSync");
          const days = await syncHealthData(supabase, eliteUid);
          posthog.capture("onboarding_health_connected", { days });
          // 0 jour lu = accès refusé (iOS ne le signale pas) ou montre muette : parcours sans données.
          if (days) replay = await fetchReplay(supabase, eliteUid);
        } catch (e) {
          // Ne bloque jamais le parcours : la Santé reste connectable depuis l'app.
          console.error("[ob_health] sync error:", e);
          posthog.capture("onboarding_health_failed");
        } finally { setObHealthBusy(false); }
        if (replayUsable(replay)) {
          setObReplay(replay);
          posthog.capture("onboarding_replay_viewed", { role, scored: replay.scored, down: replayDownCount(replay), up: replayUpCount(replay) });
        } else setObCheckinOpen(true);
      };
      if (obReplay) {
        return (
          <>
            <QuestionShell {...common} dark eyebrow="Tes 30 derniers jours"
              title="Ta montre savait. Ta séance, non."
              sub="Chaque jour rejoué avec tes vraies mesures, comme ThePerfClub l'aurait lu ce jour-là."
              onSkip={() => setObCheckinOpen(true)}
              cta={{ label: "Faire mon point forme", onClick: () => setObCheckinOpen(true), busy: obCheckinBusy }}>
              <ReplayStepBody replay={obReplay} />
            </QuestionShell>
            {checkinModal}
          </>
        );
      }
      return (
        <>
          <QuestionShell {...common}
            title="Ta montre sait déjà comment tu as dormi."
            sub={`Connecte ${healthAppName()} : ton ressenti et tes mesures donnent une forme du jour bien plus juste.`}
            onSkip={() => { posthog.capture("onboarding_health_skipped"); setObCheckinOpen(true); }} skipLabel="Plus tard" skipBottom
            cta={{ label: `Connecter ${healthAppName()}`, onClick: connect, busy: obHealthBusy || obCheckinBusy }}>
            <HealthStepBody />
          </QuestionShell>
          {checkinModal}
        </>
      );
    }
    /* « Tu fais quoi ? » sur sa vraie situation de ce matin (remplace ob_when + ob_mirror). La
       réponse va dans profiles.frustration (préfixe coach_ côté coach), confrontée à la jauge. */
    if (currentStep === "ob_decide") {
      const ses = ringSession();
      const choose = (v: Pick | PickCoach) => {
        setObPick(v); obPickRef.current = v;
        const value = coach ? `coach_${v}` : v;
        posthog.capture("onboarding_decide_answered", { answer: value, role });
        if (eliteUid) {
          supabase.from("profiles").update({ frustration: value }).eq("user_id", eliteUid)
            .then(({ error }) => { if (error) console.error("[ob_decide] frustration update error:", error); });
        }
        obAdvance();
      };
      const opts = coach ? decideOptionsCoach(answers) : decideOptions(answers);
      return (
        <QuestionShell {...common}
          title={coach
            ? <>{capS(decideLeadCoach(answers, coachFirst))}, et sa séance « {ses.name} » est prévue. <span style={{ color: CLR.accent }}>Tu lui dis quoi ?</span></>
            : obExample
            ? <>Imaginons : nuit courte, et ta séance « {ses.name} » est prévue. <span style={{ color: CLR.accent }}>Tu fais quoi ?</span></>
            : <>{decideLead(answers)}, et ta séance « {ses.name} » est prévue. <span style={{ color: CLR.accent }}>Tu fais quoi ?</span></>}
          onSkip={() => obAdvance()}>
          {opts.map((o, k) => <OptionCard key={o.value} label={o.label} on={obPick === o.value} onClick={() => choose(o.value)} icon={letterIcon(k)} />)}
        </QuestionShell>
      );
    }
    /* Rappels juste après le bilan (08/11, POC « Demander au bon moment ») : une feuille blanche posée sur le
       bilan, à la place de l'ancien écran ob_notif en fin de parcours. Mêmes événements PostHog. */
    /* Juste après le bilan, aligné partout (08/11, Gildas) : dans l'app, les rappels ; sur le web (sportif et
       coach), télécharger l'app + lien magique qui reprend l'onboarding à l'étape atteinte. */
    const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
    const webPhone: "iphone" | "android" | null = isNativeApp() ? null : /iPhone|iPad|iPod/.test(ua) ? "iphone" : /Android/.test(ua) && PLAY_STORE_URL ? "android" : null;
    const appSheet = !isNativeApp(); /* sportif et coach (08/11) */
    /* Lien magique pour ouvrir l'app (08/11) : il connecte là où il s'ouvre, l'app (lien universel) ou le
       navigateur, et l'onboarding reprend à l'étape atteinte. */
    const sendAppLink = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user?.email) return;
      const { error } = await supabase.auth.signInWithOtp({ email: user.email, options: { shouldCreateUser: false, emailRedirectTo: `${location.origin}/auth/callback` } });
      if (error) console.error("[onboarding] lien app", error.message);
      posthog.capture("onboarding_app_link_sent", { device: webPhone ?? "desktop", ok: !error });
    };
    const openNotifOrAdvance = () => {
      if (!appSheet && (!pushAvailable || notifMode === "app")) { obAdvance(); return; }
      setObNotifSheet(true);
      /* Web : le lien qui ouvre l'app part tout de suite par email (une seule action à l'écran : installer). */
      if (appSheet) void sendAppLink();
      posthog.capture("onboarding_ob_notif_viewed", { role, surface: appSheet ? "sheet_app" : "sheet" });
    };
    const closeNotif = () => { setObNotifSheet(false); obAdvance(); };
    const renderNotifSheet = () => {
      const snoozeKey = eliteUid ? `tpc_notif_prompt_${eliteUid}` : null;
      const snooze = () => { try { if (snoozeKey) localStorage.setItem(snoozeKey, String(Date.now())); } catch { /* ignore */ } };
      const enable = async () => {
        if (obNotifBusy) return;
        setObNotifBusy(true);
        const ok = await Promise.race([
          enableNotifications(obNotifHour).catch(() => false),
          new Promise<boolean>(r => setTimeout(() => r(false), 12000)),
        ]);
        setObNotifBusy(false);
        posthog.capture("notif_prompt_enabled", { role, ok, hour: obNotifHour, surface: "onboarding" });
        if (!ok) snooze();
        closeNotif();
      };
      const title = appSheet ? (coach ? "Tes sportifs, sur ton téléphone" : "Ton point forme de demain, sur ton téléphone")
        : coach ? "Sois prévenu quand un sportif a besoin de toi" : `Demain à ${obNotifHour} h, ton point forme en 10 secondes`;
      const sub = coach ? "Chaque jour, tu sauras qui a fait son point forme." : "Il dira si ta forme a changé, et ta séance suivra.";
      const btn: React.CSSProperties = { width: "100%", padding: "14px 16px", borderRadius: RADIUS.block, border: "none", cursor: "pointer", fontFamily: "inherit", fontSize: FS.lg, fontWeight: FW.heavy, color: "#fff", background: GRAD.cta };
      const toStore = (url: string) => { posthog.capture("onboarding_app_push", { device: webPhone ?? "desktop", surface: "apres_bilan" }); window.open(url, "_blank"); closeNotif(); };
      /* Badges officiels des stores (08/11, Gildas). */
      const badge = (href: string, src: string, alt: string, h: number) => (
        <a href={href} onClick={e => { e.preventDefault(); toStore(href); }} style={{ display: "flex", justifyContent: "center" }} aria-label={alt}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt={alt} height={h} style={{ height: h, width: "auto" }} />
        </a>
      );
      const cta = !appSheet ? <button type="button" onClick={enable} disabled={obNotifBusy} style={btn}>{obNotifBusy ? "…" : "Me le rappeler"}</button>
        : webPhone === "iphone" ? badge(APP_STORE_URL, "https://levplovrwwsqvswmolik.supabase.co/storage/v1/object/public/email-assets/emails/app-appstore-badge.png", "Télécharger dans l'App Store", 52)
        : webPhone === "android" ? badge(PLAY_STORE_URL, "https://play.google.com/intl/en_us/badges/static/images/badges/fr_badge_web_generic.png", "Disponible sur Google Play", 76)
        : notifMode === "web" ? <button type="button" onClick={enable} disabled={obNotifBusy} style={{ ...btn, background: "#fff", color: CLR.ink, border: "1px solid rgba(0,0,0,.14)" }}>{obNotifBusy ? "…" : "Recevoir plutôt les rappels sur cet ordinateur"}</button>
        : null;
      const skip = () => { if (appSheet) posthog.capture("onboarding_app_push_skipped"); else { snooze(); posthog.capture("notif_prompt_dismissed", { role, surface: "onboarding" }); } closeNotif(); };
      return typeof document === "undefined" ? null : createPortal(
        <div style={{ position: "fixed", inset: 0, zIndex: 2147483150, display: "flex", alignItems: "flex-end", justifyContent: "center", background: alpha(CLR.night, 0.35) }}>
          <div role="dialog" aria-label={title} style={{ width: "100%", maxWidth: 520, background: "#fff", color: CLR.ink, borderRadius: "22px 22px 0 0", padding: "10px 20px max(18px, env(safe-area-inset-bottom))", boxShadow: "0 -10px 30px rgba(0,0,0,.35)", animation: "modalIn .3s cubic-bezier(.2,0,0,1)" }}>
            <div style={{ width: 36, height: 4, borderRadius: RADIUS.control, background: "rgba(0,0,0,.14)", margin: "0 auto 14px" }} />
            <div style={{ display: appSheet && !webPhone ? "grid" : "block", gridTemplateColumns: "96px minmax(0,1fr)", gap: 16, alignItems: "center" }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {appSheet && !webPhone && <img src={PLAY_STORE_URL ? "/app-qr.svg" : "/app-store-qr.svg"} alt="QR code pour télécharger l'app" width={96} height={96} style={{ borderRadius: RADIUS.chip }} />}
              <div>
                <div style={{ fontSize: FS["4xl"], fontWeight: FW.black, lineHeight: 1.15, letterSpacing: LS.tight }}>{title}</div>
                <div style={{ fontSize: FS.lg, color: CLR.text2, lineHeight: 1.45, marginTop: 4 }}>{appSheet ? (webPhone ? "Installe l'app, puis touche le lien qu'on vient de t'envoyer par email : tu reprends là où tu en es." : "Scanne pour installer l'app, puis touche sur ton téléphone le lien qu'on vient de t'envoyer par email : tu reprends là où tu en es.") : sub}</div>
              </div>
            </div>
            {appSheet ? <div style={{ height: 14 }} /> : <div style={{ display: "flex", gap: 8, margin: "14px 0" }}>
              {NOTIF_HOURS.map(h => (
                <button key={h} type="button" onClick={() => setObNotifHour(h)}
                  style={{ flex: 1, padding: "10px 0", borderRadius: RADIUS.control, cursor: "pointer", fontFamily: "inherit", fontWeight: FW.heavy, fontSize: FS.md, color: obNotifHour === h ? CLR.accent : CLR.ink, border: obNotifHour === h ? `2px solid ${CLR.accent}` : "1px solid rgba(0,0,0,.12)", background: obNotifHour === h ? alpha(CLR.accent, 0.06) : "#fff" }}>
                  {h} h
                </button>
              ))}
            </div>}
            {cta}
            <button type="button" onClick={skip} style={{ display: "block", margin: "10px auto 0", background: "none", border: "none", cursor: "pointer", fontFamily: "inherit", fontSize: FS.base, fontWeight: FW.bold, color: CLR.muted, textDecoration: "underline" }}>{appSheet ? "Continuer sur le web" : "Plus tard"}</button>
          </div>
        </div>, document.body);
    };
    if (currentStep === "ob_insight") {
      /* Plus d'écran « On lit ton point forme » (06/11, Gildas) : le score vient de se former sur l'anneau du point forme, la relecture faisait doublon. */
      // Bilan avant « Tu fais quoi ? » (06/11) : même ordre que dans l'app, la question arrive juste avant la jauge qui y répond.
      return (
        <QuestionShell {...common} dark
          onSkip={() => openNotifOrAdvance()}
          cta={{ label: "Continuer", onClick: () => openNotifOrAdvance() }}>
          {obNotifSheet && renderNotifSheet()}
          <InsightStepBody answers={answers} name={coach ? coachFirst : undefined} sport={sportForCopy} onIndex={setObInsightIdx}
            real={!coach && obAnswers && obCheckinScore != null ? onboardingSlides({ date: today, score: obCheckinScore, answers: obAnswers, health: obHealthRows }, sportForCopy) : []} />
        </QuestionShell>
      );
    }
    /* Enjeu chiffré avec ses réponses (2026-10-31, chantier douleur) : séances jusqu'à son échéance, sinon sur
       3 mois ; coach : séances par semaine du groupe annoncé (ob_count). Repris par ob_week et la feuille de perte. */
    const obStake = ((): { sessions?: number; deadlineLabel?: string; perWeek?: number } => {
      // Jours connus seulement (programme généré, importé ou claimé) : jamais le repli « 4 » d'obProgramDays.
      const knownDays = hasClaimedProgram || obHas === "import" || (obHas === "generate" && obDays.length > 0);
      if (!knownDays || obProgramOk === false) return {};
      const perWeek = obProgramDays();
      if (coach) {
        const n = obCount ? ({ "1-5": 5, "6-15": 10, "16-30": 20, "30+": 30 } as const)[obCount] : null;
        return { perWeek: n ? n * perWeek : undefined };
      }
      const dl = obGoal === "competition" && obDeadline ? new Date(`${obDeadline}T12:00:00`) : null;
      const weeks = dl ? Math.floor((dl.getTime() - new Date(`${today}T12:00:00`).getTime()) / (7 * 86400000)) : 0;
      if (dl && weeks >= 1) return { sessions: weeks * perWeek, deadlineLabel: dl.toLocaleDateString("fr-FR", { day: "numeric", month: "long" }) };
      return { sessions: 13 * perWeek };
    })();
    const weekSub = (dir: "low" | "high" | null): string => {
      const cost = weekCostLine(obPick, dir);
      const stakeTxt = coach
        ? `Dès demain, chacun de tes sportifs arrive comme ça${obStake.perWeek ? ` : ${obStake.perWeek} séances par semaine, chacune sur sa vraie forme` : ""}.`
        : !obStake.sessions ? ""
        : obStake.deadlineLabel ? `D'ici le ${obStake.deadlineLabel}, ${obStake.sessions} séances, chacune sur ta vraie forme.`
        : `Sur 3 mois, ${obStake.sessions} séances, chacune sur ta vraie forme.`;
      return [cost, stakeTxt].filter(Boolean).join(" ");
    };
    /* La jauge de décision de /today (la primitive), sur sa séance, calée sur son check-in. */
    if (currentStep === "ob_week") {
      const ses = ringSession();
      const sug = computeAutoregSuggestion(obCheckinScore, ses.target_difficulty, syntheticBaselineFor(obCheckinScore ?? 60));
      return (
        <QuestionShell {...common} dark eyebrow={coach ? "Ton instinct, avec une règle" : "Ta forme, avec une règle"}
          title={coach ? capS(contrastTitleCoach(obPick as PickCoach | null, sug, coachFirst)) : contrastTitle(obPick as Pick | null, sug)}
          sub={weekSub(sug?.dir ?? null) || undefined}
          onSkip={() => obAdvance()}
          cta={{ label: coach ? "Continuer" : "C'est parti", onClick: () => obAdvance() }}>
          <WeekStepBody key={`${ses.name}-${obCheckinScore}`} sessions={[{ id: "ob-ring", date: today, name: ses.name, notes: ses.notes ?? null, target_difficulty: ses.target_difficulty }]}
            program={null} checkinScore={obCheckinScore} acclimatation={false} today={today} decide subject={coach ? coachFirst : undefined}
            /* Note native par-dessus l'écran de décision (08/11, Gildas ; avant : au bouton, donc sur le paywall). Apps seulement, une fois par appareil. */
            onDecided={() => requestStoreReview().then(asked => { if (asked) posthog.capture("store_review_requested", { role, surface: "onboarding" }); })} />
        </QuestionShell>
      );
    }
    if (currentStep === "ob_pay") {
      const done = () => { if (eliteUid) finishOnboarding(eliteUid); };
      /* Titre par cas (sa réponse la plus basse du matin), sous-titre = sa décision. */
      const ringName = ringSession().name;
      const headline = coach ? capS(payHeadlineCoach(answers, coachFirst, sportForCopy, ringName)) : payHeadline(answers, obReplay ? replayDownCount(obReplay) : 0, sportForCopy, ringName);
      const pickLine = obPick ? (coach ? pickWordsCoach[obPick as PickCoach] : pickWords[obPick as Pick]) ?? "" : "";
      /* 2e phrase = le coût de ne rien faire, au moment d'hésiter (2026-10-31, chantier douleur). */
      const paySub = coach
        ? `${pickLine ? pickLine + " " : ""}À l'œil, on voit la blessure trop tard. Son point forme de 10 secondes, ta décision en un tap.`
        : `${pickLine ? pickLine + " " : ""}Au feeling, c'est le même plateau. ThePerfClub te donne la règle chaque jour.`;
      return (
        <OnboardingBackground variant="dark">
          {obPayStage === "priming" ? (
            <PrimingJourneyModal mode={coach ? "coach" : "athlete"} billing={obBilling} setBilling={setObBilling} allowDismiss
              athleteCount={coach && obCount ? ({ "1-5": 5, "6-15": 10, "16-30": 20, "30+": 30 } as const)[obCount] : undefined}
              hasAthletes={coach ? obInvitesSent : undefined} tried
              onContinue={() => setObPayStage("paywall")}
              onDismiss={() => { posthog.capture("onboarding_pay_free"); done(); }}
              onPurchased={() => { posthog.capture("onboarding_pay_purchased"); done(); }}
              headline={headline} sub={paySub} name={name.trim() || undefined} lossStake={obStake}
              athleteSelfId={invitedAthlete || coach ? undefined : eliteUid ?? (dbgProgRef.current ? "demo" : undefined)} />
          ) : (
            <PaywallModal mode={coach ? "coach" : "athlete"} allowDismiss initialBilling={obBilling}
              onClose={() => setObPayStage("priming")}
              onSuccess={() => { posthog.capture("onboarding_pay_purchased"); done(); }} />
          )}
        </OnboardingBackground>
      );
    }
    if (currentStep === "ob_invite") {
      const hasEmail = obInvites.some(r => r.email.trim());
      return (
        <QuestionShell {...common}
          title={obAthleteName.trim() ? `Envoie son accès à ${obAthleteName.trim()}` : "Invite tes sportifs"}
          sub={obAthleteName.trim() ? "C'est gratuit pour lui. Le message est prêt, avec son prénom." : "Tu peux leur créer des séances avant même qu'ils arrivent."}
          onSkip={() => { setObInvites([{ name: "", email: "" }]); setObError(null); obAdvance(); }}
          cta={{ label: obInviteBusy ? "Envoi…" : hasEmail ? "Envoyer les invitations" : "Continuer", disabled: obInviteBusy, onClick: async () => {
            if (!(elite && hasEmail)) { obAdvance(); return; }
            setObInviteBusy(true); setObError(null);
            const failed = await sendObInvites();
            setObInviteBusy(false);
            if (failed.length) {
              // Les invitations réussies sont retirées de la liste : un nouvel essai ne renvoie que les ratées.
              setObInvites(prev => { const left = prev.filter(r => failed.includes(r.email.trim())); return left.length ? left : [{ name: "", email: "" }]; });
              setObError(`Invitation non envoyée à ${failed.join(", ")}. Vérifie l'adresse et réessaie, ou passe cette étape.`);
              return;
            }
            setObInvitesSent(true);
            obAdvance();
          } }}>
          <InviteForm inviteCode={obInviteCode} invites={obInvites} setInvites={setObInvites} error={obError} readyMessage />
        </QuestionShell>
      );
    }
  }

  const isDarkStep = DARK_STEPS.includes(currentStep);
  const stepAnim = stepDirRef.current;

  return (
    /* Inscription (2026-10-28) : fond sombre de l'app, dans la continuité de l'AHA. Pas l'écran
       « vérifie tes emails » (EmailSentScreen), resté en clair. */
    <OnboardingBackground variant={isDarkStep ? "dark" : currentStep === "account" && !emailSent ? "glow" : "light"}>
      <div>

        <div key={currentStep} style={{ animation: `${stepAnim} 220ms cubic-bezier(.23,1,.32,1)` }}>
        {/* ── VALUE INTRO — rôle fusionné dedans (2026-09-04, expérimentation "value+rôle → AHA
            générique → signup", voir doc des paths en tête de fichier) : plus de step "role" séparé
            juste après, les 2 cartes de rôle sont désormais le CTA de cet écran lui-même — même
            mécanique de choix qu'avant (jamais présélectionné, clic = avance direct avec la
            transition "reconduction" avant decision), juste fusionnée avec le pitch de valeur au
            lieu d'un clic supplémentaire pour l'atteindre. Repli sur un CTA unique (pas de cartes)
            quand le rôle est déjà connu à l'arrivée (`?role=`/programme claimé, ou reprise Google) —
            redemander un choix déjà fait ailleurs serait une friction gratuite. Photo en fond plein
            viewport (POC v62) inchangée. */}
        {currentStep === "value_intro" && (() => {
          const isClaimed = !!(hasClaimedProgram && claimedProgramName);
          const roleKnownUpfront = !!(pendingData?.role || initialRole);
          // Nom court du programme claimé pour l'accroche : on coupe avant le tiret
          // (« Tendons & Ligaments — Renforcement 6 semaines » → « Tendons & Ligaments »),
          // et au-delà de 28 caractères on retombe sur l'accroche générique (titre trop long sur mobile).
          const claimedShortName = isClaimed ? claimedProgramName!.split(/\s[—–-]\s/)[0].trim() : "";
          const showClaimedName = claimedShortName.length > 0 && claimedShortName.length <= 28;

          const headline = claimedAthleteName
            ? <>Ton sportif <em>{claimedAthleteName}</em> t&apos;attend.</>
            : coachInviteName
            ? <>Ton coach <em>{coachInviteName}</em> t&apos;attend.</>
            : showClaimedName
            ? <>Ton programme <em>{claimedShortName}</em> ne sait pas que tu as mal dormi. <span style={{ color: CLR.accentLight }}>ThePerfClub, si.</span></>
            : <>Ton programme ne sait pas que tu as mal dormi. <span style={{ color: CLR.accentLight }}>ThePerfClub, si.</span></>;

          const subhead = "Sommeil, stress, courbatures : ta forme du jour ajuste la charge de tes séances. Le plan, lui, ne bouge pas.";

          function chooseRole(r: Role) {
            if (advancingRef.current) return;
            advancingRef.current = true;
            setRole(r); setRoleChosen(true); posthog.setPersonProperties({ role: r });
            setTimeout(() => advanceMaybeReconduction(), 300);
          }

          const roleCards = [
            { r: "athlete" as Role, icon: "🏃", label: "Pour moi",         sub: "Un programme qui s'ajuste à ta forme du jour.", badgeBg: `linear-gradient(145deg, ${CLR.accentTint}, #ffe0d0)` },
            { r: "coach"   as Role, icon: "🧑‍🏫", label: "Pour mes sportifs", sub: "Fais progresser tout ton groupe sans t'épuiser à tout replanifier.", badgeBg: `linear-gradient(145deg, ${CLR.infoTint}, #dde3ff)` },
          ];

          return (
            <div>
              {/* Fond photo plein viewport, cadré haut (comme le POC : background-position center top)
                  pour garder la tête du sportif visible plutôt que le centre géométrique de la photo.
                  "Signal du jour" (2026-09-03, 3e passe) déplacée à DROITE et sous le voile dégradé
                  (entre l'img et l'overlay, pas au-dessus) — demande explicite de Gildas : "sous
                  l'overlay de l'image". Toujours en flux propre à ce calque `position:fixed, inset:0`
                  (donc `position:absolute` ici, pas `fixed` — plus besoin de son propre `position:
                  fixed`, elle hérite déjà du calque photo qui couvre tout le viewport), donc aucun
                  impact sur la hauteur du reste de l'écran (voir doc d'AhaMorningCard plus haut :
                  la raison d'être du passage en position hors-flux). Même colonne que le footer
                  "Comment vas-tu l'utiliser ?" (padding 20 + maxWidth:colMaxWidth) mais poussée à
                  droite via `justifyContent:"flex-end"` au lieu du texte, aligné à gauche, juste en
                  dessous — outer wrapper en `pointerEvents:"none"` (bande décorative, purement
                  illustrative). */}
              <div style={{ position: "fixed", inset: 0, zIndex: 0 }}>
                {/* next/image (2026-09-17) — remplace l'<img> brut qui servait l'original
                    3550x4438px tel quel : next/image redimensionne/reconvertit (WebP/AVIF)
                    automatiquement pour la taille d'écran réelle, `priority` préserve le
                    comportement `fetchPriority="high"`/`loading="eager"` d'origine (élément LCP
                    de cet écran, le 1er de l'onboarding). */}
                <Image
                  src={claimedCover ?? DEFAULT_ONBOARDING_COVER}
                  alt=""
                  fill
                  priority
                  sizes="100vw"
                  style={{ objectFit: "cover", objectPosition: claimedCover ? "center" : "center 35%" }}
                />
                <div style={{ position: "absolute", left: 0, right: 0, top: colIsMd ? 72 : 56, padding: "0 20px", display: "flex", pointerEvents: "none" }}>
                  <div style={{ maxWidth: colMaxWidth, margin: "0 auto", width: "100%", display: "flex", justifyContent: "flex-end" }}>
                    <AhaMorningCard isMd={colIsMd} session={claimDemoAll} />
                  </div>
                </div>
                <div style={{ position: "absolute", inset: 0, background: `linear-gradient(180deg, ${alpha(CLR.night, 0.6)} 0%, ${alpha(CLR.night, 0.75)} 40%, ${alpha(CLR.night, 0.95)} 85%)` }} />
              </div>

              {/* Justifié à gauche + titre descendu (2026-09-03, demande explicite de Gildas, capture
                  de référence à l'appui) — `minHeight` monté 62vh→70vh pour que le bloc de texte,
                  ancré en bas de ce conteneur (`justifyContent:"flex-end"`), descende d'autant.
                  Alignement corrigé (3e passe, même jour — capture à l'appui montrant un vrai écart
                  entre ce bloc et le footer "Comment vas-tu l'utiliser ?", pas juste un problème de
                  cache) : la VRAIE cause n'était pas la formule de centrage elle-même mais l'endroit
                  où elle s'appliquait — ce bloc reste dans le flux normal, DANS la colonne déjà
                  centrée/paddée par `OnboardingBackground.tsx` (maxWidth 560/640/720 + padding
                  "36px 20px 120px", centrée via flex `justifyContent:center`), alors que le footer
                  juste en dessous y échappe entièrement via `position:fixed` et recalcule sa propre
                  colonne directement depuis la largeur du viewport. Deux bases de calcul différentes
                  = deux résultats différents, quelle que soit la formule utilisée à l'intérieur.
                  Fix : ce bloc échappe maintenant lui aussi à la colonne d'OnboardingBackground (même
                  technique "100vw + marges négatives" déjà utilisée ailleurs dans l'onboarding pour
                  sortir d'un parent paddé, ex. DecisionStep.tsx), puis applique EXACTEMENT la même
                  colonne que le footer (padding 20px + `maxWidth:colMaxWidth, margin:"0 auto"`) —
                  les deux blocs partent désormais de la même base (le viewport), garantissant un
                  alignement identique à toute largeur d'écran plutôt que deux formules qui ne
                  pouvaient que coïncider par hasard. */}
              <div style={{
                width: "100vw", position: "relative", left: "50%", marginLeft: "-50vw", marginRight: "-50vw", boxSizing: "border-box",
                zIndex: 1, display: "flex", flexDirection: "column", justifyContent: "flex-end", minHeight: "70svh", paddingBottom: roleKnownUpfront ? 110 : 100, paddingLeft: 20, paddingRight: 20,
              }}>
                <div style={{ maxWidth: colMaxWidth, margin: "0 auto", width: "100%", boxSizing: "border-box" }}>
                  <div style={{ ...TYPE.eyebrow, color: "rgba(255,255,255,.55)", marginBottom: 10 }}>ThePerfClub</div>
                  <div style={{ fontFamily: FONT.display, fontSize: "clamp(28px, 5vw, 40px)", fontWeight: FW.bold, letterSpacing: LS.tight, lineHeight: 1.08, marginBottom: 14, color: "#fff" }}>{headline}</div>
                  <div style={{ fontSize: FS.xl, color: "rgba(255,255,255,.62)", lineHeight: 1.55, maxWidth: 440, marginBottom: 8 }}>{subhead}</div>
                </div>
              </div>

              {roleKnownUpfront ? (
                <Actions
                  variant="dark"
                  onNext={() => {
                    if (advancingRef.current) return;
                    advancingRef.current = true;
                    setRoleChosen(true);
                    posthog.setPersonProperties({ role });
                    advanceMaybeReconduction();
                  }}
                  nextLabel={isClaimed ? "Voir mon programme personnalisé →" : "Commencer →"}
                />
              ) : (
                <div style={{ position: "fixed", left: 0, right: 0, bottom: 0, zIndex: 20, padding: "14px 20px calc(24px + env(safe-area-inset-bottom, 0px))" }}>
                  <div style={{ maxWidth: colMaxWidth, margin: "0 auto" }}>
                    <div style={{ fontSize: FS.base, fontWeight: FW.heavy, color: "rgba(255,255,255,.75)", marginBottom: 10 }}>
                      Comment vas-tu l&apos;utiliser ?
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                      {roleCards.map(({ r, icon, label, sub, badgeBg }) => {
                        const picked = roleChosen && role === r;
                        return (
                          <button type="button" key={r} onClick={() => chooseRole(r)} className="tpc-press"
                            style={{
                              cursor: "pointer", display: "flex", alignItems: "center", gap: 16, borderRadius: RADIUS.block, padding: "16px 18px",
                              width: "100%", textAlign: "left", font: "inherit", color: "inherit",
                              border: picked ? `2px solid ${CLR.accent}` : "1.5px solid rgba(255,255,255,.16)",
                              background: picked ? alpha(CLR.accent, 0.16) : "rgba(255,255,255,.08)",
                              backdropFilter: "blur(14px)", WebkitBackdropFilter: "blur(14px)",
                              transition: "transform .14s ease, filter .14s ease, border-color .15s ease, background .15s ease",
                            }}>
                            <div style={{ flexShrink: 0, width: 52, height: 52, borderRadius: RADIUS.block, background: badgeBg, display: "flex", alignItems: "center", justifyContent: "center", fontSize: FS["5xl"] }}>{icon}</div>
                            <div style={{ flex: 1 }}>
                              <div style={{ fontFamily: FONT.display, fontSize: FS.xl, fontWeight: FW.bold, letterSpacing: LS.snug, color: picked ? CLR.accentLight : "#fff", marginBottom: 2 }}>{label}</div>
                              <div style={{ fontSize: FS.base, color: "rgba(255,255,255,.6)", lineHeight: 1.35 }}>{sub}</div>
                            </div>
                            <div style={{ flexShrink: 0, color: "rgba(255,255,255,.35)", fontSize: FS["2xl"] }}>→</div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })()}

        {/* ── 3. ACCOUNT ── */}
        {currentStep === "account" && (emailSent ? <EmailSentScreen email={email} /> : renderAccountForm())}

        {/* ── DÉCISION — step propre à part entière (2026-09-04, retour final après 3 itérations la
             même journée — voir doc des paths en tête de fichier pour l'historique complet : fusion
             en toggle, puis split avec le carrousel, puis split avec un bloc statique, PUIS "il vaut
             mieux avoir l'étape propre 'aha' avant le signup... pour avoir de l'impact et de
             l'espace"). Accordéon+illustration (voir DecisionStep.tsx) — plein écran, son propre
             `onNext`/`onBack`, plus aucun lien avec le formulaire de compte. ── */}
        {currentStep === "decision_2a" && (
          <DecisionStep demoHardest={demoHardest} demoLightest={demoLightest} demoMiddle={demoMiddle} sport={sport} role={role} athleteName={name} session={claimDemoAll} bilanSes={claimBilanSes} recordTest={claimRecord} onNext={next} onBack={canGoBack ? goBack : undefined} />
        )}

        {/* Même step propre que decision_2a ci-dessus, voir sa doc. */}
        {currentStep === "decision_2b" && (
          <DecisionStep demoHardest={demoHardest} demoLightest={demoLightest} demoMiddle={demoMiddle} sport={sport} role={role} session={claimDemoAll} onNext={next} onBack={canGoBack ? goBack : undefined} />
        )}


        </div>
      </div>
    </OnboardingBackground>
  );
}
