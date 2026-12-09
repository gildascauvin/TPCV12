"use client";

/* Fin de séance : « Elle prépare ton test ». Rebranché le 08/12/2026 sur les TESTS DATÉS (plannedTestDates, les
   trophées de l'onglet Objectifs) : depuis P4 le sportif ne suit plus d'objectif, l'encart lisait la table
   `objectives` que l'app n'affiche plus. Pour chaque test daté que la séance travaille (servesObjective : nom
   et exercices), sa date et le nombre de séances qui l'ont préparé ces 4 dernières semaines. Rien si la séance
   n'en sert aucun ou si aucun test n'est daté. */

import { useEffect, useState } from "react";
import posthog from "@/lib/ph";
import { createClient } from "@/lib/supabase/client";
import { defById, servesObjective, addDays, servedSessionsText } from "@/lib/objectives";
import { plannedTestDates, type PlanSession } from "@/lib/objectivePlan";
import { miniCard } from "@/components/physio/MiniBilan";
import { CLR, FS, FW, alpha } from "@/lib/theme";

type Row = { label: string; when: string; text: string };
const fmt = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });

export default function ObjectiveContribution({ session, sport = null }: { session: { id: string; date: string; name?: string | null; notes?: string | null }; sport?: string | null }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  useEffect(() => {
    let alive = true;
    (async () => {
      const supabase = createClient();
      const { data: auth } = await supabase.auth.getUser();
      const uid = auth.user?.id;
      if (!uid) return;
      const since = addDays(session.date, -28);
      const { data: sess, error } = await supabase.from("sessions").select("id,date,done,name,notes,exercise_media")
        .eq("user_id", uid).gte("date", since).order("date");
      if (error) { console.error("[tests datés] fin de séance", error.message); return; }
      const all = (sess ?? []) as PlanSession[];
      const dated = plannedTestDates(all, session.date);
      const out: Row[] = [];
      dated.forEach((date, metric) => {
        const def = defById(`metric:${metric}`, sport);
        if (!def || !servesObjective(def, session)) return;
        const n = all.filter(s => s.done && s.date <= session.date && servesObjective(def, s)).length;
        out.push({ label: def.label, when: date === session.date ? "test aujourd'hui" : `test le ${fmt(date)}`, text: servedSessionsText(def, Math.max(1, n)) });
      });
      if (!alive) return;
      setRows(out);
      if (out.length) posthog.capture("objective_contribution_shown", { count: out.length, source: "planned_tests" });
    })();
    return () => { alive = false; };
  }, [session.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!rows?.length) return null;
  return (
    <div style={{ ...miniCard, gap: 10, border: `1px solid ${alpha(CLR.accentLight, 0.35)}` }}>
      <div style={{ fontSize: FS.base, fontWeight: FW.heavy, color: CLR.accentLight }}>🏆 Elle prépare {rows.length > 1 ? "tes tests" : "ton test"}</div>
      {rows.map(r => (
        <div key={r.label} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, fontSize: FS.md }}>
            <span style={{ fontWeight: FW.bold, color: "#fff" }}>{r.label}</span>
            <span style={{ color: "rgba(255,255,255,.7)", fontSize: FS.base }}>{r.when}</span>
          </div>
          <span style={{ fontSize: FS.base, color: "rgba(255,255,255,.8)" }}>{r.text} ces 4 dernières semaines</span>
        </div>
      ))}
    </div>
  );
}
