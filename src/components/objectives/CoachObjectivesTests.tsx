"use client";

/* Fiche Performance d'un sportif côté coach (23/11/2026) : même mise en page Objectifs que le sportif
   (ses objectifs en carrousel, ses tests en grille, fiche plein écran). Objectifs et données de mesure
   lus et écrits via /api/coach/objectives ; les tests restent ceux de TestsPanel (vue coach). */

import { useEffect, useMemo, useState } from "react";
import { usePendingBehaviorLogs, localDate } from "@/lib/behaviorLogs";
import { computeForecast } from "@/lib/forecast";
import { mergeLoggedBehaviors } from "@/lib/behaviorMerge";
import { OBJECTIVE_PLAN_DONE } from "@/components/objectives/CoachPlanTestSheet";
import { buildSandboxObjectives, buildSandboxPath, buildTestFixture } from "@/lib/sandboxFixtures";
import ObjectivesHub from "@/components/objectives/ObjectivesHub";
import ProgressionView from "@/components/objectives/ProgressionView";
import type { PathState } from "@/lib/trainingPath";
import type { MetricKey } from "@/lib/testNorms";
import TestsPanel from "@/components/tests/TestsPanel";
import { Skel } from "@/components/ui/Skeleton";
import type { ObjectiveData, ObjectiveItem } from "@/lib/objectives";
import type { Sexe } from "@/lib/testNorms";
import { progressionAt } from "@/lib/progressionAt";

