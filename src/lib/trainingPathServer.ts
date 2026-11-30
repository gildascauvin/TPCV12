import type { createClient } from "@/lib/supabase/server";
import { computePath, type PathState, type PathSession, type PathTest } from "@/lib/trainingPath";
import { metricOfName, lowerIsBetter } from "@/lib/objectives";
import type { MetricKey } from "@/lib/testNorms";
import type { WellnessDaily } from "@/types";

type Server = Awaited<ReturnType<typeof createClient>>;

/* Lecture des données du parcours (trainingPath.ts) pour un sportif : depuis son inscription, ses propres
   séances, points forme, objectifs et tests. Chaque lecture vérifie son erreur : en cas d'échec, null
   (l'onglet affiche alors le parcours sans rien de validé plutôt que de casser la page). */
export async function loadTrainingPath(supabase: Server, userId: string, today: string): Promise<PathState | null> {
  const { data: profile, error: pErr } = await supabase.from("profiles").select("created_at, subscription_status").eq("user_id", userId).maybeSingle();
  if (pErr || !profile) { if (pErr) console.error("[parcours] profil", pErr.message); return null; }
  const since = (profile.created_at ?? today).slice(0, 10);
  const [w, s, o, t, r] = await Promise.all([
    supabase.from("wellness_daily").select("*").eq("user_id", userId).gte("date", since).lte("date", today).order("date"),
    supabase.from("sessions").select("date, done, rpe, duration, name, notes, target_difficulty, autoreg_proposal, autoreg_decision, autoreg_followed").eq("user_id", userId).gte("date", since).order("date"),
    supabase.from("objectives").select("objective_id").eq("user_id", userId),
    supabase.from("tests").select("id, name_key").eq("owner_id", userId),
    supabase.from("test_results").select("test_id, date, value").eq("subject_user_id", userId).order("date"),
  ]);
  for (const [label, res] of [["points forme", w], ["séances", s], ["objectifs", o], ["tests", t], ["résultats", r]] as const) {
    if (res.error) { console.error(`[parcours] ${label}`, res.error.message); return null; }
  }
  const wellness = (w.data ?? []) as WellnessDaily[];
  const metricOfTest = new Map((t.data ?? []).map(x => [x.id as string, metricOfName((x.name_key as string) ?? "")]));
  const tests: PathTest[] = (r.data ?? []).map(x => {
    const metric = metricOfTest.get(x.test_id as string) ?? null;
    return { testId: x.test_id as string, date: x.date as string, value: Number(x.value), metric, lowerIsBetter: metric ? lowerIsBetter(metric) : false };
  }).filter(x => Number.isFinite(x.value));
  const objectiveMetrics = (o.data ?? []).map(x => String(x.objective_id)).filter(id => id.startsWith("metric:")).map(id => id.slice(7) as MetricKey);
  return computePath({
    since, today,
    checkins: wellness.filter(x => (x as { bedtime?: string | null }).bedtime != null).map(x => x.date),
    wellness, sessions: (s.data ?? []) as unknown as PathSession[], objectiveMetrics, tests,
    paid: profile.subscription_status === "athlete" || profile.subscription_status === "coach",
    bilanOpenedAt: null,
  });
}
