import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { coachAthleteLink } from "@/lib/coachLink";
import { MAX_OBJECTIVES, metricOfName } from "@/lib/objectives";
import { testPlanFor, type PlanSession, type TestPlan } from "@/lib/objectivePlan";
import type { MetricKey } from "@/lib/testNorms";

/* Objectifs du groupe (P4, 29/11/2026, POC JXgk v63).
   GET : pour chaque sportif du coach, ses objectifs suivis et ses tests (1re et dernière valeur par test,
   regroupés par name_key) : la comparaison du groupe et la feuille « Objectifs du groupe ».
   POST { objectiveId, athletes: [{ athleteId, deadline }] } : assigne un objectif à plusieurs sportifs.
   Déjà suivi = l'échéance change ; liste pleine (3) = ignoré et signalé. Un échec n'arrête pas les autres. */

const ISO = /^\d{4}-\d{2}-\d{2}$/;

export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Non authentifié" }, { status: 401 });
  const { data: roster, error: rErr } = await supabase.from("coach_athletes").select("id,user_id,name").eq("coach_id", user.id).order("created_at");
  if (rErr) return Response.json({ error: rErr.message }, { status: 500 });
  const list = roster ?? [];
  const ids = list.map(a => a.id as string);
  const userIds = list.map(a => a.user_id as string | null).filter((x): x is string => !!x);
  const admin = createAdminClient();
  const none = Promise.resolve({ data: [], error: null });
  const [objByUser, objByFiche, resByFiche, resByUser] = await Promise.all([
    userIds.length ? admin.from("objectives").select("user_id,objective_id,start_date,deadline").in("user_id", userIds) : none,
    ids.length ? admin.from("objectives").select("coach_athlete_id,objective_id,start_date,deadline").in("coach_athlete_id", ids) : none,
    ids.length ? admin.from("test_results").select("test_id,date,value,unit,subject_coach_athlete_id").in("subject_coach_athlete_id", ids) : none,
    userIds.length ? admin.from("test_results").select("test_id,date,value,unit,subject_user_id").in("subject_user_id", userIds) : none,
  ]);
  const err = [objByUser, objByFiche, resByFiche, resByUser].find(r => r.error)?.error;
  if (err) return Response.json({ error: err.message }, { status: 500 });
  type Res = { test_id: string; date: string; value: number; unit: string | null; subject_coach_athlete_id?: string; subject_user_id?: string };
  const results = [...(resByFiche.data ?? []), ...(resByUser.data ?? [])] as Res[];
  const testIds = Array.from(new Set(results.map(r => r.test_id)));
  const tests = testIds.length ? await admin.from("tests").select("id,name,name_key,unit,qualities").in("id", testIds) : { data: [], error: null };
  if (tests.error) return Response.json({ error: tests.error.message }, { status: 500 });
  const meta = new Map((tests.data ?? []).map(t => [t.id as string, t as { id: string; name: string; name_key: string; unit: string; qualities: string[] | null }]));
  const byUser = new Map(list.filter(a => a.user_id).map(a => [a.user_id as string, a.id as string]));

  type Val = { first: number; last: number; lastDate: string; n: number };
  const values: Record<string, Record<string, Val>> = {};
  const catalog = new Map<string, { key: string; name: string; unit: string; qualities: string[] | null }>();
  /* Un même test reconnu (ex. « Sprint 100m » et « 100m départ arrêté ») = une seule ligne. L'unité vient du
     résultat, pas de la fiche du test (29/11 : une vieille fiche en « kg » affichait « 12,5 kg » au 100 m). */
  const canon = new Map<string, string>();
  const keyOf = (nameKey: string) => { const m = metricOfName(nameKey); if (!m) return nameKey; if (!canon.has(m)) canon.set(m, nameKey); return canon.get(m)!; };
  for (const r of results.sort((x, y) => x.date.localeCompare(y.date))) {
    const aid = r.subject_coach_athlete_id ?? (r.subject_user_id ? byUser.get(r.subject_user_id) : undefined);
    const t = meta.get(r.test_id);
    if (!aid || !t) continue;
    const key = keyOf(t.name_key);
    const unit = r.unit || t.unit;
    const c = catalog.get(key);
    catalog.set(key, { key, name: c?.name ?? t.name, unit, qualities: c?.qualities ?? t.qualities ?? null });
    const cur = (values[aid] ??= {})[key];
    const v = Number(r.value);
    values[aid][key] = cur ? { first: cur.first, last: v, lastDate: r.date, n: cur.n + 1 } : { first: v, last: v, lastDate: r.date, n: 1 };
  }
  const objectives: Record<string, { id: string; start: string; deadline: string }[]> = {};
  for (const o of (objByUser.data ?? []) as { user_id: string; objective_id: string; start_date: string; deadline: string }[]) {
    const aid = byUser.get(o.user_id); if (aid) (objectives[aid] ??= []).push({ id: o.objective_id, start: o.start_date, deadline: o.deadline });
  }
  for (const o of (objByFiche.data ?? []) as { coach_athlete_id: string; objective_id: string; start_date: string; deadline: string }[]) {
    (objectives[o.coach_athlete_id] ??= []).push({ id: o.objective_id, start: o.start_date, deadline: o.deadline });
  }
  /* Date de chaque objectif = sa prochaine séance test dans le Programme du sportif (30/11). */
  const from = new Date(Date.now() - 15 * 86400000).toISOString().slice(0, 10);
  const today = new Date().toISOString().slice(0, 10);
  const [sessU, sessF] = await Promise.all([
    userIds.length ? admin.from("sessions").select("id,name,user_id,date,done,notes,exercise_media").in("user_id", userIds).gte("date", from) : none,
    ids.length ? admin.from("coach_sessions").select("id,name,athlete_id,date,done,notes,exercise_media").in("athlete_id", ids).gte("date", from) : none,
  ]);
  const sErr = [sessU, sessF].find(r => r.error)?.error;
  if (sErr) return Response.json({ error: sErr.message }, { status: 500 });
  const sessBy: Record<string, PlanSession[]> = {};
  for (const s of (sessU.data ?? []) as (PlanSession & { user_id: string })[]) { const aid = byUser.get(s.user_id); if (aid) (sessBy[aid] ??= []).push(s); }
  for (const s of (sessF.data ?? []) as (PlanSession & { athlete_id: string })[]) (sessBy[s.athlete_id] ??= []).push(s);
  const plans: Record<string, Record<string, TestPlan>> = {};
  for (const [aid, objs] of Object.entries(objectives)) for (const o of objs) {
    if (!o.id.startsWith("metric:")) continue;
    (plans[aid] ??= {})[o.id] = testPlanFor(o.id.slice(7) as MetricKey, sessBy[aid] ?? [], today);
  }
  return Response.json({ tests: Array.from(catalog.values()), values, objectives, plans });
}

