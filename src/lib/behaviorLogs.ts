"use client";
/* Comportements notés sur le moment (15/12/2026, table behavior_logs, migration 051) : la pilule « Noter un
   comportement » écrit ici ; le pronostic de la carte du conseil et le point forme suivant (pré-coché) lisent ici. */
import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { BehaviorLog } from "@/lib/forecast";
import { createClient } from "@/lib/supabase/client";

export const BEHAVIOR_LOGGED_EVENT = "tpc:behavior-logged";

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export function localDate(offset = 0): string { const d = new Date(); d.setDate(d.getDate() + offset); return iso(d); }

/* Le point forme que nourrit un comportement noté maintenant : celui d'aujourd'hui s'il n'est pas encore fait (une
   nuit qui finit, un café du matin), sinon celui de demain. */
export async function forDateNow(supabase: SupabaseClient, userId: string): Promise<string> {
  const today = localDate();
  const { data, error } = await supabase.from("wellness_daily").select("id").eq("user_id", userId).eq("date", today).not("bedtime", "is", null).maybeSingle();
  if (error) console.error("[behavior_logs] point forme du jour", error.message);
  return data ? localDate(1) : today;
}

export async function addBehaviorLog(supabase: SupabaseClient, userId: string, key: string, at?: Date): Promise<BehaviorLog & { id: string } | null> {
  const for_date = await forDateNow(supabase, userId);
  const { data, error } = await supabase.from("behavior_logs").insert({ user_id: userId, key, for_date, logged_at: (at ?? new Date()).toISOString() })
    .select("id, key, logged_at, for_date").single();
  if (error) { console.error("[behavior_logs] ajout", error.message); return null; }
  window.dispatchEvent(new Event(BEHAVIOR_LOGGED_EVENT));
  return data as BehaviorLog & { id: string };
}

export async function updateBehaviorLogTime(supabase: SupabaseClient, id: string, at: string): Promise<boolean> {
  const { error } = await supabase.from("behavior_logs").update({ logged_at: at }).eq("id", id);
  if (error) { console.error("[behavior_logs] heure", error.message); return false; }
  window.dispatchEvent(new Event(BEHAVIOR_LOGGED_EVENT));
  return true;
}

export async function removeBehaviorLog(supabase: SupabaseClient, id: string): Promise<boolean> {
  const { error } = await supabase.from("behavior_logs").delete().eq("id", id);
  if (error) { console.error("[behavior_logs] suppression", error.message); return false; }
  window.dispatchEvent(new Event(BEHAVIOR_LOGGED_EVENT));
  return true;
}

/** Comportements notés pour le point forme du `forDate`, relus à chaque nouvelle note. */
export function useBehaviorLogs(userId: string | null | undefined, forDate: string, enabled = true): BehaviorLog[] {
  const [logs, setLogs] = useState<BehaviorLog[]>([]);
  useEffect(() => {
    if (!userId || !enabled) return;
    let alive = true;
    const supabase = createClient();
    const load = () => {
      supabase.from("behavior_logs").select("id, key, logged_at, for_date").eq("user_id", userId).eq("for_date", forDate).order("logged_at")
        .then(({ data, error }) => {
          if (error) { console.error("[behavior_logs] lecture", error.message); return; }
          if (alive) setLogs((data ?? []) as BehaviorLog[]);
        });
    };
    load();
    window.addEventListener(BEHAVIOR_LOGGED_EVENT, load);
    return () => { alive = false; window.removeEventListener(BEHAVIOR_LOGGED_EVENT, load); };
  }, [userId, forDate, enabled]);
  return logs;
}

/** Comportements notés qui attendent un point forme (pour aujourd'hui ou demain). */
export function usePendingBehaviorLogs(userId: string | null | undefined, enabled = true): BehaviorLog[] {
  const [logs, setLogs] = useState<BehaviorLog[]>([]);
  useEffect(() => {
    if (!userId || !enabled) return;
    let alive = true;
    const supabase = createClient();
    const load = () => {
      supabase.from("behavior_logs").select("id, key, logged_at, for_date").eq("user_id", userId).gte("for_date", localDate(0)).order("logged_at")
        .then(({ data, error }) => {
          if (error) { console.error("[behavior_logs] lecture", error.message); return; }
          if (alive) setLogs((data ?? []) as BehaviorLog[]);
        });
    };
    load();
    window.addEventListener(BEHAVIOR_LOGGED_EVENT, load);
    return () => { alive = false; window.removeEventListener(BEHAVIOR_LOGGED_EVENT, load); };
  }, [userId, enabled]);
  return logs;
}
