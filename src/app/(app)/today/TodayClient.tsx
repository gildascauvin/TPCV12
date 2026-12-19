"use client";

import { usePendingBehaviorLogs } from "@/lib/behaviorLogs";
import { mergeLoggedBehaviors } from "@/lib/behaviorMerge";
import { pressable } from "@/lib/pressable";
import { proposalOfDay } from "@/lib/sessionInsight";
import { flyToken } from "@/lib/flyToken";
import { markPrimingSource } from "@/lib/primingSource";
import posthog from "@/lib/ph";
import { toast } from "@/lib/toast";
import { useSessionSeries } from "@/hooks/useSessionSeries";
import { morphOpen, MORPH_SESSION } from "@/lib/morph";
import { undoableDelete, isPendingDelete } from "@/lib/undoable";
import { haptic } from "@/lib/native";
import { useMemo, useState, useCallback, useEffect, useRef } from "react";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { openProgramSheet } from "@/lib/programSheet";
import { notifyOnboardingProgressSoon } from "@/lib/onboardingProgress";
import { format, addDays, subDays, startOfWeek } from "date-fns";
import CalendarHeader from "@/components/calendar/CalendarHeader";
import { DARK_CARD_BG, CLR, FS, FW, LS, RADIUS, GRAD, SHADOW, TYPE } from "@/lib/theme";
import { createClient } from "@/lib/supabase/client";
import { withDeviceScore } from "@/lib/deviceWellnessDb";
import { useDeviceNote } from "@/hooks/useDeviceNote";
import { useFirstDecision } from "@/hooks/useFirstDecision";
import LockedBlur from "@/components/paywall/LockedBlur";
import LockedRendezvous, { missedLine } from "@/components/paywall/LockedRendezvous";
import { analyticsReady } from "@/lib/demoAnalytics";
import { computeWeekOverWeekTrend } from "@/lib/trainingLoad";
import { computeDecisionCard, decisionCardColor, withTitle, type DecisionDay } from "@/lib/decisionCard";
import { validDecision } from "@/lib/autoregDecisionRecord";
import { personalizedBehaviorTip } from "@/lib/conseilsData";
import { useBreakpoint } from "@/hooks/useBreakpoint";
import { useRefreshOnFocus } from "@/hooks/useRefreshOnFocus";
import { usePaywall } from "@/hooks/usePaywall";
import { useSandboxGate } from "@/hooks/useSandboxGate";
import UnsavedBanner from "@/components/paywall/UnsavedBanner";
import EmptyDayCard from "@/components/sessions/EmptyDayCard";
import AutoregButtons from "@/components/sessions/AutoregButtons";
import TodaySessionCard from "@/components/sessions/TodaySessionCard";
import { findProgramForWeek, programWeekTag } from "@/lib/programAssignment";
import { restNudgeOn, usualRestRun, REST_NUDGE_ZONE, buildWeekCurve } from "@/lib/planningCurve";
import { todayRingState } from "@/components/calendar/SessionRing";
import { revealLabel } from "@/lib/programReveal";
import { ACTIVITY_LABEL_CHANGED } from "@/components/layout/ActivityPill";
import { programSportEmoji } from "@/lib/sportCategories";
import DecisionRing, { RestDecisionRing, DoneDecisionRing, restZoneFromFeel, restTitle, ringArrive, type RingLegend } from "@/components/sessions/DecisionRing";
import FlipBlock from "@/components/today/FlipBlock";
import ForecastBlock from "@/components/today/ForecastBlock";
import EveningBlock, { type SessionFeel } from "@/components/today/EveningBlock";
import { openBehaviorSheet } from "@/components/behaviors/BehaviorPill";
import { computeForecast, newDiscovery, discoveryLine } from "@/lib/forecast";
import { useBehaviorLogs, localDate, removeBehaviorLog, addBehaviorLog } from "@/lib/behaviorLogs";
import { breathForDir } from "@/lib/ringAmbience";
import { computeWellnessBaselineAt, wellnessSignal, wellnessZByDate, relativeWellnessByDate, type WellnessBaselineResult } from "@/lib/wellnessBaseline";
import AlertBox from "@/components/calendar/AlertBox";
import { parseAndApply } from "@/lib/loadAdjust";
import { NO_ADJUST, adjustNotesCharge, adjustDifficultyCharge, type ChargeAdjust } from "@/lib/chargeAdjust";
import { applyAutoregDifficulty, cransText, pctToPoints } from "@/lib/autoregulation";
import { pronosticZone, pronosticText, pronosticTitle } from "@/lib/pronosticZone";
import { RECUP_NORM, atNorm, eveningKicker, pronosticRecupLevel, seanceRel, seanceZoneFor, statusFromValue } from "@/lib/recupRing";
import { formAt } from "@/lib/checkinInsight";
import { flyToRing } from "@/lib/flyToken";
import { learnSignals, personalAdjust, proposalPersonal, type PersonalSignal, type PersonalAdjust } from "@/lib/autoregPersonal";
import { aggregateFor, AGG_BANDS, pillStatus } from "@/lib/metricCards";
import type { Profile, WellnessDaily, Session, SubscriptionStatus, ExerciseAttachments, Program } from "@/types";
import { type HomeTab } from "@/components/today/HomeTabs";
import type { ConseilsData } from "@/lib/conseilsData";

const WellnessModal = dynamic(() => import("@/components/wellness/WellnessModal"));
import { PLANNED_RPE, plannedSession, type PlannedIntensity } from "@/lib/plannedIntensity";
import { isLive, startLiveSession, openLiveSession, LIVE_SESSION_CHANGED } from "@/lib/liveSession";
import { isOffline, isNetworkFailure, notifyQueued, updateOwnSession } from "@/lib/offlineSessions";
import { enqueueOfflineAction, readOfflineQueue } from "@/lib/offlineStore";
import { localWellness } from "@/lib/offlineWellness";
import { usePhysioData, physioDecisionInputs, requestPhysioReplay } from "@/lib/physioData";
import { withWatchEstimates } from "@/lib/watchEstimates";
import WatchPrompt from "@/components/conseils/WatchPrompt";
import AnalysisSheet from "@/components/conseils/AnalysisSheet";
import NotificationPrompt from "@/components/notifications/NotificationPrompt";
import HomeSheet from "@/components/today/HomeSheet";
import SheetModal from "@/components/ui/SheetModal";
const AddSessionModal = dynamic(() => import("@/components/sessions/AddSessionModal"));
/* Bilan (2026-10-23) : carrousel plein écran, chargé seulement à l'ouverture. */
const BilanCarousel = dynamic(() => import("@/components/bilan/BilanCarousel"));
import BilanCard from "@/components/bilan/BilanCard";
import { buttonStyle } from "@/components/ui/Button";
const CompleteModal = dynamic(() => import("@/components/sessions/CompleteModal"));
const PaywallModal = dynamic(() => import("@/components/paywall/PaywallModal"));
const PrimingJourneyModal = dynamic(() => import("@/components/paywall/PrimingJourneyModal"));
const SandboxGateModal = dynamic(() => import("@/components/paywall/SandboxGateModal"));
/* Le tiroir profil importe lui-même les modales de paiement (Stripe) : importé d'office, il les
   embarquait dans le premier chargement de /today malgré leur import différé ci-dessus. */
const ProfileDrawer = dynamic(() => import("@/components/profile/ProfileDrawer"));
const DuplicateModal = dynamic(() => import("@/components/sessions/DuplicateModal"));

/* ─── helpers ─── */
/* Jauge de difficulté statique — mêmes paliers/couleurs que la constante de design du projet. */


// TodaySessionCard déplacée dans src/components/sessions/TodaySessionCard.tsx (2026-10-04, partagée avec Coach Control).

/* ─── Main component ─── */
interface Props {
  userId: string;
  profile: Profile;
  initialDate: string;
  initialWellness: WellnessDaily | null;
  initialSessions: Session[];
  subscriptionStatus: SubscriptionStatus;
  hasCoach?: boolean;
  /* Distinct de hasCoach (qui reste "un coach existe", utilisé pour le rattrapage d'invitation
     plus bas) — hasActiveCoach = "ce coach paie", seule condition qui débloque un accès gratuit
     réel désormais (voir src/lib/access.ts, 2026-08-19). */
  hasActiveCoach?: boolean;
  activeProgram?: { start_date: string; acclimatation?: boolean; name: string; program?: Program } | null;
  /* Assignments de programmes ThePerfClub : séances floutées au-delà de J+7 (programReveal.ts). */
  revealAssignmentIds?: string[];
  /* Sandbox uniquement (2026-08-19) : quand true, remplace usePaywall par useSandboxGate (même
     interface, destination = signup au lieu de priming/paywall) et neutralise les effets qui
     rafraîchiraient les données via Supabase (le fixture initial couvre déjà toute la fenêtre
     navigable, voir sandboxWellnessByDate). Aucun impact sur l'app réelle (prop absente partout
     ailleurs). */
  sandboxMode?: boolean;
  sandboxWellnessByDate?: Record<string, WellnessDaily>;
  /* Historique wellness (~21j glissants avant `initialDate`) pour la baseline personnelle (Z-score,
     src/lib/wellnessBaseline.ts) — fetché une fois côté serveur (today/page.tsx). Filtré ici sur
     `date < selectedDate` avant d'être passé à computeWellnessBaselineAt() ; en cas de navigation
     vers un autre jour que celui du chargement de page, la fenêtre n'est pas re-fetchée pour ce
     nouveau jour (limite acceptée — computeWellnessBaselineAt() se dégrade proprement, moins de
     jours disponibles = hasEnoughHistory peut retomber à false plutôt qu'un chiffre faux). Absent
     en sandbox (données synthétiques, pas d'historique réel) — repli cold-start automatique. */
  initialWellnessHistory?: WellnessDaily[];
  /* 200 jours de points forme (jour type, pronostic) : chargés par la page serveur. */
  initialLongHistory?: WellnessDaily[] | null;
  /* Sandbox uniquement (2026-09-24, "point 1") — équivalent ConseilsData déjà calculé côté serveur
     (computeConseilsData(), même fixture que /sandbox/athlete/conseils) pour les onglets Charge/
     Récupération/Comportements : évite un fetch réseau (le fixture n'a pas de vrai compte à
     interroger). Absent en app réelle — ces onglets y fetchent /api/conseils à la demande. */
  initialAnalyticsData?: ConseilsData;
}