export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Non authentifié" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const objectiveId = typeof body.objectiveId === "string" ? body.objectiveId : null;
  /* `replace` (30/11, P5) : sportif qui suit déjà 3 objectifs, le coach choisit celui que le nouveau remplace. */
  const targets = Array.isArray(body.athletes) ? (body.athletes as { athleteId?: unknown; deadline?: unknown; replace?: unknown }[]) : [];
  if (!objectiveId || !targets.length || targets.some(t => typeof t.athleteId !== "string" || typeof t.deadline !== "string" || !ISO.test(t.deadline))) {
    return Response.json({ error: "Assignation invalide" }, { status: 400 });
  }
  const admin = createAdminClient();
  const today = new Date().toISOString().slice(0, 10);
  const out: Record<string, "added" | "updated" | "replaced" | "full" | "error"> = {};
  for (const t of targets) {
    const athleteId = t.athleteId as string;
    const l = await coachAthleteLink(supabase, user.id, athleteId);
    if ("error" in l) { out[athleteId] = "error"; continue; }
    const { data: cur, error } = await admin.from("objectives").select("objective_id").eq(l.owner.col, l.owner.val);
    if (error) { out[athleteId] = "error"; continue; }
    const has = (cur ?? []).some(c => c.objective_id === objectiveId);
    if (has) {
      const u = await admin.from("objectives").update({ deadline: t.deadline }).eq(l.owner.col, l.owner.val).eq("objective_id", objectiveId);
      out[athleteId] = u.error ? "error" : "updated";
    } else if ((cur ?? []).length >= MAX_OBJECTIVES) {
      const rep = typeof t.replace === "string" && (cur ?? []).some(c => c.objective_id === t.replace) ? t.replace : null;
      if (!rep) { out[athleteId] = "full"; continue; }
      /* Remplacement : on retire l'ancien puis on ajoute ; si l'ajout échoue, on remet l'ancien (rien de perdu). */
      const { data: old, error: oErr } = await admin.from("objectives").select("objective_id,start_date,deadline,set_by").eq(l.owner.col, l.owner.val).eq("objective_id", rep).maybeSingle();
      if (oErr || !old) { out[athleteId] = "error"; continue; }
      const d = await admin.from("objectives").delete().eq(l.owner.col, l.owner.val).eq("objective_id", rep);
      if (d.error) { out[athleteId] = "error"; continue; }
      const i = await admin.from("objectives").insert({ [l.owner.col]: l.owner.val, objective_id: objectiveId, start_date: today, deadline: t.deadline, set_by: user.id });
      if (i.error) {
        const back = await admin.from("objectives").insert({ [l.owner.col]: l.owner.val, ...old });
        if (back.error) console.error("[group-objectives] remise de l'ancien objectif", back.error.message);
        out[athleteId] = "error"; continue;
      }
      out[athleteId] = "replaced";
    } else {
      const i = await admin.from("objectives").insert({ [l.owner.col]: l.owner.val, objective_id: objectiveId, start_date: today, deadline: t.deadline, set_by: user.id });
      out[athleteId] = i.error ? "error" : "added";
    }
  }
  const failed = Object.values(out).filter(v => v === "error").length;
  return Response.json({ ok: failed === 0, results: out }, { status: failed === targets.length ? 500 : 200 });
}
