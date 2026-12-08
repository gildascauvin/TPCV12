"use client";

import { OPEN_OBJECTIVE, takeProgramReturn, openProgramSheet } from "@/lib/programSheet";
import { useEffect, useMemo, useState } from "react";
import { buildSandboxPath } from "@/lib/sandboxFixtures";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import CalendarHeader from "@/components/calendar/CalendarHeader";
import { DARK_CARD_BG } from "@/lib/theme";
import UnsavedBanner from "@/components/paywall/UnsavedBanner";
import { usePaywall } from "@/hooks/usePaywall";
import { useSandboxGate } from "@/hooks/useSandboxGate";
import type { MergedTest, TestResultRow, TestRow, StrengthRepRow } from "@/lib/testResults";
import type { SubscriptionStatus } from "@/types";

/* Cette page ("Performance" dans la bottom nav) ne porte plus que le suivi de tests physiques
   (2026-09-24, "point 1" — voir POC `poc-coach-context_4.html`) : les sections Charge/Récupération/
   Comportements ont déménagé dans les onglets de l'Accueil (/today, voir HomeAnalyticsSections.tsx +
   TodayClient.tsx), qui en sont désormais l'unique source de rendu. Pas de re-navigation de date
   propre à cette page — TestsPanel affiche l'historique complet des tests, pas une vue par jour. */
// Import direct (2026-10-04) : c'est le contenu principal de la page, le charger à part ajoutait une
// étape d'attente avant même de pouvoir afficher les tests.
import TestsPanel from "@/components/tests/TestsPanel";
import ObjectivesHub from "@/components/objectives/ObjectivesHub";
import ProgressionView from "@/components/objectives/ProgressionView";
const BilanCarousel = dynamic(() => import("@/components/bilan/BilanCarousel"));
import type { PathState } from "@/lib/trainingPath";
import { progressionAt, sessionDots, viewDayOf, weekCurveOf } from "@/lib/progressionAt";
import { mondayOf } from "@/lib/bilan";
import { relativeWellnessByDate } from "@/lib/wellnessBaseline";
import type { MetricKey } from "@/lib/testNorms";
import type { ObjectiveData, ObjectiveItem } from "@/lib/objectives";
const ProfileDrawer = dynamic(() => import("@/components/profile/ProfileDrawer"));
const PaywallModal = dynamic(() => import("@/components/paywall/PaywallModal"));
const PrimingJourneyModal = dynamic(() => import("@/components/paywall/PrimingJourneyModal"));
const SandboxGateModal = dynamic(() => import("@/components/paywall/SandboxGateModal"));

