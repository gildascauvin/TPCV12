/* « Ta progression » au jour regardé, et les points de séance du calendrier : un seul calcul pour l'onglet
   Objectifs du sportif et la fiche du sportif côté coach (04/12). */
import { computeProgression, addDaysIso, type CurveSession } from "@/lib/progressionCurve";
import { computeBehaviorCorrelations } from "@/lib/conseilsData";
import type { ObjectiveData } from "@/lib/objectives";
import { buildWeekCurve } from "@/lib/planningCurve";
import type { CurveDay } from "@/lib/planningCurve";

/** Courbe d'une semaine pour le calendrier (04/12, Gildas : le même que l'Accueil et le Programme). Hors des
 *  ~200 jours chargés, pas de courbe (elle aurait l'air vide). */
export function weekCurveOf(data: ObjectiveData, monday: string, today: string, recup: Record<string, number | null>, voice: "athlete" | "coach" = "athlete"): CurveDay[] | null {
  if (monday < addDaysIso(today, -196)) return null;
  return buildWeekCurve({ monday, sessions: data.sessions as never, todayStr: today, wellnessOf: d => data.wellness.find(w => w.date === d) ?? null,
    recupOf: d => recup[d] ?? null, program: false, voice });
}

export function progressionAt(data: ObjectiveData, day: string, today: string, since?: string | null) {
  return computeProgression(data.sessions as unknown as CurveSession[], data.wellness, day,
    computeBehaviorCorrelations(data.wellness.filter(w => w.date <= day && w.date > addDaysIso(day, -90))), addDaysIso(today, -182),
    { freqTarget: data.freqTarget, since });
}

/** La semaine choisie se lit au lundi qui la suit (son verdict, son conseil, son bilan) ; la semaine en cours = aujourd'hui. */
export function viewDayOf(monday: string, today: string) {
  const after = addDaysIso(monday, 7);
  return after > today ? today : after;
}

export type SessionDot = "done-light" | "done-med" | "done-high" | "planned";
export function sessionDots(sessions: { date: string; done: boolean; rpe?: number | null; target_difficulty?: number | null }[]) {
  const rank = { planned: 0, "done-light": 1, "done-med": 2, "done-high": 3 } as const;
  return sessions.reduce<Record<string, SessionDot>>((map, s) => {
    const diff = s.rpe ?? s.target_difficulty ?? 5, cls: SessionDot = !s.done ? "planned" : diff >= 8 ? "done-high" : diff >= 5 ? "done-med" : "done-light";
    if (!map[s.date] || rank[cls] > rank[map[s.date]]) map[s.date] = cls;
    return map;
  }, {});
}
