import { isThePerfClubProgram } from "@/lib/programReveal";
import { createClient, getAuthUser } from "@/lib/supabase/server";
import { coachIsPaying } from "@/lib/access";
import { pickRelevantAssignment } from "@/lib/programAssignment";
import { daysAgoStr } from "@/lib/trainingLoad";
import TodayClient from "./TodayClient";
import { format } from "date-fns";
import { redirect } from "next/navigation";
import type { Program } from "@/types";

export const dynamic = "force-dynamic";

export default async function TodayPage() {
  const supabase = await createClient();
  const user = await getAuthUser();

  const today = format(new Date(), "yyyy-MM-dd");
  /* Fenêtre glissante pour la baseline personnelle (Z-score, src/lib/wellnessBaseline.ts) ET pour la
     tendance 14j (computeWeekOverWeekTrend, carte décision — decisionCard.ts) — 42j, même convention
     que /conseils/athletesData.ts : la tendance a besoin de 14 jours, chacun avec jusqu'à 21j
     d'historique perso derrière lui (wellnessZByDate), soit ~35j au maximum ; 42j aligne sur le
     reste de l'app plutôt qu'un nouveau chiffre. Filtré côté client (TodayClient) avant chaque calcul. */
  const sinceBaseline = daysAgoStr(42);

  /* profiles fetché une seule fois ici (select("*")) — un 2e aller-retour "mode, subscription_status"
     en amont du Promise.all existait avant (2026-09-18) uniquement pour le check de redirection
     coach, alors que cette même donnée est déjà dans ce résultat. Le check est fait juste après le
     Promise.all plutôt qu'avant, sur cette même donnée — un coach ayant un lien direct vers /today
     déclenche encore les 4 autres requêtes en parallèle avant de rediriger, mais c'est un cas rare
     comparé au coût, sur chaque visite, d'un aller-retour série en plus pour tout le monde. */
  const [{ data: profile }, { data: wellness }, { data: sessions }, { data: activeAssignments }, { data: wellnessHistory }, { data: longHistory }] = await Promise.all([
    supabase.from("profiles").select("*").eq("user_id", user!.id).single(),
    supabase.from("wellness_daily").select("*").eq("user_id", user!.id).eq("date", today).maybeSingle(),
    supabase.from("sessions").select("*").eq("user_id", user!.id).order("date").order("created_at"),
    supabase.from("program_assignments").select("id, start_date, acclimatation, programs(*)").eq("user_id", user!.id).eq("status", "active"),
    supabase.from("wellness_daily").select("*").eq("user_id", user!.id).gte("date", sinceBaseline).lt("date", today),
    /* 19/12/2026 (Gildas : « la reco me met à 4 alors que 2 suffit ») : le jour type (typicalRecovery) a besoin de
       84 jours (42 jours, chacun avec sa norme sur les 42 d'avant) ; avec les seuls 42 jours ci-dessus, il sortait
       plus haut que celui du serveur (62 au lieu de 60) et la zone de la séance aussi. 200 jours, comme la reco figée
       côté serveur et le pronostic. */
    supabase.from("wellness_daily").select("*").eq("user_id", user!.id).gte("date", daysAgoStr(200)).lt("date", today).order("date"),
  ]);

  if (profile?.mode === "coach") redirect("/coach");

  const invitedByCoachId = (profile as { invited_by_coach_id?: string | null } | null)?.invited_by_coach_id ?? null;
  const hasCoach = !!invitedByCoachId;
  const hasActiveCoach = await coachIsPaying(invitedByCoachId);

  type ActiveProgram = { start_date: string; acclimatation?: boolean; name: string; program?: Program } | null;
  // Un sportif peut avoir plusieurs programmes actifs enchaînés (futurs) — on prend
  // celui pertinent pour aujourd'hui, pas juste le premier trouvé.
  const pickedAssignment = pickRelevantAssignment(activeAssignments ?? []);
  const programsData = pickedAssignment?.programs;
  const prog = (Array.isArray(programsData) ? programsData[0] : programsData) as unknown as Program | null;
  const activeProgram: ActiveProgram = pickedAssignment
    ? { start_date: pickedAssignment.start_date, acclimatation: !!(pickedAssignment as { acclimatation?: boolean }).acclimatation, name: prog?.name ?? "", program: prog ?? undefined }
    : null;

  // Programmes ThePerfClub (modèle ou généré) : leurs séances au-delà de J+7 sont floutées (programReveal.ts).
  const revealAssignmentIds = (activeAssignments ?? [])
    .filter(a => { const pr = (Array.isArray(a.programs) ? a.programs[0] : a.programs) as { origin?: string | null } | null; return isThePerfClubProgram(pr?.origin); })
    .map(a => (a as { id: string }).id);

  return (
    <TodayClient
      userId={user!.id}
      profile={profile!}
      initialDate={today}
      initialWellness={wellness ?? null}
      initialSessions={sessions ?? []}
      subscriptionStatus={profile?.subscription_status ?? "free"}
      hasCoach={hasCoach}
      hasActiveCoach={hasActiveCoach}
      activeProgram={activeProgram}
      revealAssignmentIds={revealAssignmentIds}
      initialWellnessHistory={wellnessHistory ?? []}
      initialLongHistory={longHistory ?? null}
    />
  );
}