export default function ConseilsClient({ subscriptionStatus, hasActiveCoach, userId, sandboxMode = false, sport = null, sexe = null, poidsKg = null, testsFixture, exampleTests, initialTests, objectives, openMetric = null, path = null }: { subscriptionStatus: SubscriptionStatus; hasActiveCoach: boolean; userId?: string; sandboxMode?: boolean; sport?: string | null; sexe?: "homme" | "femme" | null; poidsKg?: number | null; testsFixture?: { merged: MergedTest[]; results: TestResultRow[] }; exampleTests?: { merged: MergedTest[]; results: TestResultRow[]; sport?: string | null; sexe?: "homme" | "femme" | null; poidsKg?: number | null }; initialTests?: { ownTests: TestRow[]; ownResults: TestResultRow[]; strengthReps: StrengthRepRow[] }; objectives?: { initial: ObjectiveItem[]; weak: string[] | null; goal: string | null; since?: string | null; data: ObjectiveData }; openMetric?: string | null; path?: PathState | null }) {
  const router = useRouter();
  const [profileOpen, setProfileOpen] = useState(false);
  /* Le bilan de la semaine s'ouvre depuis « Ton cap cette semaine » (02/12). */
  const [bilanOpen, setBilanOpen] = useState<{ kind: "week" | "month" | "all"; anchor: string } | null>(null);
  /* P4 : « me » = le parcours + la feuille « Ta destination » (qui contient la liste des tests) ; la sandbox
     garde l'ancien contenu de l'onglet (« tests »). ?open= ouvre la fiche du test depuis la feuille. */
  const space: "me" | "tests" = sandboxMode ? "tests" : "me";
  // Carte ou puce d'objectif dans la feuille « Ta destination » : ouvre sa fiche (n force le remontage).
  const [openReq, setOpenReq] = useState<{ m: string | null; n: number }>({ m: openMetric, n: 0 });
  // Fiche d'un test demandée depuis un programme alors qu'on est déjà sur Objectifs (08/12).
  useEffect(() => {
    const on = (e: Event) => { const m = (e as CustomEvent<string>).detail; if (m) setOpenReq(r => ({ m, n: r.n + 1 })); };
    window.addEventListener(OPEN_OBJECTIVE, on);
    return () => window.removeEventListener(OPEN_OBJECTIVE, on);
  }, []);
  /* Fiche refermée : si elle venait d'un programme, on rouvre ce programme (retour d'où on venait). */
  const backToProgram = () => { const id = takeProgramReturn(); if (id) openProgramSheet(h => router.push(h), { modele: id }); };
  /* Ta progression (02/12) : la courbe générale, recalculée au jour choisi dans le calendrier (jamais après aujourd'hui). */
  const todayIso = new Date().toISOString().slice(0, 10);
  /* Calendrier à la semaine, le même que le Programme (04/12, Gildas). La semaine choisie se lit comme le lundi
     qui la suit : son verdict, son conseil (« la semaine passée » = elle) et son bilan ; la semaine en cours = aujourd'hui.
     Rien ne se recharge : seule la courbe change. */
  const [selWeek, setSelWeek] = useState(() => mondayOf(todayIso));
  const viewDate = viewDayOf(selWeek, todayIso);
  const progAt = (d: string) => !objectives || sandboxMode ? null : progressionAt(objectives.data, d, todayIso, objectives.since);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const progression = useMemo(() => progAt(viewDate), [objectives, sandboxMode, viewDate]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const progressionTrack = useMemo(() => viewDate === todayIso ? progression : progAt(todayIso), [objectives, sandboxMode, viewDate === todayIso, progression]);
  const headerDots = useMemo(() => !objectives ? {} : sessionDots(objectives.data.sessions as never), [objectives]);
  const headerWellness = useMemo(() => !objectives ? {} : relativeWellnessByDate(objectives.data.wellness, 400), [objectives]);
  const sandboxPath = useMemo(() => sandboxMode && objectives ? buildSandboxPath(objectives.initial, objectives.data) : null, [sandboxMode, objectives]);
  // Exemple affiché tant qu'aucun test n'est loggué ; "Ajouter mon 1er test" bascule sur le vrai panneau.
  /* Pas d'exemple dès qu'un objectif est suivi : la fiche mélangeait les valeurs d'exemple et l'objectif réel,
     sans moyen d'ajouter une valeur (24/11). */
  const [showExample, setShowExample] = useState(!!exampleTests && !(objectives?.initial.length));
  const realPaywall = usePaywall(subscriptionStatus, hasActiveCoach);
  const sandboxPaywall = useSandboxGate("athlete");
  const { paywallStep, setPaywallStep, billing, setBilling, allowDismiss, handleDismiss, isActive } = sandboxMode ? sandboxPaywall : realPaywall;

  return (
    <>
      {/* Bannière du haut retirée hors sandbox (onboarding in-app, 2026-10-01) : l'étape "Débloque…"
         de la checklist du header la remplace. En sandbox elle porte la bascule sportif/coach. */}
      {sandboxMode && !isActive && (
        <UnsavedBanner
          role="athlete"
          onAction={() => setPaywallStep("priming")}
          roleToggle={sandboxMode ? { role: "athlete", onToggle: r => router.push(`/sandbox/${r}`) } : undefined}
        />
      )}
      {/* Fond sombre plein-page + header sans fond propre — même traitement que TodayClient.tsx
         (voir sa doc pour le détail), "seule cette page (et /today) devient dark". */}
      <div style={{
        background: DARK_CARD_BG,
        minHeight: "100vh",
        marginBottom: -132, paddingBottom: 132,
      }}>
      <CalendarHeader
        {...(progression ? { mode: "period" as const, selectedDate: selWeek, onDateChange: (d: string) => setSelWeek(mondayOf(d > todayIso ? todayIso : d)),
          showRings: true, dotMap: headerDots, wellnessMap: headerWellness, weekCurveFor: (monday: string) => weekCurveOf(objectives!.data, monday, todayIso, headerWellness), bilanSince: objectives?.since ?? undefined, onOpenBilan: sandboxMode || !userId ? undefined : (kind: "week" | "month" | "all", anchor: string) => setBilanOpen({ kind, anchor }) } : { mode: "title" as const, title: "Objectifs", selectedDate: todayIso })}
        seamless
        onProfileClick={() => setProfileOpen(true)}
      />
      {bilanOpen && userId && <BilanCarousel userId={userId} kind={bilanOpen.kind} anchor={bilanOpen.anchor} today={todayIso} source="objectives" locked={!sandboxMode && !isActive} onUnlock={() => setPaywallStep("priming")} onClose={() => setBilanOpen(null)} />}
      {profileOpen && <ProfileDrawer onClose={() => setProfileOpen(false)} sandboxMode={sandboxMode} sandboxRole="athlete" />}
      <div className="page-shell">
        {objectives && ((userId && !sandboxMode && space === "me") || (sandboxMode && testsFixture)) ? (
          /* P4 : la démo a la même vue (parcours de démo, rien n'est écrit). Feuille claire (29/11). */
          <ProgressionView light items={objectives.initial} sport={sport} data={objectives.data} path={sandboxMode ? sandboxPath : path} progression={progression} progressionTrack={progressionTrack} since={objectives.since ?? undefined} paid={isActive || sandboxMode} onOpenBilan={sandboxMode || !userId ? undefined : (monday: string) => setBilanOpen({ kind: "week", anchor: monday })}
            onOpenMetric={m => setOpenReq(r => ({ m, n: r.n + 1 }))}
            onCollapse={() => { if (!sandboxMode) router.refresh(); }}
            onUnlock={() => setPaywallStep("priming")}
            tests={
              <ObjectivesHub key={`${openReq.m ?? "list"}-${openReq.n}`} hideRail noFollow={!!progression} initial={objectives.initial} sport={sport} data={objectives.data} sexe={sexe} poidsKg={poidsKg} locked={!isActive && !sandboxMode} persist={!sandboxMode} initialOpenMetric={(openReq.m as MetricKey | null) ?? null}>
                {api => sandboxMode && testsFixture ? (
                  <TestsPanel layout="objectives" objectives={api} ownerId="sandbox" subject={{ subjectUserId: "sandbox" }}
                    sport={sport} sexe={sexe} poidsKg={poidsKg} fixture={testsFixture} onDarkPage light />
                ) : (
                  <TestsPanel light
                    layout="objectives" objectives={{ ...api, onPageClosed: backToProgram }}
                    ownerId={userId ?? ""} subject={{ subjectUserId: userId ?? "" }} mergeCoach
                    initialData={initialTests}
                    sport={sport} sexe={sexe} poidsKg={poidsKg}
                    onEditProfile={() => setProfileOpen(true)}
                    onDarkPage
                    lockedAnalysis={!isActive ? { onUnlock: () => setPaywallStep("priming") } : null}
                  />
                )}
              </ObjectivesHub>
            } />
        ) : (userId || sandboxMode) && objectives ? (
          <>
          <ObjectivesHub hideRail={!sandboxMode} initial={objectives.initial} sport={sport} data={objectives.data} sexe={sexe} poidsKg={poidsKg} locked={!isActive && !sandboxMode} persist={!sandboxMode} initialOpenMetric={(openMetric as MetricKey | null) ?? null}>
            {api => sandboxMode && testsFixture ? (
              <TestsPanel
                layout="objectives" objectives={api}
                ownerId="sandbox" subject={{ subjectUserId: "sandbox" }}
                sport={sport} sexe={sexe} poidsKg={poidsKg}
                fixture={testsFixture} onDarkPage
              />
            ) : showExample && exampleTests ? (
              <>
                <TestsPanel
                  layout="objectives" objectives={api}
                  ownerId="example" subject={{ subjectUserId: "example" }}
                  sport={exampleTests.sport ?? sport} sexe={exampleTests.sexe ?? sexe} poidsKg={exampleTests.poidsKg ?? poidsKg}
                  fixture={exampleTests} onDarkPage example
                />
                <button
                  onClick={() => setShowExample(false)}
                  style={{ display: "block", width: "100%", marginTop: 14, border: "none", cursor: "pointer", color: "#fff", fontSize: 14, fontWeight: 800, borderRadius: 12, padding: "12px 16px", background: "linear-gradient(180deg,#f04a08,#d44000)" }}
                >
                  Ajouter mon 1er test →
                </button>
              </>
            ) : (
              <TestsPanel
                layout="objectives" objectives={api}
                ownerId={userId ?? ""} subject={{ subjectUserId: userId ?? "" }} mergeCoach
                initialData={initialTests}
                sport={sport} sexe={sexe} poidsKg={poidsKg}
                onEditProfile={() => setProfileOpen(true)}
                onDarkPage
                lockedAnalysis={!isActive && !sandboxMode ? { onUnlock: () => setPaywallStep("priming") } : null}
              />
            )}
          </ObjectivesHub>
          </>
        ) : userId && showExample && exampleTests ? (
          <>
            <TestsPanel
              ownerId="example" subject={{ subjectUserId: "example" }}
              sport={exampleTests.sport ?? sport} sexe={exampleTests.sexe ?? sexe} poidsKg={exampleTests.poidsKg ?? poidsKg}
              fixture={exampleTests}
              onDarkPage
              example
            />
            {/* Pas de bandeau en haut (2026-10-01) : chaque test porte sa mention "Exemple" ; le
                passage aux vrais tests se fait ici. */}
            <button
              onClick={() => setShowExample(false)}
              style={{ display: "block", width: "100%", marginTop: 14, border: "none", cursor: "pointer", color: "#fff", fontSize: 14, fontWeight: 800, borderRadius: 12, padding: "12px 16px", background: "linear-gradient(180deg,#f04a08,#d44000)" }}
            >
              Ajouter mon 1er test →
            </button>
          </>
        ) : userId ? (
          <TestsPanel
            ownerId={userId} subject={{ subjectUserId: userId }} mergeCoach
            initialData={initialTests}
            sport={sport} sexe={sexe} poidsKg={poidsKg}
            onEditProfile={() => setProfileOpen(true)}
            onDarkPage
            lockedAnalysis={!isActive && !sandboxMode ? { onUnlock: () => setPaywallStep("priming") } : null}
          />
        ) : testsFixture ? (
          <TestsPanel
            ownerId="sandbox-athlete" subject={{ subjectUserId: "sandbox-athlete" }}
            sport={sport} sexe={sexe} poidsKg={poidsKg}
            fixture={testsFixture}
            onDarkPage
          />
        ) : (
          <div style={{ fontSize: 13, color: "#8a8f94", lineHeight: 1.5, padding: "8px 2px" }}>Le suivi de tests n&apos;est pas disponible en mode démo.</div>
        )}
      </div>
      </div>
      {paywallStep === "priming" && (
        sandboxMode ? (
          <SandboxGateModal role="athlete" page="conseils" onClose={handleDismiss} onSignup={sandboxPaywall.goToSignup} />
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
