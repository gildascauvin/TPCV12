"use client";

import { proposalOfDay } from "@/lib/sessionInsight";
import type { EstimatedSession } from "@/lib/watchEstimates";
import { openCoachSession } from "@/components/coach/CoachResultHost";
import { proposalPersonal } from "@/lib/autoregPersonal";
import { markPrimingSource } from "@/lib/primingSource";
import { useState, useCallback, useEffect, useRef } from "react";
import { usePendingBehaviorLogs } from "@/lib/behaviorLogs";
import { mergeLoggedBehaviors } from "@/lib/behaviorMerge";
import { validDecision } from "@/lib/autoregDecisionRecord";
import { todayRingState, type SessionRingState } from "@/components/calendar/SessionRing";
import { useSearchParams, useRouter } from "next/navigation";
import { openProgramSheet } from "@/lib/programSheet";
import { notifyOnboardingProgressSoon } from "@/lib/onboardingProgress";
import dynamic from "next/dynamic";
import posthog from "@/lib/ph";
import { format, addDays, subDays, startOfWeek } from "date-fns";
import { fr } from "date-fns/locale";
import { toast } from "@/lib/toast";
import { useSessionSeries } from "@/hooks/useSessionSeries";
import { newSeriesId } from "@/lib/sessionSeries";
import { haptic } from "@/lib/native";
import { undoableDelete } from "@/lib/undoable";
import { PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { createClient } from "@/lib/supabase/client";
import { realToView, demoToView, buildWellnessMap } from "@/lib/coachSessions";
import { useBreakpoint } from "@/hooks/useBreakpoint";
import { useRefreshOnFocus } from "@/hooks/useRefreshOnFocus";
import { usePaywall } from "@/hooks/usePaywall";
import { useSandboxGate } from "@/hooks/useSandboxGate";
import UnsavedBanner from "@/components/paywall/UnsavedBanner";

import CalendarHeader from "@/components/calendar/CalendarHeader";
import CoachPageBg from "@/components/calendar/CoachPageBg";
import PlanningRingShared from "@/components/calendar/PlanningRing";
import DiffGaugeShared from "@/components/calendar/DiffGauge";
import DayColumn from "@/components/calendar/DayColumn";
import { DroppableDay, DraggableSessionCard, makePlanningDragEndHandler, PlanningDnd } from "@/components/calendar/DraggablePlanning";
import EmptySessionState from "@/components/sessions/EmptySessionState";
import ProgramBanner from "@/components/programs/ProgramBanner";
import { scrollIntoViewX } from "@/lib/scrollIntoViewX";
import { usePlanningScroll, PlanningScrollViews, PlanningLayoutToggle } from "@/components/calendar/PlanningScrollViews";
import PlanningCurve, { PlanningCurveBand } from "@/components/calendar/PlanningCurve";
import { curveDay, curveNotes, usualRestRun, withRestNudge, withRecupGauge, flashDayCard, type CurveDay } from "@/lib/planningCurve";
import { ACTIVITY_RECONDUIRE, ACTIVITY_LABEL_CHANGED } from "@/components/layout/ActivityPill";
import type { CoachAthlete, CoachViewSession, Session, CoachSession, SubscriptionStatus, Program, ExerciseAttachments, WellnessDaily } from "@/types";
import { computeDecisionCard, decisionCardColor, type DecisionDay } from "@/lib/decisionCard";
import { computeWeekOverWeekTrend } from "@/lib/trainingLoad";
import AthleteFilterBar, { useCoachAthleteFilterStorage } from "@/components/coach/AthleteFilterBar";
import AutoregButtons from "@/components/sessions/AutoregButtons";
import { pickRelevantAssignment, findProgramForWeek, programWeekTag } from "@/lib/programAssignment";
import { programSportEmoji } from "@/lib/sportCategories";
import { parseAndApply } from "@/lib/loadAdjust";
import { NO_ADJUST, adjustNotesCharge, adjustDifficultyCharge, type ChargeAdjust } from "@/lib/chargeAdjust";
import { applyAutoregDifficulty, seanceZoneX } from "@/lib/autoregulation";
import { typicalFrom } from "@/lib/typicalRecovery";
import { moveExerciseLine } from "@/lib/exerciseMediaReindex";
import { computeWellnessBaselineAt, relativeZoneLabel, wellnessZByDate, relativeWellnessByDate } from "@/lib/wellnessBaseline";
import { CLR, FS, FW, LS, RADIUS, GRAD, SHADOW, alpha, FONT, TYPE } from "@/lib/theme";
import { buttonStyle } from "@/components/ui/Button";

/* Modales/drawers ouverts sur demande — même traitement next/dynamic que WeekClient.tsx
   (2026-09-17) : leur JS (CoachSessionModal → ExerciseBlockEditor, ProgramLibraryPage →
   ProgramBuilderModal → tout l'éditeur de programme + dnd-kit) part dans des chunks séparés,
   chargés au clic plutôt que dans le bundle initial de /coach/planning. */
const SandboxGateModal = dynamic(() => import("@/components/paywall/SandboxGateModal"));
const PaywallModal = dynamic(() => import("@/components/paywall/PaywallModal"));
const PrimingJourneyModal = dynamic(() => import("@/components/paywall/PrimingJourneyModal"));
const BilanCarousel = dynamic(() => import("@/components/bilan/BilanCarousel"));
const WelcomeModal = dynamic(() => import("@/components/onboarding/WelcomeModal"));
const CoachSessionModal = dynamic(() => import("@/components/coach/CoachSessionModal"));
const CoachCompleteModal = dynamic(() => import("@/components/coach/CoachCompleteModal"));
const DuplicateModal = dynamic(() => import("@/components/sessions/DuplicateModal"));
const ReconduireModal = dynamic(() => import("@/components/sessions/ReconduireModal"));
const ProgramLibraryPage = dynamic(() => import("@/components/programs/ProgramLibraryPage"));
const ProfileDrawer = dynamic(() => import("@/components/profile/ProfileDrawer"));

function dayWellness(
  athlete: CoachAthlete,
  dateStr: string,
  wellnessMap: Record<string, Record<string, number>>,
  demoHistory?: Record<string, WellnessDaily[]>
): number | null {
  if (athlete.user_id) {
    // Vrai sportif : uniquement la ligne wellness_daily réelle de ce jour, jamais de repli
    // sur athlete.wellness_score (denormalisé, peut dater de plusieurs jours).
    return wellnessMap[athlete.user_id]?.[dateStr] ?? null;
  }
  // Démo : historique synthétique déterministe (coachWellnessScoreFor, src/lib/sandboxFixtures.ts —
  // même fonction que /coach et /coach/athletes) si disponible pour ce jour précis ; repli sur le
  // score statique du profil pour les jours hors de la fenêtre construite (ex. futur, jamais
  // synthétisé — même convention que les vrais sportifs, pas de wellness futur).
  const row = demoHistory?.[athlete.id]?.find(w => w.date === dateStr);
  return row ? (row.base_score ?? row.score ?? athlete.wellness_score) : athlete.wellness_score;
}

/* DiffGauge — alias du composant partagé, encore utilisé par la vue mois. */
const DiffGauge = DiffGaugeShared;

interface Props {
  firstDecisionOn?: string | null;
  userId: string;
  coachName: string | null;
  athletes: CoachAthlete[];
  initialSessions: CoachViewSession[];
  initialWellnessMap: Record<string, Record<string, number>>;
  subscriptionStatus: SubscriptionStatus;
  initialDate?: string;
  /* Sandbox uniquement (2026-08-19) — voir TodayClient.tsx pour le détail du mécanisme. */
  sandboxMode?: boolean;
  /* Historique wellness pour la baseline personnelle (Z-score, src/lib/wellnessBaseline.ts) — clé =
     user_id pour un vrai sportif (~21j glissants avant aujourd'hui), clé = athlete.id pour un
     sportif démo (historique synthétique déterministe, coachWellnessScoreFor — même fonction que
     /coach et /coach/athletes, pas de calcul séparé). Absent/pas d'entrée pour ce jour = repli
     cold-start automatique, comme partout ailleurs. */
  wellnessBaselineHistory?: Record<string, WellnessDaily[]>;
  /* Entraînements montre non notés, difficulté estimée (watchEstimates.ts) : pour la charge de la
     décision seulement, jamais affichés comme séances. Clé = athlete.id. */
  watchEstimates?: Record<string, EstimatedSession[]>;
}

export default function CoachPlanningClient({ userId, coachName, athletes, initialSessions, initialWellnessMap, subscriptionStatus, initialDate, sandboxMode = false, wellnessBaselineHistory: initialWellnessBaselineHistory = {}, watchEstimates = {}, firstDecisionOn = null }: Props) {
  const supabase = createClient();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isMd, isLg } = useBreakpoint();
  useRefreshOnFocus();
  const realPaywall = usePaywall(subscriptionStatus);
  const sandboxPaywall = useSandboxGate("coach");
  const { paywallStep, setPaywallStep, billing, setBilling, allowDismiss, requireSubscription, handleDismiss, isActive } = sandboxMode ? sandboxPaywall : realPaywall;
  const todayStr = format(new Date(), "yyyy-MM-dd");
  /* Freemium (2026-09-30) : programmation et assignation libres (seule la sandbox garde sa porte
     d'inscription). Les décisions ne se lisent qu'avec un abonnement — sauf, le jour de sa 1re
     décision, celle de son propre sportif démo (même règle que Coach Control). */
  const gateInput = sandboxMode ? requireSubscription : <T,>(fn: () => T | Promise<T>) => Promise.resolve(fn());
  // 1re décision de chaque sportif en clair (posée par Coach Control, coach_athletes.first_decision_on).
  const canDecideFor = (_a: { first_decision_on?: string | null }) =>
    sandboxMode || isActive; /* plus de jour offert (08/11) */

  // "Tous" (2026-09-24, voir POC poc-coach-context_6.html, basePlanning() branche selectedAthleteId
  // ==="all") — selectedAthleteId devient explicitement nullable : `null` = Tous, choisi seulement
  // via un clic délibéré sur la puce "Équipe" (AthleteFilterBar, plus bas). Le défaut au montage
  // reste le 1er sportif, comme avant — Tous n'est jamais le comportement initial implicite.
  const defaultAthleteId = searchParams.get("athlete") ?? athletes[0]?.id ?? "";
  const [selectedAthleteId, setSelectedAthleteId] = useState<string | null>(defaultAthleteId);
  const [selectedDate, setSelectedDate] = useState(initialDate ?? todayStr);
  const [navKey, setNavKey] = useState(0);
  const slideDirRef  = useRef<"left" | "right">("left");
  const lastWheelNav = useRef(0);
  const calGridRef   = useRef<HTMLDivElement>(null);
  const dayRefs      = useRef<(HTMLDivElement | null)[]>([]);
  const [sessions, setSessions] = useState<CoachViewSession[]>(initialSessions);
  const [wellnessMap, setWellnessMap] = useState(initialWellnessMap);
  // Historique glissant par sportif pour la baseline personnelle (Z-score) — ANCRÉ SUR LA SEMAINE/
  // LE MOIS AFFICHÉS, pas sur "aujourd'hui" (même bug/fix que WeekClient.tsx/TodayClient.tsx : sans
  // ça, naviguer vers une période passée réduit progressivement l'historique disponible jusqu'à
  // retomber à tort sur l'ancien libellé absolu malgré des mois de données réelles). Refetché dans
  // handleDateChange(), remplacé entièrement à chaque navigation.
  const [wellnessBaselineHistory, setWellnessBaselineHistory] = useState<Record<string, WellnessDaily[]>>(initialWellnessBaselineHistory);
  // Historique COMPLET par sportif (pas de filtre de date), dédié au calendrier popup uniquement —
  // jamais refetché à la navigation semaine/mois (2026-09-26, fix, même cause que WeekClient.tsx :
  // "je n'ai pas toujours tous les wellness rings quand je vais dans le passé"). `wellnessBaseline-
  // History` ci-dessus est ANCRÉ SUR LA SEMAINE/LE MOIS AFFICHÉS (`.lte("date", sun)`) — naviguer
  // vers une période passée en réduisait la fenêtre, laissant tout jour entre cette période et
  // aujourd'hui sans donnée pour la ring. Séparé, ne sert QUE le popup, keyed par user_id (RLS
  // `coach_read_athlete_wellness` autorise déjà ce fetch direct pour un sportif réel lié, même
  // pattern que handleDateChange ci-dessous).
  const [popupWellnessHistory, setPopupWellnessHistory] = useState<Record<string, WellnessDaily[]>>({});
  const [addingDate, setAddingDate] = useState<string | null>(null);
  const [editingSession, setEditingSession] = useState<CoachViewSession | null>(null);
  /* Séance faite d'un sportif : l'écran de résultat d'abord (verdict, ressenti vs prévu), l'éditeur
     derrière « Modifier la séance » (2026-10-23). */
  const openSessionOrResult = (sess: CoachViewSession) => {
    const name = athletes.find(x => x.id === sess.athlete_id)?.name?.split(" ")[0] ?? "Ton sportif";
    openCoachSession(sess, sessions, name, () => setEditingSession(sess));
  };
  /* Bloc difficulté · durée d'une séance faite : l'écran de résultat, « Modifier la séance » rouvre la note. */
  const completeOrResult = (sess: CoachViewSession) => {
    if (!sess.done) { setCompleting(sess); return; }
    const name = athletes.find(x => x.id === sess.athlete_id)?.name?.split(" ")[0] ?? "Ton sportif";
    openCoachSession(sess, sessions, name, () => setCompleting(sess));
  };
  const [completing, setCompleting] = useState<CoachViewSession | null>(null);
  const [bilanFor, setBilanFor] = useState<{ subject: { athleteId: string; name: string }; kind: "week" | "month" | "all"; anchor: string } | null>(null);
  const [duplicating, setDuplicating] = useState<CoachViewSession | null>(null);
  const [showReconduire, setShowReconduire] = useState(false);
  const [decisionTick, setDecisionTick] = useState(0);
  // Aperçu live de la décharge/surcharge en cours de sélection sur la jauge de décision (2026-09-24,
  // fix — même mécanisme que TodayClient.tsx/CoachAthleteCard.tsx, manquait ici en Planning).
  const [autoregPreview, setAutoregPreview] = useState<{ sessionId: string; pct: number } | null>(null);
  /* Nœud des CTA d'ajustement dans la carte décision du jour (portail d'AutoregButtons, 2026-09-30) :
     la jauge reste dans la carte séance, Maintenir/Appliquer passent sous le texte de la reco. */
  const [autoregActionsSlot, setAutoregActionsSlot] = useState<HTMLDivElement | null>(null);
  const [showWelcome, setShowWelcome] = useState(false);
  // Uniquement le "+" central (quickadd=program) — s'ouvre toujours directement sur le picker de
  // création ("new"), jamais sur l'écran liste (voir ProgramLibraryPage.tsx : la liste n'est plus
  // jamais affichée depuis cette modale, seule /coach/programmes — via la bottom nav — la montre).
  const [showLibrary, setShowLibrary] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [, setActiveProgram] = useState<Program | null>(null);
  const [, setActiveProgramWeek] = useState<number>(-1);
  const [, setActiveProgramStartDate] = useState<string | null>(null);
  // Tous les assignments actifs de l'athlète (il peut en enchaîner plusieurs dans le futur) —
  // sert à trouver quel programme couvre la semaine réellement affichée (navigation).
  const [activeAssignments, setActiveAssignments] = useState<{ id: string; start_date: string; programs: Program | Program[] | null }[]>([]);
  // Label "Séances libres" par semaine (clé = lundi) : édité par le coach ici, ou par le sportif
  // sur /week — valeur de base sur athlete.free_training_label (mergée server-side, page.tsx),
  // override local par athleteId le temps que la donnée serveur se resynchronise.
  const [freeLabelOverrides, setFreeLabelOverrides] = useState<Record<string, Record<string, string>>>({});

  useEffect(() => {
    const id = searchParams.get("athlete");
    if (id && athletes.find(a => a.id === id)) setSelectedAthleteId(id);
    // `athletes` volontairement absent des deps : cet effet ne doit resynchroniser la
    // sélection que sur un vrai changement d'URL (?athlete=), jamais quand seule la
    // référence du tableau change (ex. router.refresh() au retour de focus fenêtre) —
    // sinon un clic manuel sur un autre onglet sportif se fait silencieusement écraser.
  }, [searchParams]); // eslint-disable-line react-hooks/exhaustive-deps

  // Persistance partagée de la sélection sportif entre onglets coach (2026-09-24) — même clé
  // localStorage que Coach Control (AthleteFilterBar.tsx) : sélectionner un sportif sur /coach puis
  // naviguer ici y retrouve la même sélection, sans `?athlete=` explicite dans l'URL. Hydraté APRÈS
  // le montage (pas dans `defaultAthleteId`, évite un mismatch SSR — localStorage n'existe pas côté
  // serveur) et UNIQUEMENT si l'URL n'imposait déjà rien — `?athlete=` reste toujours prioritaire.
  const athleteFilterStorage = useCoachAthleteFilterStorage();
  useEffect(() => {
    if (searchParams.get("athlete")) return;
    const stored = athleteFilterStorage.read();
    if (stored && athletes.find(a => a.id === stored)) setSelectedAthleteId(stored);
    else if ((stored ?? null) !== (selectedAthleteId ?? null)) athleteFilterStorage.write(selectedAthleteId ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /* La feuille des programmes (ActivityPill) suit la sélection par ce même stockage (30/11) : toute sélection
     faite ici, y compris celle par défaut, y est écrite. Le 1er rendu est réglé par l'effet ci-dessus. */
  const syncedOnce = useRef(false);
  useEffect(() => {
    if (!syncedOnce.current) { syncedOnce.current = true; return; }
    if ((athleteFilterStorage.read() ?? null) !== (selectedAthleteId ?? null)) athleteFilterStorage.write(selectedAthleteId ?? null);
  }, [selectedAthleteId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const fromOnboarding = searchParams.get("welcome") === "1";
    const alreadySeen = localStorage.getItem(`welcome_shown_coach_${userId}`);
    if (fromOnboarding && !alreadySeen) setShowWelcome(true);
  }, [userId, searchParams]); // eslint-disable-line react-hooks/exhaustive-deps


  /* Lien vers une séance (30/11, « accès à la séance test ») : ?seance=<id>&date=<jour> va à ce jour et l'ouvre. */
  const [wantSeance, setWantSeance] = useState<string | null>(null);
  useEffect(() => {
    const id = searchParams.get("seance"), d = searchParams.get("date");
    if (!id) return;
    if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) handleDateChange(d);
    setWantSeance(id);
    const params = new URLSearchParams(searchParams.toString());
    params.delete("seance"); params.delete("date");
    router.replace(params.toString() ? `${window.location.pathname}?${params.toString()}` : window.location.pathname);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);
  useEffect(() => {
    if (!wantSeance) return;
    const s = sessions.find(x => x.id === wantSeance);
    if (s) { setEditingSession(s); setWantSeance(null); }
  }, [sessions, wantSeance]);

  /* "+" central de la nav (2026-08-31) : ?quickadd=session|program ouvre directement le bon
     flow, puis nettoie l'URL — sinon revenir en arrière rouvrirait la modale. Déps sur
     `searchParams` (pas `[]`) : cliquer le "+" depuis /coach/planning lui-même (déjà monté) ne
     remonte pas le composant, un effet à `[]` ne se redéclencherait donc jamais et le clic
     resterait silencieusement sans effet (perçu comme un lag, cf. retour utilisateur). */
  useEffect(() => {
    const quickAdd = searchParams.get("quickadd");
    if (!quickAdd) return;
    if (quickAdd === "session") setAddingDate(todayStr);
    else if (quickAdd === "program") setShowLibrary(true);
    const params = new URLSearchParams(searchParams.toString());
    params.delete("quickadd");
    // Chemin courant (la démo vit sous /sandbox/coach/planning : l'ancien chemin en dur la faisait sortir de la démo).
    router.replace(params.toString() ? `${window.location.pathname}?${params.toString()}` : window.location.pathname);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const athlete = selectedAthleteId === null ? null : (athletes.find(a => a.id === selectedAthleteId) ?? athletes[0] ?? null);
  /* Comportements notés par le sportif sélectionné, en attente de son point forme (15/12, parité coach) : sa frise les montre. */
  const athletePendingLogs = usePendingBehaviorLogs(athlete?.user_id, !sandboxMode);

  function freeLabelsFor(a: CoachAthlete): Record<string, string> {
    return freeLabelOverrides[a.id] ?? (a.free_training_label as Record<string, string> | undefined) ?? {};
  }

  async function setFreeLabelForWeek(a: CoachAthlete, mondayStr: string, label: string) {
    const value = label.trim();
    const next = { ...freeLabelsFor(a) };
    if (value) next[mondayStr] = value; else delete next[mondayStr];
    setFreeLabelOverrides(prev => ({ ...prev, [a.id]: next }));
    if (sandboxMode) return;
    await fetch("/api/coach/free-label", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ athleteId: a.id, monday: mondayStr, label: value }),
    });
  }

  // Fetch active program for selected athlete
  useEffect(() => {
    if (!athlete) { setActiveProgram(null); setActiveProgramWeek(-1); setActiveProgramStartDate(null); setActiveAssignments([]); return; }
    async function fetchAthleteProgram() {
      let q = supabase
        .from("program_assignments")
        .select("*, programs(*)")
        .eq("status", "active");
      if (athlete!.user_id) q = q.eq("user_id", athlete!.user_id);
      else q = q.eq("athlete_id", athlete!.id);
      const { data } = await q;
      setActiveAssignments(data ?? []);
      const picked = pickRelevantAssignment(data ?? []);
      if (picked?.programs) {
        const prog = (Array.isArray(picked.programs) ? picked.programs[0] : picked.programs) as Program;
        setActiveProgram(prog);
          setActiveProgramStartDate(picked.start_date);
        const diffMs = Date.now() - new Date(picked.start_date + "T12:00:00").getTime();
        const weekIdx = Math.floor(diffMs / (7 * 24 * 60 * 60 * 1000));
        setActiveProgramWeek(weekIdx >= 0 && weekIdx < prog.weeks_count ? weekIdx : -1);
      } else {
        setActiveProgram(null); setActiveProgramWeek(-1); setActiveProgramStartDate(null);
      }
    }
    fetchAthleteProgram();
  }, [athlete?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Fetch unique par sportif réel sélectionné, indépendant de la navigation — voir le commentaire
  // sur l'état popupWellnessHistory plus haut.
  useEffect(() => {
    if (sandboxMode || !athlete?.user_id) return;
    const uid = athlete.user_id;
    supabase.from("wellness_daily").select("*").eq("user_id", uid).then(({ data }) => {
      if (data) setPopupWellnessHistory(prev => ({ ...prev, [uid]: data }));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [athlete?.user_id]);

  // Realtime: sync athlete's sessions and wellness as they change
  useEffect(() => {
    if (!athlete?.user_id) return;
    const uid = athlete.user_id;

    const channel = supabase
      .channel(`coach-watch-${uid}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "sessions", filter: `user_id=eq.${uid}` },
        (payload) => {
          if (payload.eventType === "INSERT") {
            const s = realToView(payload.new as Session, athletes);
            if (s.athlete_id) setSessions(prev => prev.find(x => x.id === s.id) ? prev : [...prev, s]);
          } else if (payload.eventType === "UPDATE") {
            const s = realToView(payload.new as Session, athletes);
            setSessions(prev => prev.map(x => x.id === s.id ? { ...s, athlete_id: x.athlete_id } : x));
          } else if (payload.eventType === "DELETE") {
            setSessions(prev => prev.filter(x => x.id !== (payload.old as any).id));
          }
        })
      .on("postgres_changes", { event: "*", schema: "public", table: "wellness_daily", filter: `user_id=eq.${uid}` },
        (payload) => {
          const row = payload.new as WellnessDaily & { score: number | null };
          if (row?.score != null) {
            setWellnessMap(prev => ({
              ...prev,
              [uid]: { ...(prev[uid] ?? {}), [row.date]: row.score! },
            }));
          }
          if (row) {
            setPopupWellnessHistory(prev => {
              const existing = prev[uid] ?? [];
              return { ...prev, [uid]: [...existing.filter(w => w.date !== row.date), row] };
            });
          }
        })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [athlete?.user_id]);

  const weekStart = startOfWeek(new Date(selectedDate + "T12:00:00"), { weekStartsOn: 1 });
  const weekDates = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));

  /* ↻ du bandeau d'activité (2026-10-04) : reconduit la semaine affichée du sportif sélectionné ;
     depuis une autre page, le bandeau arrive ici avec ?athlete=…&reconduire=<lundi>. */
  useEffect(() => {
    const onReconduire = (e: Event) => {
      const d = (e as CustomEvent<{ monday: string; athleteId: string | null; handled: boolean }>).detail;
      if (!athlete || (d.athleteId && d.athleteId !== athlete.id)) return;
      d.handled = true;
      if (d.monday !== format(weekDates[0], "yyyy-MM-dd")) handleDateChange(d.monday);
      setShowReconduire(true);
    };
    window.addEventListener(ACTIVITY_RECONDUIRE, onReconduire);
    return () => window.removeEventListener(ACTIVITY_RECONDUIRE, onReconduire);
  });
  useEffect(() => {
    const onLabel = (e: Event) => {
      const d = (e as CustomEvent<{ monday: string; label: string | null; athleteId: string | null }>).detail;
      const a = athletes.find(x => x.id === d.athleteId);
      if (!a) return;
      setFreeLabelOverrides(prev => {
        const n = { ...freeLabelsFor(a), ...(prev[a.id] ?? {}) };
        if (d.label) n[d.monday] = d.label; else delete n[d.monday];
        return { ...prev, [a.id]: n };
      });
    };
    window.addEventListener(ACTIVITY_LABEL_CHANGED, onLabel);
    return () => window.removeEventListener(ACTIVITY_LABEL_CHANGED, onLabel);
  });
  useEffect(() => {
    const monday = searchParams.get("reconduire");
    if (!monday || !/^\d{4}-\d{2}-\d{2}$/.test(monday) || !athlete) return;
    if (monday !== format(weekDates[0], "yyyy-MM-dd")) handleDateChange(monday);
    setShowReconduire(true);
    const params = new URLSearchParams(searchParams.toString());
    params.delete("reconduire");
    router.replace(params.toString() ? `${window.location.pathname}?${params.toString()}` : window.location.pathname);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, athlete?.id]);

  // Vues défilantes (colonne mobile / bloc desktop, POC 2026-10-26) — PlanningScrollViews.tsx.
  const planning = usePlanningScroll({ selectedDate, isLg, loadRange: (a, b) => loadRange(a, b), onVisibleDate: setSelectedDate });

  async function handleDateChange(date: string) {
    setSelectedDate(date);
    planning.onDateChange(date);
    // Sandbox : le fixture initial couvre déjà -14/+14 jours (voir sandboxFixtures.ts) — un
    // refetch réseau écraserait cette fenêtre avec un résultat vide pour un coach_id fictif.
    if (sandboxMode) return;
    const mon = format(startOfWeek(new Date(date + "T12:00:00"), { weekStartsOn: 1 }), "yyyy-MM-dd");
    const sun = format(addDays(startOfWeek(new Date(date + "T12:00:00"), { weekStartsOn: 1 }), 6), "yyyy-MM-dd");
    const sinceBaseline = format(subDays(startOfWeek(new Date(date + "T12:00:00"), { weekStartsOn: 1 }), 42), "yyyy-MM-dd");
    await loadRange(mon, sun, sinceBaseline);
  }

  /* Séances (vrais sportifs + démo) et wellness de tous les sportifs sur [mon, sun], fusionnés dans
     l'état ; `sinceBaseline` fourni = recharge aussi l'historique de baseline ancré sur `sun` (vue
     semaine). Sans lui (vues défilantes, plages successives), la baseline reste celle de la semaine. */
  /* Plages chargées pour la courbe du calendrier du mois (en plus de la fenêtre initiale −42 / +21 j). */
  const [curveRanges, setCurveRanges] = useState<{ start: string; end: string }[]>([]);
  async function loadRange(mon: string, sun: string, sinceBaseline?: string) {
    if (sandboxMode) return;
    const realUserIds = athletes.filter(a => a.user_id).map(a => a.user_id!);
    const allAthleteIds = athletes.map(a => a.id);
    // Séances : un jour de plus de chaque côté, voisins de loadRule au bord de la plage (30/11).
    const from = format(subDays(new Date(mon + "T12:00:00"), 1), "yyyy-MM-dd");
    const to = format(addDays(new Date(sun + "T12:00:00"), 1), "yyyy-MM-dd");

    const [realRes, coachRes, wellnessRes, baselineRes] = await Promise.all([
      realUserIds.length
        ? supabase.from("sessions").select("*").in("user_id", realUserIds).gte("date", from).lte("date", to)
        : Promise.resolve({ data: [] }),
      allAthleteIds.length
        ? supabase.from("coach_sessions").select("*").eq("coach_id", userId).in("athlete_id", allAthleteIds).gte("date", from).lte("date", to)
        : Promise.resolve({ data: [] }),
      realUserIds.length
        ? supabase.from("wellness_daily").select("user_id, date, score, base_score").in("user_id", realUserIds).gte("date", mon).lte("date", sun)
        : Promise.resolve({ data: [] }),
      realUserIds.length && sinceBaseline
        ? supabase.from("wellness_daily").select("*").in("user_id", realUserIds).gte("date", sinceBaseline).lte("date", sun)
        : Promise.resolve({ data: [] as WellnessDaily[] }),
    ]);

    const newSessions: CoachViewSession[] = [
      ...(realRes.data || []).map(s => realToView(s as Session, athletes)),
      ...(coachRes.data || []).map(s => demoToView(s as CoachSession)),
    ];

    setSessions(prev => {
      const out = prev.filter(s => s.date < from || s.date > to);
      return [...out, ...newSessions];
    });

    const newWellness = buildWellnessMap(
      (wellnessRes.data || []) as { user_id: string; date: string; score: number | null; base_score: number | null }[]
    );
    setWellnessMap(prev => {
      const merged = { ...prev };
      for (const uid of Object.keys(newWellness)) {
        merged[uid] = { ...(merged[uid] ?? {}), ...newWellness[uid] };
      }
      return merged;
    });

    if (!sinceBaseline) return;
    const newBaselineHistory: Record<string, WellnessDaily[]> = {};
    for (const row of (baselineRes.data || []) as WellnessDaily[]) {
      (newBaselineHistory[row.user_id] ??= []).push(row);
    }
    setWellnessBaselineHistory(newBaselineHistory);
  }

  async function callSessionAPI(body: object): Promise<{ ok: boolean; session?: any; _real?: boolean }> {
    const res = await fetch("/api/coach/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return res.json();
  }

  /* Autosave universel (2026-09-06) — création ET édition, un seul upsert :
     - `id` fourni → met à jour cette ligne pour `athleteIds[0]` (toujours un seul destinataire, la
       "cible" autosave côté CoachSessionModal — voir ce fichier).
     - `id` absent → crée une ligne par `athleteId` fourni. Sert à la fois le tout premier autosave
       (un seul id, la cible) et l'action explicite "Dupliquer (N) →" (les extras uniquement, jamais
       la cible déjà créée par ailleurs). Ne ferme jamais le drawer — `onClose` s'en charge. */
  const saveSession = useCallback(async (data: { name: string; notes: string; date: string; target_difficulty: number; exercise_media: Record<string, ExerciseAttachments> }, athleteIds: string[], id?: string) => {
    notifyOnboardingProgressSoon();
    if (id) {
      const primaryId = athleteIds[0];
      if (!primaryId) return;
      const result = await callSessionAPI({ action: "update", athleteId: primaryId, sessionId: id, data });
      if (!result.ok) throw new Error("update failed");
      setSessions(prev => prev.map(s => s.id === id ? { ...s, ...data } as CoachViewSession : s));
      return { id };
    }
    const results = await Promise.all(athleteIds.map(aid => callSessionAPI({ action: "add", athleteId: aid, data })));
    if (results.every(r => !r.ok)) throw new Error("create failed");
    const created: CoachViewSession[] = results
      .filter(r => r.ok && r.session)
      .map(r => r._real ? realToView(r.session as Session, athletes) : demoToView(r.session as CoachSession));
    setSessions(prev => [...prev, ...created]);
    return created[0] ? { id: created[0].id, created: created.map(c => ({ id: c.id, athleteId: c.athlete_id })) } : undefined;
  }, [athletes]);

  // Annulable 5 s (lib/undoable.ts), comme côté sportif : retirée de l'écran tout de suite, effacée ensuite.
  const deleteSession = useCallback(async (target?: CoachViewSession) => {
    const removed = target ?? editingSession;
    if (!removed || !athlete) return;
    const athleteId = athlete.id;
    setSessions(prev => prev.filter(s => s.id !== removed.id));
    setEditingSession(null);
    undoableDelete({
      key: `session:${removed.id}`,
      message: "Séance supprimée",
      commit: () => callSessionAPI({ action: "delete", athleteId, sessionId: removed.id }),
      undo: () => setSessions(prev => prev.some(s => s.id === removed.id) ? prev : [...prev, removed]),
    });
  }, [editingSession, athlete]);

  const completeSession = useCallback(async (data: { rpe: number; duration: number }) => {
    if (!completing || !athlete) return;
    const result = await callSessionAPI({ action: "complete", athleteId: athlete.id, sessionId: completing.id, data });
    if (result.ok) {
      haptic("success");
      const updated: CoachViewSession = { ...completing, done: true, rpe: data.rpe, duration: data.duration };
      setSessions(prev => prev.map(s => s.id === updated.id ? updated : s));
      /* Comme le sportif après sa séance (2026-10-24) : l'écran de résultat s'ouvre tout de suite. */
      openCoachSession(updated, sessions.map(s => s.id === updated.id ? updated : s), athlete.name.split(" ")[0], () => setEditingSession(updated));
    }
    setCompleting(null);
  }, [completing, athlete, sessions]);

  const moveSessionToDate = useCallback(async (session: CoachViewSession, newDate: string, silent = false) => {
    if (session.date === newDate || !athlete) return;
    setSessions(prev => prev.map(s => s.id === session.id ? { ...s, date: newDate } : s));
    const result = await callSessionAPI({ action: "update", athleteId: athlete.id, sessionId: session.id, data: { date: newDate } });
    if (!result.ok) { setSessions(prev => prev.map(s => s.id === session.id ? { ...s, date: session.date } : s)); return; }
    // Confirmation + retour arrière (2026-10-27, même toast que /week).
    if (!silent) toast(`Séance déplacée au ${format(new Date(newDate + "T12:00:00"), "EEEE d", { locale: fr })}`, {
      action: { label: "Annuler", onClick: () => { void moveSessionToDate({ ...session, date: newDate }, session.date, true); } },
    });
  }, [athlete]);

  /* Déplace une ligne d'exercice — réordonnancement dans la même séance, ou drag cross-séance
     (2026-09-17) : `toSessionId` peut différer de `fromSessionId` (toujours le même sportif —
     une seule colonne athlète affichée à la fois), `toIdx: null` = ajout en fin de séance cible.
     `moveExerciseLine` recale aussi `exercise_media` des deux séances. */
  const moveExercise = useCallback(async (fromSessionId: string, fromIdx: number, toSessionId: string, toIdx: number | null) => {
    if (!athlete) return;
    const sameSession = fromSessionId === toSessionId;
    if (sameSession && toIdx === fromIdx) return;
    const fromSession = sessions.find(s => s.id === fromSessionId);
    const toSession = sameSession ? fromSession : sessions.find(s => s.id === toSessionId);
    if (!fromSession || !toSession) return;
    const result = moveExerciseLine({
      fromNotes: fromSession.notes, fromMedia: fromSession.exercise_media, fromIdx,
      toNotes: toSession.notes, toMedia: toSession.exercise_media, toIdx,
      sameSession,
    });
    if (!result) return;
    const prevFrom = { notes: fromSession.notes, exercise_media: fromSession.exercise_media };
    const prevTo = { notes: toSession.notes, exercise_media: toSession.exercise_media };
    setSessions(prev => prev.map(s => {
      if (s.id === fromSessionId) return { ...s, notes: result.source.notes, exercise_media: result.source.media };
      if (s.id === toSessionId) return { ...s, notes: result.target.notes, exercise_media: result.target.media };
      return s;
    }));
    if (sameSession) {
      const r = await callSessionAPI({ action: "update", athleteId: athlete.id, sessionId: fromSessionId, data: { notes: result.source.notes, exercise_media: result.source.media } });
      if (!r.ok) setSessions(prev => prev.map(s => s.id === fromSessionId ? { ...s, ...prevFrom } : s));
      return;
    }
    const [r1, r2] = await Promise.all([
      callSessionAPI({ action: "update", athleteId: athlete.id, sessionId: fromSessionId, data: { notes: result.source.notes, exercise_media: result.source.media } }),
      callSessionAPI({ action: "update", athleteId: athlete.id, sessionId: toSessionId, data: { notes: result.target.notes, exercise_media: result.target.media } }),
    ]);
    if (!r1.ok || !r2.ok) {
      setSessions(prev => prev.map(s => {
        if (s.id === fromSessionId) return { ...s, ...prevFrom };
        if (s.id === toSessionId) return { ...s, ...prevTo };
        return s;
      }));
    }
  }, [athlete, sessions]);

  const duplicateSessionToDate = useCallback(async (newDate: string, targetAthleteIds?: string[], adjust: ChargeAdjust = NO_ADJUST) => {
    notifyOnboardingProgressSoon();
    if (!duplicating || !athlete) return;
    const recipientIds = targetAthleteIds && targetAthleteIds.length > 0 ? targetAthleteIds : [athlete.id];
    const notes = adjustNotesCharge(duplicating.notes, adjust) ?? "";
    const target_difficulty = adjustDifficultyCharge(duplicating.target_difficulty ?? 6, adjust);
    const data = { name: duplicating.name, notes, target_difficulty, date: newDate };
    const results = await Promise.all(recipientIds.map(aid => callSessionAPI({ action: "add", athleteId: aid, data })));
    const created: CoachViewSession[] = results
      .filter(r => r.ok && r.session)
      .map(r => r._real ? realToView(r.session as Session, athletes) : demoToView(r.session as CoachSession));
    setSessions(prev => [...prev, ...created]);
    if (created.length > 0) toast(created.length > 1 ? `Séance dupliquée pour ${created.length} sportifs` : "Séance dupliquée", {
      action: { label: "Annuler", onClick: async () => {
        const ids = new Set(created.map(c => c.id));
        setSessions(prev => prev.filter(s => !ids.has(s.id)));
        // Chaque copie est effacée chez son propre sportif (résultats dans l'ordre de recipientIds).
        await Promise.all(results.map((r, i) => r.ok && r.session ? callSessionAPI({ action: "delete", athleteId: recipientIds[i], sessionId: r.session.id }) : null));
      } },
    });
    setDuplicating(null);
  }, [duplicating, athlete, athletes]);

  // Séries (useSessionSeries), sur le sportif affiché (inscrit → sessions, sans compte → coach_sessions).
  const series = useSessionSeries<CoachViewSession>({
    athleteId: athlete?.id, editing: editingSession, sessions, setSessions,
    toRow: r => athlete?.user_id ? realToView(r as unknown as Session, athletes) : demoToView(r as unknown as CoachSession),
    deleteOne: s => deleteSession(s), gate: fn => gateInput(fn),
  });
  const handleDragEnd = makePlanningDragEndHandler({ sessions, moveSession: series.wrapMove(moveSessionToDate), moveExercise: series.wrapExerciseMove(moveExercise) }) as (event: DragEndEvent) => void;
  const dndSensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  function navigatePeriod(dir: "next" | "prev") {
    slideDirRef.current = dir === "next" ? "left" : "right";
    setNavKey(k => k + 1);
    const base = new Date(selectedDate + "T12:00:00");
    const newBase = dir === "next" ? addDays(base, 7) : subDays(base, 7);
    handleDateChange(format(newBase, "yyyy-MM-dd"));
  }

  // Scroll vers le jour sélectionné (ring du header cliqué, ou "Aujourd'hui" par défaut au montage/
  // changement de semaine — selectedDate vaut todayStr initialement et à chaque navigation).
  useEffect(() => {
    if (planning.active) return;
    const idx = weekDates.findIndex(d => format(d, "yyyy-MM-dd") === selectedDate);
    if (idx >= 0) {
      scrollIntoViewX(dayRefs.current[idx]);
    }
  }, [selectedDate]);

  useEffect(() => {
    const el = calGridRef.current;
    if (!el) return;
    const handler = (e: WheelEvent) => {
      // Même garde que WeekClient.tsx : une modale ouverte ne doit jamais laisser un scroll rapide
      // sous-jacent changer de semaine et désynchroniser la modale de la séance qu'elle édite.
      if (addingDate || editingSession || completing || duplicating || showReconduire) return;
      // Vue défilante : la molette fait défiler la liste, jamais changer de semaine.
      if (planning.active) return;
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      if (Math.abs(e.deltaY) < 60) return;
      const now = Date.now();
      if (now - lastWheelNav.current < 600) return;
      lastWheelNav.current = now;
      navigatePeriod(e.deltaY > 0 ? "next" : "prev");
    };
    el.addEventListener("wheel", handler, { passive: true });
    return () => el.removeEventListener("wheel", handler);
  });

  if (athletes.length === 0) {
    return (
      <CoachPageBg>
        <CalendarHeader mode="period" selectedDate={selectedDate} onDateChange={handleDateChange} onProfileClick={() => setProfileOpen(true)} seamless />
        {profileOpen && <ProfileDrawer onClose={() => setProfileOpen(false)} sandboxMode={sandboxMode} sandboxRole="coach" />}
        <div className="page-shell" style={{ textAlign: "center" }}>
          <div style={{ fontSize: FS.d1, marginBottom: 12 }}>📅</div>
          <div style={{ fontFamily: FONT.display, fontSize: FS.xl, fontWeight: FW.bold, color: "#fff", marginBottom: 16 }}>Aucun sportif encore</div>
          <button onClick={() => router.push(sandboxMode ? "/sandbox/coach/athletes" : "/coach/athletes")}
            style={buttonStyle("primary", "md")}>
            Ajouter un sportif →
          </button>
        </div>
      </CoachPageBg>
    );
  }

  /* "Tous" (2026-09-24, 2e itération) — même grille/chrome que le planning classique par sportif
     (DayColumn.tsx : cartes blanches 26px de radius, header jour uppercase + quantième, colonnes
     `--wk-col` en scroll horizontal), retour de Gildas sur la 1re version ("même design/grille que
     le calendar planning classique") qui avait construit ses propres cartes 170px ad hoc. Contenu
     reste volontairement réduit à nom de séance + tag sportif (pas de jauge/wellness — aucun score
     unique n'a de sens pour plusieurs sportifs à la fois sur un même jour) : chaque colonne reprend
     la coquille visuelle de DayColumn sans en réutiliser le composant lui-même, qui suppose un seul
     athlète (ring wellness, loadRule). Cliquer une séance sélectionne ce sportif (comportement déjà
     existant, inchangé).  */
  if (athlete === null) {
    return (
      <CoachPageBg>
        {/* Sélecteur de sportif au-dessus du header de date — voir CoachClient.tsx pour le pourquoi. */}
        <AthleteFilterBar athletes={athletes} selectedId={null} onSelect={id => { setSelectedAthleteId(id); athleteFilterStorage.write(id); }} />
        <CalendarHeader mode="period" selectedDate={selectedDate} onDateChange={handleDateChange} onProfileClick={() => setProfileOpen(true)} seamless />
        {profileOpen && <ProfileDrawer onClose={() => setProfileOpen(false)} sandboxMode={sandboxMode} sandboxRole="coach" />}
          <div style={{
            display: "grid",
            gridTemplateColumns: "repeat(7, var(--wk-col, 280px))",
            gap: isMd ? 12 : 10,
            overflowX: "auto",
            padding: isMd ? "14px 24px 18px" : "14px 16px 18px",
            scrollSnapType: "x proximity",
            scrollbarWidth: "thin",
          }}>
            {weekDates.map(d => {
              const dstr = format(d, "yyyy-MM-dd");
              const daySessions = sessions.filter(s => s.date === dstr);
              const isToday = dstr === todayStr;
              return (
                <div key={dstr} className="week-col-width" style={{
                  position: "relative", background: "#fff",
                  border: isToday ? `1.5px solid ${CLR.accent}` : "1px solid rgba(0,0,0,0.08)",
                  borderRadius: RADIUS.card, padding: 16,
                  boxShadow: isToday ? SHADOW.cta : "0 6px 18px rgba(0,0,0,0.05)",
                  scrollSnapAlign: "start",
                }}>
                  <div style={{ marginBottom: 12 }}>
                    <div style={{ ...TYPE.eyebrowSm, color: CLR.muted }}>
                      {format(d, "EEE", { locale: fr })}
                    </div>
                    <div style={{ fontFamily: FONT.mono, fontSize: FS["5xl"], fontWeight: FW.bold, color: CLR.ink, lineHeight: 1.05, letterSpacing: LS.tight }}>
                      {d.getDate()}
                    </div>
                    {isToday && (
                      <span style={{ fontFamily: FONT.mono, display: "inline-block", fontSize: FS["3xs"], fontWeight: FW.bold, color: "#fff", background: CLR.accent, padding: "2px 7px", borderRadius: RADIUS.pill, marginTop: 3, letterSpacing: LS.wide }}>
                        Aujourd'hui
                      </span>
                    )}
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {daySessions.length === 0 ? (
                      <div style={{ fontSize: FS["2xs"], color: CLR.muted, textAlign: "center", border: "0.5px dashed rgba(0,0,0,0.12)", borderRadius: RADIUS.control, padding: "11px 4px" }}>
                        Repos / libre
                      </div>
                    ) : daySessions.map(s => {
                      const a = athletes.find(x => x.id === s.athlete_id);
                      const selectThisAthlete = () => {
                        if (!a) return;
                        setSelectedAthleteId(a.id);
                        athleteFilterStorage.write(a.id);
                      };
                      return (
                        <button
                          key={s.id}
                          onClick={selectThisAthlete}
                          style={{
                            textAlign: "left", width: "100%",
                            border: s.done ? "1px solid rgba(45,125,22,0.16)" : `1px solid ${alpha(CLR.accent, 0.16)}`,
                            background: "#fff", borderRadius: RADIUS.control, padding: "8px 10px",
                            cursor: a ? "pointer" : "default",
                          }}
                        >
                          <div style={{ fontFamily: FONT.mono, fontSize: FS["2xs"], fontWeight: FW.bold, color: CLR.accent, marginBottom: 2 }}>{a?.name.split(" ")[0] ?? "?"}</div>
                          <div style={{ fontSize: FS.sm, fontWeight: FW.bold, color: CLR.ink }}>{s.name}</div>
                        </button>
                      );
                    })}
                    {/* Ajouter depuis le groupe (30/11, Gildas) : la fenêtre de séance habituelle, destinataires à cocher. */}
                    <button type="button" onClick={() => setAddingDate(dstr)}
                      style={{ border: `0.5px dashed ${alpha(CLR.accent, 0.32)}`, color: CLR.accent, background: "#fff", borderRadius: RADIUS.control, padding: "9px 8px", textAlign: "center", fontSize: FS.xs, cursor: "pointer", fontWeight: FW.bold, fontFamily: "inherit", marginTop: 2 }}>
                      + Ajouter une séance
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        {addingDate && athletes.length > 0 && (
          <CoachSessionModal
            athleteName="Ton groupe"
            coachName={coachName ?? "Coach"}
            date={addingDate}
            session={null}
            athletes={athletes}
            startEmpty
            onSave={async (data, athleteIds) => {
              const r = await gateInput(() => saveSession(data, athleteIds)) as { id: string } | void;
              return r ? { id: r.id } : undefined;
            }}
            onClose={() => setAddingDate(null)}
          />
        )}
      </CoachPageBg>
    );
  }

  // Programme + semaine correspondant à la semaine réellement affichée (pas juste
  // `activeProgram`, "pertinent aujourd'hui") — hissé ici (au lieu de l'IIFE locale au
  // ProgramBanner) pour être aussi utilisable par le lock S2+ de la grille plus bas.
  // `weekStart` tombe à minuit heure locale — findProgramForWeek reparse en "T12:00:00" en
  // interne, cohérent avec les dates de démarrage des programmes (convention anti-DST déjà
  // utilisée partout ailleurs dans ce fichier).
  // S1 visible pour tout le monde, S2+ flouté tant que non abonné — même principe que /week
  // (WeekClient.tsx) et ProgramBuilderModal.tsx : assigner n'est plus le gate, voir/utiliser
  // le planning complet au quotidien l'est.
  // Plus de flou S2+ (freemium 2026-09-30) : la programmation est une entrée.
  const weekLocked = false;

  // Rings + points de séance dans le calendrier popup (2026-09-24) — un sportif est toujours
  // sélectionné dans cette branche (athlete !== null, "Tous" a son propre rendu plus haut) : le
  // contexte "filtré sur un athlète précis" est donc toujours vrai ici. `sessions`/`wellnessMap`
  // ne couvrent que la semaine déjà chargée (dégradation déjà documentée sur CalendarHeader.tsx —
  // jours hors de cette fenêtre affichés nus) ; `wellnessMap` reste vide pour un sportif démo
  // (pas d'entrée par date, même limite que `dayWellness()` ci-dessus).
  const DOT_RANK: Record<"planned" | "done-light" | "done-med" | "done-high", number> = { planned: 0, "done-light": 1, "done-med": 2, "done-high": 3 };
  const headerDotMap: Record<string, "done-light" | "done-med" | "done-high" | "planned"> = {};
  for (const s of sessions) {
    if (s.athlete_id !== athlete.id) continue;
    let cls: "done-light" | "done-med" | "done-high" | "planned";
    if (s.done) {
      const diff = s.rpe ?? s.target_difficulty ?? 5;
      cls = diff >= 8 ? "done-high" : diff >= 5 ? "done-med" : "done-light";
    } else {
      cls = "planned";
    }
    if (!headerDotMap[s.date] || DOT_RANK[cls] > DOT_RANK[headerDotMap[s.date]]) headerDotMap[s.date] = cls;
  }
  // Score RELATIF, pas absolu (2026-09-25, fix — "les wellness ring dans le calendar expanded sont
  // fausses") : `wellnessMap` (buildWellnessMap) porte le score BRUT, jamais utilisé pour une ring
  // ailleurs dans l'app depuis le chantier "Wellness relatif". `popupWellnessHistory` (pas
  // `wellnessBaselineHistory`, ancré sur la période affichée — voir sa déclaration plus haut) : la
  // ring reste disponible sur toute la fenêtre récente, indépendamment de la semaine/mois consultés.
  const headerWellnessMap: Record<string, number | null> = athlete.user_id
    ? relativeWellnessByDate(popupWellnessHistory[athlete.user_id] ?? [], 400)
    : {};

  /* Rendu d'un jour du sportif sélectionné (carte DayColumn complète, décision du jour sur
     "Aujourd'hui") — partagé par la vue semaine et les vues défilantes colonne/bloc (POC 2026-10-26,
     PlanningScrollViews.tsx). Vrais voisins partout, bords de semaine compris (30/11). */
  /* Contexte d'un jour pour un sportif (01/12/2026) : partagé par la carte du jour et la courbe du Programme. */
  /* Calculés une fois par affichage (01/12) : la courbe du mois (6 semaines) les redemandait pour chaque jour. */
  const dayCtxCache = new Map<string, ReturnType<typeof dayCtxRaw>>();
  const coachTodayCache = new Map<string, ReturnType<typeof coachTodayRaw>>();
  function dayCtx(athlete: CoachAthlete, dstr: string) {
    const k = `${athlete.id}:${dstr}`;
    let v = dayCtxCache.get(k);
    if (!v) { v = dayCtxRaw(athlete, dstr); dayCtxCache.set(k, v); }
    return v;
  }
  function coachToday(athlete: CoachAthlete) {
    let v = coachTodayCache.get(athlete.id);
    if (!v) { v = coachTodayRaw(athlete); coachTodayCache.set(athlete.id, v); }
    return v;
  }
  function dayCtxRaw(athlete: CoachAthlete, dstr: string) {
    const daySessions = sessions.filter(s => s.athlete_id === athlete.id && s.date === dstr);
    const wellness = dayWellness(athlete, dstr, wellnessMap, wellnessBaselineHistory);
    const wellnessFilledToday = athlete.user_id ? wellnessMap[athlete.user_id]?.[dstr] !== undefined : true;
    // Baseline personnelle — calculée pour CHAQUE jour affiché (pas seulement "Aujourd'hui",
    // pour que la zone relative "Équilibré" s'affiche sur toute la semaine, pas juste la
    // carte du jour). Fonctionne aussi pour un sportif démo désormais (historique synthétique
    // déterministe indexé par athlete.id, même calcul que /coach et /coach/athletes — voir
    // dayWellness()/wellnessBaselineHistory plus haut) : plus de repli absolu systématique
    // pour les démo. `todayRow` synthétisé depuis `wellness` (composite déjà résolu via
    // dayWellness()) — seul `composite`/`guardRailTriggered` sont exploités, jamais
    // `.dimensions` (pas de vraies valeurs par dimension disponibles sur cette surface,
    // wellnessMap ne porte que le score composite).
    const anchoredHistory = wellnessBaselineHistory[athlete.user_id ?? athlete.id] ?? [];
    /* Vues défilantes : l'historique ancré couvre la semaine choisie au calendrier, pas toute la liste
       — un vrai sportif lit son historique complet (popupWellnessHistory) pour que chaque jour soit
       comparé à SES 21 points forme précédents ; la décision du jour garde la fenêtre de la vue semaine
       en cours (−42 j → dimanche). Sportif démo : historique synthétique, inchangé. */
    const fullHistory = planning.active && athlete.user_id ? popupWellnessHistory[athlete.user_id] : undefined;
    const curMonday = startOfWeek(new Date(todayStr + "T12:00:00"), { weekStartsOn: 1 });
    const curSince = format(subDays(curMonday, 42), "yyyy-MM-dd");
    const curSun = format(addDays(curMonday, 6), "yyyy-MM-dd");
    const athleteHistory = fullHistory ?? anchoredHistory;
    const todayHistory = fullHistory ? fullHistory.filter(w => w.date >= curSince && w.date <= curSun) : anchoredHistory;
    const dayBaseline = wellnessFilledToday && wellness !== null
      ? computeWellnessBaselineAt(
          athleteHistory.filter(w => w.date < dstr),
          { score: wellness, base_score: wellness, sleep: 7, stress: 5, recovery: 7, motivation: 7 },
        )
      : null;
    const dayZoneLabel = dayBaseline?.hasEnoughHistory ? relativeZoneLabel(dayBaseline, "coach") : undefined;
    // Même calcul que /today du sportif — un seul chiffre, jamais 2 valeurs différentes
    // pour le même jour.
    const dayRelativeScore = dayBaseline?.hasEnoughHistory ? dayBaseline.relativeScore : wellness;
    return { daySessions, wellness, wellnessFilledToday, todayHistory, dayBaseline, dayZoneLabel, dayRelativeScore };
  }

  /* Courbe du Programme côté coach (01/12/2026, même composant que /week, voix coach) : les 7 jours d'une
     semaine du sportif, lus comme son anneau. Calculée une fois par sportif et par semaine et par affichage. */
  const curveCache = new Map<string, CurveDay[]>();
  const selectedUserId = athlete?.user_id ?? null;
  function coachCurveWeek(athlete: CoachAthlete, monday: Date): CurveDay[] {
    const key = `${athlete.id}:${format(monday, "yyyy-MM-dd")}`;
    const hit = curveCache.get(key);
    if (hit) return hit;
    const mine = sessions.filter(s => s.athlete_id === athlete.id);
    const base = athlete.user_id ? popupWellnessHistory[athlete.user_id] ?? [] : [];
    const rows = athletePendingLogs.length && athlete.user_id && athlete.user_id === selectedUserId ? mergeLoggedBehaviors(base, athletePendingLogs) : base;
    const wellnessOf = (d: string) => rows.find(w => w.date === d) ?? null;
    const recupOf = (d: string) => d > todayStr ? null : dayCtx(athlete, d).dayRelativeScore;
    const today = coachToday(athlete), todayRing = today.todayRing;
    const sessionDates = new Set(mine.map(s => s.date));
    const usual = usualRestRun(mine.filter(s => s.done).map(s => s.date), todayStr);
    const program = !!findProgramForWeek(activeAssignments, format(monday, "yyyy-MM-dd"));
    const out = withRestNudge(curveNotes(Array.from({ length: 7 }, (_, i) => {
      const dstr = format(addDays(monday, i), "yyyy-MM-dd");
      return curveDay(dstr, mine.filter(s => s.date === dstr), todayStr, { todayRing: dstr === todayStr ? todayRing : null, restRecup: recupOf(dstr), recupOf: canDecideFor(athlete) ? recupOf : undefined });
    }), wellnessOf, "coach", d => d === todayStr ? today.decision.chronicReason ?? null : null), todayStr, sessionDates, usual, { program, recupOf, voice: "coach" });
    /* Jauges récup × séance (16/12/2026), comme le Programme du sportif. */
    if (canDecideFor(athlete)) { const g = withRecupGauge(out, recupOf, d => typicalFrom(recupOf, d)); curveCache.set(key, g); return g; }
    curveCache.set(key, out);
    return out;
  }
  function scrollToDay(dstr: string) {
    posthog.capture("planning_curve_point_tapped", { view: planning.active ? (isLg ? "bloc" : "column") : "week", when: dstr < todayStr ? "past" : dstr === todayStr ? "today" : "future", perspective: "coach" });
    haptic("light");
    if (!planning.active) { const col = dayRefs.current[weekDates.findIndex(d => format(d, "yyyy-MM-dd") === dstr)]; scrollIntoViewX(col); flashDayCard(col); return; }
    const el = planning.view.dayRefs.current[dstr];
    if (!el) return;
    flashDayCard(el);
    if (isLg) { scrollIntoViewX(el); return; }
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 104, behavior: "smooth" });
  }

  /* Décision du jour d'un sportif : UN calcul pour la carte « Aujourd'hui » et la courbe (01/12/2026). */
  function coachTodayRaw(athlete: CoachAthlete) {
    const { daySessions, wellness, wellnessFilledToday, todayHistory, dayBaseline } = dayCtx(athlete, todayStr);
    let todayRing: SessionRingState | null = null;
    const baseline = dayBaseline;
    const autoregTarget = [...daySessions].filter(s => !s.done)
      .sort((a, b) => (b.target_difficulty ?? 0) - (a.target_difficulty ?? 0))[0] ?? null;
    // Carte décision unifiée (2026-09, decisionCard.ts) — même moteur que /today et Coach
    // Control (jour × tendance 7j/7j × monotonie/contrainte). `sessions` couvre déjà -42/+21j
    // depuis aujourd'hui (fetch initial de la page, jamais rétréci à la navigation — voir
    // handleDateChange), filtré par sportif pour la tendance/monotonie.
    const athleteSessionHistory = sessions.filter(s => s.athlete_id === athlete.id);
    const trendAnchor = new Date(todayStr + "T12:00:00");
    const { code: trendCode, input: trendInput } = computeWeekOverWeekTrend(
      athleteSessionHistory, todayHistory, trendAnchor, wellnessZByDate(todayHistory, 14, trendAnchor),
    );
    /* État de la journée (2026-09-30) : mêmes libellés que /today et Coach Control au
       lieu d'un "Plan cohérent" générique — `athleteSessionHistory` couvre -42/+21j,
       donc demain est toujours connu. */
    const tomorrowD = new Date(todayStr + "T12:00:00"); tomorrowD.setDate(tomorrowD.getDate() + 1);
    const tomorrowStr = `${tomorrowD.getFullYear()}-${String(tomorrowD.getMonth() + 1).padStart(2, "0")}-${String(tomorrowD.getDate()).padStart(2, "0")}`;
    const tomorrowList = athleteSessionHistory.filter(s => s.date === tomorrowStr);
    const tomorrowDifficulty = tomorrowList.length ? Math.max(...tomorrowList.map(s => s.target_difficulty ?? 0)) : null;
    const doneTop = [...daySessions].filter(s => s.done).sort((a, b) => (b.target_difficulty ?? 0) - (a.target_difficulty ?? 0))[0] ?? null;
    const decisionDay: DecisionDay = daySessions.length === 0 ? { kind: "rest", tomorrowDifficulty }
      : daySessions.some(s => !s.done) ? { kind: "planned", tomorrowDifficulty }
      : { kind: "done", rpe: doneTop?.rpe ?? null, planned: doneTop?.target_difficulty ?? null, tomorrowDifficulty, decision: validDecision(doneTop), proposal: proposalOfDay(doneTop) };
    const decision = computeDecisionCard({
      day: decisionDay,
      wellnessScore: wellness, plannedDifficulty: autoregTarget?.target_difficulty ?? null,
      personal: proposalPersonal(autoregTarget),
      baseline, wellnessFilledToday, trendCode, trendInput,
      sessions: [...athleteSessionHistory, ...(watchEstimates[athlete.id] ?? [])], anchor: trendAnchor, perspective: "coach",
      subject: athlete.name.split(" ")[0],
    });
    const severityColor = decisionCardColor(decision.icon);
    const canDecide = canDecideFor(athlete);
    const decisionLocked = !canDecide;
    /* Même état d'anneau que le Planning sportif et Coach Control (08/11) : sans lui, l'anneau du jour montrait la séance brute. */
    {
      const top = [...daySessions].sort((a, b) => (b.target_difficulty ?? 0) - (a.target_difficulty ?? 0))[0];
      if (top) todayRing = todayRingState(top, { suggestion: decision.suggestion, decided: !!validDecision(top), doneZone: decision.doneZone ?? null, locked: decisionLocked });
    }
    /* Freemium : côté coach même la zone est cachée — un coach sait s'ajuster dès qu'il voit
       "au-dessus de la zone". Le fait qu'une décision existe reste dit. */
    return { decision, severityColor, canDecide, decisionLocked, autoregTarget, todayRing };
  }

  function renderDay(athlete: CoachAthlete, date: Date, prevStr: string | null, nextStr: string | null) {
    const dstr = format(date, "yyyy-MM-dd");
    const isToday = dstr === todayStr;
    const { daySessions, wellness, dayZoneLabel, dayRelativeScore } = dayCtx(athlete, dstr);
    const prevSess = prevStr ? sessions.filter(s => s.athlete_id === athlete.id && s.date === prevStr) : [];
    const nextSess = nextStr ? sessions.filter(s => s.athlete_id === athlete.id && s.date === nextStr) : [];
    const ctx = {
      prevMax: prevSess.length ? Math.max(...prevSess.map(s => s.target_difficulty ?? 6)) : 0,
      nextMax: nextSess.length ? Math.max(...nextSess.map(s => s.target_difficulty ?? 6)) : 0,
    };
    // Alerte "jour prioritaire" — uniquement sur la carte "Aujourd'hui" du sportif sélectionné,
    // avec le vrai wellness/la vraie difficulté du jour (attention()/decisionText() réels de
    // CoachAthleteCard.tsx). Le score doit venir de `wellness` (dayWellness() via wellnessMap,
    // déjà utilisé pour la ring affichée) et non de `athlete.wellness_score` (dénormalisé au
    // chargement de la page, peut être périmé pour un vrai sportif dont le point forme est arrivé
    // après coup — bug trouvé par Gildas en test réel : score 30 visible sur la ring mais
    // aucune alerte).
    let alert;
    let decisionGaugeNode: React.ReactNode;
    let actionsAllowed = true;
    let autoregTargetId: string | null = null;
    let todayRing: SessionRingState | null = null;
    if (isToday) {
      const { decision, severityColor, canDecide, decisionLocked, autoregTarget, todayRing: tr } = coachToday(athlete);
      todayRing = tr;
      actionsAllowed = canDecide;
      alert = decisionLocked
        ? { border: "rgba(0,0,0,.08)", glow: CLR.muted, text: "Analyse du jour prête\nActive le Coach Control pour la lire." }
        /* Courbe du Programme (01/12) : l'encadré ne reste que s'il y a une décision à prendre. */
        : autoregTarget ? { border: `${severityColor}66`, glow: severityColor, text: decision.text } : undefined;
      if (autoregTarget) {
        autoregTargetId = autoregTarget.id;
        // Jauge de décision montée DIRECTEMENT dans la carte séance ciblée (2026-09, 2e
        // itération — plus de modale AdjustSessionModal pour ce flux, "l'ajustement se fait
        // directement sur la carte", retour de Gildas) — même écriture callSessionAPI que
        // l'ancien onConfirm de la modale, gatée par isActive comme /today/Coach Control.
        // Montée même sans suggestion (2026-09-25, "même quand ya pas de reco, je veux
        // pouvoir bouger la jauge et avoir le range") — dir/reco undefined = mode libre.
        decisionGaugeNode = (
          <AutoregButtons
            shape="none"
            key={`${autoregTarget.id}-${decisionTick}`}
            sessionId={autoregTarget.id}
            notes={autoregTarget.notes}
            storedDecision={validDecision(autoregTarget)}
            viewer={{ role: "coach", subjectName: athlete.name }}
            actionsSlot={autoregActionsSlot}
            dir={decision.suggestion?.dir}
            reco={decision.suggestion?.reco}
            advice=""
            plannedDifficulty={autoregTarget.target_difficulty ?? 6}
            sessionLabel={autoregTarget.name}
            variant="light"
            severityColor={decision.suggestion ? severityColor : undefined}
            isActive={canDecide}
            onPreviewChange={pct => setAutoregPreview(pct != null ? { sessionId: autoregTarget.id, pct } : null)}
            onMaintenir={() => setDecisionTick(t => t + 1)}
            onApply={async (pct) => {
              if (!canDecide) { markPrimingSource("decision", { athleteName: athlete?.name?.split(" ")[0] }); setPaywallStep("priming"); return; }
              const original = { notes: autoregTarget.notes, target_difficulty: autoregTarget.target_difficulty };
              const notes = autoregTarget.notes ? autoregTarget.notes.split("\n").map(l => parseAndApply(l, pct)).join("\n") : autoregTarget.notes;
              const target_difficulty = applyAutoregDifficulty(autoregTarget.target_difficulty ?? 6, pct);
              const result = await callSessionAPI({ action: "update", athleteId: athlete.id, sessionId: autoregTarget.id, data: { notes, target_difficulty } });
              if (result.ok) setSessions(prev => prev.map(s => s.id === autoregTarget.id ? { ...s, notes, target_difficulty } : s));
              setAutoregPreview(null);
              return original;
            }}
            onUndo={async (original) => {
              if (!original) return;
              const result = await callSessionAPI({ action: "update", athleteId: athlete.id, sessionId: autoregTarget.id, data: original });
              if (result.ok) setSessions(prev => prev.map(s => s.id === autoregTarget.id ? { ...s, ...original } : s));
              setAutoregPreview(null);
              setDecisionTick(t => t + 1);
            }}
          />
          
        );
      }
    }

    /* 19/12/2026 (Gildas : « tout aligner ») : comme le Programme du sportif, l'anneau d'un jour vécu = la récup du jour
       face à la zone de la séance (seanceZoneX), plus l'ancienne zone de 2 points. */
    const recupRing: SessionRingState | null = (() => {
      if (!athlete || dstr > todayStr || !canDecideFor(athlete)) return null;
      const top = [...daySessions].filter(s => s.done).sort((a, b) => (b.target_difficulty ?? 0) - (a.target_difficulty ?? 0))[0]
        ?? [...daySessions].sort((a, b) => (b.target_difficulty ?? 0) - (a.target_difficulty ?? 0))[0];
      const d = top ? (top.done ? top.rpe ?? top.target_difficulty : top.target_difficulty) : null;
      const xOf = (x: string) => (x > todayStr ? null : dayCtx(athlete, x).dayRelativeScore);
      const x = xOf(dstr);
      if (!top || !d || x == null) return null;
      return { value: d, zone: null, recup: { x, ...seanceZoneX(Math.round(d), { ...proposalPersonal(top as never), typical: typicalFrom(xOf, dstr) }), done: !!top.done } };
    })();
    return (
      <DroppableDay dstr={dstr}>
      {decisionGaugeNode /* hors de la carte : sans jauge, il ne rend que ses boutons dans l'encadré (portail) */}
      <DayColumn
        curveMode
        lockDecision={!!athlete && !canDecideFor(athlete)}
        todayRing={todayRing}
        ringState={recupRing ?? undefined}
        date={date}
        sessions={daySessions}
        wellness={wellness !== null ? { score: dayRelativeScore, zoneLabel: dayZoneLabel } : null}
        todayStr={todayStr}
        ctx={ctx}
        alert={alert}
        alertActions={autoregTargetId && actionsAllowed ? <div ref={setAutoregActionsSlot} className="autoreg-slot" /> : undefined}
        renderSession={(s) => (
          <DraggableSessionCard
            key={s.id}
            session={s}
            viewerRole="coach"
            onComplete={(sess) => completeOrResult(sess)}
            onEdit={(sess) => openSessionOrResult(sess)}
            
            previewPct={autoregPreview?.sessionId === s.id ? autoregPreview.pct : null}
          />
        )}
        onAddSession={(d) => setAddingDate(d)}
        emptyToday
        emptyPerspective="coach"
        onProgram={sandboxMode ? undefined : () => openProgramSheet(h => router.push(h), {}, "/coach/planning")}
        onComplete={(s) => completeOrResult(s)}
        onEdit={(s) => openSessionOrResult(s)}
        onWellness={() => {}}
      />
      </DroppableDay>
    );
  }
  function weekTitleFor(mondayIso: string): string | null {
    const match = findProgramForWeek(activeAssignments, mondayIso);
    if (match) return `${programSportEmoji(match.program.sport)} ${match.program.name} · ${programWeekTag(match)}`;
    return athlete ? freeLabelsFor(athlete)[mondayIso] || null : null;
  }

  return (
    <>
      {/* Bannière du haut retirée hors sandbox (onboarding in-app, 2026-10-01) : l'étape "Débloque…"
         de la checklist du header la remplace. En sandbox elle porte la bascule sportif/coach. */}
      {sandboxMode && !isActive && (
        <UnsavedBanner
          role="coach"
          onAction={() => requireSubscription(() => {})}
          roleToggle={sandboxMode ? { role: "coach", onToggle: r => router.push(`/sandbox/${r}`) } : undefined}
        />
      )}

      <CoachPageBg>
      {/* Sélecteur de sportif commun à tous les onglets/tabs (2026-09-24, "point 1", partie coach —
         voir POC `poc-coach-context_6.html`, whoHtml()). Remplace l'ancien strip de tabs local par
         le même composant que /coach — persistance partagée via la même clé localStorage.
         "Équipe" bascule désormais sur la vue équipe simplifiée EN PLACE (voir la branche
         `athlete === null` plus haut) plutôt que de naviguer vers /coach.
         Placé AU-DESSUS du header de date (2026-09-26) — voir CoachClient.tsx pour le pourquoi. */}
      <AthleteFilterBar
        athletes={athletes}
        selectedId={selectedAthleteId}
        onSelect={id => {
          setSelectedAthleteId(id);
          athleteFilterStorage.write(id);
        }}
      />
      <CalendarHeader
        mode="period" selectedDate={selectedDate} onDateChange={handleDateChange} onProfileClick={() => setProfileOpen(true)}
        showRings dotMap={headerDotMap} wellnessMap={headerWellnessMap}
        weekTitleFor={weekTitleFor}
        /* Vue mois (01/12/2026) : la courbe de l'anneau sur chaque semaine du sportif, comme son Programme. */
        weekCurveFor={athlete && !sandboxMode ? (mondayIso => {
          const sunday = format(addDays(new Date(mondayIso + "T12:00:00"), 6), "yyyy-MM-dd");
          const known = [{ start: format(subDays(new Date(todayStr + "T12:00:00"), 42), "yyyy-MM-dd"), end: format(addDays(new Date(todayStr + "T12:00:00"), 21), "yyyy-MM-dd") }, ...curveRanges];
          if (!known.some(r => r.start <= mondayIso && r.end >= sunday)) return null;
          return coachCurveWeek(athlete, new Date(mondayIso + "T12:00:00"));
        }) : undefined}
        onCalendarMonth={athlete && !sandboxMode ? ((first, last) => {
          if (curveRanges.some(r => r.start <= first && r.end >= last)) return;
          loadRange(first, last).then(() => setCurveRanges(prev => [...prev, { start: first, end: last }]));
        }) : undefined}
        leftControls={<PlanningLayoutToggle alt={planning.active} bloc={isLg} onChange={on => planning.enable(on, selectedDate)} />}
        /* Bilan du sportif sélectionné (2026-10-24) : mêmes liens que le calendrier du sportif. */
        onOpenBilan={athlete?.user_id && !sandboxMode ? (kind, anchor) => {
          if (!isActive) { setPaywallStep("priming"); return; }
          posthog.capture("coach_bilan_opened", { from: "planning_calendar", period: kind });
          setBilanFor({ subject: { athleteId: athlete.id, name: athlete.name.split(" ")[0] }, kind, anchor });
        } : undefined}
        seamless
      />
      {profileOpen && <ProfileDrawer onClose={() => setProfileOpen(false)} sandboxMode={sandboxMode} sandboxRole="coach" />}

      {/* Bannière programme fusionnée dans le bandeau d'activité de la barre des sportifs (2026-10-04). */}

      {(() => {
        if (athlete && sessions.filter(s => s.athlete_id === athlete.id).length === 0) {
          return (
            <div style={{ padding: isMd ? "0 24px 4px" : "0 16px 4px" }}>
              <EmptySessionState
                sport={athlete.sport}
                label={`Créer une séance pour ${athlete.name}`}
                onAdd={() => setAddingDate(todayStr)}
              />
            </div>
          );
        }
        return null;
      })()}

      <div ref={calGridRef} data-tour="coach-planning">
      <div key={`cal-${navKey}`} style={{
        animation: navKey > 0
          ? `${slideDirRef.current === "left" ? "calSlideFromRight" : "calSlideFromLeft"} 220ms ease-out`
          : undefined,
      }}>


      {planning.active && (
        <div style={{ maxWidth: isLg ? undefined : 560, margin: "0 auto", padding: `6px ${isMd ? 24 : 16}px 0` }}>
          {isLg
            ? <PlanningCurve days={coachCurveWeek(athlete, startOfWeek(new Date(selectedDate + "T12:00:00"), { weekStartsOn: 1 }))} variant="band" zoneLabel="SA ZONE" locked={!canDecideFor(athlete)} onTap={scrollToDay} />
            : <PlanningCurveBand days={coachCurveWeek(athlete, startOfWeek(new Date(selectedDate + "T12:00:00"), { weekStartsOn: 1 }))} locked={!canDecideFor(athlete)} onTap={scrollToDay} />}
        </div>
      )}
      {planning.active && (
        <PlanningScrollViews
          view={planning.view} bloc={isLg} todayStr={todayStr} weekTitleFor={weekTitleFor}
          renderDay={(date, prevStr, nextStr) => renderDay(athlete, date, prevStr, nextStr)}
          sensors={dndSensors} onDragEnd={handleDragEnd} padX={isMd ? 24 : 16}
        />
      )}

      {/* 7-column scrollable grid — semaine — même DayColumn générique que /week (WeekClient.tsx) */}
      {!planning.active && (
        <div className={planning.ready ? undefined : "planning-pending"} style={{ position: "relative" }}>
        <PlanningDnd sensors={dndSensors} onDragEnd={handleDragEnd}>
        <div style={{
          display: "grid",
          gridTemplateColumns: "repeat(7, var(--wk-col, 280px))",
          gap: isMd ? 12 : 10,
          overflowX: "auto",
          padding: isMd ? "14px 24px 18px" : "14px 16px 18px",
          scrollSnapType: "x proximity",
          scrollbarWidth: "thin",
          filter: weekLocked ? "blur(7px)" : "none",
          pointerEvents: weekLocked ? "none" : "auto",
          userSelect: weekLocked ? "none" : "auto",
        }}>
          <div style={{ gridColumn: "1 / -1", marginBottom: isMd ? -12 : -10 }}>
            <PlanningCurve days={coachCurveWeek(athlete, weekDates[0])} variant="grid" gap={isMd ? 12 : 10} zoneLabel="SA ZONE" locked={!canDecideFor(athlete)} onTap={scrollToDay} />
          </div>
          {weekDates.map((date, idx) => (
            <div key={format(date, "yyyy-MM-dd")} ref={el => { dayRefs.current[idx] = el; }}>
              {renderDay(
                athlete,
                date,
                format(subDays(date, 1), "yyyy-MM-dd"),
                format(addDays(date, 1), "yyyy-MM-dd"),
              )}
            </div>
          ))}
        </div>
        </PlanningDnd>
        </div>
      )}

      {(addingDate || editingSession) && athlete && (
        <CoachSessionModal
          athleteName={athlete.name}
          coachName={coachName ?? "Coach"}
          date={addingDate ?? editingSession!.date}
          session={editingSession ? {
            id: editingSession.id,
            coach_id: userId,
            athlete_id: editingSession.athlete_id,
            date: editingSession.date,
            name: editingSession.name,
            notes: editingSession.notes,
            done: editingSession.done,
            rpe: editingSession.rpe,
            duration: editingSession.duration,
            target_difficulty: editingSession.target_difficulty,
            created_at: editingSession.created_at,
            exercise_media: editingSession.exercise_media,
          } : null}
          athletes={athletes}
          initialAthleteId={athlete.id}
          onSave={async (data, athleteIds, id) => {
            const r = await gateInput(() => saveSession(data, athleteIds, id)) as { id: string; created?: { id: string; athleteId: string }[] } | void;
            const primaryId = editingSession?.id ?? series.createdId;
            // « Dupliquer (n) → » vers d'autres sportifs après « Répéter » : leurs copies sont répétées aussi.
            if (!id && primaryId && r && r.created && !r.created.some(c => c.id === primaryId) && athleteIds.every(a => a !== athlete.id)) {
              void series.repeatAlso(primaryId, r.created, (row, aid) => athletes.find(a => a.id === aid)?.user_id ? realToView(row as unknown as Session, athletes) : demoToView(row as unknown as CoachSession));
            } else if (!editingSession) series.noteCreated(r);
            return r ? { id: r.id } : undefined;
          }}
          onDelete={editingSession ? (() => gateInput(async () => {
            if (series.tryDelete(editingSession)) { setEditingSession(null); return; }
            await deleteSession();
          })) : undefined}
          belowTitle={editingSession ? series.editRow(editingSession) : series.createRow()}
          onDuplicate={editingSession ? (draft => { setDuplicating({ ...editingSession, ...draft }); setEditingSession(null); setAddingDate(null); }) : undefined}
          onClose={() => { if (editingSession) series.closeEdit(editingSession.id); setAddingDate(null); setEditingSession(null); series.resetCreated(); }}
          onMarkViewed={() => {
            if (!editingSession) return;
            callSessionAPI({ action: "update", athleteId: athlete.id, sessionId: editingSession.id, data: { viewed_by_coach_at: new Date().toISOString() } });
          }}
        />
      )}

      {series.modals}

      {duplicating && athlete && (
        <DuplicateModal session={duplicating} onDuplicate={(date, targetAthleteIds, pct) => gateInput(() => duplicateSessionToDate(date, targetAthleteIds, pct))} onClose={() => setDuplicating(null)} athletes={athletes} sourceAthleteId={athlete.id} />
      )}
      {showReconduire && athlete && (
        <ReconduireModal
          daySlots={weekDates.map(d => ({ sessions: sessions.filter(s => s.athlete_id === athlete.id && s.date === format(d, "yyyy-MM-dd")) }))}
          athletes={athletes}
          sourceAthleteId={athlete.id}
          onClose={() => setShowReconduire(false)}
          onConfirm={(weeksOut, targetAthleteIds) => gateInput(async () => {
            const recipientIds = targetAthleteIds && targetAthleteIds.length > 0 ? targetAthleteIds : [athlete.id];
            // Reconduire = répéter : chaque copie rejoint la série de sa séance d'origine (créée au besoin).
            // Même identifiant chez chaque destinataire : les séries restent séparées par sportif.
            const seriesOf = new Map<string, string>();
            weeksOut.flat().forEach(r => { if (r.sourceId && !seriesOf.has(r.sourceId)) seriesOf.set(r.sourceId, sessions.find(x => x.id === r.sourceId)?.series_id ?? newSeriesId()); });
            const toLink = Array.from(seriesOf).filter(([id]) => !sessions.find(x => x.id === id)?.series_id);
            if (recipientIds.includes(athlete.id) && toLink.length) {
              await Promise.all(toLink.map(([id, sid]) => callSessionAPI({ action: "update", athleteId: athlete.id, sessionId: id, data: { series_id: sid } })));
              setSessions(prev => prev.map(x => seriesOf.has(x.id) && !x.series_id ? { ...x, series_id: seriesOf.get(x.id)! } : x));
            }
            const allRows = weeksOut.flatMap((rows, w) => rows.map(r => ({
              series_id: r.sourceId ? seriesOf.get(r.sourceId) ?? null : null,
              name: r.name, notes: r.notes, target_difficulty: r.target_difficulty,
              date: format(addDays(weekDates[r.dayIndex], 7 * (w + 1)), "yyyy-MM-dd"),
            })));
            const results = await Promise.all(
              recipientIds.flatMap(aid => allRows.map(r => callSessionAPI({ action: "add", athleteId: aid, data: r })))
            );
            const created: CoachViewSession[] = results
              .filter(r => r.ok && r.session)
              .map(r => r._real ? realToView(r.session as Session, athletes) : demoToView(r.session as CoachSession));
            setSessions(prev => [...prev, ...created]);
            setShowReconduire(false);
            // Confirmation + retour arrière (2026-10-27) : chaque copie est effacée chez son sportif.
            const aidOf = recipientIds.flatMap(aid => allRows.map(() => aid));
            if (created.length > 0) toast(`${created.length} séance${created.length > 1 ? "s" : ""} reconduite${created.length > 1 ? "s" : ""}`, {
              action: { label: "Annuler", onClick: async () => {
                const ids = new Set(created.map(c => c.id));
                setSessions(prev => prev.filter(s => !ids.has(s.id)));
                await Promise.all(results.map((r, i) => r.ok && r.session ? callSessionAPI({ action: "delete", athleteId: aidOf[i], sessionId: r.session.id }) : null));
              } },
            });
          })}
        />
      )}

      </div>{/* animation wrapper */}
      </div>{/* calGridRef */}
      </CoachPageBg>

      {showWelcome && (
        <WelcomeModal mode="coach" onClose={() => { localStorage.setItem(`welcome_shown_coach_${userId}`, "1"); setShowWelcome(false); }} />
      )}
      {showLibrary && (
        <ProgramLibraryPage
          athletes={athletes}
          requireSubscription={sandboxMode ? requireSubscription : undefined}
          isActive={sandboxMode ? isActive : true}
          sandboxMode={sandboxMode}
          initialStep="new"
          onClose={() => setShowLibrary(false)}
        />
      )}
      {paywallStep === "priming" && (
        sandboxMode ? (
          <SandboxGateModal role="coach" page="planning" onClose={handleDismiss} onSignup={sandboxPaywall.goToSignup} />
        ) : (
          <PrimingJourneyModal mode="coach" billing={billing} setBilling={setBilling} allowDismiss={allowDismiss}
            onContinue={() => setPaywallStep("paywall")} onDismiss={handleDismiss} />
        )
      )}
      {!sandboxMode && paywallStep === "paywall" && (
        <PaywallModal mode="coach" allowDismiss={allowDismiss} initialBilling={billing}
          onClose={() => setPaywallStep("priming")}
          onSuccess={() => { setPaywallStep("idle"); router.refresh(); }} />
      )}

      {bilanFor && (
        <BilanCarousel userId={bilanFor.subject.athleteId} kind={bilanFor.kind} anchor={bilanFor.anchor} today={todayStr} source="coach" subject={bilanFor.subject} locked={!sandboxMode && !isActive} onUnlock={() => setPaywallStep("priming")} onClose={() => setBilanFor(null)} />
      )}
      {completing && athlete && (
        <CoachCompleteModal
          session={{
            id: completing.id,
            coach_id: userId,
            athlete_id: completing.athlete_id,
            date: completing.date,
            name: completing.name,
            notes: completing.notes,
            done: completing.done,
            rpe: completing.rpe,
            duration: completing.duration,
            target_difficulty: completing.target_difficulty,
            created_at: completing.created_at,
          }}
          athleteName={athlete.name}
          onSave={data => gateInput(() => completeSession(data))}
          onClose={() => setCompleting(null)}
        />
      )}

    </>
  );
}
