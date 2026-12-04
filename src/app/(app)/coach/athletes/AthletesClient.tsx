"use client";

import LockedBlur from "@/components/paywall/LockedBlur";
import { useState, useRef, useEffect, useMemo } from "react";
import { buildAthleteFixture, buildTestFixture, buildGroupObjectivesDemo } from "@/lib/sandboxFixtures";
import { useRouter, useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
import posthog from "@/lib/ph";
import { createClient } from "@/lib/supabase/client";
import CalendarHeader from "@/components/calendar/CalendarHeader";
import CoachPageBg from "@/components/calendar/CoachPageBg";
import type { WellnessBaselineResult } from "@/lib/wellnessBaseline";
import UnsavedBanner from "@/components/paywall/UnsavedBanner";
import { usePaywall } from "@/hooks/usePaywall";
import { useSandboxGate } from "@/hooks/useSandboxGate";
import { useBreakpoint } from "@/hooks/useBreakpoint";
import AthleteFilterBar, { useCoachAthleteFilterStorage } from "@/components/coach/AthleteFilterBar";
import { AthleteRing } from "@/components/coach/AthleteRing";

/* Modales/drawers + TestsPanel (1800+ lignes, ne s'affiche que carte dépliée sur l'onglet
   Tests) ouverts sur demande — même traitement next/dynamic que les autres pages coach
   (2026-09-17). */
const InviteModal = dynamic(() => import("@/components/coach/InviteModal"));
const ProfileDrawer = dynamic(() => import("@/components/profile/ProfileDrawer"));
const PaywallModal = dynamic(() => import("@/components/paywall/PaywallModal"));
const PrimingJourneyModal = dynamic(() => import("@/components/paywall/PrimingJourneyModal"));
const SandboxGateModal = dynamic(() => import("@/components/paywall/SandboxGateModal"));
const TestsPanel = dynamic(() => import("@/components/tests/TestsPanel"));
const CoachObjectivesTests = dynamic(() => import("@/components/objectives/CoachObjectivesTests"));
const CoachGroupObjectives = dynamic(() => import("@/components/objectives/CoachGroupObjectives"));
import type { CoachAthlete, SubscriptionStatus } from "@/types";
import type { ObjectiveData } from "@/lib/objectives";
import { mondayOf } from "@/lib/bilan";
import { relativeWellnessByDate } from "@/lib/wellnessBaseline";
import { sessionDots, viewDayOf, weekCurveOf } from "@/lib/progressionAt";
const BilanCarousel = dynamic(() => import("@/components/bilan/BilanCarousel"));
import type { AthleteSignature } from "@/lib/fatigueSignature";
import type { LastTestByAthlete, AthleteTestVerdictByAthlete } from "@/lib/testSummary";
import type { Verdict } from "@/lib/testNorms";

/* Bug réel signalé par Gildas : la ring affichait `coach_athletes.wellness_score`, une colonne
   dénormalisée qui garde la dernière valeur jamais écrite pour ce sportif, sans lien garanti avec
   le jour affiché (même classe de bug déjà trouvée et corrigée sur /coach et /coach/planning le
   2026-07-23 — cette page-ci n'avait jamais reçu le même correctif). `signature.series` (déjà
   calculé, wellness_daily réel sur 42j) donne le vrai score du jour, ou `null` — jamais un chiffre
   périmé. Pour un sportif démo (`user_id` null), `wellness_score` reste la valeur légitime : pas de
   notion de jour pour lui. */
function todayRecovery(athlete: CoachAthlete, signature: AthleteSignature): number | null {
  if (!athlete.user_id) return athlete.wellness_score;
  if (signature.kind !== "ok") return null;
  return signature.series[signature.series.length - 1]?.recovery ?? null;
}

/* Badge "Dernier test" visible même carte repliée (principe POC : scan rapide sans ouvrir la
   carte) — nom du test + tendance ↑/↓/→, couleur dérivée de "amélioration" (tient déjà compte du
   sens de l'unité côté testSummary.ts), pas du sens brut de la valeur. */
function TestBadge({ summary }: { summary: LastTestByAthlete[string] }) {
  if (!summary) return null;
  const arrow = summary.improved === true ? "↑" : summary.improved === false ? "↓" : "→";
  const color = summary.improved === true ? "#2f9e44" : summary.improved === false ? "#d10000" : "#8a8f94";
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", minWidth: 78 }}>
      <span style={{ fontSize: 9.5, fontWeight: 800, letterSpacing: "0.06em", fontFamily: "var(--font-mono), monospace", textTransform: "uppercase", color: "rgba(255,255,255,.45)", marginBottom: 2 }}>Dernier test</span>
      <span style={{ fontSize: 12, fontWeight: 700, color: "#fff" }}>
        {summary.name}{" "}
        <span style={{ fontFamily: "var(--font-mono), monospace", color, fontWeight: 700 }}>{arrow}{summary.deltaPct !== null ? ` ${summary.deltaPct > 0 ? "+" : ""}${summary.deltaPct}%` : ""}</span>
      </span>
    </div>
  );
}