export default function CoachObjectivesTests({ coachId, athlete, locked, onUnlock, sandbox = false, initialMetric = null, onBack, viewDay, onData, onOpenBilan }: {
  coachId: string; sandbox?: boolean;
  /** « Sa progression » (04/12) : le jour lu sur la courbe, choisi dans le calendrier de la page. */
  viewDay?: string;
  /** Ses séances et points forme, pour les anneaux et points du calendrier de la page. */
  onData?: (data: ObjectiveData | null) => void;
  onOpenBilan?: (monday: string) => void;
  /** Arrivée depuis le classement du groupe : la fiche de ce test s'ouvre directement. */
  initialMetric?: string | null;
  /** Arrivée depuis le groupe : refermer cette fiche ramène au groupe. */
  onBack?: () => void;
  athlete: { id: string; user_id: string | null; name: string; sport: string | null; sexe?: Sexe | null; poids_kg?: number | null };
  locked: boolean; onUnlock: () => void;
}) {
  const [state, setState] = useState<{ items: ObjectiveItem[]; data: ObjectiveData; since?: string | null } | null>(null);
  const [failed, setFailed] = useState(false);
  const [rev, setRev] = useState(0);
  /* Remonte la liste des tests seulement quand la feuille se replie. Une donnée de test qui change relit les
     objectifs sans remonter TestsPanel : sinon son 1er chargement (0 → N résultats) déclenchait une relecture,
     qui le remontait, qui rechargeait… la feuille clignotait en boucle (29/11). */
  const [hubKey, setHubKey] = useState(0);
  // P4 (29/11, POC JXgk v63) : sa progression + « Sa destination », comme ce qu'il voit.
  const [path, setPath] = useState<PathState | null>(null);
  const [openReq, setOpenReq] = useState<{ m: string | null; n: number }>({ m: initialMetric, n: 0 });
  /* Sandbox : tests factices + 2 objectifs déjà suivis, rien n'est écrit. */
  const demo = useMemo(() => {
    if (!sandbox) return null;
    const fixture = buildTestFixture();
    const o = buildSandboxObjectives(fixture);
    return { fixture, ...o, path: buildSandboxPath(o.initial, o.data as never) };
  }, [sandbox]);
  useEffect(() => {
    if (sandbox) return;
    let alive = true;
    fetch(`/api/coach/objectives?athleteId=${encodeURIComponent(athlete.id)}`)
      .then(r => (r.ok ? r.json() : Promise.reject(r.status)))
      .then(j => { if (alive) setState({ items: j.items, data: j.data, since: j.since ?? null }); })
      .catch(e => { console.error("[objectifs coach] lecture", e); if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [athlete.id, rev, sandbox]);
  /* Séance test planifiée (30/11) : relire ses séances, la date de l'objectif en vient. */
  useEffect(() => {
    const on = () => setRev(r => r + 1);
    window.addEventListener(OBJECTIVE_PLAN_DONE, on);
    return () => window.removeEventListener(OBJECTIVE_PLAN_DONE, on);
  }, []);
  useEffect(() => {
    if (sandbox || !athlete.user_id) { setPath(null); return; }
    let alive = true;
    const d = new Date(), today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    fetch(`/api/coach/path?athleteId=${encodeURIComponent(athlete.id)}&today=${today}`)
      .then(r => (r.ok ? r.json() : Promise.reject(r.status)))
      .then(j => { if (alive) setPath(j.path ?? null); })
      .catch(e => console.error("[objectifs coach] parcours", e));
    return () => { alive = false; };
  }, [athlete.id, athlete.user_id, sandbox]);

  const d0 = new Date(), today = `${d0.getFullYear()}-${String(d0.getMonth() + 1).padStart(2, "0")}-${String(d0.getDate()).padStart(2, "0")}`;
  const day = viewDay && viewDay < today ? viewDay : today;
  /* Comportements notés par le sportif, en attente de son point forme (15/12, parité coach) : sa courbe les compte. */
  const pendingLogs = usePendingBehaviorLogs(athlete.user_id, !sandbox && !demo);
  const data = useMemo(() => !state ? null : pendingLogs.length ? { ...state.data, wellness: mergeLoggedBehaviors(state.data.wellness, pendingLogs) } : state.data, [state, pendingLogs]);
  /* La courbe du calendrier (« Sa progression ») suit aussi les comportements en attente. */
  useEffect(() => { onData?.(data); }, [data, onData]);
  /* Ce soir (parité coach, 15/12) : ses comportements notés pour demain creusent sa courbe, du même nombre de jours que
     son pronostic (computeForecast, un seul calcul). */
  const tonight = useMemo(() => {
    if (!state || sandbox) return 0;
    const tomorrow = localDate(1), d0 = localDate(0);
    const logs = pendingLogs.filter(l => l.for_date === tomorrow);
    if (!logs.length) return 0;
    const w = state.data.wellness, todayRow = w.find(r => r.date === d0 && r.bedtime != null);
    if (!todayRow) return 0;
    const f = computeForecast({ todayScore: todayRow.score ?? todayRow.base_score ?? null, history: w.filter(r => r.date < d0 && r.bedtime != null),
      sessions: (state.data.sessions as { date: string; done: boolean; rpe: number | null; target_difficulty?: number | null }[]).filter(x => x.date === d0),
      logs, personal: !locked });
    return f?.trend === "down" ? f.days : 0;
  }, [state, sandbox, pendingLogs, locked]);
  const progressionBase = useMemo(() => state && data ? progressionAt(data, day, today, state.since) : null, [state, data, day, today]);
  const progression = useMemo(() => progressionBase && tonight > progressionBase.dip && day === today ? { ...progressionBase, dip: tonight } : progressionBase, [progressionBase, tonight, day, today]);
  const progressionTrack = useMemo(() => !state || !data ? null : day === today ? progression : progressionAt(data, today, today, state.since), [state, data, day, today, progression]);

  const panel = (objectives?: Parameters<typeof TestsPanel>[0]["objectives"]) => (
    <TestsPanel
      layout={objectives ? "objectives" : "list"} objectives={objectives}
      ownerId={coachId} subject={{ subjectCoachAthleteId: athlete.id }} linkedUserId={athlete.user_id}
      emptyHint={`Aucun test enregistré pour ${athlete.name}.`}
      sport={athlete.sport} sexe={athlete.sexe ?? null} poidsKg={athlete.poids_kg ?? null}
      onDarkPage light={!!objectives}
      lockedAnalysis={locked ? { onUnlock } : null}
    />
  );
  // Démo : la même vue que pour un vrai sportif (progression + « Sa destination »), rien n'est écrit.
  if (demo) return (
    <ProgressionView light items={demo.initial} sport={athlete.sport} data={demo.data} path={demo.path} paid who={athlete.name.split(" ")[0]}
      onOpenMetric={m => setOpenReq(r => ({ m, n: r.n + 1 }))} onUnlock={onUnlock}
      tests={
        <ObjectivesHub key={`${openReq.m ?? "list"}-${openReq.n}`} hideRail initialOpenMetric={(openReq.m as MetricKey | null) ?? null} initial={demo.initial} sport={athlete.sport} data={demo.data} sexe={athlete.sexe ?? null} poidsKg={athlete.poids_kg ?? null} persist={false} coach={{ athleteId: athlete.id, name: athlete.name }}>
          {api => (
            <TestsPanel layout="objectives" objectives={{ ...api, onPageClosed: initialMetric ? onBack : undefined }} ownerId="sandbox" subject={{ subjectCoachAthleteId: athlete.id }}
              sport={athlete.sport} sexe={athlete.sexe ?? null} poidsKg={athlete.poids_kg ?? null} fixture={demo.fixture} onDarkPage light />
          )}
        </ObjectivesHub>
      } />
  );
  if (failed) return panel();
  if (!state) return <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>{[0, 1, 2].map(i => <Skel key={i} dark h={i ? 64 : 200} r={24} />)}</div>;
  return (
    <ProgressionView light items={state.items} sport={athlete.sport} data={data ?? state.data} path={path} paid={!locked} who={athlete.name.split(" ")[0]}
      progression={progression} progressionTrack={progressionTrack} onOpenBilan={onOpenBilan} since={state.since ?? undefined}
      onOpenMetric={m => setOpenReq(r => ({ m, n: r.n + 1 }))} onUnlock={onUnlock} onCollapse={() => { setRev(v => v + 1); setHubKey(v => v + 1); }}
      tests={
        <ObjectivesHub key={`${hubKey}-${openReq.m ?? "list"}-${openReq.n}`} hideRail noFollow initialOpenMetric={(openReq.m as MetricKey | null) ?? null} initial={state.items} sport={athlete.sport} data={state.data} sexe={athlete.sexe ?? null} poidsKg={athlete.poids_kg ?? null} locked={locked} coach={{ athleteId: athlete.id, name: athlete.name }}>
          {api => panel({ ...api, onDataChanged: () => setRev(v => v + 1), onPageClosed: initialMetric ? onBack : undefined })}
        </ObjectivesHub>
      } />
  );
}
