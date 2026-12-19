import { createAdminClient } from "@/lib/supabase/admin";
import { runLifecycleEmails } from "@/lib/email/lifecycle";
import { sendOnce } from "@/lib/pushSend";
import { trialReminderPushes } from "@/lib/trialPush";
import { cransText, pctToPoints, qualitativeDifficulty } from "@/lib/autoregulation";
import { progressionAt } from "@/lib/progressionAt";
import { defById, type ObjectiveData } from "@/lib/objectives";
import { computeForecast, type BehaviorLog } from "@/lib/forecast";
import { pronosticRecupLevel } from "@/lib/recupRing";
import { formAt } from "@/lib/checkinInsight";

/* Passage horaire des notifications (2026-10-14), déclenché par pg_cron (Supabase, gratuit) au lieu
   des 2 crons quotidiens Vercel. Chaque notif part à l'heure LOCALE de l'utilisateur
   (profiles.push_hour / push_tz) et une seule fois par jour (push_log, sendOnce) : relancer ce
   passage ne renvoie jamais rien. Au plus 2 notifs programmées par jour et par personne (matin, soir).

   Sportif : matin = point forme (1re séance ajustée à J1) ; 20 h = séance du jour pas encore notée.
   Coach : matin = résumé (séances trop dures hier, sportifs inactifs, programmes qui finissent) ;
   20 h = relance d'un coach gratuit qui n'a encore aucun vrai sportif (3 max).
   14/12 (Gildas, « the itch ») : le matin dit le retard sur ta progression (le même calcul que l'onglet Objectifs) ;
   nouvelle notif 1 h avant la séance, point forme fait, avec le verdict (heure déduite de l'historique, 12 h sinon). */

type Admin = ReturnType<typeof createAdminClient>;
type Profile = {
  user_id: string; name: string | null; mode: string | null; subscription_status: string | null;
  push_hour: number | null; push_tz: string | null; last_winback_push_at: string | null; winback_push_count: number | null;
  created_at: string | null; freq_target: number | null; sport: string | null; autoreg_shift?: number | null;
};

const EVENING_HOUR = 20;