/* Insight forces/faiblesses TOUS TESTS confondus (2026-09-25, retour de Gildas — "/coach/athletes
   pas adapté aux tests, faudrait afficher l'insight des forces/faiblesses pour tous les tests du
   sportif") — remplace l'ancien panneau déplié Charge/Tests par un simple encadré, même format que
   l'encadré `insight` (trendInsights) déjà juste au-dessus : `verdict` vient de buildVerdict()
   (testNorms.ts), le MÊME calcul que le titre de TestsPanel.tsx pour ce sportif — un seul point de
   vérité, jamais un résumé réinventé ici. `null` = aucun test loggué pour ce sportif, rien à
   afficher (pas de placeholder — le badge "Dernier test" déjà présent au-dessus suffit à signaler
   l'absence). */
function TestVerdictBox({ verdict }: { verdict: Verdict | null | undefined }) {
  if (!verdict) return null;
  return (
    <div style={{ marginTop: 8, padding: "9px 13px", borderRadius: 12, background: "rgba(212,64,0,.14)", border: "1px solid rgba(212,64,0,.30)", fontSize: 12.5, color: "rgba(255,255,255,.85)", lineHeight: 1.45 }}>
      <span style={{ fontFamily: "var(--font-mono), monospace", textTransform: "uppercase" as const, letterSpacing: "0.04em", color: "#ff8a55", fontWeight: 800 }}>🧪 {verdict.title} — </span>{verdict.sub}
    </div>
  );
}

interface Props {
  userId: string;
  initialAthletes: CoachAthlete[];
  initialDate: string;
  initialSignatures: Record<string, AthleteSignature>;
  /* Baseline personnelle (Z-score, src/lib/wellnessBaseline.ts) par sportif — série 42j alignée sur
     `initialSignatures[id].series`. Absent (sandbox) = repli absolu automatique. */
  initialBaselines?: Record<string, WellnessBaselineResult | null>;
  initialLastTests: LastTestByAthlete;
  /* Verdict forces/faiblesses tous tests confondus, par sportif (2026-09-25) — absent (sandbox) =
     pas d'encadré affiché, comportement déjà géré par TestVerdictBox (verdict undefined/null). */
  initialTestVerdicts?: AthleteTestVerdictByAthlete;
  subscriptionStatus: SubscriptionStatus;
  inviteCode: string | null;
  /* Sandbox uniquement (2026-08-19) — voir TodayClient.tsx pour le détail du mécanisme. */
  sandboxMode?: boolean;
}

