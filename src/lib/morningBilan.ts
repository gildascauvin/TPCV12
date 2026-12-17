/* Bilan du matin (16/12/2026, POC « récup × charge », écran « Ton bilan ») : le pronostic d'hier soir face à la récup
   mesurée par le point forme de ce matin, et les gestes notés hier soir. Même calcul que l'Accueil (computeForecast +
   pronosticLevel) pour le pronostic, même jauge (recupLevel) pour ce matin. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { computeForecast } from "@/lib/forecast";
import { pronosticLevel } from "@/lib/pronosticZone";
import { recupLevel, type RecupLevel } from "@/lib/recupRing";
import { computeWellnessBaselineAt, wellnessSignal } from "@/lib/wellnessBaseline";
import { BEHAVIOR_META } from "@/lib/behaviors";
import type { BehaviorLog } from "@/lib/forecast";
import type { WellnessDaily } from "@/types";

export type MorningVerdict = "better" | "same" | "worse";
export type MorningBilan = { pron: RecupLevel; now: RecupLevel; verdict: MorningVerdict; helped: string[]; firstWorse?: boolean };
export const VERDICT_WORDS: Record<MorningVerdict, string> = { better: "Mieux que prévu", same: "Comme prévu", worse: "Moins bien que prévu" };

const shift = (iso: string, d: number) => { const x = new Date(iso + "T12:00:00"); x.setDate(x.getDate() + d); return x.toISOString().slice(0, 10); };

export async function loadMorningBilan(supabase: SupabaseClient, userId: string, date: string, personal: boolean, autoregShift = 0): Promise<MorningBilan | null> {
  const y = shift(date, -1);
  const [{ data: well, error: e1 }, { data: sess, error: e2 }, { data: logs, error: e3 }] = await Promise.all([
    supabase.from("wellness_daily").select("*").eq("user_id", userId).gte("date", shift(date, -200)).lte("date", date).order("date"),
    supabase.from("sessions").select("done, rpe, target_difficulty").eq("user_id", userId).eq("date", y),
    supabase.from("behavior_logs").select("key, logged_at, for_date").eq("user_id", userId).eq("for_date", date),
  ]);
  if (e1 || e2 || e3) { console.error("[bilan matin]", (e1 ?? e2 ?? e3)?.message); return null; }
  const rows = (well ?? []) as WellnessDaily[];
  const yRow = rows.find(w => w.date === y && w.bedtime != null), today = rows.find(w => w.date === date);
  if (!yRow || !today) return null;
  const before = rows.filter(w => w.date < y);
  const f = computeForecast({ todayScore: wellnessSignal(yRow), history: before, sessions: (sess ?? []) as never, logs: (logs ?? []) as BehaviorLog[], personal });
  if (!f) return null;
  const pron = pronosticLevel(f, rows.filter(w => w.date < date), date, autoregShift);
  const now = recupLevel(wellnessSignal(today), computeWellnessBaselineAt(rows.filter(w => w.date < date), today), 0, autoregShift);
  if (!pron || !now) return null;
  const d = now.value - pron.value;
  const helped = Array.from(new Set((logs ?? []).map(l => l.key))).filter(k => BEHAVIOR_META[k]?.positive).map(k => `${BEHAVIOR_META[k].emoji} ${BEHAVIOR_META[k].label}`);
  const verdict: MorningVerdict = d > 0.15 ? "better" : d < -0.15 ? "worse" : "same";
  /* La 1re fois « Moins bien que prévu » : « j'apprends ton profil » (brief 16/12). */
  let firstWorse = false;
  if (verdict === "worse" && typeof window !== "undefined") {
    try { firstWorse = localStorage.getItem(`tpc_bilan_worse_${userId}`) !== "1"; localStorage.setItem(`tpc_bilan_worse_${userId}`, "1"); } catch { /* stockage bloqué */ }
  }
  return { pron, now, verdict, helped, firstWorse };
}
