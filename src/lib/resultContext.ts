"use client";

import { createClient } from "@/lib/supabase/client";
import { formAt, type CheckinRow, type DoneSession } from "@/lib/checkinInsight";
import { CONSEILS_HISTORY_DAYS } from "@/lib/conseilsData";
import type { ResultSession, WeekSession } from "@/lib/sessionInsight";
import { validDecision } from "@/lib/autoregDecisionRecord";
import type { AutoregProposal } from "@/lib/autoregPersonal";

/* Données des écrans de résultat (fin de point forme, fin de séance), lues une fois à la validation par
   le sportif lui-même (RLS : ses propres lignes). */

const HISTORY_DAYS = CONSEILS_HISTORY_DAYS; // même fenêtre que l'onglet Récupération

function shiftDate(date: string, days: number) {
  const d = new Date(`${date}T12:00:00`); d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/* Séance du jour avec la reco figée après le point forme (autoregProposalServer). */
export type TodaySession = { id: string; name: string | null; target_difficulty: number | null; done: boolean; autoreg_proposal: AutoregProposal | null };
export async function loadCheckinContext(userId: string, date: string): Promise<{ today: CheckinRow | null; history: CheckinRow[]; sessions: DoneSession[]; tomorrowDifficulty: number | null; form: number | null; restDay: boolean; todaySession: TodaySession | null }> {
  const supabase = createClient();
  const since = shiftDate(date, -HISTORY_DAYS), tomorrow = shiftDate(date, 1);
  const [w, s, t, d] = await Promise.all([
    supabase.from("wellness_daily")
      .select("date, sleep, stress, recovery, motivation, score, base_score, behaviors, bedtime, device_sleep_minutes, device_resting_hr, device_rhr_baseline, device_hrv_ms, device_hrv_baseline")
      .eq("user_id", userId).gte("date", since).lte("date", date),
    // Séances faites sur la fenêtre de l'onglet Récupération : la Forme du score agrégé en dépend.
    supabase.from("sessions").select("date, rpe, duration, done").eq("user_id", userId).eq("done", true).gte("date", shiftDate(date, -120)).lte("date", date),
    supabase.from("sessions").select("target_difficulty").eq("user_id", userId).eq("date", tomorrow).eq("done", false),
    // Séance prévue ou faite ce jour-là : sans elle, le conseil ne parle pas de « ta séance du jour ».
    supabase.from("sessions").select("id, name, target_difficulty, done, autoreg_proposal").eq("user_id", userId).eq("date", date),
  ]);
  [w, s, t, d].forEach(r => { if (r.error) console.error("[résultat point forme] lecture:", r.error.message); });
  const rows = (w.data ?? []) as CheckinRow[];
  const tomorrowDifficulty = ((t.data ?? []) as { target_difficulty: number | null }[]).reduce((m, x) => Math.max(m, x.target_difficulty ?? 0), 0) || null;
  const done = (s.data ?? []) as (DoneSession & { duration: number | null })[];
  return {
    form: formAt(done, date),
    today: rows.find(r => r.date === date) ?? null,
    history: rows.filter(r => r.date < date),
    sessions: done,
    tomorrowDifficulty,
    // Lecture en échec : on garde le conseil séance plutôt que d'annoncer un repos à tort.
    restDay: !d.error && (d.data ?? []).length === 0,
    // Mini bilan (2026-11-04) : la séance du jour à ajuster (la plus dure pas encore faite, comme /today).
    todaySession: ([...((d.data ?? []) as TodaySession[])].filter(x => !x.done).sort((a, b) => (b.target_difficulty ?? 0) - (a.target_difficulty ?? 0))[0]) ?? null,
  };
}

export async function loadSessionContext(userId: string, sessionId: string): Promise<{ session: ResultSession | null; week: WeekSession[]; before: WeekSession[] }> {
  const supabase = createClient();
  const one = await supabase.from("sessions").select("id, date, rpe, duration, target_difficulty, name, notes, autoreg_decision, autoreg_proposal, autoreg_followed").eq("id", sessionId).maybeSingle();
  if (one.error) console.error("[résultat séance] lecture:", one.error.message);
  const row = one.data as ResultSession | null;
  if (!row) return { session: null, week: [], before: [] };
  /* Séance sans reco enregistrée (faite avant le 2026-10-23, ou point forme fait après la séance) : le
     calcul du matin rejoué ce jour-là côté serveur, avec les réglages personnels, pour que le verdict
     existe aussi en relecture. Rien n'est écrit en base. */
  if (row.rpe != null && !validDecision(row) && !(row.autoreg_proposal && row.autoreg_proposal.date === row.date)) {
    const replayed = await replayProposal(userId, row).catch(e => { console.error("[résultat séance] rejeu:", e); return null; });
    if (replayed) row.autoreg_proposal = replayed;
  } else if (row.rpe != null && row.autoreg_proposal && row.autoreg_proposal.date === row.date && row.autoreg_proposal.recupLow == null) {
    /* Reco figée avant le 19/12/2026 : seule la plage permise par la récup est reprise du rejeu, le reste ne bouge pas. */
    const replayed = await replayProposal(userId, row).catch(e => { console.error("[résultat séance] rejeu:", e); return null; });
    if (replayed?.recupLow != null) row.autoreg_proposal = { ...row.autoreg_proposal, recupLow: replayed.recupLow, recupHigh: replayed.recupHigh };
  }
  const d = new Date(`${row.date}T12:00:00`);
  const monday = shiftDate(row.date, -((d.getDay() + 6) % 7));
  // + les 4 semaines d'avant : la séance moyenne de référence des barres de la semaine (sessionReference).
  const wk = await supabase.from("sessions").select("id, date, rpe, duration, done").eq("user_id", userId).gte("date", shiftDate(monday, -28)).lte("date", shiftDate(monday, 6));
  if (wk.error) console.error("[résultat séance] lecture:", wk.error.message);
  const all = (wk.data ?? []) as WeekSession[];
  return { session: row.rpe != null ? row : null, week: all.filter(x => x.date >= monday), before: all.filter(x => x.date < monday) };
}

async function replayProposal(_userId: string, row: ResultSession): Promise<AutoregProposal | null> {
  if (!row.target_difficulty) return null;
  const r = await fetch("/api/sessions/replay", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sessionId: row.id }) });
  if (!r.ok) throw new Error(`rejeu ${r.status}`);
  return ((await r.json()) as { proposal: AutoregProposal | null }).proposal;
}