function localParts(tz: string) {
  const fmt = (o: Intl.DateTimeFormatOptions) => {
    try { return new Intl.DateTimeFormat("en-CA", { timeZone: tz, ...o }).format(new Date()); }
    catch { return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", ...o }).format(new Date()); }
  };
  const date = fmt({ year: "numeric", month: "2-digit", day: "2-digit" });
  const hour = Number(fmt({ hour: "2-digit", hourCycle: "h23" }));
  return { date, hour };
}

function shiftDate(iso: string, days: number) {
  const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/* Ta progression au jour J, comme l'onglet Objectifs (progressionAt) : null tant que la trajectoire n'a pas commencé. */
async function lagOf(admin: Admin, p: Profile, today: string): Promise<number | null> {
  const since = shiftDate(today, -200);
  const [{ data: sessions }, { data: wellness }] = await Promise.all([
    admin.from("sessions").select("id,date,done,rpe,duration,name,notes,exercise_media,target_difficulty,autoreg_decision,autoreg_proposal,autoreg_followed").eq("user_id", p.user_id).gte("date", since),
    admin.from("wellness_daily").select("*").eq("user_id", p.user_id).gte("date", since).order("date"),
  ]);
  const data = { tests: [], results: [], strengthReps: [], sessions: (sessions ?? []) as ObjectiveData["sessions"], wellness: (wellness ?? []) as ObjectiveData["wellness"], freqTarget: p.freq_target ?? 3 };
  const prog = progressionAt(data, today, today, p.created_at ? String(p.created_at).slice(0, 10) : null);
  if (prog.status === "start") return null;
  // Même arrondi que la courbe : au moins 1 jour dès qu'on n'est plus dans les temps.
  return prog.status === "ok" ? 0 : Math.max(1, Math.round(prog.lagDays));
}

/* Heure habituelle de séance (14/12) : médiane, à l'heure locale, du début des séances faites en direct (started_at, seul
   horodatage d'une séance : la table n'a pas d'updated_at) des 8 dernières semaines, ce jour de la semaine d'abord.
   Null sous 3 séances. */
async function usualHour(admin: Admin, p: Profile, today: string, tz: string): Promise<number | null> {
  const { data, error } = await admin.from("sessions").select("date, started_at").eq("user_id", p.user_id).eq("done", true).not("started_at", "is", null).gte("date", shiftDate(today, -56)).lt("date", today);
  if (error) { console.error("[push] heure habituelle", error.message); return null; }
  const hourOf = (t: Date) => { try { return Number(new Intl.DateTimeFormat("en-CA", { timeZone: tz, hour: "2-digit", hourCycle: "h23" }).format(t)); } catch { return t.getUTCHours() + 1; } };
  const rows = (data ?? []).map((s) => ({ dow: new Date(s.date + "T12:00:00Z").getUTCDay(), h: hourOf(new Date(s.started_at as string)) }));
  const median = (xs: number[]) => { const a = xs.slice().sort((x, y) => x - y); return a[Math.floor((a.length - 1) / 2)]; };
  const dow = new Date(today + "T12:00:00Z").getUTCDay();
  const same = rows.filter((r) => r.dow === dow).map((r) => r.h);
  if (same.length >= 3) return median(same);
  return rows.length >= 3 ? median(rows.map((r) => r.h)) : null;
}

async function firstObjective(admin: Admin, p: Profile): Promise<string | null> {
  const { data } = await admin.from("objectives").select("objective_id").eq("user_id", p.user_id).order("created_at").limit(1).maybeSingle();
  const label = data ? defById(data.objective_id as string, p.sport)?.label ?? null : null;
  return label && label.length <= 30 ? label : null;
}

const firstName = (n: string | null | undefined) => (n ?? "").trim().split(/\s+/)[0] || "";

/* Pronostic d'hier (15/12, POC « Récupération × trajectoire » écran 6) : recalculé sur ce que le sportif voyait hier
   soir (point forme d'hier, séances d'hier, comportements notés pour aujourd'hui). « down » seulement : le matin,
   la notif dit « vérifie », jamais « on avait raison ». */
/* Pronostic posé un soir : tendance + statut de la jauge de demain (anneau récup × séance, 16/12/2026). */
async function eveningForecast(admin: Admin, p: Profile, day: string): Promise<{ trend: "down" | "flat" | "up"; status: string } | null> {
  const next = shiftDate(day, 1);
  const [{ data: well, error: e1 }, { data: sess, error: e2 }, { data: logs, error: e3 }, { data: hist, error: e4 }] = await Promise.all([
    admin.from("wellness_daily").select("date, score, base_score, behaviors, bedtime, sleep, stress, recovery, motivation").eq("user_id", p.user_id).gte("date", shiftDate(day, -200)).lte("date", day).order("date"),
    admin.from("sessions").select("done, rpe, target_difficulty").eq("user_id", p.user_id).eq("date", day),
    admin.from("behavior_logs").select("key, logged_at, for_date").eq("user_id", p.user_id).eq("for_date", next),
    admin.from("sessions").select("date, rpe, duration, done").eq("user_id", p.user_id).eq("done", true).gte("date", shiftDate(day, -200)).lte("date", day),
  ]);
  if (e1 || e2 || e3 || e4) { console.error("[push] pronostic", (e1 ?? e2 ?? e3 ?? e4)?.message); return null; }
  const row = (well ?? []).find((w) => w.date === day && w.bedtime != null);
  if (!row) return null;
  const f = computeForecast({
    todayScore: (row.base_score ?? row.score) as number | null,
    history: (well ?? []).filter((w) => w.date < day) as never,
    sessions: (sess ?? []) as never, logs: (logs ?? []) as BehaviorLog[],
    personal: p.subscription_status === "athlete" || p.subscription_status === "coach",
  });
  if (!f) return null;
  /* 18/12/2026 : même pronostic que l'anneau du soir (récupération de l'app, Forme du jour). */
  const lvl = pronosticRecupLevel(f.predicted, (well ?? []) as never, next, formAt((hist ?? []) as never, day));
  return { trend: f.trend, status: lvl?.status ?? "Frais" };
}

async function yesterdayForecast(admin: Admin, p: Profile, today: string): Promise<"down" | "flat" | "up" | null> {
  const y = shiftDate(today, -1);
  const [{ data: well, error: e1 }, { data: sess, error: e2 }, { data: logs, error: e3 }] = await Promise.all([
    admin.from("wellness_daily").select("date, score, base_score, behaviors, bedtime").eq("user_id", p.user_id).gte("date", shiftDate(today, -200)).lte("date", y).order("date"),
    admin.from("sessions").select("done, rpe, target_difficulty").eq("user_id", p.user_id).eq("date", y),
    admin.from("behavior_logs").select("key, logged_at, for_date").eq("user_id", p.user_id).eq("for_date", today),
  ]);
  if (e1 || e2 || e3) { console.error("[push] pronostic d'hier", (e1 ?? e2 ?? e3)?.message); return null; }
  const yRow = (well ?? []).find((w) => w.date === y && w.bedtime != null);
  if (!yRow) return null;
  const f = computeForecast({
    todayScore: (yRow.score ?? yRow.base_score) as number | null,
    history: (well ?? []).filter((w) => w.date < y) as never,
    sessions: (sess ?? []) as never, logs: (logs ?? []) as BehaviorLog[],
    personal: p.subscription_status === "athlete" || p.subscription_status === "coach",
  });
  return f?.trend ?? null;
}

async function athleteMorning(admin: Admin, p: Profile, today: string, tz: string) {
  const { data: todayWell } = await admin.from("wellness_daily").select("id").eq("user_id", p.user_id).eq("date", today).maybeSingle();
  if (todayWell) return false;
  const [{ data: first }, { data: sessions }] = await Promise.all([
    admin.from("wellness_daily").select("date").eq("user_id", p.user_id).not("bedtime", "is", null).order("date", { ascending: true }).limit(1).maybeSingle(),
    admin.from("sessions").select("name, target_difficulty, done").eq("user_id", p.user_id).eq("date", today),
  ]);
  // La séance la plus dure du jour donne son nom à la notif (POC onboarding v4).
  const planned = (sessions ?? []).filter((s) => !s.done).sort((a, b) => (b.target_difficulty ?? 0) - (a.target_difficulty ?? 0));
  const main = planned[0];
  let title = "Comment tu te sens aujourd'hui ?";
  let body = "Ton point forme en 10 secondes, et ThePerfClub ajuste ta séance.";
  const lag: number | null = main ? await lagOf(admin, p, today).catch(() => null) : null;
  /* Trajectoire pas encore commencée (aucune séance faite) : l'objectif choisi à l'onboarding donne l'enjeu (14/12). */
  /* Le pronostic d'hier passe avant tout : c'est la raison de revenir au lendemain du J0 (15/12). */
  const trend = await yesterdayForecast(admin, p, today).catch(() => null);
  /* J+1 (15/12, Gildas) : le lendemain du 1er point forme, le pronostic part même stable ou en hausse ; ensuite,
     seulement en baisse. */
  const dayAfterFirst = first?.date === shiftDate(today, -1);
  const forecastShown = trend === "down" || (dayAfterFirst && trend != null);
  const goal = !forecastShown && main && lag == null ? await firstObjective(admin, p) : null;
  if (forecastShown) {
    const st = await eveningForecast(admin, p, shiftDate(today, -1)).catch(() => null);
    title = st ? `Pronostic d'hier soir : ${st.status.toLowerCase()}` : `Pronostic d'hier soir : récup ${trend === "down" ? "en baisse" : trend === "up" ? "en hausse" : "stable"}`;
    body = "Fais ton point forme pour vérifier.";
  } else if (goal) {
    title = "Ta progression démarre aujourd'hui";
    body = `${goal}. 10 s de point forme pour ajuster ta 1re séance.`;
  } else if (first?.date === shiftDate(today, -1) && main) {
    title = "Ta 1re séance ajustée t'attend";
    body = "Fais ton point forme : ta séance s'ajuste en conséquence.";
  } else if (main && lag != null) {
    title = lag ? `${lag} jour${lag > 1 ? "s" : ""} de retard sur ta progression` : "Dans les temps sur ta progression";
    body = "10 s de point forme pour ajuster ta séance.";
  } else if (main) {
    // « Aujourd'hui : {nom} » : pas d'accord à faire, le nom d'une séance est souvent masculin.
    title = `Aujourd'hui : ${main.name || `séance ${main.target_difficulty ? qualitativeDifficulty(main.target_difficulty) : "prévue"}`}`;
    body = "10 secondes pour l'ajuster à ta forme.";
  }
  return sendOnce(admin, p.user_id, "morning", today, { title, body, url: "/today?checkin=1&from=morning", tag: "morning" });
}

async function athletePreSession(admin: Admin, p: Profile, today: string, hour: number, tz: string, morningHour: number) {
  if (hour < 6 || hour > 21) return false;
  const usual = await usualHour(admin, p, today, tz);
  const target = usual != null ? usual - 1 : 12;
  // Jamais à l'heure du rappel du point forme : une heure plus tard.
  if (hour !== (target === morningHour ? target + 1 : target)) return false;
  const [{ data: well }, { data: sessions }] = await Promise.all([
    admin.from("wellness_daily").select("id").eq("user_id", p.user_id).eq("date", today).maybeSingle(),
    admin.from("sessions").select("name, target_difficulty, done, autoreg_proposal").eq("user_id", p.user_id).eq("date", today),
  ]);
  if (!well) return false;
  const planned = (sessions ?? []).filter((s) => !s.done).sort((a, b) => (b.target_difficulty ?? 0) - (a.target_difficulty ?? 0));
  const main = planned[0];
  if (!main) return false;
  const prop = (main.autoreg_proposal as { proposed?: string | null; reco?: number | null; date?: string } | null), dir = prop?.date === today ? prop.proposed : null;
  const raw = main.name || `Séance ${main.target_difficulty ? qualitativeDifficulty(main.target_difficulty) : "du jour"}`;
  const name = raw.length > 28 ? raw.slice(0, 27).trimEnd() + "…" : raw;
  return sendOnce(admin, p.user_id, "presession", today, {
    title: `${name} : ${dir === "low" ? `allège ${cransText(pctToPoints(prop?.reco ?? 0))}` : dir === "high" ? "tu peux pousser" : "comme prévu"}`,
    body: dir === "low" || dir === "high" ? "Ouvre ta séance pour voir l'ajustement." : "Ta séance colle à ta forme du jour.",
    url: "/today?from=presession",
    tag: "presession",
  });
}

async function athleteEvening(admin: Admin, p: Profile, today: string) {
  const { data: sessions } = await admin.from("sessions").select("id, done, autoreg_proposal").eq("user_id", p.user_id).eq("date", today);
  /* Séances faites ou repos (16/12/2026, POC « récup × charge ») : pronostic de demain, seulement s'il est sous ta norme. */
  if (!sessions?.length || sessions.every((s) => s.done)) {
    const fc = await eveningForecast(admin, p, today).catch(() => null);
    if (!fc || fc.status !== "Fatigué") return false;
    return sendOnce(admin, p.user_id, "evening", today, {
      title: "Pronostic demain : fatigué",
      body: "2 gestes pour être frais.",
      url: "/today?from=evening",
      tag: "evening",
    });
  }
  /* Jour de conseil (2026-10-24) : la notif annonce le verdict, qui n'existe que si la séance est
     notée. Registre impersonnel, comme l'écran post-séance. */
  const dir = sessions.map(s => s.autoreg_proposal as { proposed?: string | null; date?: string } | null).find(x => x?.date === today && (x.proposed === "low" || x.proposed === "high"))?.proposed;
  return sendOnce(admin, p.user_id, "evening", today, {
    title: dir ? `${dir === "low" ? "Alléger" : "Pousser"}, conseillé aujourd'hui` : "Ta séance du jour, c'est fait ?",
    body: dir ? "Note ta séance en 10 secondes pour vérifier le conseil." : "Note-la en 10 secondes pour ajuster la suite.",
    url: "/today?from=evening",
    tag: "evening",
  });
}

async function coachMorning(admin: Admin, p: Profile, today: string) {
  const { data: athletes } = await admin.from("coach_athletes").select("id, name, user_id").eq("coach_id", p.user_id).not("user_id", "is", null);
  const real = (athletes ?? []).filter((a) => a.user_id) as { id: string; name: string; user_id: string }[];
  if (!real.length) return false;
  const ids = real.map((a) => a.user_id);
  const yesterday = shiftDate(today, -1);
  const since = shiftDate(today, -3);
  const [{ data: yest }, { data: recentSess }, { data: recentWell }, { data: assigns }] = await Promise.all([
    admin.from("sessions").select("user_id, rpe, target_difficulty").in("user_id", ids).eq("date", yesterday).eq("done", true),
    admin.from("sessions").select("user_id").in("user_id", ids).gte("date", since).eq("done", true),
    admin.from("wellness_daily").select("user_id").in("user_id", ids).gte("date", since),
    admin.from("program_assignments").select("user_id, athlete_id, start_date, programs(weeks_count)").eq("coach_id", p.user_id).eq("status", "active"),
  ]);
  const reasons = new Map<string, string>();
  (yest ?? []).forEach((s) => {
    if (s.rpe != null && s.target_difficulty != null && s.rpe >= s.target_difficulty + 2) reasons.set(s.user_id, "séance bien plus dure que prévu");
  });
  const active = new Set([...(recentSess ?? []).map((s) => s.user_id), ...(recentWell ?? []).map((w) => w.user_id)]);
  ids.forEach((id) => { if (!active.has(id) && !reasons.has(id)) reasons.set(id, "rien noté depuis 3 jours"); });
  (assigns ?? []).forEach((a) => {
    const prog = Array.isArray(a.programs) ? a.programs[0] : a.programs;
    const weeks = (prog as { weeks_count?: number } | null)?.weeks_count;
    const who = a.user_id ?? real.find((r) => r.id === a.athlete_id)?.user_id;
    if (!who || !weeks || reasons.has(who)) return;
    const end = shiftDate(a.start_date, weeks * 7);
    if (end >= today && end <= shiftDate(today, 7)) reasons.set(who, "programme qui se termine cette semaine");
  });
  if (!reasons.size) return false;
  const names = Array.from(reasons.entries()).map(([id, why]) => `${firstName(real.find((r) => r.user_id === id)?.name) || "Un sportif"} : ${why}`);
  const n = reasons.size;
  return sendOnce(admin, p.user_id, "coach_digest", today, {
    title: n === 1 ? "1 sportif à regarder aujourd'hui" : `${n} sportifs à regarder aujourd'hui`,
    body: names.slice(0, 3).join(" · ") + (n > 3 ? ` · +${n - 3}` : ""),
    url: "/coach",
    tag: "coach-digest",
  });
}

async function coachWinback(admin: Admin, p: Profile, today: string) {
  if (p.subscription_status !== "free") return false;
  if ((p.winback_push_count ?? 0) >= 3) return false;
  if (p.last_winback_push_at && Date.now() - new Date(p.last_winback_push_at).getTime() < 18 * 3600_000) return false;
  const { count } = await admin.from("coach_athletes").select("id", { count: "exact", head: true }).eq("coach_id", p.user_id).or("user_id.not.is.null,invite_email.not.is.null");
  if ((count ?? 0) > 0) return false;
  const ok = await sendOnce(admin, p.user_id, "winback", today, {
    title: "Tes sportifs t'attendent",
    body: "Invite-les en 1 clic : leur forme arrive dans ton Coach Control.",
    url: "/coach",
    tag: "winback",
  });
  if (ok) {
    await admin.from("profiles").update({ last_winback_push_at: new Date().toISOString(), winback_push_count: (p.winback_push_count ?? 0) + 1 }).eq("user_id", p.user_id);
  }
  return ok;
}

async function runHourly(admin: Admin) {
  const { data: subs, error } = await admin.from("push_subscriptions").select("user_id");
  if (error) throw error;
  const userIds = Array.from(new Set((subs ?? []).map((s) => s.user_id)));
  const sent = { morning: 0, presession: 0, evening: 0, coach_digest: 0, winback: 0 };
  if (!userIds.length) return sent;
  const { data: profiles, error: pErr } = await admin
    .from("profiles")
    .select("user_id, name, mode, subscription_status, push_hour, push_tz, last_winback_push_at, winback_push_count, created_at, freq_target, sport, autoreg_shift")
    .in("user_id", userIds);
  if (pErr) throw pErr;
  for (const p of (profiles ?? []) as Profile[]) {
    const { date, hour } = localParts(p.push_tz || "Europe/Paris");
    const morningHour = p.push_hour ?? 8;
    try {
      if (p.mode === "coach") {
        if (hour === morningHour && await coachMorning(admin, p, date)) sent.coach_digest++;
        if (hour === EVENING_HOUR && await coachWinback(admin, p, date)) sent.winback++;
      } else {
        if (hour === morningHour && await athleteMorning(admin, p, date, p.push_tz || "Europe/Paris")) sent.morning++;
        else if (hour !== morningHour && await athletePreSession(admin, p, date, hour, p.push_tz || "Europe/Paris", morningHour)) sent.presession++;
        if (hour === EVENING_HOUR && await athleteEvening(admin, p, date)) sent.evening++;
      }
    } catch (e) {
      console.error("[push/send]", p.user_id, e);
    }
  }
  return sent;
}

async function handle(req: Request) {
  const auth = req.headers.get("authorization");
  const secrets = [process.env.CRON_SECRET, process.env.PUSH_CRON_SECRET].filter(Boolean);
  if (!secrets.some((s) => auth === `Bearer ${s}`)) return Response.json({ error: "Non autorisé" }, { status: 401 });

  const admin = createAdminClient();
  const sent = await runHourly(admin);
  // Emails déclenchés par l'activité : une fois par jour, au passage de 9 h (Paris).
  const parisHour = localParts("Europe/Paris").hour;
  const lifecycleSent = parisHour === 9
    ? await runLifecycleEmails(admin).catch((err) => { console.error("[lifecycle]", err); return null; })
    : null;
  const trialSent = parisHour === 9
    ? await trialReminderPushes(admin).catch((err) => { console.error("[trial-push]", err); return null; })
    : null;
  return Response.json({ ok: true, sent, lifecycleSent, trialSent });
}

export async function GET(req: Request) { return handle(req); }
export async function POST(req: Request) { return handle(req); }
