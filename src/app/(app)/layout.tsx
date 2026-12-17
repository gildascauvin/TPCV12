import BehaviorPill from "@/components/behaviors/BehaviorPill";
import { Suspense } from "react";
import { createClient, getAuthUser } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import BottomNav from "@/components/layout/BottomNav";
import HealthSyncOnOpen from "@/components/layout/HealthSyncOnOpen";
import OfflineSync from "@/components/layout/OfflineSync";
import LiveSessionHost from "@/components/sessions/LiveSessionHost";
import { coachIsPaying } from "@/lib/access";
import InviteHost from "@/components/coach/InviteHost";
import PhysioRevealHost from "@/components/physio/PhysioRevealHost";
import FollowProgramObjectives from "@/components/objectives/FollowProgramObjectives";
import CoachResultHost from "@/components/coach/CoachResultHost";
import ToastHost from "@/components/layout/ToastHost";
import PointFormeGate from "@/components/layout/PointFormeGate";
import { CLR } from "@/lib/theme";

/* Verrouillage de page entière (.locked, coin cadenas sur les CTA premium) retiré le 2026-08-19
   (chantier "gating save") : un compte gratuit navigue et interagit librement partout désormais,
   seules les actions d'enregistrement réelles sont gatées (voir requireSubscription() dans chaque
   page cliente — TodayClient/WeekClient/CoachClient/CoachPlanningClient/AthletesClient). Les
   règles CSS `.locked ...` restent dans globals.css (dead code assumé, même principe que d'autres
   classes retirées de leur point d'application ailleurs dans ce repo) — jamais appliquées nulle
   part désormais, aucun risque à les laisser. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const user = await getAuthUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("mode, name, subscription_status, invited_by_coach_id")
    .eq("user_id", user.id)
    .maybeSingle();

  const role = (profile?.mode as "athlete" | "coach") ?? "athlete";
  /* Ressenti par série (09/11) : l'ajustement de la suite est Elite (mesure gratuite, décision payante).
     Même règle que usePaywall : payant, ou gratuit dont le coach paie. */
  const status = (profile as { subscription_status?: string | null } | null)?.subscription_status ?? "free";
  const elite = status === "athlete" || status === "coach"
    || (role === "athlete" && status === "free" && await coachIsPaying((profile as { invited_by_coach_id?: string | null } | null)?.invited_by_coach_id));

  return (
    <div className={`min-h-screen ${role === "athlete" ? "pb-[210px]" : "pb-[132px]"}`} style={{ background: CLR.night }}>
      {/* Toutes les pages de l'app sont sur fond sombre (DARK_CARD_BG) : le fond de la page
          elle-même aussi, sinon le gris clair réapparaît en bas quand on tire au-delà du contenu
          (rebond du scroll) et sous la barre de navigation. */}
      <style>{`html,body{background:${CLR.night}}`}</style>
      {children}
      <BottomNav role={role} />
      {role === "athlete" && <BehaviorPill userId={user.id} />}
      <HealthSyncOnOpen userId={user.id} />
      <OfflineSync />
      <ToastHost />
      {role === "coach" && <InviteHost />}
      {role === "coach" && <CoachResultHost />}
      {role === "athlete" && <PhysioRevealHost userId={user.id} />}
      {role === "athlete" && <PointFormeGate userId={user.id} />}
      {role === "athlete" && <Suspense fallback={null}><FollowProgramObjectives /></Suspense>}
      {role === "athlete" && <LiveSessionHost userId={user.id} elite={elite} userName={(profile as { name?: string | null } | null)?.name ?? "Toi"} />}
    </div>
  );
}