export default function TodayClient({ userId, profile, initialDate, initialWellness, initialSessions, subscriptionStatus, hasCoach = false, hasActiveCoach = false, activeProgram, revealAssignmentIds = [], sandboxMode = false, sandboxWellnessByDate, initialWellnessHistory = [], initialLongHistory = null, initialAnalyticsData }: Props) {
  // Ressenti vs cœur (2026-10-11) : verdicts des séances faites, lus par le sportif seul (RLS).
  const physio = usePhysioData(userId, !sandboxMode);
  const supabase = createClient();
  const router = useRouter();
  const { isMd, isLg } = useBreakpoint();
  useRefreshOnFocus();
  const realPaywall = usePaywall(subscriptionStatus, hasActiveCoach);
  const sandboxPaywall = useSandboxGate("athlete");
  const { paywallStep, setPaywallStep, billing, setBilling, allowDismiss, requireSubscription, handleDismiss, isActive } = sandboxMode ? sandboxPaywall : realPaywall;
  /* Freemium (2026-09-30) : ce qui entre (point forme, séances) est libre, seule la sandbox (visiteur
     sans compte) garde sa porte d'inscription. Ce qui sort (décision, historique) passe par
     LockedBlur + canDecide plus bas. */
  const gateInput = sandboxMode ? requireSubscription : <T,>(fn: () => T | Promise<T>) => Promise.resolve(fn());
  const unlock = () => setPaywallStep("priming");

  const [selectedDate, setSelectedDate] = useState(initialDate);
  const [bilanOpen, setBilanOpen] = useState<{ kind: "week" | "month" | "all"; anchor: string; source: "home_card" | "date_picker" } | null>(null);

  // Onglets Charge/Récupération/Comportements (2026-09-24, "point 1") — même ConseilsData que
  // /conseils ("Performance"), fetchée à la demande (jamais pour un compte qui ne quitte jamais
  // "Aujourd'hui") via le même endpoint GET /api/conseils déjà utilisé par la navigation de date
  // de cette page. En sandbox, le fixture est déjà calculé côté serveur (initialAnalyticsData),
  // aucun fetch réseau.
  const [homeTab, setHomeTab] = useState<HomeTab>("today");
  /* Retour de l'analyse vers là d'où on vient (16/12) : la Progression (?analyse=) ou la position de l'Accueil. */
  const analyseFromRef = useRef<{ from: "progression" } | { from: "today"; y: number } | null>(null);
  const closeAnalysis = () => {
    const f = analyseFromRef.current; analyseFromRef.current = null;
    if (f?.from === "progression") { router.back(); return; }
    setHomeTab("today");
  };
  const [analyticsData, setAnalyticsData] = useState<ConseilsData | null>(sandboxMode ? initialAnalyticsData ?? null : null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  useEffect(() => {
    if (!sandboxMode) setAnalyticsData(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDate, sandboxMode]);
  /* Fetch désormais déclenché dès le montage, plus seulement à l'ouverture d'un onglet analytique
     (2026-09-29) : les miniatures des onglets Charge/Récupération (HomeTabs.tsx) ont besoin des
     agrégats pour se dessiner, et leur raison d'être est justement de signaler au coup d'œil quel
     onglet décroche — absentes à l'arrivée sur la page, elles ne serviraient à rien. Le coût reste
     un `useEffect`, donc après le premier paint : les miniatures apparaissent un instant plus tard,
     rien n'est bloqué. */
  useEffect(() => {
    if (sandboxMode || analyticsData || analyticsLoading) return;
    setAnalyticsLoading(true);
    fetch(`/api/conseils?date=${selectedDate}`)
      .then(res => (res.ok ? res.json() : null))
      .then(fresh => { if (fresh) setAnalyticsData(fresh); })
      .finally(() => setAnalyticsLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [homeTab, selectedDate, sandboxMode, analyticsData, analyticsLoading]);
  /* Relecture silencieuse après une saisie (point forme, RPE/durée, séance ajoutée/supprimée) : les
     graphes gardent leurs données actuelles pendant le fetch (pas de fantôme), puis se mettent à
     jour. Regroupé sur 400 ms : une saisie déclenche à la fois l'appel direct et l'event temps réel. */
  const analyticsRefreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const refreshAnalyticsSoon = useCallback(() => {
    if (sandboxMode) return;
    if (analyticsRefreshTimer.current) clearTimeout(analyticsRefreshTimer.current);
    analyticsRefreshTimer.current = setTimeout(() => {
      const date = selectedDateRef.current;
      fetch(`/api/conseils?date=${date}`)
        .then(res => (res.ok ? res.json() : null))
        .then(fresh => { if (fresh && selectedDateRef.current === date) setAnalyticsData(fresh); })
        .catch(() => {});
    }, 400);
  }, [sandboxMode]);

  const [wellness, setWellness] = useState<WellnessDaily | null>(initialWellness);
  const [allSessions, setAllSessions] = useState<Session[]>(initialSessions);
  /* Hors ligne (2026-10-02) : la page peut être servie depuis le cache, telle qu'à la dernière
     ouverture. On y rejoue les actions encore en attente (séance démarrée / terminée, point forme). */
  const applyOfflinePending = useCallback(async () => {
    const queue = await readOfflineQueue();
    if (!queue.length) return;
    const patches = queue.filter(a => a.type === "patch");
    if (patches.length) setAllSessions(prev => prev.map(s => patches.reduce((acc, a) => (a.type === "patch" && a.sessionId === s.id ? { ...acc, ...a.patch } : acc), s)));
    const w = [...queue].reverse().find(a => a.type === "wellness" && a.date === selectedDateRef.current);
    if (w && w.type === "wellness") setWellness(prev => prev?.bedtime ? prev : localWellness(w, w.date));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { applyOfflinePending(); }, [applyOfflinePending]);
  /* Avec réseau : précharge les écrans ouverts pendant une séance (point forme, Terminer, séance en
     cours), pour que le service worker les ait en cache — sinon l'Accueil rouvert hors ligne
     planterait au premier clic. */
  useEffect(() => {
    if (isOffline()) return;
    const t = setTimeout(() => {
      Promise.all([
        import("@/components/wellness/WellnessModal"),
        import("@/components/sessions/CompleteModal"),
        import("@/components/sessions/ExerciseBlockEditor"),
      ]).catch(() => {});
    }, 2500);
    return () => clearTimeout(t);
  }, []);
  // Historique glissant pour la baseline personnelle (Z-score) — ANCRÉ SUR LA SEMAINE AFFICHÉE, pas
  // sur "aujourd'hui" : sans ça, naviguer vers une semaine passée réduit progressivement l'historique
  // disponible (la fenêtre initiale ne couvrait que les 21j avant AUJOURD'HUI) jusqu'à retomber sous
  // le seuil minimal et afficher à tort l'ancien libellé absolu malgré des mois de données réelles
  // (bug réel signalé par Gildas). Refetchée à chaque changement de semaine, fenêtre = 21j avant le
  // LUNDI de la semaine affichée → toujours assez de recul pour n'importe quel jour de cette semaine.
  const [baselineHistory, setBaselineHistory] = useState<WellnessDaily[]>(initialWellnessHistory);

  const prevWeekRef = useRef("");

  // Rattrape une invitation coach en attente pour un compte déjà inscrit (créée après
  // l'onboarding, jamais consommée sinon — /api/invite/link n'était appelé qu'à l'inscription)
  useEffect(() => {
    if (sandboxMode || hasCoach) return;
    fetch("/api/invite/link", { method: "POST" })
      .then(r => r.json())
      .then(d => { if (d.ok) router.refresh(); })
      .catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Recharge wellness + sessions quand on change de semaine — pas en sandbox (le fixture initial
  // couvre déjà toute la fenêtre navigable, voir sandboxFixtures.ts, aucune donnée réelle à aller
  // chercher pour un userId fictif).
  useEffect(() => {
    if (sandboxMode) return;
    const weekStart = format(startOfWeek(new Date(selectedDate + "T12:00:00"), { weekStartsOn: 1 }), "yyyy-MM-dd");
    if (weekStart === prevWeekRef.current) return;
    prevWeekRef.current = weekStart;
    const dates = Array.from({ length: 7 }, (_, i) => format(addDays(new Date(weekStart + "T12:00:00"), i), "yyyy-MM-dd"));
    const sun = dates[6];
    // 42j (pas WELLNESS_BASELINE_WINDOW_DAYS=21) — sinon ce refetch écrase la fenêtre 42j du 1er
    // rendu serveur dès le 1er montage, avant que la tendance/Z-map (decisionCard.ts) n'ait assez
    // d'historique. Même convention que /conseils/athletesData.ts.
    const sinceBaseline = format(subDays(new Date(weekStart + "T12:00:00"), 42), "yyyy-MM-dd");
    Promise.all([
      supabase.from("wellness_daily").select("*").eq("user_id", userId).gte("date", sinceBaseline).lte("date", sun),
      supabase.from("sessions").select("*").eq("user_id", userId).gte("date", weekStart).lte("date", sun).order("created_at"),
    ]).then(([{ data: wellData }, { data: sessData }]) => {
      setBaselineHistory((wellData ?? []) as WellnessDaily[]);
      if (sessData) setAllSessions(prev => [...prev.filter(s => s.date < weekStart || s.date > sun), ...(sessData as Session[])]);
    });
  }, [selectedDate]); // eslint-disable-line react-hooks/exhaustive-deps

  const [showWellness, setShowWellness] = useState(false);
  /* Point forme dans la feuille de l'Accueil (mobile) : « Plus tard » le range jusqu'au prochain passage. */
  const [viewportH, setViewportH] = useState(() => (typeof window === "undefined" ? 800 : window.innerHeight));
  useEffect(() => {
    const on = () => setViewportH(window.innerHeight);
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  // Repliée par défaut (2026-10-23, Gildas) : nom + jauge de RPE de la séance visibles, la feuille borne à son minimum.
  const [sheetH, setSheetH] = useState(0);
  /* Feuille ouverte par défaut autant que possible sans recouvrir l'anneau ni le conseil (06/11, Gildas) :
     sa hauteur suit le bas du bloc décision, tant que le sportif ne l'a pas réglée lui-même. */
  const decisionEndRef = useRef<HTMLDivElement>(null);
  const sheetTouched = useRef(false);
  const [pageArea, setPageArea] = useState<HTMLDivElement | null>(null);
  const [sheetVisibleH, setSheetVisibleH] = useState<number | null>(null);
  /* 17/12 (Gildas : « je veux pas qu'on puisse scroller le content derrière ») : la feuille ne descend pas plus bas que
     sous le dernier texte (sheetFloor), et la page ne réserve en bas que ce cran bas (sheetMinH) : elle ne défile
     que si son contenu dépasse, puis c'est la feuille qui monte. */
  const [sheetFloor, setSheetFloor] = useState<number | undefined>(undefined);
  const [sheetMinH, setSheetMinH] = useState<number | null>(null);
  // Un point forme demandé (séance à démarrer, ?checkin=1, Modifier mon ressenti…) remonte la feuille sur l'onglet Aujourd'hui.
  useEffect(() => {
    if (!showWellness || isMd) return;
    setHomeTab("today");
    setSheetH(9999);
  }, [showWellness, isMd]);
  const searchParams = useSearchParams();
  /* Checklist d'onboarding : ?checkin=1 (Renseigne ta forme) ouvre le point forme, ?today=1 (Ajuste et
     fais ta séance) ramène sur aujourd'hui — dans les deux cas, la page se recale sur aujourd'hui. */
  useEffect(() => {
    const checkin = searchParams.get("checkin") === "1";
    if (!checkin && searchParams.get("today") !== "1") return;
    const todayIso = format(new Date(), "yyyy-MM-dd");
    if (selectedDate !== todayIso) handleDateChange(todayIso);
    if (checkin) setShowWellness(true);
    router.replace(sandboxMode ? "/sandbox/athlete" : "/today");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);
  const [showAddSession, setShowAddSession] = useState(false);
  const [addSessionInitialName, setAddSessionInitialName] = useState<string | undefined>(undefined);
  const [completing, setCompleting] = useState<Session | null>(null);
  const [sessionsOpen, setSessionsOpen] = useState(false);
  const [pendingCompleteSession, setPendingCompleteSession] = useState<Session | null>(null);
  /* Séance en direct : Démarrer sans point forme du jour ouvre d'abord le point forme, puis démarre. */
  const [pendingStartSession, setPendingStartSession] = useState<Session | null>(null);
  const [editing, setEditing] = useState<Session | null>(null);
  // Tiroir ouvert par la carte elle-même (lib/morph.ts) : il saute alors son animation d'entrée.
  const [editingMorph, setEditingMorph] = useState(false);
  const [autoregPreview, setAutoregPreview] = useState<{ sessionId: string; pct: number } | null>(null);
  /* Célébration de la décision (2026-11-06, lot 3) : la séance monte d'elle-même, ses lignes changées
     flashent avec l'ancienne valeur, et l'écart part du curseur de l'anneau jusqu'à la 1re ligne changée. */
  const [celebration, setCelebration] = useState<{ sessionId: string; original: string } | null>(null);
  const celebrationTimer = useRef<number | null>(null);
  useEffect(() => () => { if (celebrationTimer.current) window.clearTimeout(celebrationTimer.current); }, []);
  /* Nœud des CTA d'ajustement, dans la carte décision (portail d'AutoregButtons, 2026-09-30). */
  const [autoregActionsSlot, setAutoregActionsSlot] = useState<HTMLDivElement | null>(null);
  /* Texte vivant de l'anneau (Dans / Sous / Au-dessus de la zone, puis décision appliquée), titre de
     la carte décision (2026-10-12). */
  const [ringHint, setRingHint] = useState<string | null>(null);

  const [profileOpen, setProfileOpen] = useState(false);
  // Retour de la connexion Garmin (/api/garmin/callback → /today?garmin=…) : le profil s'ouvre pour
  // afficher le résultat (lu et nettoyé par GarminRow).
  useEffect(() => {
    if (searchParams.get("garmin")) setProfileOpen(true);
  }, [searchParams]);
  /* Tuiles Récup / Charge de Progression : elles ouvrent l'analyse en pleine page ici (16/12). */
  useEffect(() => {
    const a = searchParams.get("analyse");
    if (a === "recuperation" || a === "charge") { analyseFromRef.current = { from: "progression" }; setHomeTab(a); window.scrollTo({ top: 0 }); posthog.capture("progression_tile_opened", { tile: a }); }
  }, [searchParams]);


  // Ref pour les closures realtime (évite staleness sur selectedDate)
  const selectedDateRef = useRef(selectedDate);
  useEffect(() => { selectedDateRef.current = selectedDate; }, [selectedDate]);

  // Realtime — sessions + wellness_daily
  useEffect(() => {
    const sessionsCh = supabase
      .channel(`today-sessions-${userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "sessions", filter: `user_id=eq.${userId}` }, (payload) => {
        if (payload.eventType === "INSERT") {
          const s = payload.new as Session;
          setAllSessions(prev => prev.some(x => x.id === s.id) ? prev : [...prev, s]);
        } else if (payload.eventType === "UPDATE") {
          setAllSessions(prev => prev.map(s => s.id === (payload.new as Session).id ? payload.new as Session : s));
        } else if (payload.eventType === "DELETE") {
          setAllSessions(prev => prev.filter(s => s.id !== (payload.old as { id: string }).id));
        }
        refreshAnalyticsSoon();
      })
      .subscribe();

    const wellnessCh = supabase
      .channel(`today-wellness-${userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "wellness_daily", filter: `user_id=eq.${userId}` }, (payload) => {
        if (payload.eventType === "INSERT" || payload.eventType === "UPDATE") {
          const w = payload.new as WellnessDaily;
          if (w.date === selectedDateRef.current) {
            setWellness(w);
          }
          setBaselineHistory(prev => [...prev.filter(x => x.date !== w.date), w]);
        }
        refreshAnalyticsSoon();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(sessionsCh);
      supabase.removeChannel(wellnessCh);
    };
  }, [userId]); // eslint-disable-line react-hooks/exhaustive-deps

  /* Récup relative par jour (45 j) : un seul calcul par changement de point forme, partagé par le calendrier
     et l'anneau de repos (01/12/2026 ; il était refait à chaque rendu, deux fois). */
  const relativeWellnessMap = useMemo(() => relativeWellnessByDate(wellness ? [...baselineHistory, wellness] : baselineHistory, 45), [wellness, baselineHistory]);
  const todaySessions = allSessions.filter((s) => s.date === selectedDate);
  // `base_score` en priorité (jamais `score`, qui inclut le bonus/malus comportements) — voir
  // wellnessSignal() dans wellnessBaseline.ts pour le pourquoi. Nécessaire pour que ce "score du
  // jour" reste comparable à l'historique déjà bâti sur base_score dans wellnessBaseline plus bas.
  const score = wellness ? wellnessSignal(wellness) : null;
  const wellnessFilledToday = wellness !== null && wellness.bedtime != null;
  /* Signaux appris sur le sportif (2026-10-23, autoregPersonal.ts, piste 2) : sur ~6 mois d'historique,
     jamais le jour même. null = pas encore chargés (la reco du matin attend pour être figée complète). */
  const [personalSignals, setPersonalSignals] = useState<PersonalSignal[] | null>(sandboxMode ? [] : null);
  useEffect(() => {
    if (sandboxMode || !userId) return;
    let alive = true;
    const since = format(addDays(new Date(), -200), "yyyy-MM-dd");
    Promise.all([
      supabase.from("sessions").select("date, notes, rpe, target_difficulty, done").eq("user_id", userId).eq("done", true).gte("date", since).lt("date", initialDate),
      supabase.from("wellness_daily").select("date, sleep, stress, recovery, motivation").eq("user_id", userId).gte("date", since).lt("date", initialDate),
    ]).then(([s, w]) => {
      if (!alive) return;
      if (s.error || w.error) { console.error("[autoreg] signaux appris", s.error?.message ?? w.error?.message); setPersonalSignals([]); return; }
      setPersonalSignals(learnSignals((s.data ?? []) as Session[], (w.data ?? []) as { date: string; sleep: number; stress: number; recovery: number; motivation: number }[]));
    });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, initialDate, sandboxMode]);
  // Montre (Apple Santé) avant le point forme : affichée dans "Plan à confirmer" pour inviter à le faire.
  const deviceNote = useDeviceNote(userId, selectedDate, !sandboxMode && !wellnessFilledToday);
  /* Plus d'impact fatigue post-séance ici (retiré partout, pas seulement sur ce chart) : le garder
     sur une seule surface créait exactement le type de confusion inter-surfaces ("le score n'est pas
     le même sur /today qu'ailleurs pour le même jour") que toute cette refonte relative vise à
     éliminer — la charge du jour est déjà couverte par la carte décision (decisionCard.ts), qui n'a
     jamais eu besoin de ce mécanisme. `displayScore` = le score du matin, pur, identique partout. */
  const displayScore = wellnessFilledToday ? score : null;
  /* Baseline personnelle (Z-score) — comparée à `displayScore` (score brut du matin), la fenêtre de
     référence (mean/stdDev) restant bâtie sur les scores bruts stockés des jours précédents
     (`baselineHistory`, ancré sur la semaine affichée — voir l'effet de rechargement plus haut). */
  const wellnessBaseline: WellnessBaselineResult | null = wellnessFilledToday
    ? computeWellnessBaselineAt(
        baselineHistory.filter(w => w.date < selectedDate),
        wellness,
      )
    : null;
  /* Chiffre affiché (ring, headline "Score & conseils") — relatif dès que l'historique est
     suffisant, repli exact sur `displayScore` (absolu) sinon. `displayScore` lui-même reste inchangé
     et continue d'alimenter computeAutoregSuggestion()/row() ci-dessous : ces fonctions ont besoin du
     score ABSOLU pour leur garde-fou interne, même quand une baseline pilote déjà le déclenchement
     via le Z (voir wellnessBaseline?.guardRailTriggered). */
  /* Hissé ici (au lieu de recalculé dans l'IIFE plus bas) pour être accessible à la fois par la
     carte "Score & conseils" (halo pulsant sur le CONTOUR de la carte, même mécanisme que Coach
     Control/CoachAthleteCard.tsx — un seul signal de mouvement, pas un 2e sur l'encart interne) et
     par l'encart lui-même. */
  const autoregTargetTop = [...todaySessions].filter(s => !s.done)
    .sort((a, b) => (b.target_difficulty ?? 0) - (a.target_difficulty ?? 0))[0] ?? null;
  /* Séance future (2026-10-08, Gildas) : la jauge ne change que la difficulté prévue, jamais les
     charges — elles dépendent de la forme du jour J, inconnue à l'avance. */
  const futureDay = selectedDate > format(new Date(), "yyyy-MM-dd");
  /* Carte décision unifiée (2026-09, decisionCard.ts) — remplace l'ancien row() ad hoc (wellness du
     jour × diff du jour uniquement, pouvait ne rien afficher du tout) par 3 signaux combinés :
     le jour (wellness vs séance prévue), la tendance 7j/7j (même moteur que /conseils), la
     monotonie/contrainte (Foster 1998) — jamais vide, jamais une 4e dimension inventée. `baselineHistory`
     inclut déjà la ligne du jour (fetch inclusif, voir l'effet de rechargement plus haut) : passé tel
     quel, pas filtré, pour que la tendance compte bien le jour courant dans sa semaine "courante". */
  const trendAnchor = new Date(selectedDate + "T12:00:00");
  const { code: trendCode, input: trendInput } = computeWeekOverWeekTrend(
    allSessions, baselineHistory, trendAnchor, wellnessZByDate(baselineHistory, 14, trendAnchor),
  );
  // Conseil récup personnalisé (Impact comportements, conseilsData.ts) — comportement négatif loggué
  // hier uniquement, sinon rien. Passé à computeDecisionCard() comme ligne secondaire PRIORITAIRE
  // (2026-09) — sinon la carte pouvait citer une dimension wellness ("Motivation nettement au-dessus
  // de ta norme") PENDANT que ce conseil parle d'une dimension/un ton différent juste en dessous,
  // incohérent (retour explicite de Gildas). Plus jamais rendu séparément dans le JSX.
  const behaviorTip = wellnessFilledToday ? personalizedBehaviorTip(wellness?.behaviors, baselineHistory, allSessions) : null;
  /* État de la journée pour la ligne Phase (2026-09-29) : séance à faire, faite, ou repos. La séance
     "faite" de référence est la plus dure du jour, comme autoregTargetTop pour la séance à faire. */
  const doneTop = [...todaySessions].filter(s => s.done)
    .sort((a, b) => (b.target_difficulty ?? 0) - (a.target_difficulty ?? 0))[0] ?? null;
  const phaseTomorrowDate = format(addDays(new Date(selectedDate + "T12:00:00"), 1), "yyyy-MM-dd");
  const tomorrowSessions = allSessions.filter(s => s.date === phaseTomorrowDate);
  const tomorrowDifficulty = tomorrowSessions.length
    ? Math.max(...tomorrowSessions.map(s => s.target_difficulty ?? 0)) : null;
  const decisionDay: DecisionDay = todaySessions.length === 0
    ? { kind: "rest", tomorrowDifficulty }
    : autoregTargetTop
    ? { kind: "planned", tomorrowDifficulty }
    : { kind: "done", rpe: doneTop?.rpe ?? null, planned: doneTop?.target_difficulty ?? null, tomorrowDifficulty, decision: validDecision(doneTop), proposal: proposalOfDay(doneTop) };
  /* Réglages personnels du jour : seuil recalé (profil) + signal appris si la séance à faire est
     concernée ; séance déjà faite = ceux figés le matin. */
  const autoregShift = profile.autoreg_shift ?? 0;
  const autoregShiftHigh = profile.autoreg_shift_high ?? 0;
  const personal: PersonalAdjust = autoregTargetTop
    ? personalAdjust(personalSignals ?? [], autoregShift, autoregTargetTop.notes, wellnessFilledToday ? wellness : null, autoregShiftHigh)
    /* 18/12/2026 (Gildas : « je ne constate pas les réglages ») : un jour passé garde le signal appris figé ce jour-là,
       mais « Me recaler » et « pousser moins » sont tes réglages actuels, ceux que montre l'anneau d'aujourd'hui. */
    : { ...(proposalPersonal(doneTop) ?? { penalty: 0, dim: null, family: null }), shift: autoregShift, shiftHigh: autoregShiftHigh };
  const isTodayView = selectedDate === initialDate && !sandboxMode;
  const pendingLogs = usePendingBehaviorLogs(userId, !sandboxMode);
  /* Le pronostic du soir ne dépend pas du jour affiché (16/12) : il nourrit aussi l'anneau de demain. */
  const todayRowF = isTodayView ? wellness : baselineHistory.find(w => w.date === initialDate) ?? null;
  const sessionsOfToday = allSessions.filter(s => s.date === initialDate);
  const tonightBase = !sandboxMode && !!todayRowF && todayRowF.bedtime != null && (sessionsOfToday.length === 0 || sessionsOfToday.every(s => s.done));
  const tomorrowLogs = useBehaviorLogs(userId, localDate(1), tonightBase);
  const forecastReady = isTodayView && tonightBase;
  /* Effets perso mesurés sur le même historique que le rapport Comportements (200 jours, 15/12) : chargé seulement
     quand le pronostic s'affiche, pour ne pas alourdir l'Accueil. Les 42 derniers jours, déjà là, priment.
     19/12 : chargé d'office par la page (initialLongHistory), le jour type de la carte décision en a besoin. */
  const [longHistory, setLongHistory] = useState<WellnessDaily[] | null>(sandboxMode ? null : initialLongHistory);
  useEffect(() => {
    if (!tonightBase || longHistory || sandboxMode) return;
    let alive = true;
    const since = new Date(Date.now() - 200 * 86400000).toISOString().slice(0, 10);
    supabase.from("wellness_daily").select("*").eq("user_id", userId).gte("date", since).lt("date", initialDate).order("date")
      .then(({ data, error }) => { if (!alive) return; if (error) { console.error("[today] historique long", error.message); return; } setLongHistory((data ?? []) as WellnessDaily[]); });
    return () => { alive = false; };
  }, [tonightBase, longHistory, sandboxMode, supabase, userId, initialDate]);
  const effectHistory = useMemo(() => {
    if (!longHistory) return baselineHistory;
    const byDate = new Map(longHistory.map(w => [w.date, w]));
    baselineHistory.forEach(w => byDate.set(w.date, w));
    return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
  }, [longHistory, baselineHistory]);
  const decision = computeDecisionCard({
    day: decisionDay,
    personal,
    wellnessHistory: wellness ? [...effectHistory.filter(w => w.date !== wellness.date), wellness] : effectHistory,
    behaviors: wellnessFilledToday ? wellness?.behaviors ?? null : null,
    wellnessScore: displayScore,
    plannedDifficulty: autoregTargetTop?.target_difficulty ?? null,
    baseline: wellnessBaseline,
    wellnessFilledToday,
    trendCode,
    trendInput,
    /* + entraînements montre non notés, difficulté estimée (watchEstimates.ts, 2026-10-23). */
    sessions: withWatchEstimates(allSessions, physio?.workouts, format(new Date(), "yyyy-MM-dd")),
    anchor: trendAnchor,
    perspective: "athlete",
    behaviorTip,
    deviceNote,
    physio: physioDecisionInputs(physio, selectedDate),
    forecastShown: forecastReady,
  });
  const decisionColor = decisionCardColor(decision.icon);
  /* Reco du matin figée (piste 1) : le point forme l'a déjà demandée au serveur ; secours si la séance a
     été ajoutée après le point forme, ou si l'appel a échoué. Calcul côté serveur, identique à cette carte. */
  const proposalKey = wellnessFilledToday && selectedDate === initialDate && autoregTargetTop
    && !(autoregTargetTop.autoreg_proposal && autoregTargetTop.autoreg_proposal.date === autoregTargetTop.date) ? autoregTargetTop.id : null;
  const proposalSent = useRef<string | null>(null);
  useEffect(() => {
    if (!proposalKey || sandboxMode || proposalSent.current === proposalKey) return;
    const t = setTimeout(() => {
      proposalSent.current = proposalKey;
      fetch("/api/sessions/proposal", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ date: initialDate }) })
        .then(r => r.ok ? r.json() : Promise.reject(r.status))
        .then(j => { if (j?.proposal && j.sessionId) setAllSessions(prev => prev.map(x => x.id === j.sessionId ? { ...x, autoreg_proposal: j.proposal } : x)); })
        .catch(e => console.error("[autoreg] reco du matin", e));
    }, 1500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proposalKey]);
  /* Freemium (2026-09-30) : 1re vraie décision (point forme fait + séance à ajuster, sur le jour réel)
     en clair, floutée dès le lendemain pour un compte gratuit. */
  const canDecide = useFirstDecision({
    userId, isActive, initial: profile.first_decision_on, today: initialDate,
    eligible: wellnessFilledToday && !!autoregTargetTop && selectedDate === initialDate,
    enabled: !sandboxMode,
  });
  // Tout le bloc décision, quel que soit le jour affiché ou son état (repos, séance faite, jours passés).
  const decisionLocked = !canDecide;
  /* 14/12 (Gildas, POC « Accueil gratuit » écran 7) : plus de flou sur l'Accueil. Un gratuit voit l'anneau, son verdict
     et le conseil ; ce qui se paie, c'est l'action (« ⬇ Alléger » / « ⬆ Pousser » ouvre le paywall, voir onApply). La
     séance ne change qu'une fois l'ajustement appliqué, donc rien d'autre à cacher. Les historiques restent floutés. */
  const decisionHidden = false;
  /* Message du jour 2 (freemium) : rappelle son jour 1, sans jamais dire dans quel sens irait la
     décision d'aujourd'hui. */
  const lockedSub = (() => {
    const first = profile.first_decision_on;
    if (!first) return "Active l'ajustement pour continuer à ajuster tes séances.";
    const d = new Date(first + "T12:00:00"), y = new Date(initialDate + "T12:00:00"); y.setDate(y.getDate() - 1);
    const when = first === format(y, "yyyy-MM-dd") ? "hier" : `le ${d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })}`;
    return autoregTargetTop
      ? `Comme ${when}, elle croise ton ressenti et ta charge récente pour ajuster ta séance. Active l'ajustement pour la lire.`
      : `Comme ${when}, elle croise ton ressenti et ta charge récente. Active l'ajustement pour la lire.`;
  })();
  /* Freemium v2 (2026-10-02, POC GBoj2wydy4kK8N8skjTAwW) : le jour de la 1re décision, un gratuit voit
     exactement l'écran Premium ; ensuite les analyses sont floutées comme la décision. */
  const historyLocked = decisionLocked && !sandboxMode;
  /* Pour demain (15/12, POC « Récupération × trajectoire » écran 6) : quand la journée d'entraînement est finie (toutes
     les séances du jour faites, ou jour sans séance), point forme fait, la carte du conseil garde le retour sur la
     séance et ajoute « Pour demain » ; la carte blanche de la séance faite sort de l'Accueil (elle reste dans
     Programme). Effets perso si l'ajustement est actif, effets moyens sinon. */
  const tonight = tonightBase && todayRowF
    ? computeForecast({ todayScore: wellnessSignal(todayRowF), history: effectHistory.filter(w => w.date < initialDate), sessions: sessionsOfToday, logs: tomorrowLogs, personal: canDecide })
    : null;
  const forecast = isTodayView ? tonight : null;
  /* L'anneau de demain (16/12, POC écran 10) : sur la date de demain, tant que son point forme n'est pas fait, la zone
     vient de la récup pronostiquée ce soir (même moteur que le matin, sur le score prévu). */
  const tomorrowIso = format(addDays(new Date(initialDate + "T12:00:00"), 1), "yyyy-MM-dd");
  /* Forme du jour (18/12) : la part charge de la récupération, même calcul que le moteur (computeDecisionCard). */
  const formToday = useMemo(() => formAt(withWatchEstimates(allSessions, physio?.workouts, format(new Date(), "yyyy-MM-dd")) as never, format(new Date(), "yyyy-MM-dd")), [allSessions, physio?.workouts]);
  /* Zone d'une séance : la plage de récup que le moteur accepte, tes réglages personnels compris (seanceZoneFor). */
  const zoneFor = (d: number) => seanceZoneFor(d, { ...personal, typical: decision.typical ?? null });
  const pronosticRecup = tonight ? pronosticRecupLevel(tonight.predicted, effectHistory, tomorrowIso, formToday) : null;
  const pronosticRing = tonight && selectedDate === tomorrowIso && !wellnessFilledToday && autoregTargetTop
    ? pronosticZone(tonight, autoregTargetTop.target_difficulty ?? 6, effectHistory, tomorrowIso, { ...personal, typical: decision.typical ?? null }, formToday)
    : null;
  /* Repos avec pronostic (16/12) : plus de carte « Aucune séance », le lien discret « Ajouter une séance » est sous le conseil. */
  const sessionsTucked = !!forecast && !decisionHidden && todaySessions.every(s => s.done);
  /* Ce qu'on ouvre depuis la feuille (séance, résultat, ajout) passe devant : la feuille se referme. */
  useEffect(() => { if (editing || completing || showAddSession) setSessionsOpen(false); }, [editing, completing, showAddSession]);
  /* « ✨ Nouveau sur toi » : un effet perso qui vient de devenir fiable, annoncé une fois (ajustement actif) ; en gratuit,
     on dit qu'il existe, le chiffre ouvre le paywall. */
  const [announced, setAnnounced] = useState<string[] | null>(null);
  useEffect(() => { try { setAnnounced(JSON.parse(localStorage.getItem(`tpc_discoveries_${userId}`) || "[]")); } catch { setAnnounced([]); } }, [userId]);
  const discoveryData = useMemo(
    () => (announced && isTodayView && wellnessFilledToday ? newDiscovery(effectHistory.filter(w => w.date <= initialDate), announced) : null),
    [announced, isTodayView, wellnessFilledToday, effectHistory, initialDate],
  );
  useEffect(() => {
    if (!discoveryData || !announced) return;
    posthog.capture("discovery_shown", { key: discoveryData.key, paid: canDecide });
    try { localStorage.setItem(`tpc_discoveries_${userId}`, JSON.stringify([...announced, discoveryData.key])); } catch { /* stockage bloqué */ }
  }, [discoveryData?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  const discovery = !discoveryData ? null : canDecide
    ? { text: discoveryLine(discoveryData) }
    : { text: `Un effet de ${discoveryData.emoji} ${discoveryData.label.toLowerCase()} vient d'être mesuré sur toi.`, onUnlock: () => { posthog.capture("discovery_unlock_click", { key: discoveryData.key }); markPrimingSource("decision"); setPaywallStep("priming"); } };
  const chargeReady = !analyticsData || analyticsReady(analyticsData, "charge");
  const recupReady = !analyticsData || analyticsReady(analyticsData, "recup");
  /* Légende de l'anneau : récup et charge du jour, chacune ouvre son détail (lot 4). */
  const legendRecup = analyticsData && recupReady ? aggregateFor("recup", analyticsData) : null;
  const legendCharge = analyticsData && chargeReady ? aggregateFor("charge", analyticsData) : null;
  /* 18/12 (Gildas, un seul calcul) : la jauge = la récupération du moteur, celle de la carte Récup de Progression. */
  const ringRecupValue = wellnessFilledToday ? decision.recup?.value ?? null : null;
  /* Lot 4 : la pastille sous l'anneau Charge rouvre la note de la dernière séance faite. */
  const ringLegend: RingLegend = {
    recup: { value: legendRecup ? Math.round(legendRecup.pos * 100) : null, status: legendRecup ? pillStatus(legendRecup.band) : undefined, color: legendRecup?.band.color, onClick: () => { setHomeTab("recuperation"); window.scrollTo({ top: 0 }); } },
    charge: { value: legendCharge ? Math.round(legendCharge.pos * 100) : null, status: legendCharge ? pillStatus(legendCharge.band) : undefined, color: legendCharge?.band.color, onClick: () => { setHomeTab("charge"); window.scrollTo({ top: 0 }); } },
  };
  /* Sans assez d'historique (gratuit ou Premium) : la collecte. Les mesures étant gratuites, elles se
     débloquent vraiment au bout, pour tout le monde ; jamais de données d'exemple. */

  /* Jauge de décision — 3e itération (2026-09-29, POC charge-variantes.html) : l'action SORT de la
     carte séance et passe EN TÊTE de l'onglet Aujourd'hui, au-dessus de l'encart insight. C'est la
     décision du jour, pas une propriété de la carte séance ; la carte séance qui suit n'a donc plus
     de jauge à elle. Annule le placement de la 2e itération ("la jauge de décision EST la jauge de
     la séance"), qui la montait dans TodaySessionCard — changement de cap assumé de Gildas.
     Reste propre à /today : Coach Control et Planning gardent la jauge dans leur carte séance. */
  // Montée dès qu'il y a une séance à ajuster, suggestion système ou non (2026-09-25, retour de
  // Gildas — "même quand ya pas de reco, je veux pouvoir bouger la jauge et avoir le range") :
  /* Ambiance de l'anneau (2026-11-05) : halo renforcé et souffle selon la reco (la photo du sport a été abandonnée). */
  const ringAmbient = true;
  /* Jour de repos (2026-11-04, option D2) : l'anneau lit le score de l'onglet Charge (même zone
     « optimal » que l'onglet, mêmes couleurs) au lieu d'un curseur posé au plancher de la difficulté. */
  // dir/reco absents = jauge en mode libre (voir AutoregButtons.tsx).
  /* Anneau récup × séance (16/12/2026, POC « récup × charge ») : la jauge bleue = ta récup, la zone = ta séance.
     Séance faite d'aujourd'hui : son verdict (récup du matin face au ressenti). */
  const doneTopToday = [...todaySessions].filter(x => x.done).sort((a, b) => (b.target_difficulty ?? 0) - (a.target_difficulty ?? 0))[0] ?? null;
  const doneRecup = (() => {
    if (!doneTopToday) return null;
    const d = Math.round(doneTopToday.rpe ?? doneTopToday.target_difficulty ?? 5), dz = decision.doneZone;
    const tip = dz ? Math.max(dz.low, Math.min(dz.high, d)) : decision.recup ? d : null;
    return { value: wellnessFilledToday && tip != null ? ringRecupValue : null, seance: { ...zoneFor(d), done: true } };
  })();
  /* Le soir (point forme fait, séances du jour faites ou repos) : la jauge passe au pronostic de demain matin, face à ta norme.
     La 1re fois du jour, elle part de la séance faite puis glisse (POC, transition du soir). */
  const tonightLevel = forecast && !autoregTargetTop ? pronosticRecup : null;
  const [eveningIntroSeen] = useState(() => { try { return typeof window !== "undefined" && sessionStorage.getItem(`tpc_ring_evening_${initialDate}`) === "1"; } catch { return true; } });
  useEffect(() => { if (tonightLevel) try { sessionStorage.setItem(`tpc_ring_evening_${initialDate}`, "1"); } catch { /* stockage bloqué */ } }, [!!tonightLevel, initialDate]); // eslint-disable-line react-hooks/exhaustive-deps
  /* Plus de pastilles Récup / Charge sous l'anneau (brief 16/12) : un tap sur l'anneau ouvre la feuille Charge avant
     la séance, la feuille Récup le soir et au repos (les mêmes que dans Progression). Franchir ta norme le soir joue le
     même moment que l'ajustement avant séance (DecisionRing, momentKey). */
  /* 16/12 (Gildas) : l'analyse de prod en pleine page (onglets Récupération / Charge de l'Accueil), avec retour. */
  const openStats = (kind: "recup" | "charge") => { analyseFromRef.current = { from: "today", y: window.scrollY }; setHomeTab(kind === "recup" ? "recuperation" : "charge"); posthog.capture("stats_sheet_opened", { kind, surface: "today_ring" }); };
  const recupRingProps = { zoneLow: 1, zoneHigh: 2, value: 1, readOnly: true, onChange: () => {}, hideHint: true, fluid: true, field: true, glow: decisionColor, ambient: ringAmbient } as const;
  const decisionGaugeSlot: React.ReactNode = !decisionHidden && tonightLevel ? (
    <DecisionRing {...recupRingProps} breath={!atNorm(tonightLevel.value) ? "low" : "flat"}
      centerTitle={tonightLevel.status}
      recup={{ value: tonightLevel.value, projected: true, mark: ringRecupValue,
        kicker: eveningKicker(ringRecupValue, tonightLevel.value), momentKey: "evening", onTap: () => openStats("recup"), ms: 1700,
        intro: doneRecup && !eveningIntroSeen ? { value: doneRecup.value, seance: doneRecup.seance, title: "Séance faite" } : null }} />
  ) : !decisionHidden && pronosticRing ? (
    /* Demain, sur sa date : récup pronostiquée (atténuée) face à la séance prévue (16/12). */
    <DecisionRing {...recupRingProps} breath={pronosticRing.over ? "low" : "flat"} kicker="Pronostic"
      centerTitle={pronosticTitle(pronosticRing)}
      recup={{ value: pronosticRecup?.value ?? null, projected: true, seance: zoneFor(pronosticRing.planned), kicker: "Pronostic", onTap: () => openStats("charge") }} />
  ) : autoregTargetTop ? (
    <AutoregButtons
      sessionId={autoregTargetTop.id}
      notes={autoregTargetTop.notes}
      storedDecision={decisionHidden ? null : validDecision(autoregTargetTop)}
      /* Gratuit (2026-10-02) : réglage manuel sans zone ni reco, CTA sous l'anneau (la carte décision
         est floutée) ; c'est une entrée, donc enregistrée. */
      free={decisionHidden}
      onSetDifficulty={async (target_difficulty) => {
        const saved = await updateOwnSession(supabase, autoregTargetTop, { target_difficulty });
        if (saved) setAllSessions(prev => prev.map(s => s.id === saved.id ? saved : s));
      }}
      dir={decisionHidden ? undefined : decision.suggestion?.dir}
      reco={decisionHidden ? undefined : decision.suggestion?.reco}
      advice=""
      plannedDifficulty={autoregTargetTop.target_difficulty ?? 6}
      sessionLabel={autoregTargetTop.name}
      variant="dark"
      shape="ring"
      ringFluid
      ringGlow={decisionColor}
      ringBreath={breathForDir(decisionHidden ? null : decision.suggestion?.dir)}
      ringAmbient={ringAmbient}
      ringLegend={decisionHidden ? ringLegend : undefined}
      ringField
      ringRecup={{ known: wellnessFilledToday, value: ringRecupValue, zoneFor, onTap: () => openStats("charge") }}
      onHint={setRingHint}
      actionsSlot={decisionHidden ? undefined : autoregActionsSlot}
      severityColor={decision.suggestion && !decisionHidden ? decisionColor : undefined}
      /* 14/12 : un gratuit voit les vrais boutons ; son clic ouvre le paywall, rien n'est marqué « appliqué ». */
      isActive={canDecide}
      /* 14/12 (Gildas) : glisser le curseur ou toucher Alléger/Pousser ouvre le paywall, sans aperçu de la séance. */
      gate={canDecide ? undefined : () => { markPrimingSource("decision"); setPaywallStep("priming"); }}
      onPreviewChange={pct => setAutoregPreview(pct != null ? { sessionId: autoregTargetTop.id, pct } : null)}
      onApply={async (pct) => {
        /* Aperçu (onPreviewChange) reste libre — seule la persistance de la décision
           est gatée (voir chantier gating save, 2026-08-19). isActive vient
           directement de usePaywall() : requireSubscription() ne peut pas envelopper
           ce callback, qui doit retourner `original` pour le mécanisme "Annuler". */
        if (!canDecide) { markPrimingSource("decision"); setPaywallStep("priming"); return; }
        const original = { notes: autoregTargetTop.notes, target_difficulty: autoregTargetTop.target_difficulty };
        const notes = !futureDay && autoregTargetTop.notes ? autoregTargetTop.notes.split("\n").map(l => parseAndApply(l, pct)).join("\n") : autoregTargetTop.notes;
        const target_difficulty = applyAutoregDifficulty(autoregTargetTop.target_difficulty ?? 6, pct);
        const saved = await updateOwnSession(supabase, autoregTargetTop, { notes, target_difficulty });
        /* Échec réel (hors ligne = mis en file, jamais null) : AutoregButtons efface la décision au lieu de
           l'afficher « appliquée » (31/10). */
        if (!saved) { toast("Séance non modifiée. Réessaie dans un instant."); throw new Error("séance non modifiée"); }
        setAllSessions(prev => prev.map(s => s.id === saved.id ? saved : s));
        if (original.notes && notes !== original.notes) {
          const sid = autoregTargetTop.id;
          setCelebration({ sessionId: sid, original: original.notes });
          if (sheetMode) setSheetH(Math.round(viewportH * 0.62));
          /* Un jeton par ligne changée (3 au plus), l'un après l'autre : « −1 série » quand le nombre de séries
             bouge, sinon l'écart appliqué en %. */
          const before = original.notes.split("\n").filter(Boolean), after = (notes ?? "").split("\n").filter(Boolean);
          const changedIdx = before.length === after.length ? before.map((l, i) => (l !== after[i] ? i : -1)).filter(i => i >= 0) : [];
          const label = (a: string, b: string) => {
            const sa = Number(a.match(/(\d+)\s*[x×]/i)?.[1]), sb = Number(b.match(/(\d+)\s*[x×]/i)?.[1]);
            if (sa && sb && sa !== sb) { const d = sb - sa; return `${d > 0 ? "+" : "−"}${Math.abs(d)} série${Math.abs(d) > 1 ? "s" : ""}`; }
            return `${pct < 0 ? "−" : "+"}${Math.abs(Math.round(pct))} %`;
          };
          changedIdx.forEach((li, k) => window.setTimeout(() => {
            const knob = document.querySelector("[data-ring-knob]"), line = document.querySelector(`[data-session-id="${sid}"] [data-ex-idx="${li}"]`);
            if (knob && line) flyToken(knob, line, label(before[li], after[li]), pct < 0 ? CLR.accent : CLR.success);
          }, 1100 + k * 380)); /* au relâchement de l'essaim (retour à l'équilibre, 08/11) */
          if (celebrationTimer.current) window.clearTimeout(celebrationTimer.current);
          celebrationTimer.current = window.setTimeout(() => setCelebration(null), 6000);
        }
        return original;
      }}
      onUndo={async (original) => {
        if (!original) return;
        const saved = await updateOwnSession(supabase, autoregTargetTop, { notes: original.notes, target_difficulty: original.target_difficulty });
        if (!saved) { toast("Séance non modifiée. Réessaie dans un instant."); throw new Error("séance non modifiée"); }
        setAllSessions(prev => prev.map(s => s.id === saved.id ? saved : s));
      }}
    />
  ) : todaySessions.length === 0 ? (
    /* Jour de repos (08/11, Gildas) : la difficulté de la journée (« Repos ») face à la forme, plus la charge
       des 7 jours (elle reste dans la légende « Charge »). */
    (() => {
      const zh = decisionHidden ? null : restZoneFromFeel(decision.restFeel);
      /* Repos qui dure (01/12/2026) : même règle que la courbe du Programme (planningCurve.restNudgeOn). */
      const todayIso = format(new Date(), "yyyy-MM-dd");
      const p = activeProgram?.program;
      const mondayIso = format(startOfWeek(new Date(selectedDate + "T12:00:00"), { weekStartsOn: 1 }), "yyyy-MM-dd");
      const inProgram = !!(activeProgram && p && findProgramForWeek([{ start_date: activeProgram.start_date, acclimatation: activeProgram.acclimatation, programs: p }], mondayIso));
      const nudge = !decisionHidden && restNudgeOn(selectedDate, todayIso, new Set(allSessions.map(s => s.date)), usualRestRun(allSessions.filter(s => s.done).map(s => s.date), todayIso),
        /* Même mesure de récup que la courbe du Programme : score relatif du jour, sinon score brut. */
        { program: inProgram, recup: relativeWellnessMap[selectedDate] ?? (wellnessFilledToday ? score : null) });
      /* Repos (16/12) : ta récup du jour face à ta norme. */
      if (!decisionHidden) return <DecisionRing {...recupRingProps} breath={ringRecupValue != null && !atNorm(ringRecupValue) ? "low" : "flat"}
        centerTitle={nudge ? "Bon jour pour t'entraîner" : decision.title ?? restTitle(zh) ?? decision.text.split("\n")[0]}
        recup={{ value: ringRecupValue, kicker: "Jour de repos", onTap: () => openStats("recup") }} />;
      return <RestDecisionRing hideHint fluid field glow={decisionColor} ambient={ringAmbient} breath="flat" legend={ringLegend} restZoneHigh={zh} restZone={nudge ? REST_NUDGE_ZONE : null}
        centerTitle={nudge ? "Bon jour pour t'entraîner" : decision.title ?? restTitle(zh) ?? decision.text.split("\n")[0]} titleLocked={decisionHidden} />;
    })()
  ) : (() => {
    /* Séance(s) déjà faite(s), aujourd'hui ou dans le passé : anneau en lecture seule sur le RPE
       réel de la plus dure (2026-09-30). */
    const doneTop = [...todaySessions].sort((a, b) => (b.target_difficulty ?? 0) - (a.target_difficulty ?? 0))[0];
    /* Séance notée (2026-11-04) : « Conseillé » posé sur la zone, et le curseur part du conseillé pour
       glisser jusqu'au ressenti (l'écart devient un mouvement). */
    const dz = decision.doneZone;
    const gap = doneTop.rpe != null && doneTop.target_difficulty != null ? doneTop.rpe - doneTop.target_difficulty : 0;
    /* Séance faite (16/12) : ta récup du jour face à la séance telle que ressentie (zone en pointillé). */
    if (!decisionHidden && doneRecup) return <DecisionRing {...recupRingProps} breath={gap >= 2 ? "low" : "flat"}
      recup={{ value: doneRecup.value, seance: doneRecup.seance, onTap: () => openStats("recup") }} />;
    return <DoneDecisionRing rpe={doneTop.rpe ?? null} planned={doneTop.target_difficulty ?? null} hideZone={decisionHidden} hideHint zone={dz} fluid field glow={decisionColor} centerTitle={decision.title ?? decision.text.split("\n")[0]} titleLocked={decisionHidden}
      ambient={ringAmbient} breath={gap >= 2 ? "low" : "flat"} legend={ringLegend}
      zoneLabel={dz && !decisionHidden ? "Optimal" : undefined}
      introFrom={dz && !decisionHidden ? (dz.low + dz.high) / 2 : undefined} />;
  })();

  useEffect(() => {
    // Par compte (2026-10-01) : une clé par date seule bloquait le point forme d'un nouveau compte
    // ouvert dans le même onglet qu'un autre le même jour (tests, appareil partagé).
    const key = `wellness_prompted_${userId}_${initialDate}`;
    // Freemium (2026-09-30) : le point forme est une entrée, il s'ouvre aussi pour un compte gratuit —
    // c'est lui qui déclenche la 1re décision en clair. Seule la sandbox reste exclue.
    if (
      !sandboxMode &&
      !wellnessFilledToday &&
      !sessionStorage.getItem(key)
    ) {
      sessionStorage.setItem(key, "1");
      setShowWellness(true);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function handleDateChange(date: string) {
    setSelectedDate(date);
    if (sandboxMode) {
      setWellness(sandboxWellnessByDate?.[date] ?? null);
      return;
    }
    const [{ data: w }] = await Promise.all([
      supabase.from("wellness_daily").select("*").eq("user_id", userId).eq("date", date).maybeSingle(),
    ]);
    setWellness(w ?? null);
  }


  async function handleStart(session: Session) {
    haptic("medium");
    if (isLive(session)) { openLiveSession(session.id); return; }
    if (!wellnessFilledToday) { setPendingStartSession(session); setShowWellness(true); return; }
    const started = await startLiveSession(supabase, session);
    if (started) { setAllSessions(prev => prev.map(x => x.id === started.id ? started : x)); openLiveSession(started.id); }
  }
  // La séance en direct est modifiée ailleurs (écran plein, Terminer) : on relit les séances du jour.
  useEffect(() => {
    const onChanged = async () => {
      // Hors ligne : la base est injoignable, on rejoue les modifications en attente sur l'état affiché.
      if (isOffline()) { await applyOfflinePending(); return; }
      const { data } = await supabase.from("sessions").select("*").eq("user_id", userId).eq("date", initialDate);
      if (data) setAllSessions(prev => [...prev.filter(x => x.date !== initialDate), ...(data as Session[]).filter(x => !isPendingDelete(`session:${x.id}`))]);
      refreshAnalyticsSoon();
    };
    window.addEventListener(LIVE_SESSION_CHANGED, onChanged);
    return () => window.removeEventListener(LIVE_SESSION_CHANGED, onChanged);
  }, [supabase, userId, initialDate, refreshAnalyticsSoon]);

  /* Modifier une séance faite ou son point forme (2026-10-17) : l'écran de résultat s'ouvre
     d'abord (depuis le 2026-10-22, pour tous, avec ou sans mesure), son bouton « Modifier » mène au
     formulaire. */
  function openResult(session: Session) {
    if (session.done) {
      requestPhysioReplay({ kind: "session", sessionId: session.id, onEdit: () => setCompleting(session) });
    } else handleTerminer(session);
  }
  function editWellness() {
    if (wellnessFilledToday) {
      requestPhysioReplay({ kind: "wellness", date: selectedDate, onEdit: () => setShowWellness(true) });
    } else setShowWellness(true);
  }

  function handleTerminer(session: Session) {
    if (!wellnessFilledToday) {
      setPendingCompleteSession(session);
      setShowWellness(true);
    } else {
      setCompleting(session);
    }
  }

  /* Autosave universel (2026-09-06) — création ET édition, un seul upsert : `id` absent = créer
     (1er autosave d'une séance neuve), `id` fourni = mettre à jour cette même ligne. Ne ferme jamais
     le drawer — c'est `onClose` qui s'en charge, séparément, avec le `router.refresh()`. */
  const saveSession = useCallback(async (data: { name: string; notes: string; date: string; target_difficulty: number; exercise_media: Record<string, ExerciseAttachments> }, id?: string) => {
    notifyOnboardingProgressSoon();
    if (id) {
      const { data: saved, error } = await supabase.from("sessions").update(data).eq("id", id).select().single();
      if (error) throw error;
      if (saved) setAllSessions(prev => prev.map(s => s.id === saved.id ? saved as Session : s));
      return saved ? { id: saved.id } : undefined;
    }
    const { data: saved, error } = await supabase
      .from("sessions").insert({ user_id: userId, ...data, done: false }).select().single();
    if (error) throw error;
    if (saved) setAllSessions((prev) => [...prev, saved as Session]);
    return saved ? { id: saved.id } : undefined;
  }, [supabase, userId]);

  /* Point forme envoyé (2026-10-27) : l'anneau et la carte décision se rejouent (remontage par clé),
     pour qu'on voie que la décision vient de répondre. 0 = premier affichage, sans rejeu. */
  const [checkinReplay, setCheckinReplay] = useState(0);
  const saveWellness = useCallback(async (data: {
    sleep: number; stress: number; recovery: number; motivation: number;
    behaviors: string[]; bedtime: string; base_score: number; score: number;
    plannedIntensity?: PlannedIntensity | null;
  }) => {
    notifyOnboardingProgressSoon();
    const { plannedIntensity, ...wellnessData } = data;
    data = wellnessData;
    /* Hors ligne : point forme mis en attente (score recalculé par le serveur à l'envoi, montre
       comprise), affiché tout de suite, et la suite (démarrer / terminer la séance) continue.
       Aussi quand l'envoi échoue sur une coupure réseau (31/10). */
    const queueOffline = async () => {
      haptic("success");
      await enqueueOfflineAction({
        id: crypto.randomUUID(), type: "wellness", at: new Date().toISOString(), date: selectedDate,
        sleep: data.sleep, bedtime: data.bedtime, stress: data.stress, recovery: data.recovery, motivation: data.motivation, behaviors: data.behaviors,
      });
      notifyQueued();
      setWellness(localWellness(data, selectedDate));
      setCheckinReplay(n => n + 1);
      setShowWellness(false);
      if (pendingStartSession) {
        const toStart = pendingStartSession;
        setPendingStartSession(null);
        const started = await startLiveSession(supabase, toStart);
        if (started) { setAllSessions(prev => prev.map(x => x.id === started.id ? started : x)); openLiveSession(started.id); }
      }
      if (pendingCompleteSession) { const p = pendingCompleteSession; setPendingCompleteSession(null); setCompleting(p); }
    };
    if (isOffline()) { await queueOffline(); return; }
    // Montre (Apple Santé via l'app iOS) : sommeil mesuré + FC au repos du jour intégrés au score s'ils existent.
    const payload = await withDeviceScore(supabase, userId, selectedDate, data);
    const { data: saved, error: saveErr } = await supabase
      .from("wellness_daily")
      .upsert({ user_id: userId, date: selectedDate, ...payload }, { onConflict: "user_id,date" })
      .select().single();
    /* Échec (31/10) : avant, la fenêtre se fermait avec la vibration de succès sans rien enregistrer. */
    if (saveErr || !saved) {
      if (isNetworkFailure(saveErr)) { await queueOffline(); return; }
      console.error("[point forme] enregistrement", saveErr);
      toast("Point forme non enregistré. Réessaie dans un instant.");
      return false;
    }
    haptic("success");
    {
      setWellness(saved as WellnessDaily);
      setBaselineHistory(prev => [...prev.filter(x => x.date !== (saved as WellnessDaily).date), saved as WellnessDaily]);
      setCheckinReplay(n => n + 1);
    }
    refreshAnalyticsSoon();
    /* Séance prévue déclarée au point forme (2026-10-01) : une vraie séance, comme une autre, pour que
       la décision du jour existe même sans programme. Repos = rien. */
    if (plannedIntensity && plannedIntensity !== "rest") {
      try {
        const planned = plannedSession(profile.sport, plannedIntensity);
        await saveSession({ name: planned.name, notes: planned.notes, date: selectedDate, target_difficulty: PLANNED_RPE[plannedIntensity], exercise_media: {} });
      } catch (e) { console.error("[checkin] séance prévue non créée", e); }
    }
    setShowWellness(false);
    if (pendingStartSession) {
      const toStart = pendingStartSession;
      setPendingStartSession(null);
      const started = await startLiveSession(supabase, toStart);
      if (started) { setAllSessions(prev => prev.map(x => x.id === started.id ? started : x)); openLiveSession(started.id); }
    }
    if (pendingCompleteSession) {
      const pending = pendingCompleteSession;
      setPendingCompleteSession(null);
      setCompleting(pending);
    }
    if (!isOffline()) router.refresh();
  }, [supabase, userId, selectedDate, router, pendingCompleteSession, pendingStartSession, saveSession, refreshAnalyticsSoon]);

  const saveComplete = useCallback(async (data: { rpe: number; duration: number }) => {
    if (!completing) return;
    // Hors ligne : mis en attente et affiché tout de suite (updateOwnSession).
    const saved = await updateOwnSession(supabase, completing, { done: true, ...data });
    /* Échec réel (31/10) : la fenêtre reste ouverte et prévient ; avant, elle se fermait et l'écran de résultat s'affichait. */
    if (!saved) { toast("Séance non enregistrée. Réessaie dans un instant."); return false; }
    haptic("success");
    notifyOnboardingProgressSoon();
    setAllSessions((prev) => prev.map((s) => s.id === saved.id ? saved : s));
    setCompleting(null);
    refreshAnalyticsSoon();
    if (!isOffline()) router.refresh();
  }, [supabase, completing, router, refreshAnalyticsSoon]);

  // Annulable 5 s (lib/undoable.ts) : retirée de l'écran tout de suite, effacée en base ensuite.
  const deleteSession = useCallback(async (session: Session) => {
    setAllSessions((prev) => prev.filter((s) => s.id !== session.id));
    undoableDelete({
      key: `session:${session.id}`,
      message: "Séance supprimée",
      commit: async () => {
        const { error } = await supabase.from("sessions").delete().eq("id", session.id);
        // Échec (31/10) : la séance revient à l'écran et on prévient, au lieu de réapparaître au rechargement.
        if (error) {
          console.error("[séance] suppression", error);
          setAllSessions((prev) => prev.some((s) => s.id === session.id) ? prev : [...prev, session]);
          toast("Séance non supprimée. Réessaie dans un instant.");
          return;
        }
        refreshAnalyticsSoon();
        if (!isOffline()) router.refresh();
      },
      undo: () => setAllSessions((prev) => prev.some((s) => s.id === session.id) ? prev : [...prev, session]),
    });
  }, [supabase, router, refreshAnalyticsSoon]);

  // Dupliquer une séance — même mécanique que WeekClient.tsx (DuplicateModal, décharge/maintien/
  // surcharge), déclenchée depuis "⎘ Dupliquer" du tiroir de séance.
  // Thèmes de semaine (calendrier) : mis à jour sans recharger quand on les modifie depuis le bandeau.
  const [weekLabels, setWeekLabels] = useState<Record<string, string>>((profile.free_training_label as Record<string, string> | null) ?? {});
  useEffect(() => {
    const onLabel = (e: Event) => {
      const d = (e as CustomEvent<{ monday: string; label: string | null }>).detail;
      setWeekLabels(prev => { const n = { ...prev }; if (d.label) n[d.monday] = d.label; else delete n[d.monday]; return n; });
    };
    window.addEventListener(ACTIVITY_LABEL_CHANGED, onLabel);
    return () => window.removeEventListener(ACTIVITY_LABEL_CHANGED, onLabel);
  }, []);
  const [duplicating, setDuplicating] = useState<Session | null>(null);
  // "↻ Reconduire" du bandeau programme : même modale, date par défaut = même jour la semaine suivante.
  const [duplicateDefaultDate, setDuplicateDefaultDate] = useState<string | undefined>(undefined);
  const duplicateSession = useCallback(async (newDate: string, adjust: ChargeAdjust = NO_ADJUST) => {
    notifyOnboardingProgressSoon();
    if (!duplicating) return;
    const notes = adjustNotesCharge(duplicating.notes, adjust);
    const target_difficulty = adjustDifficultyCharge(duplicating.target_difficulty ?? 6, adjust);
    const { data: saved } = await supabase.from("sessions").insert({
      user_id: userId,
      name: duplicating.name,
      notes,
      date: newDate,
      target_difficulty,
      done: false,
    }).select().single();
    if (!saved) toast("Séance non dupliquée. Réessaie dans un instant.");
    if (saved) {
      setAllSessions((prev) => [...prev, saved as Session]);
      toast("Séance dupliquée", {
        action: { label: "Annuler", onClick: async () => {
          setAllSessions((prev) => prev.filter((s) => s.id !== saved.id));
          await supabase.from("sessions").delete().eq("id", saved.id);
          if (!isOffline()) router.refresh();
        } },
      });
    }
    setDuplicating(null);
    if (!isOffline()) router.refresh();
  }, [supabase, userId, duplicating, router]);

  // Réordonner les exercices d'une séance par drag & drop — même mécanique que WeekClient.tsx
  // (reorderExercises), pour que /today utilise le même composant/geste que le Planning.
  const reorderTodayExercises = useCallback(async (sessionId: string, fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx) return;
    const target = allSessions.find(s => s.id === sessionId);
    if (!target || !target.notes) return;
    const lines = target.notes.split("\n").filter(Boolean);
    if (fromIdx < 0 || fromIdx >= lines.length || toIdx < 0 || toIdx >= lines.length) return;
    const [moved] = lines.splice(fromIdx, 1);
    lines.splice(toIdx, 0, moved);
    const newNotes = lines.join("\n");
    const prevNotes = target.notes;
    setAllSessions(prev => prev.map(s => s.id === sessionId ? { ...s, notes: newNotes } : s));
    const { error } = await supabase.from("sessions").update({ notes: newNotes }).eq("id", sessionId);
    if (error) setAllSessions(prev => prev.map(s => s.id === sessionId ? { ...s, notes: prevNotes } : s));
  }, [supabase, allSessions]);

  // Agrandi (2026-09-24) — la zone ("Fatigué"...) vit désormais DANS le ring (plus de gros libellé
  // séparé en dessous, plus d'eyebrow "Score & conseils" au-dessus) : le ring redevient le seul
  // readout de ce bloc, il peut/doit prendre plus de place — même principe que CoachCard, à une
  const pad = isLg ? 32 : isMd ? 24 : 16;

  // Rings + points de séance dans le calendrier popup (2026-09-24, POC datepicker) — /today est
  // toujours un contexte "un seul sportif" (soi-même), showRings reste donc vrai en permanence ici
  // (contrairement au coach, qui ne l'active que filtré sur un athlète précis). dotMap couvre tout
  // l'historique réel (allSessions n'est jamais borné par date, cf. page.tsx) ; wellnessMap couvre
  // les ~42 derniers jours (baselineHistory) + aujourd'hui — un mois plus ancien affichera des
  // jours nus, dégradation déjà documentée comme acceptable.
  const DOT_RANK: Record<"planned" | "done-light" | "done-med" | "done-high", number> = { planned: 0, "done-light": 1, "done-med": 2, "done-high": 3 };
  const headerDotMap = allSessions.reduce<Record<string, "done-light" | "done-med" | "done-high" | "planned">>((map, s) => {
    let cls: "done-light" | "done-med" | "done-high" | "planned";
    if (s.done) {
      const diff = s.rpe ?? s.target_difficulty ?? 5;
      cls = diff >= 8 ? "done-high" : diff >= 5 ? "done-med" : "done-light";
    } else {
      cls = "planned";
    }
    if (!map[s.date] || DOT_RANK[cls] > DOT_RANK[map[s.date]]) map[s.date] = cls;
    return map;
  }, {});
  // Score RELATIF, pas absolu (2026-09-25, fix — "les wellness ring dans le calendar expanded sont
  // fausses") : toutes les autres rings de l'app affichent relativeScore (Z-score vs norme perso)
  // depuis le chantier "Wellness relatif", relativeWellnessByDate() est le seul point qui le calcule.
  const headerWellnessMap = relativeWellnessMap;

  /* Accueil mobile (2026-10-22, POC PgTQbMYpsUhqCounWHL28M) : séance du jour dans une feuille en bas ;
     tant que le point forme du jour n'est pas fait, c'est lui qui est dans la feuille, et son score se
     construit en haut à la place de l'anneau de décision. Desktop et autres onglets : inchangés. */
  const sheetMode = !isMd;
  /* 17/12 (Gildas : « la feuille descend trop, espace vide sous le conseil ») : quand la feuille passe des séances à
     « Ta récupération » (séance faite), sa hauteur réglée à la main sur les séances ne vaut plus, elle se recale sous le conseil. */
  useEffect(() => { sheetTouched.current = false; }, [sessionsTucked]);
  useEffect(() => {
    if (!sheetMode) return;
    const fit = () => {
      const el = decisionEndRef.current;
      if (!el) return;
      const bottom = el.getBoundingClientRect().bottom + window.scrollY;
      const room = Math.max(0, Math.round(window.innerHeight - bottom - 34)); // 12 px + une ligne de texte (17/12, Gildas)
      setSheetFloor(room);
      if (!sheetTouched.current) setSheetH(room);
    };
    const t = window.setTimeout(fit, 700); // après l'arrivée de l'anneau
    const ro = new ResizeObserver(fit);
    if (decisionEndRef.current?.parentElement) ro.observe(decisionEndRef.current.parentElement);
    return () => { window.clearTimeout(t); ro.disconnect(); };
  }, [sheetMode, viewportH, selectedDate, sessionsTucked]);
  /* Point forme obligatoire (2026-11-04) : tant que celui du jour n'est pas fait, il s'ouvre sans « Plus
     tard » (ni séance ni Planning avant ; PointFormeGate renvoie ici depuis les autres pages). */
  const pointFormeRequired = !sandboxMode && selectedDate === initialDate && !wellnessFilledToday;
  /* « Démarrer la séance » sous le conseil : séance du jour à faire, décision prise (titre « … appliquée » /
     « Difficulté maintenue ») ou rien à décider. Pas en gratuit (bloc flouté), ni avant le point forme. */
  const startFromRing = !sandboxMode && !decisionHidden && wellnessFilledToday && selectedDate === initialDate
    && !!autoregTargetTop && !autoregTargetTop.done
    && (!decision.suggestion || ["Allègement appliqué", "Surcharge appliquée", "Difficulté maintenue"].includes(ringHint ?? ""));

  /* Séance faite + pronostic affiché (15/12, Gildas) : la feuille des séances se cache, la pilule des comportements
     reste seule en bas. L'étiquette « X · faite › » l'ouvre en feuille modale (croix, fond, glisser), qui couvre la pilule. */
  /* Le soir (16/12, Gildas) : la phrase sous l'anneau, la carte « Ta récupération » à la place de la carte séance. */
  const eveningProps = forecast && tonightLevel ? {
    forecast, status: tonightLevel.status, rest: !doneTopToday,
    today: ringRecupValue != null ? statusFromValue(ringRecupValue) : null,
    feel: (doneTopToday?.rpe != null && doneTopToday.target_difficulty != null ? (doneTopToday.rpe - doneTopToday.target_difficulty >= 1 ? "harder" : doneTopToday.rpe - doneTopToday.target_difficulty <= -1 ? "easier" : "asplanned") : doneTopToday ? "asplanned" : null) as SessionFeel,
    onAddSession: !doneTopToday && todaySessions.length === 0 && !sandboxMode ? () => { posthog.capture("rest_day_add_session", { surface: "today_evening" }); gateInput(() => setShowAddSession(true)); } : undefined,
    onLog: sandboxMode ? undefined : () => { posthog.capture("behavior_sheet_opened", { surface: "today_evening" }); openBehaviorSheet(); },
    onRemoveLog: (id: string) => { removeBehaviorLog(createClient(), id).then(ok => { if (!ok) toast("Pas retiré. Réessaie dans un instant."); }); },
    onAddBoost: sandboxMode ? undefined : (key: string, el: HTMLElement) => {
      flyToRing(el, forecast.boosts.find(b => b.key === key)?.impact ?? 0, () => ringArrive(0.5));
      addBehaviorLog(createClient(), userId, key).then(row => {
        if (!row) { toast("Pas noté. Réessaie dans un instant."); return; }
        posthog.capture("behavior_logged", { key, surface: "forecast_boost" });
      });
    },
    sessionLink: doneTopToday ? { label: `${doneTopToday.name || "Séance"} · faite`, onClick: () => { posthog.capture("done_session_reopened", { surface: "recup_card" }); setSessionsOpen(true); } } : null,
  } : null;
  const sessionsBlock = (
              <div id="day-sessions-container">
                {/* Bandeau programme fusionné dans le bandeau d'activité du header (2026-10-04). */}
                {/* Jour sans séance (onboarding in-app, 2026-10-01) : programme en attente (départ
                   futur, rien cette semaine) → encart d'attente ; sinon carte blanche "Aucune séance
                   aujourd'hui" avec Importer / Séance libre. Plus de séance démo. */}
                {todaySessions.length === 0 && (
                    <EmptyDayCard discreet
                      onAddFree={() => { setAddSessionInitialName(undefined); setShowAddSession(true); }}
                      onProgram={sandboxMode ? undefined : () => openProgramSheet(h => router.push(h))}
                    />
                )}
                {todaySessions.map((s) => (
                  <TodaySessionCard
                    key={s.id}
                    session={s}
                    onComplete={(s) => { setSessionsOpen(false); openResult(s); }}
                    onStart={!sandboxMode && s.date === initialDate && !s.done ? (s) => gateInput(() => handleStart(s)) : undefined}
                    onEdit={(s) => { setEditingMorph(morphOpen(document.querySelector(`[data-session-id="${s.id}"]`), MORPH_SESSION, () => setEditing(s))); }}
                    previewPct={!futureDay && autoregPreview?.sessionId === s.id ? autoregPreview.pct : null}
                    flashOriginal={celebration?.sessionId === s.id ? celebration.original : null}
                    concealed={!sandboxMode && s.program_assignment_id && revealAssignmentIds.includes(s.program_assignment_id) ? revealLabel(s.date, initialDate) : null}
                    onReorderExercises={reorderTodayExercises}
                    authorName={profile.name ?? "Toi"}
                    hideGauge={!sheetMode && s.id === autoregTargetTop?.id}
                    flat={sheetMode}
                  />
                ))}
                {/* Rattachée à la pile des séances du jour, même traitement que DayColumn.tsx
                   (Planning) — "'ajouter une séance' doit être dans la carte de séance en bas,
                   comme le planning" (2026-09-24) : plus une boîte flottante séparée sous toute
                   la carte wellness, un continuateur de la même liste. */}
                {todaySessions.length > 0 && (
                  <div {...pressable(() => { setAddSessionInitialName(undefined); setShowAddSession(true); })}
                    data-tour="add-session-btn"
                    onClick={() => { setAddSessionInitialName(undefined); setShowAddSession(true); }}
                    /* 09/12 : même bouton texte que le Planning (séance épurée v6), en sombre sur la feuille blanche. */
                    role="button" aria-label="Ajouter une séance aujourd'hui"
                    style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 7, minHeight: 44, marginTop: 2, color: CLR.ink, background: "transparent", fontSize: FS.md, cursor: "pointer", fontWeight: FW.heavy, letterSpacing: LS.snug }}
                  >
                    <svg width={13} height={13} viewBox="0 0 14 14" aria-hidden="true"><path d="M7 2v10M2 7h10" stroke="currentColor" strokeWidth={2} strokeLinecap="round" /></svg>
                    Ajouter une séance
                  </div>
                )}
              </div>
  );


  // Séries (useSessionSeries) : même tiroir que le Planning, même question « et les suivantes ».
  const series = useSessionSeries<Session>({
    editing, sessions: allSessions, setSessions: setAllSessions, toRow: r => r as unknown as Session,
    deleteOne: s => deleteSession(s), gate: fn => gateInput(fn), onChanged: () => { if (!isOffline()) router.refresh(); },
    offline: isOffline(),
  });
  return (
    <>
      {/* Bannière du haut retirée hors sandbox (onboarding in-app, 2026-10-01) : l'étape "Débloque…"
         de la checklist du header la remplace. En sandbox elle porte la bascule sportif/coach. */}
      {sandboxMode && !isActive && (
        <UnsavedBanner
          role="athlete"
          onAction={() => requireSubscription(() => {})}
          roleToggle={sandboxMode ? { role: "athlete", onToggle: r => router.push(`/sandbox/${r}`) } : undefined}
        />
      )}

      {/* Fond sombre plein-page (2026-09-24, redesign "bg dark, plus de card" ; glow cyan repris du
         POC `~/Downloads/app-screen-bg-proposals-v2.html` le 2026-09-25, DARK_CARD_BG) : remplace le
         fond clair `bg-bg` hérité de (app)/layout.tsx sur cette page précise — seule cette page (et
         /conseils) devient dark, le reste de l'app garde son fond clair habituel (voir CLAUDE.md,
         convention établie). `minHeight:"100vh"` pour ne jamais laisser le fond clair de l'ancêtre
         transparaître sous un contenu court.
         CalendarHeader déplacé À L'INTÉRIEUR de ce wrapper (2026-09-25, `seamless`) — il avait avant
         son propre dégradé dark distinct, visible comme une bande séparée au-dessus de ce fond ; en
         `seamless`, il n'a plus de fond propre et ce SEUL dégradé peint continûment le header ET le
         reste de la page, "toute la page qui a le bg" plutôt que 2 fonds dark empilés. */}
      <div ref={setPageArea} style={{
        background: DARK_CARD_BG,
        minHeight: "100vh",
        // (app)/layout.tsx réserve 132px de padding-bottom (clearance bottom nav) SUR L'ANCÊTRE, donc
        // physiquement après ce div peu importe son minHeight — sans ce couple margin/padding négatif,
        // ce padding laisse une bande de fond clair (bg-bg hérité) visible juste au-dessus de la
        // bottom nav flottante. Étend ce fond sombre pour couvrir cette zone au lieu de la laisser
        // apparaître nue.
        // Juste de quoi voir le dernier bouton au-dessus de la navigation (2026-10-04).
        marginBottom: -132, paddingBottom: sheetMode && (!sessionsTucked || !!eveningProps) ? (sheetMinH ?? sheetVisibleH ?? sheetH) + 24 : 100,
        // Hauteur mini padding compris (2026-10-04) : sans ça, 100vh + 132px de marge faisaient
        // défiler une page même courte, avec un grand vide en bas.
        boxSizing: "border-box",
      }}>
      <CalendarHeader
        /* Pleine largeur comme le Planning (2026-10-04) : même grille d'en-tête et de bandeau. */
        mode="day" seamless
        selectedDate={selectedDate} onDateChange={handleDateChange} onProfileClick={() => setProfileOpen(true)}
        showRings dotMap={headerDotMap} wellnessMap={headerWellnessMap}
        /* Programme ou nom de semaine au-dessus de chaque semaine du calendrier (2026-10-04, comme le Planning). */
        onOpenBilan={sandboxMode ? undefined : (kind, anchor) => setBilanOpen({ kind, anchor, source: "date_picker" })}
        bilanSince={profile.created_at ? profile.created_at.slice(0, 10) : undefined}
        /* Vue mois (01/12/2026) : la courbe de l'anneau sur chaque semaine, comme le Programme. */
        weekCurveFor={sandboxMode ? undefined : mondayIso => {
          const p = activeProgram?.program;
          const inProgram = !!(activeProgram && p && findProgramForWeek([{ start_date: activeProgram.start_date, acclimatation: activeProgram.acclimatation, programs: p }], mondayIso));
          const todayIso = format(new Date(), "yyyy-MM-dd");
          const rows = mergeLoggedBehaviors(wellness ? [...baselineHistory, wellness] : baselineHistory, pendingLogs);
          const top = selectedDate === todayIso ? [...todaySessions].sort((a, b) => (b.target_difficulty ?? 0) - (a.target_difficulty ?? 0))[0] : undefined;
          return buildWeekCurve({
            monday: mondayIso, sessions: allSessions, todayStr: todayIso,
            todayRing: top ? todayRingState(top, { suggestion: decision.suggestion, decided: !!validDecision(top), doneZone: decision.doneZone ?? null, locked: !isActive && !sandboxMode }) : null,
            wellnessOf: d => rows.find(w => w.date === d) ?? null,
            recupOf: d => headerWellnessMap[d] ?? null,
            program: inProgram, reasonToday: selectedDate === todayIso ? decision.chronicReason ?? null : null,
          });
        }}
        weekTitleFor={mondayIso => {
          const p = activeProgram?.program;
          const match = activeProgram && p ? findProgramForWeek([{ start_date: activeProgram.start_date, acclimatation: activeProgram.acclimatation, programs: p }], mondayIso) : null;
          if (match) return `${programSportEmoji(match.program.sport)} ${match.program.name} · ${programWeekTag(match)}`;
          return weekLabels[mondayIso] || null;
        }}
      />
      {bilanOpen && userId && <BilanCarousel userId={userId} kind={bilanOpen.kind} anchor={bilanOpen.anchor} today={initialDate} source={bilanOpen.source} locked={!sandboxMode && !isActive} onUnlock={() => setPaywallStep("priming")} onClose={() => setBilanOpen(null)} />}
      {profileOpen && <ProfileDrawer onClose={() => setProfileOpen(false)} sandboxMode={sandboxMode} sandboxRole="athlete" />}
      <div style={{ padding: `14px ${pad}px 0`, maxWidth: isLg ? 1000 : isMd ? 720 : "100%", margin: "0 auto" }}>

        {/* Pendant le point forme dans la feuille (mobile), les onglets laissent leur place au score. */}
        {/* Lot 4 (2026-11-06) : plus d'onglets, la légende Récup / Charge sous l'anneau ouvre le détail ; retour en haut du détail. */}
        {(
        <>
        {!sandboxMode && userId && selectedDate === initialDate && <BilanCard userId={userId} today={initialDate} onOpen={(kind, anchor) => setBilanOpen({ kind, anchor, source: "home_card" })} />}
        {/* Notifications (2026-10-14) : demandées juste après le point forme, avec la promesse du lendemain. */}
        {!sandboxMode && userId && <NotificationPrompt userId={userId} role="athlete" show={wellnessFilledToday && selectedDate === initialDate} />}
        {/* ── Welcome handled by overlay modal below ── */}


        {/* ── Wellness + séance du jour — "plus de card" (2026-09-24, voir POC `poc-coach-context_4.html`,
            body.ath-dark .card{background:transparent;border:none;padding:0}) : cet en-tête ring/décision
            flotte désormais directement sur le fond sombre de la page (plus de bloc encadré/ombré) — SEULE
            la carte séance imbriquée plus bas (TodaySessionCard) reste un vrai bloc blanc (voir sa doc,
            "les background des séances doivent rester light, même dans le wellness card, partout"). Le
            halo orange décoratif reste, juste plus confiné à un cadre de carte. ── */}
        <div
          data-tour="wellness-card"
          style={{
            position: "relative",
            padding: isMd ? "8px 0 0" : "4px 0 0",
            color: "#fff",
          }}
        >

          {/* Bouton de partage retiré de ce bloc (2026-09-30, Gildas : "ça gêne") — il flottait en
             absolu au-dessus du score, qui n'existe plus ici de toute façon. Le partage du ressenti
             reste possible depuis l'onglet Récupération et les liens /share/[id] déjà émis
             continuent de fonctionner (rien n'a changé côté route ni snapshot). */}

          {/* UNE seule colonne, à toutes les largeurs (2026-09-30, Gildas : "je veux que l'affichage
             desktop soit le même que mobile, pas 2 colonnes, mais la séance dessous"). Remplace les
             2 colonnes côte à côte de md+ (décision à gauche, séance à droite), qui étaient là pour
             éviter un long scroll sur desktop — plus nécessaire depuis que le ring a disparu : la
             colonne de gauche ne contient plus qu'une ligne de ressenti, la jauge et l'insight. */}
          <div style={{ position: "relative", zIndex: 2 }}>
            <div>
              {/* Ring de fraîcheur retirée (2026-09-30) : le score est aperçu dans la miniature
                 de l'onglet Récupération, son détail vit dans cet onglet-là. La ligne "Ressenti du
                 jour ✎ + comportements" qui l'avait remplacée un temps est retirée aussi — la jauge
                 d'ajustement est le seul readout de ce bloc, donc le seul mis en avant.

                 Conséquence connue, signalée à Gildas : il n'y a plus d'entrée vers le formulaire de
                 ressenti quand il est DÉJÀ rempli. Les 3 déclencheurs restants (ouverture auto au
                 premier passage du jour, garde avant de terminer une séance, CTA flouté de la ligne
                 Phase) ne se déclenchent tous que tant qu'il ne l'est pas. */}

              {/* La jauge en tête, SANS encart (2026-09-30, Gildas) : elle se pose directement sur le
                 fond sombre de la page. Forme ronde R2 depuis le 2026-09-30 (DecisionRing.tsx),
                 la barre reste celle des cartes séance de Coach Control et du Planning. */}
              {/* Freemium (2026-09-30) : jauge + carte décision floutées ensemble pour un compte gratuit
                 après son jour 1 (le CTA Maintenir/Appliquer, porté dans la carte, l'est avec). */}
              {/* Freemium (2026-10-02) : les mesures sont gratuites, la décision payante. L'anneau
                  reste net (difficulté prévue seule, sans zone ni sens ; repos et séance faite tels
                  quels), seule la carte décision est floutée. */}
              {/* Sans abonnement (08/11, Gildas) : l'anneau de décision est flouté avec la carte, une seule action. */}
              <LockedBlur
                locked={decisionHidden}
                surface="today_decision"
                onUnlock={unlock}
                title={autoregTargetTop ? "Ta décision du jour est prête" : "Ton analyse du jour est prête"}
                sub={lockedSub}
                /* Gratuit dès le jour 0 (08/11) : compte à rebours vers son prochain point forme + ce qu'il rate. */
                content={<LockedRendezvous hour={(profile as { push_hour?: number | null }).push_hour ?? 8} missed={missedLine(allSessions, initialDate, profile.created_at ? profile.created_at.slice(0, 10) : null)} />}
                cta={profile.created_at && profile.created_at.slice(0, 10) >= initialDate ? "Ajuster mes séances chaque jour" : "Voir celle d'aujourd'hui"}
                radius={16}
              >
              {decisionGaugeSlot && (
                <div key={`ring-${checkinReplay}`} data-zoom="ring" onClick={e => e.stopPropagation()} style={{ position: "relative", zIndex: 2, marginTop: 26, marginBottom: 26, animation: checkinReplay ? "tpcFadeUp .35s cubic-bezier(.2,0,0,1)" : undefined }}>
                  {decisionGaugeSlot}
                  {/* 16/12 (Gildas) : modifier son point forme se fait d'ici, plus depuis l'analyse. */}
                  {wellnessFilledToday && !decisionHidden && (
                    <div style={{ display: "flex", justifyContent: "center", marginTop: 6 }}>
                      <button type="button" onClick={editWellness}
                        style={{ ...TYPE.eyebrowSm, display: "inline-flex", alignItems: "center", gap: 6, padding: "5px 11px", borderRadius: RADIUS.pill, border: "none", cursor: "pointer", background: "rgba(255,255,255,.07)", boxShadow: "inset 0 0 0 1px rgba(255,255,255,.1)", color: "rgba(255,255,255,.75)" }}>
                        ✎ Modifier mon point forme
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Carte décision, toujours affichée (2026-09, decisionCard.ts) — jour × tendance ×
                 monotonie/contrainte combinés, le signal le plus sévère gagne. Insight seul ici. */}
              <div key={`card-${checkinReplay}`} style={{ position: "relative", zIndex: 2, animation: checkinReplay ? "tpcFadeUp .4s .45s cubic-bezier(.2,0,0,1) both" : undefined }} onClick={e => e.stopPropagation()}>
                {/* Ligne Phase (2026-09-29) : son CTA flouté "Renseigner mon ressenti" remplace
                   l'ancien bouton "Comment tu vas ? →" sous la carte. */}
                {/* Plus d'encart (2026-10-28, anneau en grand) : le titre est au centre de l'anneau,
                    seuls le conseil, le CTA et la Phase restent dessous. */}
                {/* Bloc qui pivote (2026-11-04) : conseil + CTA devant, Phase au dos (« Phase · Accumulation ↻ »). */}
                {!decisionHidden && forecast && tonightLevel ? (
                  /* Le soir et au repos (brief 16/12) : conseil, « ＋ Noter un comportement », carte « Ce soir ». */
                  <EveningBlock part="advice" {...eveningProps!} />
                ) : !decisionHidden && autoregTargetTop && !pronosticRing && wellnessFilledToday ? (
                  /* Avant la séance (brief 16/12) : une phrase sans titre, les boutons, puis « Démarrer la séance ». */
                  <div style={{ textAlign: "left" }}>
                    <div style={{ fontSize: FS.lg, fontWeight: FW.semibold, lineHeight: 1.45, color: "rgba(255,255,255,.88)", textAlign: "center", textWrap: "balance" }}>{(() => {
                      const rec = validDecision(autoregTargetTop), d = rec ? rec.applied_difficulty - rec.original_difficulty : 0;
                      /* 19/12 (Gildas, bug) : « elle tombe dans ta récup » seulement si le bout de la jauge est dans la zone de la
                         séance ajustée (la poussée s'arrête à 2 crans, le réglage à la main peut aller n'importe où). */
                      const tgt = autoregTargetTop.target_difficulty, zT = tgt ? zoneFor(tgt) : null;
                      const relA = zT && decision.recup ? seanceRel(decision.recup.value, zT.low, zT.high) : "in";
                      if (rec && d < 0) return relA === "in" ? `Séance allégée ${cransText(d)} : elle tombe dans ta récup du jour.`
                        : relA === "over" ? `Séance allégée ${cransText(d)}, encore au-dessus de ta récup du jour : vas-y aux sensations.`
                        : `Séance allégée ${cransText(d)}, sous ce que ta récup permet.`;
                      if (rec && d > 0) return relA === "in" ? `Séance poussée ${cransText(d)} : elle tombe dans ta récup du jour.`
                        : relA === "under" ? `Séance poussée ${cransText(d)}, le maximum : ta récup permettait encore plus.`
                        : `Séance poussée ${cransText(d)}, au-dessus de ta récup du jour : écoute tes sensations.`;
                      if (rec && rec.proposed) return "Séance maintenue. Écoute tes premières séries, et reviens ici pour ajuster.";
                      const dir = decision.suggestion?.dir, n = cransText(pctToPoints(decision.suggestion?.reco ?? 0));
                      return dir === "low" ? `Ta séance prévue est au-dessus de ce que ta récup permet. Allège ${n}, ou maintiens si tu te sens bien.`
                        : dir === "high" ? `Ta récup permet plus que ta séance prévue. Pousse ${n}, ou maintiens.`
                        : "Ta récup tombe dans la zone de ta séance : fais-la comme prévue.";
                    })()}</div>
                    <div ref={setAutoregActionsSlot} className="autoreg-slot" style={{ marginTop: 10 }} />
                    {startFromRing && (
                      <div style={{ display: "flex", justifyContent: "center", marginTop: 10 }}>
                        <button onClick={() => gateInput(() => handleStart(autoregTargetTop))}
                          style={{ ...buttonStyle("primary", "md", { full: true }), maxWidth: 320 }}>
                          {isLive(autoregTargetTop) ? "Reprendre la séance" : "▶ Démarrer la séance"}
                        </button>
                      </div>
                    )}
                  </div>
                ) : !decisionHidden && !forecast ? (
                  /* Jours passés, pronostic de demain, avant le point forme (16/12, Gildas) : même phrase centrée sans encadré. */
                  <div>
                    <div style={{ fontSize: FS.lg, fontWeight: FW.semibold, lineHeight: 1.45, color: "rgba(255,255,255,.88)", textAlign: "center", textWrap: "balance", whiteSpace: "pre-line" }}>
                      {/* La 1re ligne (« Jour de repos », « Séance faite »…) est déjà au centre de l'anneau. */}
                      {pronosticRing ? pronosticText(pronosticRing) : decision.text.split("\n").filter((l, i, all) => !(i === 0 && all.length > 1)).join("\n")}
                    </div>
                    {autoregTargetTop && !pronosticRing && <div ref={setAutoregActionsSlot} className="autoreg-slot" style={{ marginTop: 10 }} />}
                    {startFromRing && autoregTargetTop && (
                      <div style={{ display: "flex", justifyContent: "center", marginTop: 10 }}>
                        <button onClick={() => gateInput(() => handleStart(autoregTargetTop))}
                          style={{ ...buttonStyle("primary", "md", { full: true }), maxWidth: 320 }}>
                          {isLive(autoregTargetTop) ? "Reprendre la séance" : "▶ Démarrer la séance"}
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                <FlipBlock
                  align="left"
                  frontLabel={forecast && doneTop ? `${doneTop.name || "Séance"} · faite` : pronosticRing ? `🔮 Pronostic · ${autoregTargetTop?.name || "séance prévue"}` : autoregTargetTop ? "Conseil du jour" : todaySessions.length === 0 ? "Jour de repos" : "Ta séance du jour"}
                  onLabelClick={forecast && doneTop ? () => { posthog.capture("done_session_reopened", { surface: "today_card" });
                    /* 15/12 (Gildas) : l'étiquette remonte la feuille des séances, comme avant ; sur grand écran, défile jusqu'à la carte. */
                    setSessionsOpen(true); } : undefined}
                  front={<>
                    {/* Séance faite + pronostic (16/12, Gildas) : plus la phrase « ressentie … que prévu », l'anneau la montre déjà. */}
                    {!forecast && <AlertBox
                      variant="bare"
                      align="left"
                      alert={{ border: `${decisionColor}66`, glow: decisionColor, text: pronosticRing
                        ? pronosticText(pronosticRing)
                        : withTitle(decision.text, autoregTargetTop ? ringHint : decision.title, autoregTargetTop ? undefined : decision.titleDetail) }}
                    />}
                    {forecast && <ForecastBlock first forecast={forecast} discovery={discovery}
                      onSeeTomorrow={tomorrowSessions.some(x => !x.done) ? () => { posthog.capture("forecast_tomorrow_opened", { surface: "today_card" }); handleDateChange(tomorrowIso); } : undefined}
                      onRemoveLog={id => { removeBehaviorLog(createClient(), id).then(ok => { if (!ok) toast("Pas retiré. Réessaie dans un instant."); }); }}
                      onAddBoost={sandboxMode ? undefined : (key, el) => {
                        flyToRing(el, forecast.boosts.find(b => b.key === key)?.impact ?? 0);
                        addBehaviorLog(createClient(), userId, key).then(row => {
                          if (!row) { toast("Pas noté. Réessaie dans un instant."); return; }
                          posthog.capture("behavior_logged", { key, surface: "forecast_boost" });
                        });
                      }} />}
                  </>}
                  /* Maintenir / Alléger, puis « Démarrer la séance » au même endroit, dans la carte sous le conseil (07/11, Gildas). */
                  actions={autoregTargetTop && !pronosticRing ? <>
                    <div ref={setAutoregActionsSlot} className="autoreg-slot" style={{ marginTop: 4 }} />
                    {startFromRing && (
                      <div style={{ display: "flex", justifyContent: "center", marginTop: 10 }}>
                        <button onClick={() => gateInput(() => handleStart(autoregTargetTop))}
                          style={{ ...buttonStyle("primary", "md", { full: true }), maxWidth: 320 }}>
                          {isLive(autoregTargetTop) ? "Reprendre la séance" : ringHint === "Allègement appliqué" || ringHint === "Surcharge appliquée" ? "▶ Démarrer ta nouvelle séance" : "▶ Démarrer la séance"}
                        </button>
                      </div>
                    )}
                  </> : undefined}
                />
                )}
              </div>
              </LockedBlur>
              <div ref={decisionEndRef} aria-hidden />
            </div>

            {/* Séance(s) du jour : dans la feuille du bas sur mobile (2026-10-22), sous la carte décision sinon. */}
            {!sheetMode && sessionsTucked && eveningProps && (
              <div style={{ marginTop: 16 }}><EveningBlock part="card" {...eveningProps} /></div>
            )}
            {!sheetMode && !sessionsTucked && (
            <div style={{ marginTop: 16, borderTop: "1px solid rgba(255,255,255,0.12)", paddingTop: 16 }}>
              {sessionsBlock}
            </div>
            )}
          </div>
        </div>
        </>
        )}

      </div>
      </div>

      {homeTab !== "today" && (
        <AnalysisSheet kind={homeTab} data={analyticsData} onClose={closeAnalysis} physio={physio}
          lockedHistory={historyLocked ? { onUnlock: unlock } : null}
          notReady={!sandboxMode ? <WatchPrompt userId={userId} physio={physio} /> : null} />
      )}
      {sessionsTucked && sessionsOpen && (
        <SheetModal fit label="Tes séances du jour" onClose={() => setSessionsOpen(false)}>{sessionsBlock}</SheetModal>
      )}
      {sheetMode && !sessionsTucked && (
        <HomeSheet height={sheetH} onHeightChange={h => { sheetTouched.current = true; setSheetH(h); }} onVisibleHeight={setSheetVisibleH} onMinHeight={setSheetMinH} floor={sheetFloor} contentKey="sessions" dragArea={pageArea}>
          {sessionsBlock}
        </HomeSheet>
      )}
      {sheetMode && sessionsTucked && eveningProps && (
        <HomeSheet height={sheetH} onHeightChange={h => { sheetTouched.current = true; setSheetH(h); }} onVisibleHeight={setSheetVisibleH} onMinHeight={setSheetMinH} floor={sheetFloor} contentKey="recup" dragArea={pageArea}>
          <EveningBlock part="card" flat {...eveningProps} />
        </HomeSheet>
      )}

      {/* Modals — ouverture et enregistrement libres depuis le freemium (2026-09-30) : ce sont des
          entrées. gateInput() ne bloque plus que la sandbox (visiteur sans compte). */}
      {(showWellness || pointFormeRequired) && (
        <WellnessModal date={selectedDate} askPlan={selectedDate === initialDate && todaySessions.length === 0} required={pointFormeRequired} onSave={data => gateInput(() => saveWellness(data))} onClose={() => { setShowWellness(false); setPendingCompleteSession(null); setPendingStartSession(null); }} />
      )}
      {showAddSession && (
        <AddSessionModal date={selectedDate} initialName={addSessionInitialName} userName={profile.name ?? "Toi"} sport={profile.sport}
          onSave={async (data, id) => { const r = await gateInput(() => saveSession(data, id)); series.noteCreated(r); return r as { id: string } | void; }}
          belowTitle={series.createRow()}
          onClose={() => { setShowAddSession(false); setAddSessionInitialName(undefined); series.resetCreated(); if (!isOffline()) router.refresh(); }} />
      )}
      {completing && (
        <CompleteModal session={completing} onSave={data => gateInput(() => saveComplete(data))} onClose={() => setCompleting(null)} />
      )}
      {editing && (
        <AddSessionModal
          date={editing.date}
          session={editing}
          sport={profile.sport}
          morphName={editingMorph ? MORPH_SESSION : undefined}
          userName={profile.name ?? "Toi"}
          onSave={(data, id) => gateInput(() => saveSession(data, id ?? editing.id))}
          onDelete={() => gateInput(async () => { if (series.tryDelete(editing)) { setEditing(null); return; } await deleteSession(editing); setEditing(null); })}
          onDuplicate={draft => { setDuplicating({ ...editing, ...draft }); setEditing(null); }}
          belowTitle={series.editRow(editing)}
          onClose={() => { series.closeEdit(editing.id); setEditing(null); if (!isOffline()) router.refresh(); }}
        />
      )}
      {series.modals}
      {duplicating && (
        <DuplicateModal
          session={duplicating}
          onDuplicate={(date, _targetAthleteIds, pct) => gateInput(() => duplicateSession(date, pct))}
          defaultDate={duplicateDefaultDate}
          onClose={() => { setDuplicating(null); setDuplicateDefaultDate(undefined); }}
        />
      )}
      {paywallStep === "priming" && (
        sandboxMode ? (
          <SandboxGateModal role="athlete" page="today" onClose={handleDismiss} onSignup={sandboxPaywall.goToSignup} />
        ) : (
          <PrimingJourneyModal mode="athlete" billing={billing} setBilling={setBilling} allowDismiss={allowDismiss}
            onContinue={() => setPaywallStep("paywall")} onDismiss={handleDismiss}
            athleteSelfId={userId} />
        )
      )}
      {!sandboxMode && paywallStep === "paywall" && (
        <PaywallModal mode="athlete" allowDismiss={allowDismiss} initialBilling={billing}
          onClose={() => setPaywallStep("priming")}
          onSuccess={() => { setPaywallStep("idle"); router.refresh(); }} />
      )}
    </>
  );
}