export default function AthletesClient({ userId, initialAthletes, initialDate, initialSignatures, initialBaselines = {}, initialLastTests, initialTestVerdicts = {}, subscriptionStatus, inviteCode, sandboxMode = false }: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isMd, isLg } = useBreakpoint();
  // Même largeur que .page-shell ci-dessous (600/720/1000) — alignement CalendarHeader/sélecteur de
  // sportif/contenu (2026-09-24).
  const contentMaxWidth = isLg ? 1000 : isMd ? 720 : 600;
  const [athletes, setAthletes] = useState(initialAthletes);
  const [showInvite, setShowInvite] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState(initialDate);
  const [signatures, setSignatures] = useState(initialSignatures);
  const [lastTests] = useState(initialLastTests);
  /* Tests d'exemple côté coach (2026-10-01, même règle que /conseils) : un sportif sans aucun test
     affiche l'exemple tant que le coach n'a pas choisi d'ajouter son 1er test. Jamais en sandbox. */
  const [exampleDismissed, setExampleDismissed] = useState<Record<string, boolean>>({});
  const [openMetricFor, setOpenMetricFor] = useState<{ id: string; m: string | null } | null>(null);
  const groupDemo = useMemo(() => sandboxMode ? buildGroupObjectivesDemo(athletes.map(x => x.id)) : undefined, [sandboxMode, athletes]);
  const exampleTests = useMemo(() => {
    const p = buildAthleteFixture().profile;
    return { ...buildTestFixture(), sport: p.sport, sexe: p.sexe, poidsKg: p.poids_kg };
  }, []);
  const [testVerdicts] = useState(initialTestVerdicts);

  // Sélecteur de sportif commun à tous les onglets/tabs (2026-09-24, "point 1", partie coach) —
  // même clé localStorage que /coach et /coach/planning. Cette page ("Performance" dans la bottom
  // nav, ex-"Sportifs") reste la liste complète quand rien n'est sélectionné ; un sportif choisi
  // affiche directement SA page de tests — même principe que /conseils côté sportif.
  const athleteFilterStorage = useCoachAthleteFilterStorage();
  const [selectedAthleteId, setSelectedAthleteId] = useState<string | null>(null);
  /* « Sa progression » (04/12, Gildas : aligné sur le sportif) : un sportif choisi, le calendrier passe à la
     semaine, comme son Programme et son onglet Objectifs ; seule la courbe change, rien ne se recharge. */
  const todayIso = new Date().toISOString().slice(0, 10);
  const [selWeek, setSelWeek] = useState(() => mondayOf(todayIso));
  const [curveData, setCurveData] = useState<ObjectiveData | null>(null);
  const [bilanFor, setBilanFor] = useState<{ kind: "week" | "month" | "all"; anchor: string } | null>(null);
  const curveDots = useMemo(() => curveData ? sessionDots(curveData.sessions as never) : {}, [curveData]);
  const curveWellness = useMemo(() => curveData ? relativeWellnessByDate(curveData.wellness, 400) : {}, [curveData]);
  useEffect(() => { setSelectedAthleteId(athleteFilterStorage.read()); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /* "+" central de la bottom nav, option "Inviter un sportif" (2026-09-26) : ?quickadd=invite ouvre
     directement InviteModal, puis nettoie l'URL — sinon revenir en arrière la rouvrirait. Même
     mécanisme (et même raison de dépendre de `searchParams` plutôt que de `[]` : cliquer le "+"
     depuis cette page, déjà montée, ne remonte pas le composant) que ?quickadd=session|program sur
     WeekClient.tsx/CoachPlanningClient.tsx. */
  useEffect(() => {
    if (searchParams.get("quickadd") !== "invite") return;
    setShowInvite(true);
    const params = new URLSearchParams(searchParams.toString());
    params.delete("quickadd");
    const base = sandboxMode ? "/sandbox/coach/athletes" : "/coach/athletes";
    router.replace(params.toString() ? `${base}?${params.toString()}` : base);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  function selectAthleteFilter(id: string | null) {
    setSelectedAthleteId(id);
    setCurveData(null); setSelWeek(mondayOf(todayIso));
    athleteFilterStorage.write(id);
  }
  const realPaywall = usePaywall(subscriptionStatus);
  const sandboxPaywall = useSandboxGate("coach");
  const { paywallStep, setPaywallStep, billing, setBilling, allowDismiss, requireSubscription, handleDismiss, isActive } = sandboxMode ? sandboxPaywall : realPaywall;

  async function handleDateChange(date: string) {
    setSelectedDate(date);
    if (sandboxMode) return;
    const res = await fetch(`/api/coach/athletes?date=${date}`);
    if (res.ok) {
      const { signatures: s } = await res.json();
      setSignatures(s);
    }
  }

  /* Temps réel (2026-09-17) — cette page ne se rafraîchissait jusqu'ici qu'au chargement initial ;
     aucun abonnement, contrairement à /today, /week, /coach. RLS autorise le coach à lire les
     sessions/wellness_daily de ses vrais sportifs liés (policies coach_read_athlete_sessions/
     coach_read_athlete_wellness), donc l'abonnement direct fonctionne sans route admin. Réutilise
     le même endpoint que handleDateChange (GET /api/coach/athletes, recalcule déjà signatures/
     trends/baselines côté serveur) — refetch ciblé plutôt qu'un router.refresh() complet. */
  const selectedDateRef = useRef(selectedDate);
  selectedDateRef.current = selectedDate;
  useEffect(() => {
    if (sandboxMode) return;
    const realUserIds = athletes.filter(a => a.user_id).map(a => a.user_id!);
    const supabase = createClient();
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    const refetch = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => { handleDateChange(selectedDateRef.current); }, 400);
    };

    const channels = [
      ...realUserIds.map(uid =>
        supabase
          .channel(`athletes-sessions-${uid}`)
          .on("postgres_changes", { event: "*", schema: "public", table: "sessions", filter: `user_id=eq.${uid}` }, refetch)
          .on("postgres_changes", { event: "*", schema: "public", table: "wellness_daily", filter: `user_id=eq.${uid}` }, refetch)
          .subscribe()
      ),
      supabase
        .channel(`athletes-coach-sessions-${userId}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "coach_sessions", filter: `coach_id=eq.${userId}` }, refetch)
        .subscribe(),
    ];

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      channels.forEach(c => supabase.removeChannel(c));
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /* Freemium (2026-09-30) : l'analyse des tests est floutée. */
  const analysisLocked = !isActive && !sandboxMode;

  return (
    <>
      {/* Bannière du haut retirée hors sandbox (onboarding in-app, 2026-10-01) : l'étape "Débloque…"
         de la checklist du header la remplace. En sandbox elle porte la bascule sportif/coach. */}
      {sandboxMode && !isActive && (
        <UnsavedBanner
          role="coach"
          onAction={() => setPaywallStep("priming")}
          roleToggle={sandboxMode ? { role: "coach", onToggle: r => router.push(`/sandbox/${r}`) } : undefined}
        />
      )}
      {/* Nav contextuelle (2026-09-24) : un sportif précis sélectionné → page Tests, non datée
         (mode "title", pas de pager) ; "Tous" → jour de référence pour l'instantané récup/charge de
         chaque sportif (mode "day"). Toggle 7j/28j/90j retiré du header (2026-09-25, retour de
         Gildas — "pas besoin de 7j/28j/90j dans le header sur performance, tous les sportifs") : il
         ne pilotait plus rien depuis le retrait du panneau Charge/Récupération déplié ci-dessous. */}
      <CoachPageBg>
      {/* Sélecteur de sportif au-dessus du header de date — voir CoachClient.tsx pour le pourquoi. */}
      <AthleteFilterBar athletes={athletes} selectedId={selectedAthleteId} onSelect={selectAthleteFilter} contentMaxWidth={contentMaxWidth} />
      <CalendarHeader
        {...(selectedAthleteId && curveData && !sandboxMode
          ? { mode: "period" as const, selectedDate: selWeek, onDateChange: (d: string) => setSelWeek(mondayOf(d > todayIso ? todayIso : d)),
              showRings: true, dotMap: curveDots, wellnessMap: curveWellness, weekCurveFor: (monday: string) => weekCurveOf(curveData, monday, todayIso, curveWellness, "coach"), onOpenBilan: (kind: "week" | "month" | "all", anchor: string) => setBilanFor({ kind, anchor }) }
          : { mode: "title" as const, title: "Objectifs", selectedDate })}
        contentMaxWidth={contentMaxWidth}
        onProfileClick={() => setProfileOpen(true)}
        seamless
      />
      {bilanFor && selectedAthleteId && (() => {
        const a = athletes.find(x => x.id === selectedAthleteId);
        return a ? <BilanCarousel userId={a.id} kind={bilanFor.kind} anchor={bilanFor.anchor} today={todayIso} source="coach" subject={{ athleteId: a.id, name: a.name.split(" ")[0] }} locked={!isActive} onUnlock={() => setPaywallStep("priming")} onClose={() => setBilanFor(null)} /> : null;
      })()}
      {profileOpen && <ProfileDrawer onClose={() => setProfileOpen(false)} sandboxMode={sandboxMode} sandboxRole="coach" />}

      <div className="page-shell">

        {selectedAthleteId ? (() => {
          const a = athletes.find(x => x.id === selectedAthleteId);
          if (!a) return null;
          return (
            <>
              {/* Pas de titre "Performance / {nom}" ici (2026-09-24, retour de Gildas) — le nom du
                 sportif est déjà visible via la puce active dans AthleteFilterBar juste au-dessus,
                 le répéter est redondant. */}
              {/* Objectifs pour tous (24/11) : inscrit = sur son compte, sans compte = sur sa fiche, sandbox = démo sans écriture. */}
              <CoachObjectivesTests key={a.id} initialMetric={openMetricFor?.id === a.id ? openMetricFor.m : null} onBack={() => { setOpenMetricFor(null); selectAthleteFilter(null); }} coachId={userId} athlete={{ ...a, user_id: a.user_id ?? null }} locked={analysisLocked} onUnlock={() => setPaywallStep("priming")} sandbox={sandboxMode}
                viewDay={viewDayOf(selWeek, todayIso)} onData={setCurveData} onOpenBilan={sandboxMode ? undefined : (monday: string) => setBilanFor({ kind: "week", anchor: monday })} />
            </>
          );
        })() : (
        <>
        {/* En-tête "Coach / Mes sportifs / N sportifs suivis / + Inviter" retiré (2026-09-26,
           retour de Gildas) — redondant avec le titre "Performance" déjà posé par CalendarHeader
           et avec le compte déjà lisible en un coup d'œil sur la liste elle-même. Le bouton
           "+ Inviter" survit, déplacé en bas de liste (même convention que CoachClient.tsx). */}
        {athletes.length === 0 ? (
          <div style={{ background: "rgba(255,255,255,.055)", border: "1px solid rgba(255,255,255,.10)", borderRadius: 24, padding: 28, textAlign: "center", boxShadow: "0 10px 26px rgba(0,0,0,.22)" }}>
            <div style={{ fontSize: 40, marginBottom: 12 }}>🏅</div>
            <div style={{ fontFamily: "var(--font-display)", fontSize: 18, fontWeight: 700, color: "#fff", marginBottom: 8 }}>Aucun sportif encore</div>
            <div style={{ fontSize: 14, color: "rgba(255,255,255,.55)", lineHeight: 1.5, marginBottom: 20 }}>
              Invite un sportif pour commencer à suivre sa récupération et ses séances.
            </div>
            <button
              data-tour="invite-btn"
              onClick={() => setShowInvite(true)}
              style={{ height: 46, paddingLeft: 24, paddingRight: 24, borderRadius: 16, background: "linear-gradient(180deg,#f04a08,#d44000)", color: "#fff", border: "none", fontSize: 14, fontWeight: 800, cursor: "pointer", boxShadow: "0 10px 24px rgba(212,64,0,.24)" }}
            >
              Inviter un sportif →
            </button>
          </div>
        ) : (
          /* P4 (29/11, POC JXgk v63) : la comparaison des tests du groupe + la feuille « Objectifs du groupe » (démo comprise). */
          <CoachGroupObjectives athletes={athletes} onSelectAthlete={(id, m) => { setOpenMetricFor({ id, m: m ?? null }); selectAthleteFilter(id); }} demo={groupDemo} />
        )}

        {/* CTA "+ Inviter des sportifs" retiré (2026-09-26) — l'invitation passe désormais par le
           "+" de la bottom nav, qui route ici avec ?quickadd=invite (voir l'effet plus haut). Le CTA
           de l'état vide (athletes.length === 0) reste : c'est la seule action possible sur cet
           écran tant qu'aucun sportif n'existe. */}
        </>
        )}
      </div>
      </CoachPageBg>

      {showInvite && (
        <InviteModal
          onClose={() => setShowInvite(false)}
          onLinked={() => router.refresh()}
          inviteCode={inviteCode}
          sandboxMode={sandboxMode}
        />
      )}
      {paywallStep === "priming" && (
        sandboxMode ? (
          <SandboxGateModal role="coach" page="athletes" onClose={handleDismiss} onSignup={sandboxPaywall.goToSignup} />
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
    </>
  );
}
