import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { coachAthleteLink } from "@/lib/coachLink";
import { loadTrainingPath } from "@/lib/trainingPathServer";

/* Parcours « Ta progression » d'un sportif, vu par son coach (P4, 29/11/2026). Lien vérifié (RLS), lecture
   en client admin. Sportif sans compte : pas de parcours (ni point forme ni séances à lui). */
export async function GET(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Non authentifié" }, { status: 401 });
  const athleteId = new URL(req.url).searchParams.get("athleteId");
  const today = new URL(req.url).searchParams.get("today") ?? new Date().toISOString().slice(0, 10);
  if (!athleteId || !/^\d{4}-\d{2}-\d{2}$/.test(today)) return Response.json({ error: "Requête invalide" }, { status: 400 });
  const l = await coachAthleteLink(supabase, user.id, athleteId);
  if ("error" in l) return Response.json({ error: l.error }, { status: l.status });
  if (!l.athleteUserId) return Response.json({ path: null });
  const path = await loadTrainingPath(createAdminClient() as never, l.athleteUserId, today);
  return Response.json({ path });
}
