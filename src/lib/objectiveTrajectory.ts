/* Trajectoire d'un objectif de test (30/11/2026) : UN calcul, pour les cartes de l'onglet Objectifs et la fiche du
   test (composant ObjectiveTrajectory). Une seule idée, battre son record (Gildas, 30/11) : pas de cible calculée,
   pas de projection. On montre ce qui a été mesuré (les tests), le record (la ligne dorée) et le jour du test.
   Pur : aucune lecture en base. */

import { metricPoints, lowerIsBetter, type ObjectiveData, type ObjectiveDef, type ObjectiveItem } from "@/lib/objectives";
import { testPlanFor, type TestPlan } from "@/lib/objectivePlan";

export interface Trajectory {
  t0: string;
  /** Jour du prochain test prévu dans le Programme ; null = aucun test planifié (pas de date inventée). */
  deadline: string | null;
  today: string;
  plan: TestPlan;
  tests: { date: string; value: number }[];
  best: number | null;      // le record (meilleure valeur mesurée)
  newRecord: boolean;       // le dernier test a battu le record d'avant
  lower: boolean;
}

export function objectiveTrajectory(def: ObjectiveDef, item: ObjectiveItem, data: ObjectiveData, today: string): Trajectory | null {
  if (def.measure.kind !== "metric") return null;
  const lower = lowerIsBetter(def.measure.metric);
  const tests = metricPoints(def.measure.metric, data).filter(t => t.date <= today);
  const best = (vs: number[]) => vs.length ? (lower ? Math.min(...vs) : Math.max(...vs)) : null;
  const rec = best(tests.map(t => t.value));
  const prev = best(tests.slice(0, -1).map(t => t.value));
  const lastV = tests[tests.length - 1]?.value;
  const newRecord = tests.length > 1 && prev !== null && lastV !== undefined && (lower ? lastV < prev : lastV > prev);
  const t0 = tests.length && tests[0].date < item.start ? tests[0].date : item.start;
  const plan = testPlanFor(def.measure.metric, data.sessions, today);
  return { t0, deadline: plan.next, today, plan, tests, best: rec, newRecord, lower };
}

/** Même courbe pour un test qui n'est pas un objectif (30/11, Gildas) : pas de date inventée, le trophée n'a une
 *  date que si un test est planifié (`plan`). */
export function testTrajectory(points: { date: string; value: number }[], lower: boolean, today: string, plan: TestPlan = { next: null, more: 0, pending: null, target: null, nextSession: null }): Trajectory | null {
  const tests = points.filter(p => p.date <= today).sort((a, b) => a.date.localeCompare(b.date));
  if (!tests.length) return null;
  const pick = (vs: number[]) => vs.length ? (lower ? Math.min(...vs) : Math.max(...vs)) : null;
  const best = pick(tests.map(t => t.value)), prev = pick(tests.slice(0, -1).map(t => t.value));
  const last = tests[tests.length - 1].value;
  const newRecord = tests.length > 1 && prev !== null && (lower ? last < prev : last > prev);
  return { t0: tests[0].date, deadline: plan.next, today, plan, tests, best, newRecord, lower };
}
