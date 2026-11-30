import type { SupabaseClient } from "@supabase/supabase-js";

/* Propriétaire des objectifs d'un sportif du coach (P4, 29/11/2026, extrait de /api/coach/objectives) :
   inscrit = son compte (il les voit) ; sans compte = sa fiche coach. Le lien est vérifié avec le client
   normal (RLS), l'écriture se fait ensuite en client admin. */
export type ObjectiveOwner = { col: "user_id" | "coach_athlete_id"; val: string };

export async function coachAthleteLink(supabase: SupabaseClient, coachId: string, athleteId: string) {
  const { data, error } = await supabase.from("coach_athletes").select("id,user_id").eq("id", athleteId).eq("coach_id", coachId).maybeSingle();
  if (error) return { error: error.message, status: 500 as const };
  if (!data) return { error: "Sportif introuvable", status: 404 as const };
  const athleteUserId = (data.user_id as string | null) ?? null;
  const owner: ObjectiveOwner = athleteUserId ? { col: "user_id", val: athleteUserId } : { col: "coach_athlete_id", val: data.id as string };
  return { coachAthleteId: data.id as string, athleteUserId, owner };
}
